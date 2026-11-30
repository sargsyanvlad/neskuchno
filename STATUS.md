# Neskuchno - STATUS

Updated at every milestone. **Nothing here has run on the car.** "Bench" means: against `bench/mock_cluster.js` (a mock of the cluster-render socket), in
the mgu kit's stub head unit, or in a software WebGL renderer (Chrome / SwiftShader) that draws the app's real GLSL. Never against the real service or the real cluster.

Version **0.2.0**: the visual port of the APEX web prototype (see "What changed in 0.2.0"). Last full run: `node test/run_all.js` all green (model 14, engine 34,
safety 9, build 4, zones 2, budget 4 = 67 tests), eslint (ecmaVersion 2017) clean, `python3 -I tools/zone_check.py`: 20 scenes, 0 violations, 0 soft-glow notes;
40 mid-morph scenes (every ordered pair of the five base looks at 35 % and 65 %), 0 violations.

## What changed in 0.2.0 (the look)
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
- **Right ribbon**: in the prototype it is a power / fuel / boost gauge with E, 1/2, F, kW, bar numerals and a read-out list (power, torque, boost, consumption). Here it carries
  coolant and oil (two thin lanes) because those are the two values the brief keeps; the aux numerals and labels are not drawn. The right-hand read-outs are the two temperature rows at x 1236.
- **MOTORSPORT**: the arch is 80 px lower than the prototype's (the prototype's arch crosses the top cowl), its aux bar is shorter (y 304..620); the gear is big on the left; no G-force
  circle (it was telltale-like); the two temperature rows sit 34 px lower than in the other modes so they clear the arch numerals.
- **Zone notches**: the ribbon plates are cut where a factory zone is (the eDrive box on the right ribbon, the gear bracket on the EFFICIENCY aux curve, the cowl at the top of the arch).
- **SPORT hexagon**: the six corner knots are pinned, so the hatch segments vary in width (about 9-19 px per rpm step) and numerals / corners can sit up to about 2.5 index steps off the prototype's.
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
| M1 core instrument | DONE (bench), look redone in 0.2.0 | Six effect layers (bg, dial_l, dial_r, temps, read, gear): speed numeral, rpm ribbon with rpm fill, gear block, coolant / oil rows and ribbon lanes, mode name; glyph atlas (Archivo / Jost, OFL) and grain tile; signals whitelist with per-signal age; dashes / `NO DATA` for anything not valid. |
| M2 modes + morph | DONE (bench), redone in 0.2.0 | COMFORT, SPORT, MOTORSPORT, EFFICIENCY, STEALTH, INDIVIDUAL (8 accents, 5 layouts); follow the car's drive mode, else manual; 1.1 s staggered morph between all looks. |
| M3 intelligence | DONE (bench) | Predicted redline from oil temperature (advisory), shift cue near the (predicted) redline in a forward gear, start-up animation (needle sweep only at a verified standstill in P), day / night follow plus Stealth-at-night, brightness; render-side deadman. |
| M4 hardening | DONE (bench) | Tests, budgets (`docs/BUDGET.md`), pixel-level zone check, `docs/SAFETY.md`, `docs/PARKED_TEST_PLAN.md` (RU + EN), README (EN) and README.ru.md, preview pictures and `preview/index.html`, source zip. |

## What was verified on the bench
- 67 automated tests (above): lifecycle, every fail-safe path, hello variants, signals whitelist and read-only scan, validity and age, drive-mode mapping, redline
  formula, shift cue rules, standstill-only sweep, the kit's real `build.py` (against a stub SDK in a temporary copy) and the built app in the stub head unit.
- Zones: every layer of every scene (20) and every sampled mid-morph frame (40) is rendered alone; no pixel of alpha >= 48 in any factory zone; the reading layers have no pixel at all in a zone;
  no layer is cut by its own rectangle. Only two points of each morph are sampled (35 % and 65 %): the frames in between are not all rendered.
- Budgets (`docs/BUDGET.md`): 6 layers, 2 assets, 2.13 MiB pixel memory, largest shader 4844 inlined tokens (margin 7900), 14 texture reads (margin 20), 20 declared uniform vectors (margin 20);
  steady cruise sends nothing, driving about 103 small messages (6.5 KB) a second, the worst case 307 (19.7 KB), a 1.1 s mode change about 916 (66 KB).
- The shaders were compiled and run only by Chrome's ANGLE / SwiftShader; `glslangValidator` is not installed here.

## What is NOT verified (needs the car, `docs/PARKED_TEST_PLAN.md`)
1. **That factory telltales and pop-ups are drawn above our layers (the first parked check).** Nothing on the bench can show this.
2. The real look (brightness, colour, blur, legibility) on the panel; the previews are from a software renderer on a stand-in cluster.
3. The shaders on the KOMBI's GPU. The marks in `docs/BUDGET.md` are other cars'; token, texture-read and uniform counts are under them, **but the ribbon shader (`dial.glsl`) is the heaviest
   thing Neskuchno has ever asked of the GPU** (a loop over the spline for every pixel of two large rectangles, "loop load" 25445 at its largest): it must be watched for frame rate and for a
   restart of the KOMBI at the first Show. It also relies on fp32 `highp` for the knot coordinates (0.5 px steps). If it is too slow, the first things to cut are the shadow passes and the lane loop.
4. The render-side deadman (`u_a` animation) and the cleanup of a client's layers when the socket closes.
5. The drive-mode wire values and the VehicleCondition values (from other projects' notes); an unknown value falls back to manual / holds Show.
6. Whether the speed signal equals BMW's own speedometer reading (BMW's own reads a little above true speed).
7. The cluster-render version on the car (0.8.18+ wanted; an older one drops app layers after ~10 s and allowed 8 layers per client: 6 fits).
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
