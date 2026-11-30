#!/usr/bin/env python3
"""
render.py - draws tools/generated/scenes.json (written by tools/make_preview.js) with the real fragment shaders in headless
Chrome (WebGL1, SwiftShader), layer by layer with straight-alpha blending, on a BMW-like backdrop; then makes
  preview/<scene>.png        what the driver sees (the hood / bezel cut applied)
  preview/<scene>_zones.png  the same with the factory zones outlined
  preview/sheet_*.png        contact sheets

  python3 -I tools/render.py [scene ...] [--sheets]
"""
import base64, io, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 1920, 720
ZONES = json.loads(os.popen("cd %s && node -e \"const v=require('./shared/visible.js');console.log(JSON.stringify({z:v.ZONES,h:v.HOOD}))\"" % ROOT).read())
HOOD = ZONES['h']
ZONES = ZONES['z']


def hood_y(x):
    if x <= HOOD[0][0]:
        return HOOD[0][1]
    for i in range(1, len(HOOD)):
        if x <= HOOD[i][0]:
            a, b = HOOD[i - 1], HOOD[i]
            return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    return HOOD[-1][1]


def visible_mask():
    m = np.zeros((H, W), dtype=bool)
    for x in range(W):
        y0 = max(hood_y(x), 217 - 0.55 * min(x, W - x), 0)
        m[int(math.ceil(y0)):, x] = True
    return m


def font(sz, bold=False):
    for p in ('/usr/share/fonts/opentype/inter/Inter-%s.otf' % ('SemiBold' if bold else 'Regular'),):
        if os.path.exists(p):
            return ImageFont.truetype(p, sz)
    return ImageFont.load_default()


def backdrop():
    """A stand-in for BMW's own cluster as it shows through where we leave alpha 0: a dark face, ghost factory dials, the
    gear bracket with a gear letter, the eDrive box, the top telltales and the bottom telltale strip."""
    y = np.linspace(0, 1, H)[:, None]
    base = np.zeros((H, W, 3), dtype=np.float32)
    base[:] = (np.array([0.075, 0.085, 0.11]) * (1 - y) + np.array([0.03, 0.035, 0.05]) * y)[:, None, :].reshape(H, 1, 3)
    img = Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8))
    d = ImageDraw.Draw(img, 'RGBA')
    # ghost factory dials (what an uncovered pixel would show: BMW's own tach / speedometer)
    for cx in (470, 1450):
        d.ellipse([cx - 285, 362 - 285, cx + 285, 362 + 285], outline=(150, 160, 175, 120), width=4)
        d.ellipse([cx - 240, 362 - 240, cx + 240, 362 + 240], outline=(150, 160, 175, 70), width=2)
        for k in range(0, 270, 9):
            a = math.radians(-135 + k)
            r0, r1 = 245, 270 if k % 27 == 0 else 258
            d.line([cx + r0 * math.sin(a), 362 - r0 * math.cos(a), cx + r1 * math.sin(a), 362 - r1 * math.cos(a)], fill=(190, 200, 215, 150), width=2)
    # the factory pieces that are always there
    x0, y0, x1, y1 = ZONES['gearBracket']
    d.rounded_rectangle([x0, y0, x1, y1], radius=14, outline=(180, 190, 205, 255), width=3, fill=(14, 16, 22, 255))
    d.text(((x0 + x1) / 2, (y0 + y1) / 2), 'D 6', font=font(84, True), fill=(235, 238, 245, 255), anchor='mm')
    x0, y0, x1, y1 = ZONES['eDrive']
    d.rounded_rectangle([x0, y0, x1, y1], radius=10, outline=(120, 200, 150, 255), width=2, fill=(10, 26, 20, 255))
    d.rectangle([x0 + 14, y0 + 26, x0 + 100, y0 + 34], fill=(90, 220, 140, 255))
    x0, y0, x1, y1 = ZONES['cowl']
    for i, c in enumerate([(70, 200, 110), (60, 150, 255), (255, 190, 40), (255, 80, 60)]):
        cx = 820 + i * 90
        d.ellipse([cx - 14, 40 - 14, cx + 14, 40 + 14], fill=c + (255,))
    # bottom telltale strip
    d.rectangle([0, 660, W, H], fill=(8, 9, 12, 255))
    for i in range(14):
        cx = 600 + i * 66
        d.ellipse([cx - 11, 690 - 11, cx + 11, 690 + 11], fill=[(255, 170, 30), (80, 200, 120), (90, 150, 255), (230, 70, 60)][i % 4] + (230,))
    d.rectangle([587, 663, 626, 700], outline=(255, 70, 60, 255), width=2)
    d.text((960, 690), '12:34   452 km   +14 C', font=font(26), fill=(200, 205, 215, 255), anchor='mm') if False else None
    return img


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
function renderScene(scene) {
  gl.viewport(0, 0, 1920, 720); gl.disable(gl.BLEND);
  let p = prog(BACK_FS); gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.back); gl.uniform1i(gl.getUniformLocation(p, 'u_back'), 0);
  drawRect(p, [0, 0, 1920, 720]);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  for (const L of scene.layers) {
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


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    sheets = '--sheets' in sys.argv
    scenes = json.load(open(os.path.join(ROOT, 'tools', 'generated', 'scenes.json')))
    if args:
        scenes = [s for s in scenes if s['name'] in args]
    atlas = np.load(os.path.join(ROOT, 'tools', 'generated', 'atlas_r8.npy'))
    grain = np.load(os.path.join(ROOT, 'tools', 'generated', 'grain_r8.npy'))
    back = backdrop()
    buf = io.BytesIO(); back.save(buf, 'PNG')
    back_url = 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()
    outdir = os.path.join(ROOT, 'preview')
    os.makedirs(outdir, exist_ok=True)
    mask = visible_mask()
    results = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-background-networking', '--disable-sync', '--no-first-run', '--disable-component-update', '--disable-default-apps'])
        pg = br.new_page(viewport={'width': 1920, 'height': 720})
        pg.on('console', lambda m: print('console:', m.text[:300]))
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
            arr = np.array(im)
            arr_v = arr.copy()
            arr_v[~mask] = (0, 0, 0)
            Image.fromarray(arr_v).save(os.path.join(outdir, sc['name'] + '.png'))
            z = Image.fromarray(arr_v)
            d = ImageDraw.Draw(z, 'RGBA')
            for k, r in ZONES.items():
                if k in ('bottomFull',):
                    continue
                d.rectangle(r, outline=(255, 60, 60, 230), width=2)
                d.text((r[0] + 4, r[1] + 3), k, font=font(15, True), fill=(255, 110, 110, 255))
            z.save(os.path.join(outdir, sc['name'] + '_zones.png'))
            results[sc['name']] = arr_v
            print('wrote preview/%s.png' % sc['name'])
        br.close()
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
            sh.save(os.path.join(outdir, 'sheet_%d.png' % (si // 4 + 1)))
            print('wrote preview/sheet_%d.png' % (si // 4 + 1))


if __name__ == '__main__':
    main()
