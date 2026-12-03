# Neskuchno: notes for Claude Code

Read this first. It carries the context of the chat that built the project. Then read `STATUS.md`, `docs/SAFETY.md` and `docs/PARKED_TEST_PLAN.md`.

## What this is
A custom instrument-cluster app for a BMW G05 X5 2019 xDrive40i (iDrive 7 / MGU head unit, firmware 07/2020.30, rooted, mgu Store and cluster-render installed).
It draws on the 1920x720 `panel` target through cluster-render effect layers (GLSL ES 1.00), and the info block's words through the service's own text layers, over BMW's own gauges, and is installed by mgu Store from a GitHub repository.
Three looks since 0.7.0: COMFORT, SPORT, M (AUTO follows the car's drive mode: Sport and Sport+ give SPORT, everything else COMFORT; M only by hand); every look shows the car's own drive mode. COMFORT (0.4.0) is drawn in the manner of BMW's M cars' cluster
(F95 X5 M: speed 0-350 left, rpm right, shift lights), without any BMW logo; SPORT has MOTORSPORT's arch in harder red / blue colours; M (0.5.0, it replaced EFFICIENCY; 0.6.0 redrew it from an M8 photo: boomerang rev counters with a divided rim, squared numerals, side screens) is the
M cars' own layout (F92 M8 / F90 M5: two mirrored rev counters, the gear big over the speed, temperatures left, the info block right). 0.8.0 adds a warm-up line (minutes until the oil, and the gearbox oil when sent, is warm; a turbo cool-down countdown in P) under the LIMIT chip of every look. Four designs over the same geometry
(`DESIGNS`, setting `design`); **Neon** is the owner's pick and the default since 0.6.0 (Bold before). "Neskuchno" is the Russian "нескучно", "not boring".
The look comes from an earlier web prototype ("APEX", React/SVG) that is not part of this repo; here it is re-expressed in shaders and two baked assets (a glyph atlas and a grain tile).
Since 0.2.0 the look is a close port of that prototype: gauges are ribbons (a 71-point centre line carried as 12 spline knots since 0.2.1, a dark channel with the lit part, two stacked glass plates, ticks and
numerals), the type is Archivo (numerals) and Jost (labels), and a mode change is a 1.1 s staggered morph. `STATUS.md` lists what still differs from the prototype and why.
Unofficial hobby project, not affiliated with BMW AG.

## Honest status
- Built and tested on the bench: a mock of the cluster-render socket (`bench/mock_cluster.js`), the mgu kit's stub head unit, and a software WebGL renderer.
  Never write "works" about the car. Say "passes on the bench", or say exactly what the car showed.
- What has run on the car: **0.2.0 blanked the whole cluster about 1.5 s after its layers appeared.** 0.2.1 (a much lighter ribbon shader) ran once, parked, about 18 s, Dec 1 2026,
  and did **not** blank it; the owner's video showed the problems 0.3.0 fixes (STATUS.md "What the first run on the car showed"). **0.3.0 to 0.8.0 have not run on the car.**
  Do not make `shaders/dial.glsl` heavier (`test/budget.test.js` guards it); the likely cause of the blanking is the KOMBI display service restarting under one heavy shader
  (a hypothesis; cluster-render's author warns of exactly that and advises one small layer per piece).
- `node test/run_all.js` must stay green (98 tests; `test/engine.test.js` has an old timing flake: about one run in four fails a Show / Hide timing assert, rerun it). `test/layout.test.js` is the owner's rule "nothing sits on anything else": every new element gets a box in `layoutBoxes()`.
- The repo is on GitHub (`sargsyanvlad/neskuchno`, branch `main`) and is a source in the owner's mgu Store. Next: install 0.3.0, run `docs/PARKED_TEST_PLAN.md`, send photos and logs back.

## Layout
- `apps/neskuchno/` app.json, main.js (app page: Show / Hide / Mode), icon.png
- `shared/` nsk_engine.js, nsk_model.js (pure model: what to draw for a set of signals, incl. the info block's strings), nsk_signals.js (read-only signal whitelist), nsk_shaders.js (GENERATED),
  nsk_atlas.js (GENERATED), nsk_textfont.js (GENERATED: the info block's Jost distance-field font for the service's text layers), nsk_textfont_m.js (GENERATED, 0.6.0: the M font,
  squared Orbitron numerals at U+E000 + ASCII and Saira words; the scales' numerals and M's readings), vehicle_state.js (switch-off guard),
  nsk_warmup.js (0.8.0: the warm-up / turbo cool-down line, pure, stepped by the model; the only module nsk_model.js requires, the web demo shims it),
  visible.js (factory zones: NEVER_PAINT / NO_READING), nsk_logbook.js (0.6.0: the app's log read back on the app page, Log button; a health line a minute), cluster_render_client.js (unmodified MPL-2.0; its GPL-3.0 text helper is NOT used)
- `shaders/*.glsl` sources (bg, dial (the spline ribbon: tach left, speedometer right; swapped in COMFORT), mside (M's boomerang rev counters and side screens, 0.6.0), read, temps, gear, info (the info block's plates), shift (COMFORT's shift lights, M's hairline), font, common); `tools/` packing, budgets,
  previews, zone check, `bake_textfont.py`, `bake_textfont_m.py`; `test/`; `bench/`; `kit/` pruned mgu App Kit
- `docs/` SAFETY.md (18 rules mapped to code and tests), PARKED_TEST_PLAN.md (RU + EN), BUDGET.md (generated)

## Commands
```
node test/run_all.js                 # everything: model, engine, safety, build, zones, budget
node tools/pack_shaders.js           # after editing shaders/*.glsl
node tools/make_budget_doc.js        # regenerates docs/BUDGET.md (a test fails if it is stale)
tools/make_previews.sh               # scenes, zone check (20 scenes + 40 mid-morph), preview/*.png, compare sheets, preview/index.html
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
- BMW pop-ups: the engine reads the KOMBI slot table (`status`) twice a second and makes every layer transparent while slot 0x201 / 0x202 shows (setting `giveWay`).
- Budgets: at most 64 layers per app (96 total); each shader under about 7.9k inlined tokens (8748 held, 8724 crashed on other cars); now 9 effect layers + 39 text layers (12 of the info block, 16 scale numerals in COMFORT and M, 7 of M's readings, 4 of the drive label, SPORT's boost and the warm-up line; 8 layers without text), 4 assets + 2 fonts, 3.12 MiB; every shader stays under 3000 tokens; the largest is the ribbon shader (under 3000 tokens; 0.2.0 had 4844 / loop load 25445 and blanked the cluster, 0.2.1 did not in 18 s; keep it under 3000 tokens, 8 texture reads, and a quarter of 0.2.0's load, as `test/budget.test.js` enforces; it needs fp32 `highp`). New pieces go into small layers of their own (`shaders/info.glsl`, `shaders/mside.glsl`: no texture read, no loop) or the service's text layers, never into the ribbon shader.
  Measure with `tools/shader_budget.js`.
- cluster-render 0.8.18 or newer is wanted (older ones drop app layers after about 10 s and allowed 8 layers per client); text layers need 0.8.11+ (hello `text` 1), else no info block.
- New signals go into `nsk_signals.js` WHITELIST and app.json with `_optional` (BMW's installer refuses a whole app for one interface or field the unit lacks); a named instance
  goes into `INSTANCES` and app.json `_instances` (HmiMediaState is `HMI_CID`; "1" makes the installer refuse the app).
- Head unit runs Node 8.16.2: no `?.`, no `??`, nothing newer than ES2017 (eslint is configured for it).
- No `oap-sdk` here, so no package is built or shipped; mgu Store builds from source on the car. Never ship a bench/stub build.

## Not verified (needs the car; see STATUS.md)
BMW's pop-ups over our layers and the give-way (the first check of 0.3.0); real look on the panel; 0.6.0's mside layer and second font on the KOMBI; whether the car sends the sport display's boost (0.7.0) and its scaling; whether it sends the engine torque and the gearbox oil (0.8.0, the warm-up line) and their scalings, and whether the warm-up estimate and the turbo cool-down estimate feel right; 0.3.0's new pieces on the KOMBI GPU (the lit right ribbon, the info plates,
the text layers) and a long run; the render-side deadman animation; the info block's signals on this car (TPMS, KombiIF, HmiMediaState; which trip computer BC1 is); whether the
speed moves while driving and equals the factory speedometer; drive-mode raw values and vehicle-state values (taken from other projects' notes); the cluster-render version on the car.

## Licensing
Own code MIT (`LICENSE`, "Neskuchno authors"; keep personal names out of repo files). `shared/cluster_render_client.js` is MPL-2.0 with its header kept.
`kit/` is the MIT mgu App Kit. The glyph atlas is baked from Archivo and Jost, the info block's text font from Jost, and the M font from Orbitron and Saira, all SIL OFL 1.1 (`licenses/`, `NOTICE`; Orbitron is a Reserved Font Name: never present the baked font under it). Do not copy code, shaders or themes from other apps. ALMSTRA/idv7lol is GPL-3.0-or-later: its docs may be read for
facts about the cluster, its code must not be copied here.

## Working with the owner
Russian speaker, reads on a phone: reply in Russian, short, lead with the answer, say plainly what is untested. Rejected "boring" designs twice, so visual quality matters.
Do not commit or push unless asked.
