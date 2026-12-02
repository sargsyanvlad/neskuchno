'use strict';
/**
 * make_preview_html.js - writes preview/index.html, one page with every rendered scene (preview/<scene>.png and
 * <scene>_zones.png from tools/render.py). Open it in any browser; the "zones" switch outlines the factory zones.
 *   node tools/make_preview_html.js
 */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'preview');

const SECTIONS = [
    ['Against the APEX prototype', 'The web prototype (top of each picture) and this app (bottom) in the same state. The prototype also draws things that belong to BMW and that the app must not draw (map, turn arrows, limit sign, range, odometer, bottom bar, telltales); there the app leaves the panel dark. See STATUS.md for what still differs.', [
        ['compare_comfort', 'COMFORT'], ['compare_sport', 'SPORT'], ['compare_motorsport', 'MOTORSPORT'],
        ['compare_stealth', 'STEALTH'], ['compare_individual', 'INDIVIDUAL (orange accent, SPORT layout)'],
        ['compare_all', 'All six in one picture'],
    ]],
    ['The six modes', 'Each is the same engine and the same layers; only the numbers differ. COMFORT / SPORT / MOTORSPORT follow the car\'s drive mode (Eco Pro gives COMFORT since 0.5.0); M and STEALTH are chosen by hand (STEALTH also at night); INDIVIDUAL takes a layout and an accent colour from the settings.', [
        ['comfort_cruise', 'COMFORT in the M cars\' manner: speedometer left, rev counter right, 87 km/h in gear 6', 1],
        ['sport_drive', 'SPORT: MOTORSPORT\'s arch in blue, violet and red, 142 km/h', 1],
        ['motorsport_redline', 'MOTORSPORT: one wide arch, shift cue, 6350 rpm near the redline'],
        ['m_drive', 'M (0.5.0): two mirrored rev counters, the gear over the speed, temperatures on the left, the info block on the right', 1],
        ['m_park', 'M parked in P with cold oil: the limit comes down and the chip says why'],
        ['stealth_night', 'STEALTH at night: hairlines and amber numerals, nothing else', 1],
        ['individual_violet', 'INDIVIDUAL: SPORT layout with the violet accent'],
    ]],
    ['Intelligence', 'The predicted redline comes from the oil temperature (advisory only: BMW\'s own rev limiter is untouched). The shift cue is a chevron that appears near that limit in a forward gear.', [
        ['redline_cold_oil', 'Cold oil (55 C): the amber strip shows the lowered, predicted limit; the chip says LIMIT and why'],
        ['hot_oil_redline', 'Hot oil (138 C), SPORT: the limit comes down again'],
        ['shift_sport', 'Shift cue, SPORT'],
    ]],
    ['Missing data and night', 'A signal that is missing or stale is never shown as a number: dashes, an empty dim track and a NO DATA label. Night follows the car\'s day / night signal and dims everything.', [
        ['stale_signals', 'Every signal missing or stale'],
        ['night_comfort', 'COMFORT at night'],
        ['park_idle', 'Parked in P, engine idling'],
    ]],
    ['Start-up animation', 'Four frames of the 2.6 s start-up (a light sweep, the dials draw in, the needle sweeps once), at 16, 34, 52 and 68 %. The needle sweep happens only when the car is verified parked (speed 0, P); otherwise it is a plain fade.', [
        ['startup', 'Start-up, four frames'],
    ]],
    ['A mode change in the middle', 'COMFORT to SPORT, caught part-way: the ribbons travel from one shape to the other in 1.1 s, each knot a little later than its neighbour; nothing is cross-faded, and every frame is checked against the factory zones.', [
        ['morph_comfort_sport', 'COMFORT to SPORT, mid-morph'],
    ]],
    ['The glyph atlas', 'The one baked glyph texture (numerals, P R N D M S, and the label strips) drawn from Archivo and Jost (SIL OFL 1.1).', [
        ['atlas', 'atlas.png'],
    ]],
];

const have = (n) => fs.existsSync(path.join(dir, n + '.png'));
let h = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Neskuchno - preview</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{margin:0;background:#07090d;color:#cfd6e2;font:15px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
header{padding:28px 32px 8px}h1{margin:0 0 6px;font-weight:600;letter-spacing:.04em}
p.n{max-width:980px;color:#93a0b3;margin:6px 0}
section{padding:8px 32px 18px}h2{font-weight:600;margin:26px 0 4px;color:#e8edf6}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(620px,1fr));gap:18px;margin-top:12px}
figure{margin:0;background:#0d1118;border:1px solid #1a212c;border-radius:10px;overflow:hidden}
figure img{display:block;width:100%;height:auto;cursor:pointer}
figcaption{padding:8px 12px;color:#aeb9cb;font-size:13.5px}
label{margin-left:14px;color:#aeb9cb;cursor:pointer}
.warn{background:#2a1c0c;border:1px solid #5a3b12;color:#f1c98a;padding:10px 14px;border-radius:8px;max-width:980px;margin:12px 0}
</style></head><body><header><h1>Neskuchno - preview</h1>
<p class="n">Every picture is rendered from the app's real GLSL shaders (the same six layers, the same numbers the engine sends) in a software WebGL renderer, on a plain dark panel. BMW's own pieces (gear bracket, eDrive box, cowl, telltale strip) are not imitated: they are only marked with faint outlines, and the hood and bezel cut-out is applied. The comparison sheets are the exception: there the app is drawn without the hood cut, so it lines up with the prototype's picture.</p>
<div class="warn">These are not photos of a car. Nothing has been run on a car. The panel looks different on a real cluster (brightness, colour, blur): see docs/PARKED_TEST_PLAN.md.</div>
<label><input type="checkbox" id="z"> strongly outline the factory zones (cowl, gear bracket, eDrive, telltale strip, belt light) on the pictures that have that variant</label></header>`;
SECTIONS.forEach((s) => {
    const items = s[2].filter((x) => have(x[0]));
    if (!items.length) return;
    h += `<section><h2>${s[0]}</h2><p class="n">${s[1]}</p><div class="grid">` +
        items.map((x) => `<figure><img data-n="${x[0]}"${x[2] && have(x[0] + '_zones') ? ' data-z="1"' : ''} src="${x[0]}.png" alt="${x[1]}" loading="lazy"><figcaption>${x[1]}</figcaption></figure>`).join('') + '</div></section>';
});
h += `<script>
const z=document.getElementById('z');
function sync(){document.querySelectorAll('img[data-n]').forEach(i=>{i.src=i.dataset.n+(z.checked&&i.dataset.z?'_zones':'')+'.png'})}
z.addEventListener('change',sync);
document.querySelectorAll('img[data-n]').forEach(i=>i.addEventListener('click',()=>window.open(i.src)));
</script></body></html>`;
fs.writeFileSync(path.join(dir, 'index.html'), h);
console.log('wrote preview/index.html');
