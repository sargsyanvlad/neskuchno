#!/usr/bin/env python3
"""
render.py - draws tools/generated/scenes.json (written by tools/make_preview.js) with the real fragment shaders in headless
Chrome (WebGL1, SwiftShader), layer by layer with straight-alpha blending, on a plain dark panel (what BMW's own cluster draws
in the zones is NOT imitated: the zones are just dark, with very faint outlines and a legend), then makes
  preview/<scene>.png        what the driver sees (the hood / bezel cut applied), 1280 px wide
  preview/<scene>_zones.png  the same with the factory zones outlined strongly
  preview/sheet_*.png        contact sheets

  python3 -I tools/render.py [scene ...] [--sheets] [--full DIR]     (--full: also the 1920x720 original into DIR, no outlines)
  NSK_SCENES=path.json python3 -I tools/render.py ...                 (another scene file, e.g. the morph scenes)
"""
import base64, io, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 1920, 720
ZONES = json.loads(os.popen("cd %s && node -e \"const v=require('./shared/visible.js');console.log(JSON.stringify({z:v.ZONES,h:v.HOOD,np:v.NEVER_PAINT,nr:v.NO_READING,lp:v.LAMPS,ms:v.MESSAGES}))\"" % ROOT).read())
HOOD = ZONES['h']
NEVER_PAINT = ZONES['np']
NO_READING = ZONES['nr']
LAMPS, MESSAGES = ZONES['lp'], ZONES['ms']      # 0.23.1: BMW's lamps and the place of its messages (tools/zone_check.py)
ZONES = ZONES['z']
# Chrome with a software WebGL path: NSK_CHROME, else the usual Linux or macOS place
CHROME = os.environ.get('NSK_CHROME') or next((c for c in ('/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') if os.path.exists(c)), '/usr/bin/google-chrome')


def hood_y(x):
    if x <= HOOD[0][0]:
        return HOOD[0][1]
    for i in range(1, len(HOOD)):
        if x <= HOOD[i][0]:
            a, b = HOOD[i - 1], HOOD[i]
            return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    return HOOD[-1][1]


_TEXTFONT = {}


def textfont(kind=''):
    """A text font of the text layers: '' the info block's (shared/nsk_textfont.js), 'm' the M look's (shared/nsk_textfont_m.js, 0.6.0):
    its SDF atlas, line height, range and glyph table."""
    if kind not in _TEXTFONT:
        mod = 'nsk_textfont' + ('_' + kind if kind else '')
        meta = json.loads(os.popen("cd %s && node -e \"const f=require('./shared/%s.js');console.log(JSON.stringify({line:f.line,sdf:f.sdf,glyphs:f.glyphs}))\"" % (ROOT, mod)).read())
        table = {}
        for row in meta['glyphs'].split(' '):
            code, rest = row.split(':')
            table[int(code)] = [int(v) for v in rest.split(',')]
        npy = 'textfont' + ('_' + kind if kind else '') + '_r8.npy'
        _TEXTFONT[kind] = (np.load(os.path.join(ROOT, 'tools', 'generated', npy)), meta['line'], meta['sdf'], table)
    return _TEXTFONT[kind]


def draw_texts(arr, texts):
    """The info block's text layers drawn as cluster-render lays them out (PROTOCOL.md "Text"): the font scaled to the layer's height,
    each glyph's top-left on whole pixels, the spacing between characters, aligned in the rect by whole pixels, cut at its edges; the
    distance field's edge about a pixel wide. A character the font lacks advances by a space."""
    out = arr.astype(np.float32)
    for t in texts or []:
        col = t.get('color') or [1, 1, 1, 1]
        if not t.get('text') or col[3] <= 0:
            continue
        atlas, line, spread, table = textfont(t.get('font') or '')
        s = t['h'] / float(line)
        gl = [table.get(ord(c)) or table[32] for c in t['text']]
        total = sum(g[6] * s for g in gl) + t.get('spacing', 0) * (len(gl) - 1)
        x0 = t['x'] if t['align'] == 'left' else t['x'] + (t['w'] - total) / 2.0 if t['align'] == 'center' else t['x'] + t['w'] - total
        pen = float(round(x0))
        rx0, ry0, rx1, ry1 = t['x'], t['y'], t['x'] + t['w'], t['y'] + t['h']
        for g in gl:
            gx, gy, gw, gh, left, top, adv = g
            if gw > 0 and gh > 0:
                tw, th = max(1, int(round(gw * s))), max(1, int(round(gh * s)))
                X, Y = int(round(pen + left * s)), int(round(t['y'] + top * s))
                cell = Image.fromarray(atlas[gy:gy + gh, gx:gx + gw]).resize((tw, th), Image.BILINEAR)
                d = (np.asarray(cell, dtype=np.float32) / 255.0 - 0.5) * 2.0 * spread * s      # px inside the edge
                a = np.clip(d + 0.5, 0.0, 1.0) * col[3]
                xa, ya, xb, yb = max(X, rx0, 0), max(Y, ry0, 0), min(X + tw, rx1, 1920), min(Y + th, ry1, 720)
                if xb > xa and yb > ya:
                    aa = a[ya - Y:yb - Y, xa - X:xb - X][..., None]
                    out[ya:yb, xa:xb] = out[ya:yb, xa:xb] * (1 - aa) + np.array(col[:3], dtype=np.float32) * 255.0 * aa
            pen += adv * s + t.get('spacing', 0)
    return np.clip(out, 0, 255).astype(np.uint8)


def visible_mask():
    m = np.zeros((H, W), dtype=bool)
    for x in range(W):
        y0 = max(hood_y(x), 217 - 0.55 * min(x, W - x), 0)
        m[int(math.ceil(y0)):, x] = True
    return m


def font(sz, bold=False):
    """Jost (the design's label font) for the captions; the default font when it is not installed."""
    try:
        sys.path.insert(0, os.path.join(ROOT, 'tools'))
        from nsk_fonts import instance_path
        return ImageFont.truetype(instance_path('jost', wght=600 if bold else 500), sz)
    except Exception:
        return ImageFont.load_default()


def backdrop():
    """A plain dark panel. Where the app leaves alpha 0 (the factory zones) BMW's own cluster would show; it is not imitated."""
    return Image.new('RGB', (W, H), (7, 8, 10))


HTML = """<html><body style='margin:0;background:#000'><canvas id=c width=1920 height=720></canvas><script>
let gl, progs = {}, tex = {}, quad;
const VS = 'attribute vec2 a; varying vec2 v_uv; uniform vec4 u_rect; void main(){ v_uv=vec2(a.x*0.5+0.5, 0.5-a.y*0.5); vec2 px=u_rect.xy+v_uv*u_rect.zw; gl_Position=vec4(px.x/1920.0*2.0-1.0, 1.0-px.y/720.0*2.0, 0.0, 1.0); }';
function sh(t, s) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }
function prog(fs) {
  if (progs[fs]) return progs[fs];
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return (progs[fs] = p);
}
function init() {
  const c = document.getElementById('c');
  gl = c.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false, alpha: false, antialias: false });
  quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
}
function tex8(name, b64, w, h) {
  const bin = atob(b64); const a = new Uint8Array(bin.length); for (let i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i);
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, a);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  tex[name] = t;
}
function texImg(name, url) {
  return new Promise((res) => { const im = new Image(); im.onload = () => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    tex[name] = t; res(); }; im.src = url; });
}
const BACK_FS = 'precision highp float; varying vec2 v_uv; uniform sampler2D u_back; void main(){ gl_FragColor = vec4(texture2D(u_back, v_uv).rgb, 1.0); }';
function setU(p, name, v) {
  const loc = gl.getUniformLocation(p, name); if (loc === null) return;
  if (v.length === undefined) gl.uniform1f(loc, v); else if (v.length === 1) gl.uniform1f(loc, v[0]); else if (v.length === 2) gl.uniform2fv(loc, v);
  else if (v.length === 3) gl.uniform3fv(loc, v); else gl.uniform4fv(loc, v);
}
function drawRect(p, r) { setU(p, 'u_rect', r); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
// top (0.24.0): only the layers drawn over the text layers (BMW's own message's card), over `back` (the picture so far)
function renderScene(scene, top) {
  gl.viewport(0, 0, 1920, 720); gl.disable(gl.BLEND);
  let p = prog(BACK_FS); gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, top ? tex.mid : tex.back); gl.uniform1i(gl.getUniformLocation(p, 'u_back'), 0);
  drawRect(p, [0, 0, 1920, 720]);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  for (const L of scene.layers) {
    if (!!L.top !== !!top) continue;
    p = prog(L.fs); gl.useProgram(p);
    let unit = 0;
    for (const s of L.samplers) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex[s === 'u_font' ? 'atlas' : 'grain']); gl.uniform1i(gl.getUniformLocation(p, s), unit); unit++; }
    for (const k in L.uniforms) setU(p, k, L.uniforms[k]);
    setU(p, 'u_a', 1.0);
    drawRect(p, L.rect);
  }
  return document.getElementById('c').toDataURL('image/png');
}
</script></body></html>"""


OUT_W = 1280
LEGEND = 'factory zones, not part of the app'


def outlines(img, strong):
    """Zone outlines on a copy of img: faint neutral lines (main previews) or strong red ones with names (the *_zones variants)."""
    z = img.copy()
    d = ImageDraw.Draw(z, 'RGBA')
    for k, r in ZONES.items():
        if k in ('bottomFull',):
            continue
        if strong:
            d.rectangle(r, outline=(255, 60, 60, 230), width=2)
            d.text((r[0] + 4, r[1] + 3), k, font=font(15, True), fill=(255, 110, 110, 255))
        else:
            d.rectangle(r, outline=(255, 255, 255, 26), width=1)
    if not strong:
        d.text((24, 688), LEGEND, font=font(15), fill=(150, 156, 166, 255), anchor='lm')
    return z


def small(img):
    return img.resize((OUT_W, OUT_W * H // W), Image.LANCZOS)


def save_png(img, path, colors=160):
    """A palette PNG (the previews stay small: the panel is dark and smooth, 160 colours are enough). Median cut merges a small bright
    mark (the cruise control's green, 0.9.0) into its dark surroundings; when the palette is that far off somewhere, full colour."""
    rgb = img.convert('RGB')
    q = rgb.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    err = np.abs(np.asarray(rgb, dtype=np.int16) - np.asarray(q.convert('RGB'), dtype=np.int16)).max()
    (rgb if err > 48 else q).save(path, 'PNG', optimize=True)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    full_dir = None
    if '--full' in sys.argv:
        full_dir = sys.argv[sys.argv.index('--full') + 1]
        args = [a for a in args if a != full_dir]
        os.makedirs(full_dir, exist_ok=True)
    sheets = '--sheets' in sys.argv
    scenes = json.load(open(os.environ.get('NSK_SCENES') or os.path.join(ROOT, 'tools', 'generated', 'scenes.json')))
    if args:
        scenes = [s for s in scenes if s['name'] in args]
    atlas = np.load(os.path.join(ROOT, 'tools', 'generated', 'atlas_r8.npy'))
    grain = np.load(os.path.join(ROOT, 'tools', 'generated', 'grain_r8.npy'))
    back = backdrop()
    buf = io.BytesIO(); back.save(buf, 'PNG')
    back_url = 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()
    outdir = os.environ.get('NSK_OUT') or os.path.join(ROOT, 'preview')
    os.makedirs(outdir, exist_ok=True)
    mask = visible_mask()
    results = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-background-networking', '--disable-sync', '--no-first-run', '--disable-component-update', '--disable-default-apps'])
        pg = br.new_page(viewport={'width': 1920, 'height': 720})
        pg.on('console', lambda m: print('console:', m.text[:300]) if 'GPU stall' not in m.text else None)
        pg.set_content(HTML)
        pg.evaluate('init()')
        pg.evaluate('([a, w, h, g]) => { tex8("atlas", a, w, h); tex8("grain", g, 256, 256); }', [base64.b64encode(atlas.tobytes()).decode(), 1024, 1024, base64.b64encode(grain.tobytes()).decode()])
        pg.evaluate('(u) => texImg("back", u)', back_url)
        for sc in scenes:
            try:
                url = pg.evaluate('(s) => renderScene(s)', sc)
            except Exception as e:
                print('SHADER ERROR in scene', sc['name'], ':', str(e)[:1800])
                continue
            im = Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGB')
            arr = draw_texts(np.array(im), [t for t in sc.get('texts') or [] if not t.get('top')])
            if any(L.get('top') and L['rect'][2] > 1 for L in sc['layers']):      # 0.24.0: the msg layer over the words, its own words over it
                buf = io.BytesIO(); Image.fromarray(arr).save(buf, 'PNG')
                pg.evaluate('(u) => texImg("mid", u)', 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode())
                url = pg.evaluate('(s) => renderScene(s, true)', sc)
                arr = np.array(Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGB'))
                arr = draw_texts(arr, [t for t in sc['texts'] if t.get('top')])
            im = Image.fromarray(arr)
            arr_v = arr.copy()
            arr_v[~mask] = (0, 0, 0)
            full = Image.fromarray(arr_v)
            if full_dir:
                im.save(os.path.join(full_dir, sc['name'] + '.png'))        # without the hood / bezel cut: for the side-by-side with the prototype
            results[sc['name']] = arr_v
            if sc.get('startup'):
                continue                                                      # drawn together on preview/startup.png
            if sc.get('pv', 1) or args:
                save_png(small(outlines(full, False)), os.path.join(outdir, sc['name'] + '.png'))
                print('wrote %s/%s.png' % (os.path.relpath(outdir, ROOT), sc['name']))
            if (sc.get('zones') or args) and not os.environ.get('NSK_NO_ZONES'):
                save_png(small(outlines(full, True)), os.path.join(outdir, sc['name'] + '_zones.png'))
        br.close()
    ups = [n for n in results if n.startswith('startup_')]
    if ups and not args:
        sh = Image.new('RGB', (OUT_W, 2 * (OUT_W // 2) * H // W), (7, 8, 10))
        for i, n in enumerate(ups[:4]):
            t = Image.fromarray(results[n]).resize((OUT_W // 2, (OUT_W // 2) * H // W), Image.LANCZOS)
            sh.paste(t, ((i % 2) * (OUT_W // 2), (i // 2) * t.size[1]))
        save_png(sh, os.path.join(outdir, 'startup.png'))
        print('wrote %s/startup.png' % os.path.relpath(outdir, ROOT))
    if sheets:
        names = list(results.keys())
        for si in range(0, len(names), 4):
            chunk = names[si:si + 4]
            sh = Image.new('RGB', (1920, 360 * ((len(chunk) + 1) // 2)), (0, 0, 0))
            for i, n in enumerate(chunk):
                t = Image.fromarray(results[n]).resize((960, 360), Image.LANCZOS)
                d = ImageDraw.Draw(t)
                d.text((10, 8), n, font=font(18, True), fill=(255, 255, 255))
                sh.paste(t, ((i % 2) * 960, (i // 2) * 360))
            sh.save(os.path.join(outdir, 'sheet_%d.png' % (si // 4 + 1)), optimize=True)
            print('wrote preview/sheet_%d.png' % (si // 4 + 1))


if __name__ == '__main__':
    main()
