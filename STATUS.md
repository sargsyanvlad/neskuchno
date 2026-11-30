# Neskuchno - STATUS

Updated at every milestone. **Nothing here has run on the car.** "Bench" means: against `bench/mock_cluster.js` (a mock of the cluster-render socket), in
the mgu kit's stub head unit, or in a software WebGL renderer (Chrome / SwiftShader) that draws the app's real GLSL. Never against the real service or the real cluster.

Last full run: `node test/run_all.js` all green (model 12, engine 34, safety 9, build 4, zones 2, budget 4 = 65 tests), eslint (ecmaVersion 2017) clean,
`python3 -I tools/zone_check.py`: 20 scenes, 0 violations, 7 soft-glow notes; 40 mid-morph scenes, 0 violations.

## Milestones

| | State | What it is |
|---|---|---|
| M0 skeleton | DONE (bench) | Engine states off / connecting / on / failed; Show connects and checks `hello`, builds 2 assets + 6 layers; Hide and every failure drop it all; starts OFF after every boot; mock cluster and 34 engine tests. |
| M1 core instrument | DONE (bench) | Six effect layers (bg, dial_l, dial_r, temps, read, gear): speed numeral, tach with rpm fill and gear in the centre, coolant / oil dial and numerals, gear plate, mode name; glyph atlas (Inter, OFL) and grain tile; signals whitelist with per-signal age; dashes / `NO DATA` for anything not valid. |
| M2 modes + morph | DONE (bench) | COMFORT, SPORT, MOTORSPORT, EFFICIENCY, STEALTH, INDIVIDUAL (8 accents, 5 layouts); follow the car's drive mode, else manual; 1.1 s morph between looks; any change involving MOTORSPORT dissolves and re-appears (the arch used to sweep paint through BMW's gear bracket). |
| M3 intelligence | DONE (bench) | Predicted redline from oil temperature (advisory), shift cue near the (predicted) redline in a forward gear, start-up animation (needle sweep only at a verified standstill in P), day / night follow plus Stealth-at-night, brightness; render-side deadman. |
| M4 hardening | DONE (bench) | Tests, budgets (`docs/BUDGET.md`), pixel-level zone check, `docs/SAFETY.md`, `docs/PARKED_TEST_PLAN.md` (RU + EN), README (EN) and README.ru.md, preview sheets and `preview/index.html`, source zip `/home/claude/nsk-cluster.zip`. |

## What was verified on the bench
- 65 automated tests (above): lifecycle, every fail-safe path, hello variants, signals whitelist and read-only scan, validity and age, drive-mode mapping, redline
  formula, shift cue rules, standstill-only sweep, the kit's real `build.py` (against a stub SDK in a temporary copy) and the built app in the stub head unit.
- Zones: every layer of every scene is rendered alone; no pixel of alpha >= 48 in any factory zone; the reading layers have no pixel at all in a zone.
  The two dial layers' soft glow reaches a zone in a few scenes (alpha <= 21 of 255; listed by the checker).
- Budgets: 6 layers, 2 assets, 2.13 MiB pixel memory, largest shader 3841 inlined tokens (margin 7900), 10 texture reads (margin 20), 17 uniform vectors (margin 20);
  steady cruise sends nothing, driving about 90 small messages (5.6 KB) a second, the worst case 316 (20 KB), a 1.1 s mode change about 750 (53 KB).

## What is NOT verified (needs the car, `docs/PARKED_TEST_PLAN.md`)
1. **That factory telltales and pop-ups are drawn above our layers (the first parked check).** Nothing on the bench can show this.
2. The real look (brightness, colour, blur, legibility) on the panel; the previews are from a software renderer on a stand-in cluster.
3. The shaders on the KOMBI's GPU (the marks are other cars'; Neskuchno is far under them).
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
- Mid-morph changes involving MOTORSPORT dissolve instead of interpolating geometry (nothing may sweep through the gear bracket).
- The kit's `build.py` lists native components (`codings`, `ecu`, ...) for every app it builds; our code never uses them (tested). Trimming `codings` / `ecu` from that
  list is a possible hardening after a first successful install; not done because it could not be built here.
- Text layers and hosting are not used (so `hello.text` 0 is fine); the numerals and labels come from a baked glyph atlas sampled by the shaders.
- Hide is unconditional (works in every state). Show is refused while the car is switching on or off, or in a vehicle state we do not know.
- Reading layers (speed, gear, temperatures) keep zero pixels in every factory zone; only the dial layers' soft glow (<= 21/255) may brush a zone.

## Open points / caveats
- Preview colours and glow are those of a software WebGL render; the real panel will differ.
- Log access on the head unit is not known to us; the app page itself shows the status line and the signal line (rpm, speed, oil, coolant, gear, drive mode, vehicle
  state) so photos are enough for the parked test.
- `tools/generated/` holds the intermediate scene files of the preview pipeline; they are regenerated by `tools/make_preview.js`.
