#!/usr/bin/env python3
"""
zone_check.py - renders every preview scene layer by layer with the REAL fragment shaders (headless Chrome, WebGL1, SwiftShader)
onto a transparent canvas and measures, per layer, where it has alpha:

  - in BMW's bottom strip and belt lamp (shared/visible.js NEVER_PAINT): zero for EVERY layer (a faint brush of glow at most);
  - in every zone (also the top cowl and the right-edge lamps, NO_READING): zero for the reading layers;
  - where BMW's cluster lights its lamps (visible.js lampAt: AUTO H, PARK, the lane departure's, the brake's; 0.23.1): zero for EVERY
    layer. The panel is drawn over them (until 0.23.0 this file said under them, which the car showed to be wrong);
  - in the scenes with a message of BMW's on the look (msg_*, 0.24.0): BMW's own box and its mark (visible.js MESSAGES) covered whole by the layers
    together, so nothing of it shows cut off; the msg layer in BMW's strip only over the box's lower half, between the clock and the drive mode;
  - outside what the driver can see (hood curve and slanted corners): the reading layers (READING_LAYERS below) must have none.

  python3 -I tools/zone_check.py [--json out.json]     exit 1 on a violation
Needs: playwright + Chrome (the same as tools/render.py). Run tools/make_preview.js first.
"""
import base64, importlib.util, json, os, sys
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('nsk_render', os.path.join(ROOT, 'tools', 'render.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)
# the layers that carry readings: none of their pixels may sit in any zone or under the hood
READING_LAYERS = ('read', 'gear', 'temps', 'faces', 'info', 'msg')      # (0.25.0: faces, POKER's cards (temps' until then) and WHITE's dials)
STRIP_X = (702, 1226)      # where the msg layer may cover BMW's strip (nsk_model.js MSG.strip); the box's own edges: read off photos, 3 px either way

JS = """
function renderAlpha(scene, zones, vis, lamp, msg, strip) {
  gl.viewport(0, 0, 1920, 720); gl.disable(gl.BLEND);
  const out = {};
  const seen = scene.message ? new Float32Array(1920 * 720).fill(1) : null;      // how much of BMW's cluster shows through all of them
  const buf = new Uint8Array(1920 * 720 * 4);
  for (const L of scene.layers) {
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const p = prog(L.fs); gl.useProgram(p);
    let unit = 0;
    for (const s of L.samplers) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex[s === 'u_font' ? 'atlas' : 'grain']); gl.uniform1i(gl.getUniformLocation(p, s), unit); unit++; }
    for (const k in L.uniforms) setU(p, k, L.uniforms[k]);
    setU(p, 'u_a', 1.0);
    drawRect(p, L.rect);
    gl.readPixels(0, 0, 1920, 720, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const r = { zones: {}, hidden: 0, ink: 0, clip: 0, lamps: 0, strip: 0 };
    // a layer draws only inside its rectangle: visible paint on the rectangle's own border (not a panel edge) means it is cut off
    const rc = L.rect, X0 = rc[0], Y0 = rc[1], X1 = rc[0] + rc[2], Y1 = rc[1] + rc[3];
    const at = (x, y) => buf[((719 - y) * 1920 + x) * 4 + 3];
    for (let x = X0; x < X1; x++) {
      if (Y0 > 0 && at(x, Y0) >= 24) r.clip++;
      if (Y1 < 652 && at(x, Y1 - 1) >= 24) r.clip++;
    }
    for (let y = Y0; y < Y1; y++) {
      if (X0 > 0 && at(X0, y) >= 24) r.clip++;
      if (X1 < 1920 && at(X1 - 1, y) >= 24) r.clip++;
    }
    for (const k in zones) r.zones[k] = { n: 0, max: 0, solid: 0 };
    for (let y = 0; y < 720; y++) {
      const row = (719 - y) * 1920 * 4;
      for (let x = 0; x < 1920; x++) {
        const a = buf[row + x * 4 + 3];
        if (a === 0) continue;
        if (seen) seen[y * 1920 + x] *= 1 - a / 255;
        if (a >= 128) { r.ink++; if (!vis[y * 1920 + x]) r.hidden++; }
        if (a < 6) continue;
        if (lamp[y * 1920 + x]) r.lamps++;
        if (seen && L.name === 'msg' && y >= 652) { if (x < strip[0] || x >= strip[1]) r.strip++; continue; }
        for (const k in zones) { const z = zones[k]; if (x >= z[0] && x < z[2] && y >= z[1] && y < z[3]) { r.zones[k].n++; if (a > r.zones[k].max) r.zones[k].max = a; if (a >= 48) r.zones[k].solid++; } }
      }
    }
    out[L.name] = r;
  }
  if (seen) {
    let n = 0;
    [msg.box, msg.mark].forEach((b) => { for (let y = b[1] + 3; y < Math.min(720, b[3] + 3) - 3; y++) for (let x = b[0] + 3; x < b[2] - 3; x++) if (seen[y * 1920 + x] > 0.02) n++; });
    out.msg.open = n;
  }
  return out;
}
"""


DUMP_JS = """
function dumpLayer(scene, name) {
  gl.viewport(0, 0, 1920, 720); gl.disable(gl.BLEND);
  const L = scene.layers.find((l) => l.name === name);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  const p = prog(L.fs); gl.useProgram(p);
  let unit = 0;
  for (const s of L.samplers) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex[s === 'u_font' ? 'atlas' : 'grain']); gl.uniform1i(gl.getUniformLocation(p, s), unit); unit++; }
  for (const k in L.uniforms) setU(p, k, L.uniforms[k]);
  setU(p, 'u_a', 1.0);
  drawRect(p, L.rect);
  const buf = new Uint8Array(1920 * 720 * 4);
  gl.readPixels(0, 0, 1920, 720, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let s = ''; const out = new Uint8Array(1920 * 720);
  for (let y = 0; y < 720; y++) for (let x = 0; x < 1920; x++) out[y * 1920 + x] = buf[((719 - y) * 1920 + x) * 4 + 3];
  let bin = ''; for (let i = 0; i < out.length; i += 8192) bin += String.fromCharCode.apply(null, out.subarray(i, i + 8192));
  return btoa(bin);
}
"""


def dump(scene, layer, out):
    from PIL import Image
    scenes = json.load(open(os.path.join(ROOT, 'tools', 'generated', 'scenes.json')))
    sc = [s for s in scenes if s['name'] == scene][0]
    atlas = np.load(os.path.join(ROOT, 'tools', 'generated', 'atlas_r8.npy'))
    grain = np.load(os.path.join(ROOT, 'tools', 'generated', 'grain_r8.npy'))
    html = R.HTML.replace('alpha: false', 'alpha: true').replace('</script></body></html>', DUMP_JS + '</script></body></html>')
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=R.CHROME, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-background-networking', '--disable-sync', '--no-first-run', '--disable-component-update', '--disable-default-apps'])
        pg = br.new_page(viewport={'width': 1920, 'height': 720})
        pg.set_content(html)
        pg.evaluate('init()')
        pg.evaluate('([a, w, h, g]) => { tex8("atlas", a, w, h); tex8("grain", g, 256, 256); }', [base64.b64encode(atlas.tobytes()).decode(), 1024, 1024, base64.b64encode(grain.tobytes()).decode()])
        b = pg.evaluate('([s, n]) => dumpLayer(s, n)', [sc, layer])
        br.close()
    a = np.frombuffer(base64.b64decode(b), dtype=np.uint8).reshape(720, 1920)
    rgb = np.stack([a, a, a], axis=-1).copy()
    for k, r in R.ZONES.items():
        if k == 'bottomFull':
            continue
        x0, y0, x1, y1 = r
        rgb[y0:y0 + 2, x0:x1] = (255, 0, 0); rgb[y1 - 2:y1, x0:x1] = (255, 0, 0); rgb[y0:y1, x0:x0 + 2] = (255, 0, 0); rgb[y0:y1, x1 - 2:x1] = (255, 0, 0)
    Image.fromarray(rgb).save(out)
    print('wrote', out)


def main():
    if '--dump' in sys.argv:
        i = sys.argv.index('--dump')
        return dump(sys.argv[i + 1], sys.argv[i + 2], sys.argv[i + 3])
    out_json = sys.argv[sys.argv.index('--json') + 1] if '--json' in sys.argv else None
    fname = sys.argv[sys.argv.index('--file') + 1] if '--file' in sys.argv else 'scenes.json'
    scenes = json.load(open(os.path.join(ROOT, 'tools', 'generated', fname)))
    if '--scenes' in sys.argv:
        want = sys.argv[sys.argv.index('--scenes') + 1].split(',')
        scenes = [s for s in scenes if s['name'] in want]
    atlas = np.load(os.path.join(ROOT, 'tools', 'generated', 'atlas_r8.npy'))
    grain = np.load(os.path.join(ROOT, 'tools', 'generated', 'grain_r8.npy'))
    mask = R.visible_mask().astype(np.uint8)
    # BMW's lamps (visible.js LAMPS), 5 px in from the edge: the layers' masks fade out over the first four
    lp, ys, xs = R.LAMPS, np.arange(720)[:, None], np.abs(np.arange(1920)[None, :] - 960)
    lamp = ((ys >= lp['y0'] + 5) & (ys <= lp['y1'] - 5) & (xs >= lp['x0'] + 5) & (xs >= lp['half'] - lp['bend'] * (ys - lp['mid']) ** 2 + 5)).astype(np.uint8)
    seen_msg = 0
    zones = {k: v for k, v in R.ZONES.items() if k != 'bottomFull'}
    zones['bottomFull'] = R.ZONES['bottomFull']
    html = R.HTML.replace('alpha: false', 'alpha: true').replace('</script></body></html>', JS + '</script></body></html>')
    report = {}
    bad = []
    faint = []
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=R.CHROME, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-background-networking', '--disable-sync', '--no-first-run', '--disable-component-update', '--disable-default-apps'])
        pg = br.new_page(viewport={'width': 1920, 'height': 720})
        pg.on('console', lambda m: print('console:', m.text[:300]))
        pg.set_content(html)
        pg.evaluate('init()')
        pg.evaluate('([a, w, h, g]) => { tex8("atlas", a, w, h); tex8("grain", g, 256, 256); }', [base64.b64encode(atlas.tobytes()).decode(), 1024, 1024, base64.b64encode(grain.tobytes()).decode()])
        pg.evaluate('(m) => { const b = atob(m); const a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); window.VIS = a; }', base64.b64encode(mask.tobytes()).decode())
        pg.evaluate('(m) => { const b = atob(m); const a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); window.LAMP = a; }', base64.b64encode(lamp.tobytes()).decode())
        for sc in scenes:
            try:
                res = pg.evaluate('([s, z, m, x]) => renderAlpha(s, z, window.VIS, window.LAMP, m, x)', [sc, zones, R.MESSAGES, STRIP_X])
            except Exception as e:
                print('SHADER ERROR in scene', sc['name'], str(e)[:600])
                bad.append((sc['name'], 'shader error'))
                continue
            report[sc['name']] = res
            seen_msg += 1 if sc.get('message') else 0
            for layer, r in res.items():
                for zk, z in r['zones'].items():
                    # rules (0.3.0): in a NEVER_PAINT zone (BMW's bottom strip, the belt lamp) no solid pixel (alpha >= 48/255) of ANY
                    # layer, only a faint brush of soft glow (<= 40/255); in every zone the reading layers have no pixel at all (alpha >= 6).
                    # BMW's lamps and its messages have rules of their own (0.23.1, below): there no layer has any.
                    reading = layer in READING_LAYERS and z['n'] > 0
                    if zk not in R.NEVER_PAINT and not reading:
                        continue
                    if reading or z['solid'] > 0 or z['max'] > 40:
                        bad.append((sc['name'], '%s has %d px (%d solid, max alpha %d) in zone %s' % (layer, z['n'], z['solid'], z['max'], zk)))
                    elif z['n'] > 0:
                        faint.append((sc['name'], '%s: %d faint glow px (max alpha %d) in zone %s' % (layer, z['n'], z['max'], zk)))
                if r['lamps'] > 0:
                    bad.append((sc['name'], '%s covers %d px where BMW has its lamps' % (layer, r['lamps'])))
                if r['strip'] > 0:
                    bad.append((sc['name'], '%s covers %d px of BMW\'s strip beside the message\'s box' % (layer, r['strip'])))
                if r.get('open', 0) > 0:
                    bad.append((sc['name'], '%d px of BMW\'s own message show under the look' % r['open']))
                if r['clip'] > 0:
                    bad.append((sc['name'], '%s is cut off by its own rectangle (%d border px with paint)' % (layer, r['clip'])))
                if layer in READING_LAYERS and r['hidden'] > 0:
                    bad.append((sc['name'], '%s has %d solid px outside the visible area (hood / corners)' % (layer, r['hidden'])))
        br.close()
    if out_json:
        json.dump(report, open(out_json, 'w'), indent=1)
    for sc, why in faint:
        print('note (soft glow only)', sc, why)
    for sc, why in bad:
        print('VIOLATION', sc, why)
    print('zone check: %d scenes (%d with a message of BMW\'s), %d violations, %d soft-glow notes' % (len(report), seen_msg, len(bad), len(faint)))
    sys.exit(1 if bad else 0)


main()
