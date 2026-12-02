# Neskuchno - STATUS

Updated at every milestone. "Bench" means: against `bench/mock_cluster.js` (a mock of the cluster-render socket), in the mgu kit's stub head unit, or in a
software WebGL renderer (Chrome / SwiftShader) that draws the app's real GLSL. **What has run on the car:** 0.2.0 once (it blanked the whole cluster about 1.5 s
after its layers appeared) and 0.2.1 once, parked, for about 18 s (Dec 1 2026, the owner's video and photo: it did **not** blank the cluster). Nothing longer, nothing
while driving, and **0.3.0 / 0.4.0 have not run on the car at all**.

Version **0.4.0** (see "What changed in 0.4.0"): COMFORT drawn in the manner of BMW's M cars' cluster (F95 X5 M), SPORT with MOTORSPORT's arch in harder
red / blue colours, a check that nothing sits on anything else in any mode or design, and four designs in the settings; **Bold** is the default (the owner's pick).
Last full run: `node test/run_all.js` all green (model 17, layout 1, engine 41, safety 9, build 4, zones 2, budget 5 = 79 tests), eslint clean, the pixel zone check
21 scenes, 40 mid-morph scenes and 20 design scenes, 0 violations.

## What changed in 0.4.0
- **COMFORT after an M car's cluster** (the owner asked for the F95 X5 M look, first for SPORT, then moved it to COMFORT; reference: photos of the iDrive 7 M clusters of the
  F95 / F90 / G80): black floor, two thin white C-shaped scales with ticks inside, the speedometer on the LEFT (0..350 km/h; its numerals 0, 50, 100 ... 350 sit on the major
  ticks, a minor tick every 10 km/h) and the rev counter on the RIGHT (0..7, red end, 7 in red); both scales' numerals are cluster-render text layers (16), red needles, the
  speed big in the left bowl, the gear big in the right bowl, the temperatures in the middle, and **shift lights** at the top centre (`shaders/shift.glsl`, a layer of its
  own: twelve segments lit from both ends to the middle, amber then red, all flashing at the limit; advisory, in a forward gear only; no chevrons in this look). No BMW
  logo, M badge or M stripes are drawn. The APEX prototype's COMFORT dials are gone.
- **SPORT with MOTORSPORT's layout** (the arch across the top, the big gear on the left, the speed bar on the right, no tray) in harder colours: a black-red floor, the lit
  segments electric blue, then violet, the red end red, white numerals. MOTORSPORT is unchanged. The SPORT hexagon of 0.2.x/0.3.0 is gone.
- **Nothing sits on anything else** (`test/layout.test.js`): the model knows the box of everything it draws (`layoutBoxes()`: the speed for three digits, the rpm for four,
  the temperatures for three, the limit line, NO DATA, the tray, the ribbons' own numerals, the shift lights) and each ribbon's centre line with the reach of its paint; the
  test measures the info block's text with the font's own advances for its widest strings. In every mode, every design and every INDIVIDUAL base, nothing meets anything
  else, a ribbon, a zone or the hood. It found 60 places in 0.3.0 + the designs; all fixed: the SPORT gear block on the hexagon, the MOTORSPORT tray on the arch (no tray in
  MOTORSPORT now), the EFFICIENCY curves' 0 numeral in BMW's strip (the curves start 22 px higher), limit lines and selector letters too close, a heavier numeral on its
  shelf (the shelf moves with the weight), wide numerals touching (their slots widen with the width), APEX's bowl widget in EFFICIENCY (moved up) and in SPORT (the bottom
  layout there: its right bowl has the gear).
- **The reading layers' rectangles follow the layout** (`_layerRect`): the union of everything the layer can draw in the look shown and the one it comes from.
- **Designs** (`DESIGNS` in the model, setting `design`): Classic (0.3.0), APEX (three plates, a soft shadow, the range in the right bowl, two cards below), Bold (heavier
  numerals, larger and brighter labels, wider ribbons, a darker floor) and Neon (a glow round the lit parts and the speed, brighter edges, a near-black floor). The ribbon
  shader got a halo, a third plate, a glow and the hairline brightness for them (2998 inlined tokens, still under the 3000 the budget test allows); the needle takes the
  palette's second colour (red in SPORT).
- The speed scale is 0..350 km/h everywhere (50 km/h per major tick, so 100 has its numeral). Text layers change colour at most every third tick (about 10 a second).

0.3.0 (below) fixed on the bench what the first 0.2.1 run showed: no windows in the background, the right-hand ribbon a speedometer, the LIMIT line off the SPORT
ribbon, larger labels, an info block (range, tyres, now playing / trip) in place of BMW's media / trip widget (which the KOMBI takes off screen while the panel is up),
the speed also polled, and the layers giving way to BMW's pop-ups. The pixel zone check runs here on macOS with Chrome and a scratch Python (playwright / numpy / Pillow).

## What the first run on the car showed (0.2.1, Dec 1 2026, parked, SPORT chosen by hand, N, about 18 s)
- The cluster did not blank. The layers stayed up for the whole video (18 s); the rpm followed the idle (660-1890 rpm), the temperatures read 62 / 69 C.
- BMW's AUTO H and PARK lamps (right edge) and the bottom strip (range, clock, COMFORT N, outside temperature) were visible over our layers.
- The three windows of the background (top centre, "gear bracket", right edge) showed bits of BMW's own gauges through them: ugly, and of no use (marked in red by the owner).
- The right-hand ribbon carried no reading at all (0.2.1 took its lanes out); the owner reported that while driving it stayed dead whatever the speed ("the speedometer does
  not work").
- BMW's own media / tyre / trip widget (cycled with the BC button on the stalk) was gone. cluster-render's source says why: the KOMBI takes that widget (slot 0x200) off screen
  while the panel is shown, so no window could ever show it.
- The LIMIT line (cold oil) lay on the lower leg of the SPORT hexagon and could not be read; the labels (RPM, COOLANT, OIL, KM/H) were too small.

## What changed in 0.3.0 (after the first run)
Facts for these changes come from the source of cluster-render (robertnisipeanu/idrive-apps, native/cluster-render, v0.8.20: PROTOCOL.md, README.md, CHANGELOG.md)
and from other apps for this unit (cauliflowermossgrape/idrive7-apps, bimmer-lab/apps, eroobeeroo/idrive7-cluster-info, arefahmad/idrive7-apps,
PenguinDukeYDAuto/idrive7-EVAHUD; ALMSTRA/idv7lol docs read for facts only). No code was copied from any of them.
- **No windows.** `shaders/bg.glsl` and `shaders/dial.glsl` lost their window masks. `shared/visible.js` now has two kinds of zone: NEVER_PAINT (BMW's bottom strip with the
  gear letter, the belt lamp) and NO_READING (the top cowl, the AUTO H / PARK lamps); the "gear bracket" is no zone any more (BMW draws its fallback gear box there only when
  the strip's gear letter is covered, which we never do). The three window rectangles had been measured by another project on a G05 xDrive45e (a plug-in hybrid).
- **Speedometer.** The right-hand ribbon is lit from 0 to the car's speed over 0..260 km/h in 0.3.0, 0..350 since 0.4.0 (`dial_r` with its lane on; the same shader as the tach), in the mode's first colour,
  no red zone, not smoothed; the start-up sweep moves it with the tach. No numerals on it (the exact speed is the numeral in the centre).
- **Speed polled.** The car sends a speed only when it changes; the other apps read it every 2 to 5 s as well. Neskuchno now reads it every 2 s (and the engine values every 5 s),
  a getter read like the first one.
- **LIMIT and labels.** In SPORT the limit line moved between the RPM label and the gear (it lay on the hexagon's lower leg); every limit line has 13 px digits (was 11); the RPM,
  COOLANT / OIL, LIMIT and KM/H labels are about a quarter larger.
- **The info block.** Three plates under the speed (x 600..1320, y 468..636, the same in every mode): RANGE (range in km, average consumption of trip computer 1 in the car's
  unit), TYRES (the four pressures in the car's unit, a small car outline between them), and NOW PLAYING (title, artist) or, when nothing plays, TRIP (distance, time, average
  speed). The plates are a small effect layer of their own (`shaders/info.glsl`: no texture read, no loop); the words and numbers are 11 cluster-render text layers drawn from one
  font that `tools/bake_textfont.py` bakes from Jost (OFL) as a distance field with the Russian alphabet (`shared/nsk_textfont.js`, 512x372, 183 glyphs). The service lays out and draws
  the text itself (text layers: cluster-render 0.8.11+); a service whose hello has no `text` 1 gets no info block and the status line says so. A setting turns it off.
  New signals, all read-only and `_optional` in app.json: `vehicle.TPMS.statusTyrePressure`, `KombiIF.statusRangeTankStatus / statusBordcomputerAverage / statusBordcomputerTravelData`
  (polled every 10 s), `Vehicle.statusNewCurrentUnitsStatusExt` (the pressure unit), `hmi.hmimediastate.HmiMediaState.playerMetadata` on the instance `HMI_CID` (the unit names it;
  asking for "1" makes BMW's installer refuse the whole app). What is not valid is a dash. Which of BMW's two trip computers BC1 is, is not known.
- **Giving way to BMW's pop-ups.** Twice a second the engine asks the service for its status; while the KOMBI's slot table shows content in a cluster pop-up slot (0x201, 0x202),
  every layer of ours turns transparent (`u_t.w`, the text layers' alpha) and stays so 1.5 s after it went. Nothing is dropped; the slot stays ours. A setting turns it off.
  Whether pop-ups are under our panel at all is not settled: one project saw the KOMBI take app layers down for its pop-ups, another (on a G20) saw an opaque layout hide one.
- **The deadman** also covers the text layers: a `scale` animation shrinks them away 5 s after the last re-arm.
- Bench tooling: the Chrome path of `tools/render.py` / `tools/zone_check.py` / `test/zones.test.js` is `NSK_CHROME` or the Linux / macOS default, and the zone test finds its Python
  through `NSK_PYTHON`; `tools/render.py` draws the info block's text from the baked font as the service lays it out; a new scene `sport_cold_idle` is the car's first run.
- Budgets: 7 effect layers and 11 text layers (6 without the info block), 3 assets and 1 font, 2.49 MiB of pixel memory, the info shader far under every margin; the ribbon
  shader is unchanged apart from the window mask it lost (`docs/BUDGET.md`).

## What changed in 0.2.1 (a lighter ribbon shader)
Numbers from `tools/shader_budget.js` (static counts on the bench; the KOMBI's real cost is not known). "Loop load" is the inlined token count with every loop body counted as often
as it runs, times the share of the panel that the layer's largest rectangle covers.

| | 0.2.0 | 0.2.1 | v0.1.0 (for scale) |
|---|---|---|---|
| ribbon shader, tokens | 4844 | **2963** | 3841 |
| `dial_l` loop load (rectangle) | 25445 (2,0,1726,652) | **3493** (61,29,1666,623) | 2583 |
| `dial_r` loop load (rectangle) | 10039 (1239,0,681,652) | **1259** (1276,19,591,633) | 1096 |
| texture reads: ribbon / temps / read / gear | 1 / 10 / 10 / 14 | 1 / **6** / **6** / **8** | 1 / 10 / 6 / 3 |
| uniform vectors declared / packed, ribbon | 18 / 17 | 17 / 16 | 17 / 16 |

The ribbon's loop load is about one seventh of 0.2.0's (7.3 times lower on the left, 8 times on the right); it is still a little above v0.1.0's (1.35 and 1.15 times). `test/budget.test.js`
now guards this: the largest shader stays under 3000 tokens, at most 8 texture reads, the ribbon's loop load at most a quarter of 0.2.0's, no `break` / `continue` / `discard`
(another project's shader lint refuses `break`), no texture read inside a loop. What was taken out of `shaders/dial.glsl`:
- **Shadows** (the soft drop shadow under each plate) and **the third plate**: two plates are left, each with its hairline edges.
- **The lit lanes of the right ribbon** (coolant / oil as two thin lanes): the right ribbon is a plain plated ribbon now; the temperatures are the two rows on the right of the speed.
- **The spline search**: 12 knots (was 16) and one nearest-chord search (11 chords, one pass) followed by 3 Gauss-Newton steps on that one span, instead of Newton on every span.
  A pixel farther than the plates' reach from the centre line returns transparent before any of the rest runs.
- **Ticks**: the mid ticks (every 5) and the inner hairline of the channel are gone; ticks every 2 and major every 10 remain.
- **Digits**: `num3` / `num4` read only the glyph of the slot nearest to the pixel (one texture read per readout, was 3 or 4); `put()` is cheaper.
- **The layer rectangles** of both ribbons are tighter (the model computes them from the knot boxes and, during a morph, from the largest style reach of the blend).
- **Packing**: knots are still two coordinates in one float (`round(2x) * 4096 + round(2y)`), which needs true fp32 `highp` (values under 2^24); the shader declares `precision highp float`
  and a driver without it refuses the shader, which the app handles as a failure (all layers dropped). This is stated in `shaders/dial.glsl` and tested (`model.test.js`: knots exactly representable in fp32).
Safety is unchanged: layers still at most 6, nothing in a factory zone (`tools/zone_check.py`, 0 violations, 20 scenes and 40 mid-morph scenes; also 180 dense and 160 interrupted morph frames
checked once during this work), nothing from y = 652, signals read-only, `shared/vehicle_state.js`, the fail-safe and `apps/neskuchno/main.js` untouched.

### What got worse in 0.2.1 (honest list)
- The plates are flatter (no shadows, two plates instead of three); the look is closer to a drawing than to the prototype's glass.
- The right ribbon shows no coolant / oil lanes any more and no mid ticks.
- The spline through 12 knots follows the prototype's 71-point line a little less closely (largest deviation about 2 to 2.7 px, was about 1.4 to 2.5 px).
- SPORT: the hatch segments on the left leg of the hexagon are uneven (a segment is about 20 px wide on the left leg against 11 to 14 px elsewhere), and the corners can sit up to about 3 index steps
  from the prototype's (was about 2.5).
- A few pixels (8 to 17 in the checked scenes) of the digit readouts differ from 0.2.0 because only the nearest slot's glyph is read.
- Not measured: how much faster it really is on the KOMBI. Static counts only.

## What changed in 0.2.0 (the look; the ribbon part is superseded by 0.2.1 above)
The owner found the v0.1.0 previews did not correspond to the web prototype. The look was rebuilt from the prototype's own geometry and token tables:
- **Ribbons** (`shaders/dial.glsl`, a new shader): each gauge is a centre line of 71 points (one per 100 rpm) carried as 16 spline knots (two coordinates packed in one
  float, 0.5 px), drawn as a dark channel with the lit part, three stacked translucent plates with white hairline edges and shadows, ticks (every 2, major 10, mid 5),
  numerals 0..7, a needle marker and the predicted-redline strip. COMFORT is the superellipse C, SPORT the hexagon with hatched slanted segments, MOTORSPORT the shallow arch
  (aux: a vertical bar), EFFICIENCY the S-rings, STEALTH the hairline contour, INDIVIDUAL one of those with the chosen accent (8 accents).
- **Type**: the glyph atlas is re-baked from Archivo (variable width / weight, numerals and big letters) and Jost (labels); Inter is gone. Licences in `licenses/`, `NOTICE`.
- **Floor and light**: radial graphite floor with a vignette, an accent spot behind the speed, brushed-metal grain, two rim lights at the panel edges, day / night as in the
  prototype (floor x1.35 by day, x0.5 at night).
- **Speed**: the large Archivo numeral in a shelf with the speed bar and KM/H (NO DATA when missing); the mode tray (wordmark and mode label) sits under the top cowl.
- **Gear block**: gear, the D / M / S selector, the rpm number (turns red near the redline), RPM label, shift chevrons, and one line `LIMIT 4250 COLD OIL / HOT OIL`.
- **Temperatures**: two rows (coolant, oil) with a thin bar each, plus two thin lit lanes on the right ribbon.
- **Mode change**: one 1.1 s morph for every pair of looks (each knot moves a little after its neighbour, nothing is cross-faded). Changes involving MOTORSPORT no longer dissolve.
- Previews: `preview/` was rebuilt (26 files, about 5.7 MB): one picture per scene on a plain dark panel with only faint zone outlines and a legend line, three `*_zones.png` with
  strong outlines, `startup.png`, `atlas.png`, and the comparison sheets `compare_<mode>.png` / `compare_all.png` (prototype on top, app below). The old contact sheets are gone.
- New tools: `tools/make_previews.sh` (the whole preview pipeline), `tools/make_ref_scenes.js`, `tools/make_compare.py`. The prototype's 36 reference shots are in
  `/home/claude/ref_shots/` (outside this repo); the compare sheets are only rebuilt if `REF_DIR` has them.
- Visual tests changed: `test/model.test.js` and `test/engine.test.js` were moved to the new uniform interface (knots instead of the old dial parameters); the MOTORSPORT dissolve
  test was replaced by a morph test (stagger, rectangles stay put while morphing, ends on the target); the zone-centre test now covers the new layouts; `test/zones.test.js` also
  runs the 40 mid-morph scenes. `test/budget.test.js` is unchanged (the traffic worst case had to be brought under its limit by fixed-pitch digit layouts); `docs/BUDGET.md` is regenerated.

## What still differs from the prototype (honest list)
Left out on purpose (they are BMW's, or telltale-like, and must not be drawn): the navigation map, turn arrows, distance and street names, the speed-limit sign, remaining range and
fuel, odometer / trip / clock / outside temperature, the bottom info bar, turn-signal arrows, light and driving-assist icons. Where the prototype has them, the app leaves the panel dark.
Differences in the drawn instruments:
- **Right ribbon**: in the prototype it is a power / fuel / boost gauge with E, 1/2, F, kW, bar numerals and a read-out list (power, torque, boost, consumption). Here it is the
  speedometer since 0.3.0 (0.2.0 drew coolant and oil as two thin lanes on it, 0.2.1 nothing); the aux numerals and labels are not drawn. The right-hand read-outs are the two
  temperature rows at x 1236.
- **Info block**: not in the prototype (there BMW's own widget would have been). Added in 0.3.0 under the speed.
- **MOTORSPORT**: the arch is 80 px lower than the prototype's (the prototype's arch crosses the top cowl), its aux bar is shorter (y 304..620); the gear is big on the left; no G-force
  circle (it was telltale-like); the two temperature rows sit 34 px lower than in the other modes so they clear the arch numerals.
- **Plates**: two plates instead of the prototype's three, no drop shadows (0.2.1; see "What got worse").
- **Zone notches**: the ribbon plates are cut where a factory zone is (the eDrive box on the right ribbon, the gear bracket on the EFFICIENCY aux curve, the cowl at the top of the arch).
- **SPORT hexagon**: the six corner knots are pinned (12 knots in all, pinned at 0, 4, 5, 6, 7, 11), so the hatch segments vary in width (a segment on the left leg is about 20 px wide against 11 to 14 px elsewhere)
  and corners can sit up to about 3 index steps off the prototype's.
- **Predicted redline**: the prototype turns red from the redline; here the strip is amber from the predicted limit up to the ceiling and red above the ceiling (advisory, the car's limiter is untouched).
- **Speed numeral**: drawn from an Archivo wght 330 / wdth 74 atlas and weight / width emulated per mode; STEALTH is scaled 1.04, not the prototype's 1.16. The app shows the car's speed rounded to
  a whole km/h; in the comparison sheets the prototype's logged value can be a frame older or newer (1 km/h or 10 rpm apart).
- **Limit line**: the digits of `LIMIT 4250` come from the condensed numeral face (the label font has no digits in the atlas), so they look narrower than the prototype's Jost digits and have no thousands space.
- The inactive shift chevrons (drawn at 10 % opacity in the prototype) are not drawn; the chevrons appear only at the shift cue.
- The prototype's `motorsport_redline` reference shot was caught while its own arch was still morphing; the app shows the settled arch.

## Milestones

| | State | What it is |
|---|---|---|
| M0 skeleton | DONE (bench) | Engine states off / connecting / on / failed; Show connects and checks `hello`, builds 2 assets + 6 layers; Hide and every failure drop it all; starts OFF after every boot; mock cluster and 34 engine tests. |
| M1 core instrument | DONE (bench), look redone in 0.2.0, ribbon lightened in 0.2.1 | Six effect layers (bg, dial_l, dial_r, temps, read, gear): speed numeral, rpm ribbon with rpm fill, gear block, coolant / oil rows and ribbon lanes, mode name; glyph atlas (Archivo / Jost, OFL) and grain tile; signals whitelist with per-signal age; dashes / `NO DATA` for anything not valid. |
| M2 modes + morph | DONE (bench), redone in 0.2.0 | COMFORT, SPORT, MOTORSPORT, EFFICIENCY, STEALTH, INDIVIDUAL (8 accents, 5 layouts); follow the car's drive mode, else manual; 1.1 s staggered morph between all looks. |
| M3 intelligence | DONE (bench) | Predicted redline from oil temperature (advisory), shift cue near the (predicted) redline in a forward gear, start-up animation (needle sweep only at a verified standstill in P), day / night follow plus Stealth-at-night, brightness; render-side deadman. |
| M4 hardening | DONE (bench) | Tests, budgets (`docs/BUDGET.md`), pixel-level zone check, `docs/SAFETY.md`, `docs/PARKED_TEST_PLAN.md` (RU + EN), README (EN) and README.ru.md, preview pictures and `preview/index.html`, source zip. |

## What was verified on the bench
- 77 automated tests (above): lifecycle, every fail-safe path, hello variants, signals whitelist and read-only scan, validity and age, drive-mode mapping, redline
  formula, shift cue rules, standstill-only sweep, the kit's real `build.py` (against a stub SDK in a temporary copy) and the built app in the stub head unit.
- Zones: every layer of every scene (21) and every sampled mid-morph frame (40) is rendered alone; no pixel of alpha >= 48 in BMW's bottom strip or belt lamp; the reading layers have no pixel at all in any zone;
  no layer is cut by its own rectangle. Only two points of each morph are sampled (35 % and 65 %): the frames in between are not all rendered.
- Budgets (`docs/BUDGET.md`): 7 effect layers and 11 text layers, 3 assets and 1 font, 2.49 MiB pixel memory, largest shader under 3000 inlined tokens (margin 7900), 8 texture reads (margin 20), 20 declared uniform vectors (margin 20);
  steady cruise sends nothing, driving about 133 small messages (8.5 KB) a second (the speedometer ribbon moves now), the worst case 307 (19.3 KB), a 1.1 s mode change about 932 (67 KB).
- The shaders were compiled and run only by Chrome's ANGLE / SwiftShader; `glslangValidator` is not installed here.

## What is NOT verified (needs the car, `docs/PARKED_TEST_PLAN.md`)
1. **That factory pop-ups are not hidden by our layers, and that giving way to them works (the first parked check of 0.3.0).** The telltales: AUTO H, PARK and the bottom strip
   were visible over 0.2.1 on the car, and cluster-render's notes say telltales are above the panel; not every lamp has been seen.
2. The real look (brightness, colour, blur, legibility) on the panel; the previews are from a software renderer on a stand-in cluster.
3. **The shaders on the KOMBI's GPU over a long run, and the new pieces of 0.3.0.** 0.2.0 blanked the whole cluster about 1.5 s after the layers appeared (its ribbon shader: 4844
   tokens, loop load 25445). 0.2.1's ribbon shader (about one seventh of that) did not blank it in an 18 s parked run, which is one short run. 0.3.0 lights the right ribbon (the
   same shader), adds the info plates and 11 text layers drawn by the service; none of that has run on the KOMBI. Nothing says where the KOMBI's limit is,
   and it may be somewhere else (for example the sum over all layers, or something that is not the shader). The marks in `docs/BUDGET.md` are other cars'. It relies on fp32 `highp` for the knot
   coordinates (0.5 px steps); a driver without it refuses the shader (fail-safe) or, if it computes in lower precision, draws scrambled ribbons (Hide, report). If it blanks again, the next steps
   are in `docs/PARKED_TEST_PLAN.md` (diagnostics) and, in the shader, cutting the second plate, the numerals, and the refinement steps.
4. The render-side deadman (`u_a` animation) and the cleanup of a client's layers when the socket closes.
5. The drive-mode wire values and the VehicleCondition values (from other projects' notes); an unknown value falls back to manual / holds Show.
6. Whether the speed signal equals BMW's own speedometer reading (BMW's own reads a little above true speed).
7. The cluster-render version on the car (0.8.18+ wanted; an older one drops app layers after ~10 s and allowed 8 layers per client: 6 fits, and such a service has no text layers, so no info block).
9. The info block's signals on this car: whether TPMS, KombiIF and HmiMediaState answer at all, the pressure unit, which trip computer BC1 is, whether CarPlay / Bluetooth fill now playing.
10. Whether the speed numeral and the speedometer ribbon move while driving. The owner reported that while driving one ribbon stayed dead whatever the speed (0.2.1's right ribbon
    carried no reading); whether the speed numeral moved then is not known. 0.3.0 lights that ribbon with the speed and also polls the speed.
8. The real `oap-sdk` build by mgu Store (not possible here; no package is shipped, only source).

## Decisions where the brief was open (safer reading)
- Copyright holder in LICENSE is "Neskuchno authors" (no personal name in any file).
- No package is shipped: `kit/tools/build.py` needs the real `oap-sdk`; the repository is the source that mgu Store builds on the car. `dist/` is empty.
- `requireVehicleState` (default on): Show is refused until the car has sent its vehicle state at least once, because cluster-render's switch-off guard punishes a layer
  mapped while the car switches off. A setting turns it off for a car that never sends the state.
- No reconnect and no replay after any failure: only the user's next Show builds a fresh scene.
- Layer waiting / suspended / stalled is reported on the page but is not a failure (nothing is drawn while a layer waits).
- The deadman is a setting, default on; if cluster-render refuses it, the engine runs without it and says so. Unverified on a car.
- Every mode change morphs (1.1 s); the ribbon plates are cut by zone windows so a moving ribbon never paints into BMW's zones (checked at two points of every morph, see above).
- The kit's `build.py` lists native components (`codings`, `ecu`, ...) for every app it builds; our code never uses them (tested). Trimming `codings` / `ecu` from that
  list is a possible hardening after a first successful install; not done because it could not be built here.
- Text layers and hosting are not used (so `hello.text` 0 is fine); the numerals and labels come from a baked glyph atlas sampled by the shaders.
- Hide is unconditional (works in every state). Show is refused while the car is switching on or off, or in a vehicle state we do not know.
- Reading layers (speed, gear, temperatures) keep zero pixels in every factory zone; the ribbon shader multiplies its alpha by a window mask around every zone, and the zone check finds no soft glow at all.

## Open points / caveats
- Preview colours and glow are those of a software WebGL render; the real panel will differ. Preview PNGs are 160-colour palette pictures to stay small.
- Log access on the head unit is not known to us; the app page itself shows the status line and the signal line (rpm, speed, oil, coolant, gear, drive mode, vehicle
  state) so photos are enough for the parked test.
- `tools/generated/` holds the intermediate scene files of the preview pipeline; they are regenerated by `tools/make_previews.sh`.
