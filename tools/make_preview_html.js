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
    ['M and ID8 SPORT', 'M shows for the car\'s Sport and Sport+ (SPORT until the owner took it out, Dec 7 2026) and by default; ID8 SPORT for Comfort, every Individual, Eco Pro and Adaptive (the owner\'s pick, Dec 5 2026, when COMFORT was taken out; M on a service without text layers). Every look says the car\'s own drive mode (and S / M when the gearbox is in its sport or manual programme).', [
        ['individual_id8m', 'The car in Individual: ID8 SPORT, labelled INDIVIDUAL'],
        ['sport_plus_m', 'The car in Sport+ with the gearbox in S: M, labelled SPORT PLUS \u00b7 S'],
        ['m_drive', 'M: two mirrored boomerang rev counters, the gear over the speed, the side screens', 1],
        ['m_park', 'M parked in P with cold oil: the limit comes down and the chip says why'],
    ]],
    ['Three more looks (0.9.0)', 'Chosen by hand (the Mode button, or the setting). Drawn in Neskuchno\'s own way after BMW\'s own clusters and the owner\'s example pictures: the curved-display ID8, ID8 Sport (a tiled arrow with the car seen from above and a slanted rev bar), and White Ring (a big white-band rev counter in a row of dials). Each has one small layer of its own (no texture read, no loop); the numerals, the gear, the speed and every word are text layers, so on a service without text layers these looks fall back to M.', [
        ['id8_drive', 'ID8: two glass chevrons, the speed lit along the left edge, the rpm along the right, the gear beside the speed, the widget card in the right chevron', 1],
        ['id8_cold', 'ID8 with cold oil: amber dashes from the predicted limit'],
        ['id8m_drive', 'ID8 SPORT (redrawn Dec 6 2026 after the owner\'s picture): the blue plate with the car and its tyres, a red stripe, D6 over the speed on the black band, the leaning rev bar to 8, the widget (the trip) right of it, the coolant and fuel gauges', 1],
        ['id8m_shift', 'ID8 SPORT near the shift point (6200 rpm, gear 3); past it the rev bar flashes white'],
        ['ring_drive', 'WHITE RING: the big white-band rev counter with the gear and the speed in it, a speedometer dial left, fuel and the range far left, the widget in the right dial (boost its first page), the temperatures far right', 1],
        ['ring_night', 'WHITE RING at night, now playing'],
    ]],
    ['CURVE (0.10.0)', 'After the owner\'s picture of BMW\'s curved-display cluster, chosen by hand: two glass chevrons with silver edges, the speed 0-220 on the left one (its band lit to the speed, the glass lit below a cut), the rpm 0-8 on the right one with the drive mode in a blue box at its foot, the speed big right of the left chevron, the gear left of the right one, now playing in the middle. Its own layer (curve: no texture read, no loop), the 64th of 64. Where it differs from the picture: the drive mode\'s name lies flat, the rpm where the picture has ePower, no song progress (the car sends none), a generic cover tile.', [
        ['curve_drive', 'CURVE as the owner\'s picture: 98 km/h, D, ADAPTIVE, now playing', 1],
        ['curve_sport', 'CURVE in Sport+ with the gearbox in S: S4, 164 km/h, 6400 rpm near the red end'],
        ['curve_night', 'CURVE at night, nothing playing'],
        ['page_curve_trip', 'CURVE\'s widget, one BC press: the trip'],
        ['page_curve_range', 'CURVE\'s widget: the range'],
        ['page_curve_tyres', 'CURVE\'s widget: the tyres round the car'],
    ]],
    ['LENS (0.11.0)', 'After the owner\'s picture of a lens-shaped BMW cluster, chosen by hand: the two dials one glass outline measured from the picture, the speed 0-260 round the left lobe, the rpm 0-7 round the right one, the glass lit from the 0 to the value with a flare and a beam; a night road and a car from behind between them; the speed and the gear big in the lobes; the range, the coolant, the tyres and the assistants in the row under them. No layer of its own: it draws in M\'s shift layer (the dials, the horizon, the row) and ID8 SPORT\'s isport layer (the road, the car). Not drawn: the picture\'s clock, outside temperature, BMW logo and photo of an X5.', [
        ['lens_drive', 'LENS as the owner\'s picture: 82 km/h, D, COMFORT, 1800 rpm', 1],
        ['lens_sport', 'LENS in Sport+ with the gearbox in S: S4, 171 km/h, 6600 rpm in the red end'],
        ['lens_night', 'LENS at night, low on fuel'],
        ['page_lens_media', 'LENS\'s widget, one BC press: now playing'],
        ['page_lens_trip', 'LENS\'s widget: the trip'],
    ]],
    ['AMBER (0.12.0)', 'After the owner\'s second picture of the lens-shaped cluster, warm, chosen by hand: its own outline and scales measured from the picture (the speed 0, 30, 60 ... 180, 220, 260, the rpm 0-7 up to the top), a dark bezel outside the glass on the sides, polished at its outer edge in the upper part, finer ticks (each 5 km/h, each 250 rpm); the glass lit amber only near the value, a thin beam inwards, a warm glow over the hills, 0 · 1/2 · 1 under the fuel bar. LENS\'s layers (shift, isport) and its row, widget and boxes; no layer of its own.', [
        ['amber_drive', 'AMBER as the owner\'s picture: 82 km/h, D, COMFORT, 1700 rpm', 1],
        ['amber_sport', 'AMBER in Sport+ with the gearbox in S: S4, 176 km/h, 6500 rpm in the red end'],
        ['amber_night', 'AMBER at night, low on fuel'],
        ['page_amber_media', 'AMBER\'s widget, one BC press: now playing'],
    ]],
    ['HORIZON (0.15.0)', 'Neskuchno\'s own design, chosen by the owner from three new concepts: the rpm as dawn on a horizon, the light spreading from the middle both ways (the red ends from the predicted limit), the speed big over it as the sun, the gear beside it, the route card on the left and the widget on the right (as BMW\'s G05), the coolant, the oil, the power and the torque under the horizon. The rings layer draws its light, ticks and bars, the bg layer its sky; no new layer.', [
        ['hz_drive', 'HORIZON as its concept: 87 km/h, D6, COMFORT, 2100 rpm, now playing', 1],
        ['hz_sport', 'HORIZON in Sport+ with the gearbox in S: S4, 168 km/h, 6700 rpm, the light past the limit red'],
        ['hz_night', 'HORIZON at night, slow'],
        ['page_hz_trip', 'HORIZON\'s widget, one BC press: the trip'],
        ['page_hz_tyres', 'HORIZON\'s widget: the tyres round the four wheels'],
    ]],
    ['POKER (0.16.0)', 'Neskuchno\'s own design after the owner\'s word "make the poker theme a look of its own, but let\'s improve it": a card table (a padded rail, a wooden edge, the felt under a lamp, a gold line); the rpm a ring of chips round the pot, one every 250 rpm, ivory with blue spots up to the rpm and red from the predicted limit, the empty places printed on the felt; the speed in the pot, KM/H and RPM x 1000 under it; the drive mode between a spade and a heart; the sign and the cruise control as chips; the gear a playing card (its rank, the gearbox\'s letter and its suit: D spade, S heart, M diamond, P / R / N club); the route card dealt face up from a deck on the left; the tyres a hand of four cards; the coolant, the oil and the fuel stacks of chips; now playing or the trip top right.', [
        ['pk_drive', 'POKER as its concept: 87 km/h, D6, COMFORT, 3400 rpm, now playing, the sign and the cruise control', 1],
        ['pk_sport', 'POKER in Sport+ with the gearbox in S: S4 (a heart), 168 km/h, 6800 rpm past the predicted limit'],
        ['pk_night', 'POKER at night, in M3 (a diamond), low on fuel'],
        ['pk_park', 'POKER in P (a club), cold'],
        ['page_pk_trip', 'POKER\'s widget, one BC press: the trip'],
    ]],
    ['Cruise control and speed limit (0.9.0)', 'The set speed of the cruise control (green when it holds it, grey in standby; the speed limiter white), the speed limit sign the car shows and the lane keeping (a steering wheel between two lane lines, green or grey, solid or dashed, as the car\'s own), on every look, from the car\'s display data (read only; whether this car sends them is not verified). While the car warns (a yellow or red wheel, a critical cruise control) Neskuchno draws nothing of its own: the warning is BMW\'s. While BMW shows its assisted driving view the layers turn see-through (setting assistView), as they do for BMW\'s pop-ups.', [
        ['assist_m', 'M: lane keeping (green), the sign and the set speed under the speed'],
        ['assist_id8', 'ID8: the speed limiter (white, a stop bar at the needle)'],
        ['assist_standby', 'ID8: cruise control in standby (grey), lane keeping grey with a dashed line'],
        ['assist_id8m', 'ID8 SPORT: at the bottom left, beside the drive mode\'s box'],
        ['assist_ring', 'WHITE RING'],
        ['assist_curve', 'CURVE: under the speed'],
        ['assist_lens', 'LENS: in the box under the road'],
        ['assist_amber', 'AMBER: in the box under the road, as LENS'],
        ['assist_hz', 'HORIZON: left of the speed, the sign over the set speed'],
        ['assist_pk', 'POKER: the sign and the set speed as chips either side of KM/H, the lane keeping over the speed'],
    ]],
    ['The route card (0.9.10; 0.17.0: static in every look)', 'During a route (CarPlay\'s or BMW\'s own) each look shows the next turn, read by one question to the car\'s guidance list (queryContent, a read that changes nothing): what to do, an arrow, the distance as the car writes it with a bar that empties over the last kilometre, the street. Since 0.17.0 (the owner: "in every look the navigation\'s arrows static, not in the widgets") the card stays in its own place in every look while BC turns the widget through its pages; the route over, the card goes. One small layer of its own (route: no texture read, no loop).', [
        ['route_m', 'M: turn right in 350 m, under the speed, on the road between its lines (the right wing keeps its averages)'],
        ['route_m_trip', 'M: the same card while BC has the right wing on the trip'],
        ['route_id8', 'ID8: the roundabout, third exit, under the speed (the way round lit, the rest of the ring dim; the card on the right keeps the range)'],
        ['route_id8m', 'ID8 SPORT: a motorway exit on the right, in the plate\'s top band over the gear (the road not taken dim; the widget keeps the trip)'],
        ['route_ring', 'WHITE RING: the destination in 150 m, under the speedometer (the right dial keeps boost)'],
        ['route_ring_trip', 'WHITE RING: the same card while BC has the right dial on the trip'],
        ['route_curve', 'CURVE: turn left in 200 m, under the widget in the middle'],
        ['route_lens', 'LENS: turn left in 200 m, over the road'],
        ['route_amber', 'AMBER: turn right in 350 m, over the road'],
        ['route_hz', 'HORIZON: turn right in 300 m, on the left (the widget on the right keeps its page)'],
        ['route_pk', 'POKER: turn right in 300 m, the top card of the deck dealt face up with the arrow on it'],
    ]],
    ['READY and OFF in the tachometer (0.9.11)', 'As BMW\'s own cluster (the G05 owner\'s manual): READY in the rev counter while Auto Start/Stop has the engine stopped and the car is drive-ready (vehicle state 10, a valid rpm under 300 for 0.8 s), OFF with the ignition on and the engine off (state 7). The word takes the rev counter\'s unit text; ID8, which has none, shows it under its gear. A missing or stale rpm or an unknown state shows no word. Neither state has been seen with the engine stopped on this car.', [
        ['ready_m', 'M at a light: READY at the right rev counter\'s foot'],
        ['ready_id8', 'ID8: READY under the gear, beside the speed'],
        ['ready_id8m', 'ID8 SPORT: READY over the rev bar'],
        ['ready_ring', 'WHITE RING: READY in the rev counter\'s plate'],
        ['ready_curve', 'CURVE: READY in place of the rev counter\'s unit'],
        ['ready_lens', 'LENS: READY over the rpm\'s 0'],
        ['ready_amber', 'AMBER: READY over the rpm\'s 0'],
        ['ready_hz', 'HORIZON: READY under the horizon\'s middle, the light out'],
        ['ready_pk', 'POKER: READY under KM/H, every chip of the ring empty'],
        ['off_m', 'M with the ignition on, the engine off: OFF'],
    ]],
    ['The app page: the look picker (0.9.13)', 'Not the cluster: the app\'s own page on the head unit, as the software path draws it (1600 x 520; the faint line is the part the car shows in the kit\'s full layout). A picture of each look; a tap (or the iDrive controller) chooses it; the status card bottom right. AUTO\'s place shows the look the car\'s drive mode picks lit and the other dimmed.', [
        ['page_picker', 'Showing, AUTO chosen and the car in Sport: M on the cluster'],
        ['page_picker_off', 'Off, WHITE RING chosen by hand; AUTO would show ID8 SPORT'],
    ]],
    ['The widget on the right (0.9.12)', 'As BMW\'s own G05 cluster puts its on-board computer: the widget sits right of the middle in every look (the owner, Dec 8 2026). ID8: one card in the right chevron, the gear moved beside the speed; ID8 SPORT: right of the rev bar, the car and its tyres on the plate always; WHITE RING: the right dial, boost its first page, fuel and the range always in the far left dial; M: its right wing, as before. The BC button on the left stalk turns the widget to its next page; dots show which (WHITE RING\'s always). No new layer.', [
        ['page_id8_trip', 'ID8: the trip, its time, the average speed and consumption'],
        ['page_id8_tyres', 'ID8: the tyres round the car'],
        ['page_id8_media', 'ID8: now playing'],
        ['page_id8m_range', 'ID8 SPORT: the range, the fuel, the consumption'],
        ['page_id8m_media', 'ID8 SPORT: now playing'],
        ['page_id8m_tyres', 'ID8 SPORT: the tyres round the car (0.14.0: a page of the widget in the plate)'],
        ['page_ring_trip', 'WHITE RING: the trip in the right dial'],
        ['page_ring_tyres', 'WHITE RING: the tyres round a small car'],
        ['page_ring_media', 'WHITE RING: now playing'],
        ['page_m_trip', 'M: the trip in the right wing'],
        ['page_m_media', 'M: now playing'],
    ]],
    ['Intelligence', 'The predicted redline comes from the oil temperature (advisory only: BMW\'s own rev limiter is untouched). The shift cue is a chevron that appears near that limit in a forward gear.', [
        ['redline_cold_oil', 'Cold oil (55 C): the amber strip shows the lowered, predicted limit; the chip says LIMIT and why'],
        ['hot_oil_redline', 'Hot oil (138 C), M: the limit comes down again'],
        ['shift_m', 'Shift cue, M: the rev counters flash at the limit'],
    ]],
    ['Warm-up (0.8.0)', 'A line under the LIMIT chip: how long until the oil, and the gearbox oil when the car sends it, is warm, from the rate it warms at; READY when it is (where the cold-oil limit ends: 83 C at a 6500 ceiling, a tick on the oil bar). In P after a hard drive, a turbo cool-down countdown: an estimate from the load, advice only.', [
        ['warmup_ring', 'WHITE RING, 3 minutes after a cold start: the line in the speedometer\'s foot'],
        ['warmup_m', 'M, 3 minutes after a cold start: the line in the left screen, the warm tick on the oil bar'],
        ['cooldown_park', 'In P after a hard drive: the turbo cool-down counts down'],
    ]],
    ['Missing data and night', 'A signal that is missing or stale is never shown as a number: dashes, an empty dim track and a NO DATA label. Night follows the car\'s day / night signal and dims everything.', [
        ['stale_signals', 'Every signal missing or stale'],
        ['night_m', 'M at night'],
        ['park_idle', 'Parked in P, engine idling'],
    ]],
    ['Start-up animation', 'Four frames of the 2.6 s start-up (a light sweep, the dials draw in, the needle sweeps once), at 16, 34, 52 and 68 %. The needle sweep happens only when the car is verified parked (speed 0, P); otherwise it is a plain fade.', [
        ['startup', 'Start-up, four frames'],
    ]],
    ['A mode change in the middle', 'ID8 SPORT to M (the car from Comfort to Sport), caught part-way: in 1.1 s one look\'s layers give way as the other\'s come up; every frame is checked against the factory zones.', [
        ['morph_id8m_m', 'ID8 SPORT to M, mid-morph'],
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
