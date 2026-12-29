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
        ['m_drive', 'M (its readings rearranged in 0.21.0 after the owner\'s photo): two mirrored boomerang rev counters, the gear over the speed; the fuel and the coolant in the corners, the oil and the boost on the left, the trip on the right (0.22.0: the first of its four pages)', 1],
        ['m_park', 'M parked in P with cold oil: the limit comes down and the chip says why'],
    ]],
    ['Two more looks (0.9.0)', 'Chosen by hand (the Mode button, or the setting). Drawn in Neskuchno\'s own way after BMW\'s own clusters and the owner\'s example pictures: the curved-display ID8 and ID8 Sport (a tiled arrow with the car seen from above and a slanted rev bar). WHITE RING, the third, was taken out in 0.19.3. Each has one small layer of its own (no texture read, no loop); the numerals, the gear, the speed and every word are text layers, so on a service without text layers these looks fall back to M.', [
        ['id8_drive', 'ID8: two glass chevrons, the speed lit along the left edge, the rpm along the right, the gear beside the speed, the widget card in the right chevron', 1],
        ['id8_cold', 'ID8 with cold oil: amber dashes from the predicted limit'],
        ['id8m_drive', 'ID8 SPORT (redrawn Dec 6 2026 after the owner\'s picture, 0.20.0 with its details): the blue plate of engraved glass with the car from above, its tyres on leaders and rings of dots round it, a red stripe breaking up into lines, D6 on the black band over the speed, the leaning rev bar to 8 with its hatching and hot edges, the power and the torque, the coolant and fuel gauges', 1],
        ['id8m_shift', 'ID8 SPORT near the shift point (6200 rpm, gear 3); past it the rev bar flashes white'],
        ['id8m_night', 'ID8 SPORT at night, the pressures in kPa, one tyre without a value'],
    ]],
    ['CURVE (0.10.0)', 'After the owner\'s picture of BMW\'s curved-display cluster, chosen by hand: two glass chevrons with silver edges, the speed 0-220 on the left one (its band lit to the speed, the glass lit below a cut), the rpm 0-8 on the right one with the drive mode in a blue box at its foot, the speed big right of the left chevron, the gear left of the right one, now playing in the middle. Its own layer (curve: no texture read, no loop), the 64th of 64. Where it differs from the picture: the drive mode\'s name lies flat, the rpm where the picture has ePower, no song progress (the car sends none), a generic cover tile.', [
        ['curve_drive', 'CURVE as the owner\'s picture: 98 km/h, D, ADAPTIVE, now playing', 1],
        ['curve_sport', 'CURVE in Sport+ with the gearbox in S: S4, 164 km/h, 6400 rpm near the red end'],
        ['curve_night', 'CURVE at night, nothing playing'],
        ['page_curve_cons', 'CURVE\'s widget, one BC press: the current consumption (0.23.0)'],
        ['page_curve_media_long', 'CURVE\'s widget: a long title in two lines (0.23.0)'],
        ['page_curve_trip', 'CURVE\'s widget: the trip'],
        ['page_curve_tyres', 'CURVE\'s widget: the tyres round the car'],
    ]],
    ['AMBER (0.12.0)', 'After the owner\'s pictures of a lens-shaped BMW cluster, chosen by hand: the two dials one glass outline measured from the first picture (LENS, 0.11.0, drew them in white and blue light until 0.19.2 took it out), in the second one\'s warm light; the speed 0-260 round the left lobe, the rpm 0-7 round the right one, the glass lit amber near the value with a flare and a cream beam, a warm glow over the hills; a night road and a car from behind between them; the speed and the gear big in the lobes; the widget over the gear, the fuel\'s bar, the coolant and the assistants in the row under the dials (0.17.3: no range number, BMW\'s strip shows it). No layer of its own: it draws in M\'s shift layer (the dials, the row) and ID8 SPORT\'s isport layer (the horizon, the road, the car). Not drawn: the picture\'s clock, outside temperature, BMW logo and photo of an X5.', [
        ['amber_drive', 'AMBER: 82 km/h, D, COMFORT, 1700 rpm', 1],
        ['amber_sport', 'AMBER in Sport+ with the gearbox in S: S4, 176 km/h, 6500 rpm in the red end'],
        ['amber_night', 'AMBER at night, low on fuel'],
        ['page_amber_media', 'AMBER\'s widget: now playing'],
        ['page_amber_media_long', 'AMBER\'s widget: a long title in two lines (0.23.0)'],
        ['page_amber_cons', 'AMBER\'s widget: the current consumption (0.23.0)'],
        ['page_amber_trip', 'AMBER\'s widget, one BC press: the trip'],
    ]],
    ['HORIZON (0.15.0)', 'Neskuchno\'s own design, chosen by the owner from three new concepts: the rpm as dawn on a horizon, the light spreading from the middle both ways (the red ends from the predicted limit), the speed big over it as the sun, the gear beside it, the trip on the left (0.17.3; a route\'s turn takes its place) and the widget on the right (as BMW\'s G05), the coolant, the oil, the power and the torque under the horizon. The horizon layer draws its light, ticks and bars, the bg layer its sky.', [
        ['hz_drive', 'HORIZON: 87 km/h, D6, COMFORT, 2100 rpm, the trip on the left, now playing on the right', 1],
        ['hz_sport', 'HORIZON in Sport+ with the gearbox in S: S4, 168 km/h, 6700 rpm, the light past the limit red'],
        ['hz_night', 'HORIZON at night, slow'],
        ['page_hz_cons', 'HORIZON\'s widget, one BC press: the current consumption (0.23.0)'],
        ['page_hz_media_long', 'HORIZON\'s widget: a long title in two lines (0.23.0)'],
        ['page_hz_tyres', 'HORIZON\'s widget: the tyres round the four wheels'],
    ]],
    ['POKER (0.18.0)', 'Redrawn after the owner\'s picture of a poker-chip cluster ("redo POKER after it"): two dials on black, each ringed with eight ivory chips with a club, a red band to the speed round the speedometer and a bronze band to the rpm round the rev counter (red from the predicted limit), ticks, numerals and a glowing needle; the speed and km/h in the left dial, the gear and x1000 rpm or READY / OFF in the right one; the drive mode in a red hexagonal box between them; three cards under it, the oil, the boost and the coolant, each with its bar; the row: the fuel\'s bar, the sign, the lane keeping, the car on the road, the tyres. Not drawn: the picture\'s clock, outside temperature and range (BMW\'s strip), its M logos, its phone status.', [
        ['pk_drive', 'POKER as its picture: 82 km/h, D, SPORT+, 1300 rpm, the oil 104, the boost 1.2, the coolant 90, the sign 90', 1],
        ['pk_sport', 'POKER in Sport+ with the gearbox in S: S4, 168 km/h, 6800 rpm past the predicted limit, the boost 1.9'],
        ['pk_night', 'POKER at night, in M3, low on fuel, the boost under 0'],
        ['pk_park', 'POKER in P, cold'],
        ['page_pk_media', 'POKER\'s widget: now playing in place of the cards'],
        ['page_pk_media_long', 'POKER\'s widget: a long title, a size smaller (a longer one in two lines, 0.23.0)'],
        ['page_pk_cons', 'POKER\'s widget: the current consumption (0.23.0)'],
        ['page_pk_trip', 'POKER\'s widget, one BC press: the trip'],
    ]],
    ['WHITE (0.25.0)', 'After the owner\'s three photos of a white-faced cluster, in Neskuchno\'s own drawing: two round dials with needles, the speed 0-270 on the left and the rpm 0-8 on the right, a white face with a greyer disc, a black rim with a white line (slotted at every 500 rpm), amber over the last 1000 rpm before the predicted limit and red from it; a small gauge in each foot, the fuel and the oil temperature; the gear on a silver plate, the drive mode in the disc. Between them the speed, the widget (its first page a white car from above with the tyres), the sign, the cruise control and the lane keeping, M\'s road; the coolant and the oil in the bottom corners. In Sport and Sport+ the discs black with a red glow, the rims red, the needles violet; by night the discs black. The faces layer draws the dials, the msg layer the needles over the numerals. Not drawn: the badges, the clock, the outside temperature, the range, the odometer, the battery.', [
        ['wd_drive', 'WHITE by day: 87 km/h, D, COMFORT, 2100 rpm', 1],
        ['wd_sport', 'WHITE in Sport+ with the gearbox in S: S4, 168 km/h, 6700 rpm', 1],
        ['wd_night', 'WHITE at night'],
        ['wd_park', 'WHITE in P, cold'],
        ['wd_stale', 'WHITE without data: dashes, no needle'],
        ['page_wd_trip', 'WHITE\'s widget, one BC press: the trip'],
        ['page_wd_media', 'WHITE\'s widget: now playing'],
        ['page_wd_media_long', 'WHITE\'s widget: a long title in two lines'],
        ['page_wd_cons', 'WHITE\'s widget: the current consumption'],
    ]],
    ['BMW\'s own messages on the look (0.24.0)', 'While the car shows a Check Control message, its own words stand on a card at the bottom middle, over BMW\'s own box, which our layers cut in half until then. Nothing of the look gets smaller; what stood in the card\'s place stands beside it meanwhile. A message without words is left to BMW\'s own cluster: every layer steps aside.', [
        ['msg_m', 'M, a yellow one, with a route: the turn and its distance over the card'],
        ['msg_id8', 'ID8, a red one, with a route'],
        ['msg_id8m', 'ID8 SPORT: a door, by the car\'s switch'],
        ['msg_curve', 'CURVE: the route card over the song meanwhile'],
        ['msg_amber', 'AMBER: the assistants beside the car meanwhile'],
        ['msg_hz', 'HORIZON, a white one'],
        ['msg_pk', 'POKER: the tyres\' pressures further right meanwhile'],
        ['msg_wd', 'WHITE: the card under the car, the line over BMW\'s strip gone meanwhile'],
    ]],
    ['Cruise control and speed limit (0.9.0)', 'The set speed of the cruise control (green when it holds it, grey in standby; the speed limiter white), the speed limit sign the car shows and the lane keeping (a steering wheel between two lane lines, green or grey, solid or dashed, as the car\'s own), on every look, from the car\'s display data (read only; whether this car sends them is not verified). While the car warns (a yellow or red wheel, a critical cruise control) Neskuchno draws nothing of its own: the warning is BMW\'s. While BMW shows its assisted driving view the layers turn see-through (setting assistView), as they do for BMW\'s pop-ups.', [
        ['assist_m', 'M: lane keeping (green), the sign and the set speed under the speed'],
        ['assist_id8', 'ID8: the speed limiter (white, a stop bar at the needle)'],
        ['assist_standby', 'ID8: cruise control in standby (grey), lane keeping grey with a dashed line'],
        ['assist_id8m', 'ID8 SPORT: at the bottom left, beside the drive mode\'s box'],
        ['assist_curve', 'CURVE: under the speed'],
        ['assist_amber', 'AMBER: in the box under the road'],
        ['assist_hz', 'HORIZON: left of the speed, the sign over the set speed'],
        ['assist_pk', 'POKER: the set speed over the speed, the sign and the lane keeping in the row'],
        ['assist_wd', 'WHITE: the sign and the lane keeping left of the speed, the set speed right of it'],
    ]],
    ['The route card (0.9.10; 0.17.0: static in every look)', 'During a route (CarPlay\'s or BMW\'s own) each look shows the next turn, read by one question to the car\'s guidance list (queryContent, a read that changes nothing): what to do, an arrow, the distance as the car writes it with a bar that empties over the last kilometre, the street. Since 0.17.0 (the owner: "in every look the navigation\'s arrows static, not in the widgets") the card stays in its own place in every look while BC turns the widget through its pages; the route over, the card goes. One small layer of its own (route: no texture read, no loop).', [
        ['route_m', 'M: turn right in 350 m, under the speed, on the road between its lines (the right wing keeps the trip)'],
        ['route_m_tyres', 'M: the same card while BC has the right wing on the tyres'],
        ['route_id8', 'ID8: the roundabout, third exit, under the speed (the way round lit, the rest of the ring dim; the card on the right keeps its page)'],
        ['route_id8m', 'ID8 SPORT: a motorway exit on the right, in the plate\'s top band over the gear (the road not taken dim; the widget keeps its page)'],
        ['route_curve', 'CURVE: turn left in 200 m, under the widget in the middle'],
        ['route_curve_home', 'CURVE: the destination in 150 m'],
        ['route_amber', 'AMBER: turn right in 350 m, over the road'],
        ['route_hz', 'HORIZON: turn right in 300 m, on the left (the widget on the right keeps its page)'],
        ['route_pk', 'POKER: turn right in 300 m over the drive mode\'s box, the cards stay'],
        ['route_wd', 'WHITE: turn right in 300 m under the widget, in the road\'s place'],
    ]],
    ['READY and OFF in the tachometer (0.9.11)', 'As BMW\'s own cluster (the G05 owner\'s manual): READY in the rev counter while Auto Start/Stop has the engine stopped and the car is drive-ready (vehicle state 10, a valid rpm under 300 for 0.8 s), OFF with the ignition on and the engine off (state 7). The word takes the rev counter\'s unit text; ID8, which has none, shows it under its gear. A missing or stale rpm or an unknown state shows no word. Neither state has been seen with the engine stopped on this car.', [
        ['ready_m', 'M at a light: READY at the right rev counter\'s foot'],
        ['ready_id8', 'ID8: READY under the gear, beside the speed'],
        ['ready_id8m', 'ID8 SPORT: READY over the rev bar'],
        ['ready_curve', 'CURVE: READY in place of the rev counter\'s unit'],
        ['ready_amber', 'AMBER: READY over the rpm\'s 0'],
        ['ready_hz', 'HORIZON: READY under the horizon\'s middle, the light out'],
        ['ready_pk', 'POKER: READY under the gear, the needle at 0'],
        ['ready_wd', 'WHITE: READY in the rev counter\'s disc, the needle at 0'],
        ['off_m', 'M with the ignition on, the engine off: OFF'],
    ]],
    ['The app page: the look picker (0.9.13)', 'Not the cluster: the app\'s own page on the head unit, as the software path draws it (1600 x 520; the faint line is the part the car shows in the kit\'s full layout). A picture of each look; a tap (or the iDrive controller) chooses it; the status card bottom right. AUTO\'s place shows the look the car\'s drive mode picks lit and the other dimmed.', [
        ['page_picker', 'Showing, AUTO chosen and the car in Sport: M on the cluster'],
        ['page_picker_off', 'Off, CURVE chosen by hand; AUTO would show ID8 SPORT'],
    ]],
    ['The widget on the right (0.9.12)', 'As BMW\'s own G05 cluster puts its on-board computer: the widget sits right of the middle in every look (the owner, Dec 8 2026). ID8: one card in the right chevron, the gear moved beside the speed; ID8 SPORT: right of the rev bar (0.14.0: in the plate\'s left part); M: its right wing, as before. The BC button on the left stalk turns the widget to its next page; dots show which. No new layer.', [
        ['page_id8_trip', 'ID8: the trip, its time, the average speed'],
        ['page_id8_tyres', 'ID8: the tyres round the car'],
        ['page_id8_media', 'ID8: now playing'],
        ['page_id8_media_long', 'ID8: a long title in two lines (0.23.0)'],
        ['page_id8_cons', 'ID8: the current consumption (0.23.0), its average marked on the bar'],
        ['page_id8m_tyres', 'ID8 SPORT: the tyres round the car (0.20.0: the first page of the widget in the plate)'],
        ['page_id8m_trip', 'ID8 SPORT: the trip'],
        ['page_id8m_media', 'ID8 SPORT: now playing'],
        ['page_id8m_media_long', 'ID8 SPORT: a long title in two lines (0.23.0)'],
        ['page_id8m_cons', 'ID8 SPORT: the current consumption (0.23.0)'],
        ['page_m_media', 'M (0.22.0: one page at a time): now playing'],
        ['page_m_media_long', 'M: now playing, a long title in two lines'],
        ['page_m_cons', 'M: the current consumption (0.22.0) over its bar, a mark on it at the trip\'s average'],
        ['page_m_tyres', 'M: the tyres'],
    ]],
    ['Intelligence', 'The predicted redline comes from the oil temperature (advisory only: BMW\'s own rev limiter is untouched). The shift cue is a chevron that appears near that limit in a forward gear.', [
        ['redline_cold_oil', 'Cold oil (55 C): the amber strip shows the lowered, predicted limit; the chip says LIMIT and why'],
        ['hot_oil_redline', 'Hot oil (138 C), M: the limit comes down again'],
        ['shift_m', 'Shift cue, M: the rev counters flash at the limit'],
    ]],
    ['Warm-up (0.8.0)', 'A line under the LIMIT chip: how long until the oil, and the gearbox oil when the car sends it, is warm, from the rate it warms at; READY when it is (where the cold-oil limit ends: 83 C at a 6500 ceiling, a tick on the oil bar). In P after a hard drive, a turbo cool-down countdown: an estimate from the load, advice only.', [
        ['warmup_m', 'M, 3 minutes after a cold start: the line under the drive mode, the warm mark on the oil\'s bar in the left wing'],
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
<p class="n">Every picture is rendered from the app's real GLSL shaders (the same layers, the same numbers the engine sends) in a software WebGL renderer, on a plain dark panel. BMW's own pieces (gear bracket, eDrive box, cowl, telltale strip) are not imitated: they are only marked with faint outlines, and the hood and bezel cut-out is applied. The comparison sheets are the exception: there the app is drawn without the hood cut, so it lines up with the prototype's picture.</p>
<div class="warn">These are not photos of a car. This version has not been run on a car. The panel looks different on a real cluster (brightness, colour, blur): see docs/PARKED_TEST_PLAN.md.</div>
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
