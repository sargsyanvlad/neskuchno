# Neskuchno: notes for Claude Code

Read this first. It carries the context of the chat that built the project. Then read `STATUS.md`, `docs/SAFETY.md` and `docs/PARKED_TEST_PLAN.md`.

## What this is
A custom instrument-cluster app for a BMW G05 X5 2019 xDrive40i (iDrive 7 / MGU head unit, firmware 07/2020.30, rooted, mgu Store and cluster-render installed).
It draws on the 1920x720 `panel` target through cluster-render effect layers (GLSL ES 1.00), and the info block's words through the service's own text layers, over BMW's own gauges, and is installed by mgu Store from a GitHub repository.
Two looks the car picks: M and ID8 SPORT (AUTO follows the car's drive mode: Sport and Sport+ give M (SPORT until Dec 7 2026), everything else ID8 SPORT, mode `ID8M`, since Dec 5 2026 on the owner's word, M on a service without text layers); M is the default and the fallback; every look shows the car's own drive mode.
COMFORT (0.4.0-0.9.0, in the manner of the F95 X5 M's cluster, with shift lights) was **taken out on the owner's word, Dec 5 2026** ("убери тему comfort"): a saved choice of it shows M. SPORT (MOTORSPORT's arch in harder red / blue colours, the boost bar) was **taken out on the owner's word, Dec 7 2026** (0.9.5, "удаляем приборку SPORT"): a saved choice of it shows M. The ribbon layers (`dial_l`, `dial_r`, `shaders/dial.glsl`), which no look drew after that, were **taken out in 0.9.6** (Dec 7 2026): two layers freed, 62 of 64. M (0.5.0, it replaced EFFICIENCY; 0.6.0 redrew it from an M8 photo; **Dec 5 2026 redrawn after the owner's ID7 Sport picture**: boomerang rev counters 0-8 with squared numerals (the owner kept them over the picture's rounder ones),
`6D` over a rail and the speed, corner arcs for the coolant and the oil, the car from above with the tyres' pressures and temperatures in the left wing, the averages' bars in the right one; layer `mgauge`) is the
M cars' own layout (two mirrored rev counters, the gear big over the speed). 0.8.0 adds a warm-up line (minutes until the oil, and the gearbox oil when sent, is warm; a turbo cool-down countdown in P) under the LIMIT chip of every look.
0.9.0 adds four looks, by hand only, drawn in Neskuchno's own way after BMW's own clusters (the owner asked for the designs of a paid closed product, Iterio's Clusters, whose pictures are not public): ID8 (the curved-display
cluster: chevron scales, layer `hexa`; **made larger Dec 6 2026**, "as big as the screen", 0.9.3), ID8 SPORT (mode `ID8M`; **redrawn Dec 6 2026 after the owner's picture "ID8 Sport"**; **Dec 7 2026, 0.9.5: the plate and all on it 1.12 times as large** round the foot of its right end (`IS_K`, `IS_O`; the shader's car-local px divided by 1.12), the drive box, the sign and the cruise marks under its bottom left: a six-sided blue plate with the car from above (since Dec 6 2026 the same car as M's: `shaders/car.glsl`, also in the info block's tyre card) and its tyres (pressure, unit, temperature), `D6` on a black band over the speed, a leaning rev bar 0-8 with RPM x 1000, coolant (50 / 100 / 160) and fuel gauges; no range, trip or now playing in this look; layers `isport` (the plate) and `isrev` (the bar and the gauges)), WHITE RING (**Dec 6 2026, 0.9.3: the four smaller dials larger, no speed limit sign, the speed in the speedometer's middle**; **Dec 7 2026, 0.9.5: the rev counter, the speedometer and boost 1.08 times as large**, about the most a row of five allows without cutting a scale at the panel's edge; a big white-band rev counter in a row of
dials; redrawn Dec 5 2026 after the owner's detailed picture: layer `wring` draws its scales over `rings`' faces); their numerals and readings are text layers, so without text layers they fall back to M. FIVE DIAL (round dials, layer `rings`) was
**taken out on the owner's word, Dec 6 2026** ("удали тему 5 dial", 0.9.2): a saved choice of it shows M, and `rings` is WHITE RING's alone (its needle dials and bars went too).
**0.9.4 (Dec 7 2026): the BC button on the left stalk turns each look's widget to its next page** (`shared/nsk_bc.js` reads `de.bmw.body.Light` IndicatorSteeringColumn(Complete), operationColumnStalks bit 64, a press counted on release under 1 s, a long hold left to BMW; not seen on this car, raw values logged): ID8's info block main / trip / tyres / now playing / off, M's right wing avg / trip / now playing, ID8 SPORT's plate tyres / trip / range / now playing, WHITE RING's left dial fuel / range / trip / tyres / now playing (`PAGES` in the model); dots for 2.6 s after a press; pages saved in the settings as `bcPage` (no settings-screen item), setting `bcButton`; only with text layers and the info block. Pages reuse the info block's twelve text layers (`KEY_MAX` keeps each one's glyph count the same in every look) and the info layer: no new layer.
0.9.0 also shows the cruise control's set speed (the speed limiter's too), the speed limit sign (not in WHITE RING since Dec 6 2026) and the lane keeping (wheel and lane lines; nothing of ours while the car warns) on every look (DisplayDataServer / DisplayDataServer2, optional, layer `assist` + 2 text layers) and gives way to BMW's
assisted driving view (slot 0x111, setting `assistView`): the owner found cruise control and lane keeping not shown under the panel. Four designs over the same geometry
(`DESIGNS`, setting `design`); **Neon** is the owner's pick and the default since 0.6.0 (Bold before). "Neskuchno" is the Russian "нескучно", "not boring".
The look comes from an earlier web prototype ("APEX", React/SVG) that is not part of this repo; here it is re-expressed in shaders and two baked assets (a glyph atlas and a grain tile).
From 0.2.0 to 0.9.5 the look was a close port of that prototype: gauges were ribbons (a 71-point centre line carried as 12 spline knots since 0.2.1, a dark channel with the lit part, two stacked glass plates, ticks and
numerals); since 0.9.6 every look draws with layers of its own and the ribbons are gone. The type is Archivo (numerals) and Jost (labels), and a mode change is a 1.1 s morph (one look's layers fade into the other's, the layout moves). `STATUS.md` lists what still differs from the prototype and why.
Unofficial hobby project, not affiliated with BMW AG.

## Honest status
- Built and tested on the bench: a mock of the cluster-render socket (`bench/mock_cluster.js`), the mgu kit's stub head unit, and a software WebGL renderer.
  Never write "works" about the car. Say "passes on the bench", or say exactly what the car showed.
- What has run on the car: **0.2.0 blanked the whole cluster about 1.5 s after its layers appeared.** 0.2.1 (a much lighter ribbon shader) ran once, parked, about 18 s, Dec 1 2026,
  and did **not** blank it; the owner's video showed the problems 0.3.0 fixes (STATUS.md "What the first run on the car showed"). **0.3.0 to 0.8.0 have not run on the car.** 0.9.0 (the Dec 5 build) ran once, Dec 6 2026, standing in D: one photo, all its readings shown and the cluster not blanked (STATUS.md).
  Keep every shader light (`test/budget.test.js`: under 3000 tokens, 8 texture reads and a quarter of 0.2.0's loop load, the guard 0.2.1 put on the ribbon shader, which went in 0.9.6); the likely cause of the blanking is the KOMBI display service restarting under one heavy shader
  (a hypothesis; cluster-render's author warns of exactly that and advises one small layer per piece).
- `node test/run_all.js` must stay green (118 tests since 0.9.7, `test/bc.test.js` for the BC pages; `test/engine.test.js` has an old timing flake: about one run in four fails a Show / Hide timing assert, rerun it). `test/layout.test.js` is the owner's rule "nothing sits on anything else": every new element gets a box in `layoutBoxes()`.
- The repo is on GitHub (`sargsyanvlad/neskuchno`, branch `main`) and is a source in the owner's mgu Store. Next: install 0.3.0, run `docs/PARKED_TEST_PLAN.md`, send photos and logs back.

## Layout
- `apps/neskuchno/` app.json, main.js (app page: Show / Hide / Mode), icon.png
- `shared/` nsk_engine.js, nsk_model.js (pure model: what to draw for a set of signals, incl. the info block's strings), nsk_signals.js (read-only signal whitelist), nsk_shaders.js (GENERATED),
  nsk_atlas.js (GENERATED), nsk_textfont.js (GENERATED: the info block's Jost distance-field font for the service's text layers), nsk_textfont_m.js (GENERATED, 0.6.0: the M font,
  squared Orbitron numerals at U+E000 + ASCII and Saira words; the scales' numerals and M's readings), vehicle_state.js (switch-off guard),
  nsk_warmup.js (0.8.0: the warm-up / turbo cool-down line, pure, stepped by the model; the only module nsk_model.js requires, the web demo shims it),
  visible.js (factory zones: NEVER_PAINT / NO_READING), nsk_bc.js (0.9.4: the BC button's short presses, read-only), nsk_logbook.js (0.6.0: the app's log read back on the app page, Log button; a health line a minute), cluster_render_client.js (unmodified MPL-2.0; its GPL-3.0 text helper is NOT used)
- `shaders/*.glsl` sources (bg, mside (M's boomerang rev counters, 0.6.0; redrawn Dec 5 2026), mgauge (M's corner arcs, the car, the bars; Dec 5 2026), hexa (ID8, 0.9.0), isport (ID8 SPORT's plate, 0.9.0; Dec 6 2026), isrev (ID8 SPORT's rev bar and gauges, Dec 6 2026), assist (the cruise mark, the limit sign and the lane mark, 0.9.0), rings (WHITE RING's dials, 0.9.0; FIVE DIAL's went Dec 6 2026), wring (WHITE RING's scales and icons), read, temps, gear, info (the info block's plates), shift (M's hairline; COMFORT's shift lights until Dec 5 2026), car (the one car from above, Dec 6 2026: put by the packer only into mgauge, isport and info), font, common; `dial`, the spline ribbon, went in 0.9.6: no look drew it after SPORT went); `tools/` packing, budgets,
  previews, zone check, `bake_textfont.py`, `bake_textfont_m.py`; `test/`; `bench/`; `kit/` pruned mgu App Kit
- `docs/` SAFETY.md (18 rules mapped to code and tests), PARKED_TEST_PLAN.md (RU + EN), BUDGET.md (generated)

## Commands
```
node test/run_all.js                 # everything: model, engine, safety, build, zones, budget
node tools/pack_shaders.js           # after editing shaders/*.glsl
node tools/make_budget_doc.js        # regenerates docs/BUDGET.md (a test fails if it is stale)
node tools/make_zones_svg.js         # docs/zones_1920x720.svg: the native 1920x720 panel with shared/visible.js's zones (a design template)
tools/make_previews.sh               # scenes, zone check (36 scenes + 60 mid-morph), preview/*.png, compare sheets, preview/index.html
node tools/pack_shaders.js && node tools/make_budget_doc.js && node test/run_all.js   # after any shader or model edit, in this order
```
The preview rendering needs Chrome with a software WebGL path; see `tools/render.py`. The compare sheets need the prototype's reference shots (`REF_DIR`, default `/home/claude/ref_shots`).
The atlas is re-baked with `python3 -I tools/bake_atlas.py` (Archivo and Jost, see `tools/nsk_fonts.py`). The info block's font with
`NSK_TEXTFONT=<Jost[wght].ttf of google/fonts ofl/jost> python3 -I tools/bake_textfont.py` (needs Pillow, numpy, scipy, fontTools).
The M font (0.6.0) with `NSK_ORBITRON=<Orbitron[wght].ttf of ofl/orbitron> NSK_SAIRA=<Saira[wdth,wght].ttf of ofl/saira> python3 -I tools/bake_textfont_m.py`.
On a Mac: `NSK_CHROME` (default: Chrome in /Applications) and `NSK_PYTHON` (a Python with playwright, numpy, Pillow) make `tools/render.py` and `test/zones.test.js` run.

## Hard rules (do not relax without the owner's say-so)
- Read-only: only whitelisted signals through `watch()`. No writes, no coding, no diagnostics, no DTC handling, no custom warnings, no fake Check Control or telltales.
- Starts OFF after every boot. Hide drops every layer. Any refusal, error, lost socket, bad `hello`, switch-off (vehicle state) or exception drops all layers and stays off.
- Stale or missing data shows dashes, never a last value. Speed is the car's own value to the whole km/h, no scaling.
- Factory zones (px on 1920x720, `shared/visible.js`): NEVER_PAINT: BMW's bottom strip x560-1520,y652-720 and y660-720 (range, clock, drive mode, the gear letter; nothing is
  painted from y=652 down) and the belt light 587-626 x 663-700. NO_READING: top cowl x730-1190,y0-128 and the right-edge lamps (AUTO H / PARK) x1770-1920,y170-265; slanted
  glass corners; hood curve. Readings stay out of every zone (`tools/zone_check.py`). Since 0.3.0 the background has no windows: BMW's telltales are drawn over the panel
  anyway, and BMW's media / trip widget is taken off screen by the KOMBI while the panel is up (cluster-render's source), so the info block redraws range, tyres, now playing / trip.
- BMW pop-ups: the engine reads the KOMBI slot table (`status`) twice a second and makes every layer transparent while slot 0x201 / 0x202 shows (setting `giveWay`), and since 0.9.0 while slot 0x111 (BMW's assisted driving view: lanes, steering wheel, ACC) shows (setting `assistView`; its row is logged).
- Budgets: at most 64 layers per app (96 total); each shader under about 7.9k inlined tokens (8748 held, 8724 crashed on other cars); now 14 effect layers (hexa, rings, wring, isport, isrev, assist and mgauge only with text layers: 6 without) + 48 text layers (12 of the info block, 16 scale numerals in M and the 0.9.0 looks, 7 of M's readings, 4 of the drive label, the boost (WHITE RING's; M: the gear's number and the rev counters' unit), the warm-up line, the cruise set speed and the limit, 7 of WHITE RING's numerals (M: the tyre temperatures, COOLANT, OIL); **62 of the 64 allowed since 0.9.6 (the ribbons `dial_l` and `dial_r` out; 64 from Dec 6 2026 to 0.9.5): room for two new layers** (0.9.4's BC pages move the info block's text layers); 6 layers without text), 4 assets + 2 fonts, 3.12 MiB; every shader stays under 3000 tokens, 8 texture reads and a quarter of 0.2.0's loop load, as `test/budget.test.js` enforces (0.2.0's ribbon shader had 4844 / loop load 25445 and blanked the cluster, 0.2.1's did not in 18 s); the largest is `wring` (2988 tokens). New pieces go into small layers of their own (`shaders/info.glsl`, `shaders/mside.glsl`, `shaders/mgauge.glsl`, `shaders/hexa.glsl`, `shaders/rings.glsl`, `shaders/wring.glsl`, `shaders/isport.glsl`, `shaders/isrev.glsl`, `shaders/assist.glsl`: no texture read, no loop; a hidden one gets a 1 px rect, alpha 0 and a constant `u_t`, so it sends nothing; a hidden `mside` too) or the service's text layers, never into one large shader.
  Measure with `tools/shader_budget.js`.
- cluster-render 0.8.18 or newer is wanted (older ones drop app layers after about 10 s and allowed 8 layers per client); text layers need 0.8.11+ (hello `text` 1), else no info block.
- New signals go into `nsk_signals.js` WHITELIST and app.json with `_optional` (BMW's installer refuses a whole app for one interface or field the unit lacks); a named instance
  goes into `INSTANCES` and app.json `_instances` (HmiMediaState is `HMI_CID`; "1" makes the installer refuse the app).
- Head unit runs Node 8.16.2: no `?.`, no `??`, nothing newer than ES2017 (eslint is configured for it).
- No `oap-sdk` here, so no package is built or shipped; mgu Store builds from source on the car. Never ship a bench/stub build.
- Raise `version` in `apps/neskuchno/app.json` with every change meant for the car: the ID8 SPORT redraw was merged with the version left at 0.9.0 and mgu Store did not bring it to the car (Dec 6 2026).

## Not verified (needs the car; see STATUS.md)
Whether BMW's own turn box shows over the panel during a CarPlay route (the owner navigates with CarPlay; no arrows of ours, 0.9.7 logs `KOMBI slots shown` and the panel target's `guide_disabled`, test plan step 12);
BMW's pop-ups over our layers and the give-way (the first check of 0.3.0); real look on the panel; 0.6.0's mside layer and second font on the KOMBI; whether the car sends the sport display's boost (0.7.0) and its scaling; whether it sends the engine torque and the gearbox oil (0.8.0, the warm-up line) and their scalings, and whether the warm-up estimate and the turbo cool-down estimate feel right; the four 0.9.0 looks (hexa, rings, wring, isport and isrev layers; ID8 SPORT redrawn Dec 6 2026) and M's mgauge layer (Dec 5 2026; 62 layers in all since 0.9.6, 64 from Dec 6 to 0.9.5) on the KOMBI; whether the car sends the BC button in de.bmw.body.Light (0.9.4) and whether BMW's own BC page changes with it; whether the car sends the tyre temperatures (TPMS statusTyreTemperature, raw - 40 assumed; the raw message is logged) and the temperature unit; whether the car fills DisplayDataServer(2) (cruise set speed and state, the limit sign) and the decoding (raw values are logged); whether the KOMBI shows the assisted driving view in slot 0x111 on this car and the give-way to it; 0.3.0's new pieces on the KOMBI GPU (the info plates,
the text layers) and a long run; the render-side deadman animation; the info block's signals on this car (TPMS, KombiIF, HmiMediaState; which trip computer BC1 is); whether the
speed moves while driving and equals the factory speedometer; drive-mode raw values and vehicle-state values (taken from other projects' notes); the cluster-render version on the car.

## Licensing
Own code MIT (`LICENSE`, "Neskuchno authors"; keep personal names out of repo files). `shared/cluster_render_client.js` is MPL-2.0 with its header kept.
`kit/` is the MIT mgu App Kit. The glyph atlas is baked from Archivo and Jost, the info block's text font from Jost, and the M font from Orbitron and Saira, all SIL OFL 1.1 (`licenses/`, `NOTICE`; Orbitron is a Reserved Font Name: never present the baked font under it). Do not copy code, shaders or themes from other apps. ALMSTRA/idv7lol is GPL-3.0-or-later: its docs may be read for
facts about the cluster, its code must not be copied here.

## Working with the owner
Russian speaker, reads on a phone: reply in Russian, short, lead with the answer, say plainly what is untested. Rejected "boring" designs twice, so visual quality matters.
Do not commit or push unless asked.
