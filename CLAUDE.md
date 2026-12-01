# Neskuchno: notes for Claude Code

Read this first. It carries the context of the chat that built the project. Then read `STATUS.md`, `docs/SAFETY.md` and `docs/PARKED_TEST_PLAN.md`.

## What this is
A custom instrument-cluster app for a BMW G05 X5 2019 xDrive40i (iDrive 7 / MGU head unit, firmware 07/2020.30, rooted, mgu Store and cluster-render installed).
It draws on the 1920x720 `panel` target through cluster-render effect layers (GLSL ES 1.00) over BMW's own gauges and is installed by mgu Store from a GitHub repository.
Six looks: COMFORT, SPORT, MOTORSPORT, EFFICIENCY, STEALTH, INDIVIDUAL (AUTO follows the car's drive mode). "Neskuchno" is the Russian "нескучно", "not boring".
The look comes from an earlier web prototype ("APEX", React/SVG) that is not part of this repo; here it is re-expressed in shaders and two baked assets (a glyph atlas and a grain tile).
Since 0.2.0 the look is a close port of that prototype: gauges are ribbons (a 71-point centre line carried as 12 spline knots since 0.2.1, a dark channel with the lit part, two stacked glass plates, ticks and
numerals), the type is Archivo (numerals) and Jost (labels), and a mode change is a 1.1 s staggered morph. `STATUS.md` lists what still differs from the prototype and why.
Unofficial hobby project, not affiliated with BMW AG.

## Honest status
- Built and tested on the bench only: a mock of the cluster-render socket (`bench/mock_cluster.js`), the mgu kit's stub head unit, and a software WebGL renderer.
  **Nothing has run on the car.** Never write "works" about the car. Say "passes on the bench".
- **0.2.0 blanked the whole cluster about 1.5 s after its layers appeared, on its first real run.** 0.2.1 is the same app with a much lighter ribbon shader (2963 tokens, loop load about one seventh of
  0.2.0's) and is still unverified on the car. Do not make `shaders/dial.glsl` heavier (`test/budget.test.js` guards it); the likely cause is the KOMBI display service restarting under one heavy shader (a hypothesis).
- `node test/run_all.js` must stay green (68 tests).
- Next steps for the owner: put this repo on GitHub with `mgu-repo.json` at the root, add `owner/repo` (branch `main`) as a source in mgu Store, install, run the parked test in
  `docs/PARKED_TEST_PLAN.md`, send photos and logs back. Then fix what the car shows.

## Layout
- `apps/neskuchno/` app.json, main.js (app page: Show / Hide / Mode), icon.png
- `shared/` nsk_engine.js, nsk_model.js (pure model: what to draw for a set of signals), nsk_signals.js (read-only signal whitelist), nsk_shaders.js (GENERATED),
  nsk_atlas.js (GENERATED), vehicle_state.js (switch-off guard), visible.js (factory zones), cluster_render_client.js (unmodified MPL-2.0)
- `shaders/*.glsl` sources (bg, dial (the spline ribbon, used by both dial layers), read, temps, gear, font, common); `tools/` packing, budgets, previews, zone check; `test/`; `bench/`; `kit/` pruned mgu App Kit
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
The atlas is re-baked with `python3 -I tools/bake_atlas.py` (Archivo and Jost, see `tools/nsk_fonts.py`).

## Hard rules (do not relax without the owner's say-so)
- Read-only: only whitelisted signals through `watch()`. No writes, no coding, no diagnostics, no DTC handling, no custom warnings, no fake Check Control or telltales.
- Starts OFF after every boot. Hide drops every layer. Any refusal, error, lost socket, bad `hello`, switch-off (vehicle state) or exception drops all layers and stays off.
- Stale or missing data shows dashes, never a last value. Speed is the car's own value to the whole km/h, no scaling.
- Factory zones (px on 1920x720): top cowl x730-1190,y0-128; gear bracket about x1406-1662,y262-454; eDrive box x1770-1920,y170-265; bottom telltale strip x560-1520,y652-720
  (nothing is painted from y=652 down); belt light 587-626 x 663-700; slanted glass corners; hood curve. Readings stay out of them (`shared/visible.js`, `tools/zone_check.py`).
- Budgets: at most 64 layers per app (96 total); each shader under about 7.9k inlined tokens (8748 held, 8724 crashed on other cars); now 6 layers, 2 assets, 2.13 MiB, largest shader 2963 (the ribbon shader, loop load 3493 / 1259 at its two largest rectangles; 0.2.0 had 4844 / 25445 / 10039 and blanked the cluster; it has not run on the KOMBI either way; keep it under 3000 tokens, 8 texture reads, and a quarter of 0.2.0's load, as `test/budget.test.js` enforces; it needs fp32 `highp`).
  Measure with `tools/shader_budget.js`.
- cluster-render 0.8.18 or newer is wanted (older ones drop app layers after about 10 s and allowed 8 layers per client).
- Head unit runs Node 8.16.2: no `?.`, no `??`, nothing newer than ES2017 (eslint is configured for it).
- No `oap-sdk` here, so no package is built or shipped; mgu Store builds from source on the car. Never ship a bench/stub build.

## Not verified (needs the car; see STATUS.md)
Factory telltales and pop-ups drawn above our layers (the first and most important check); real look on the panel; shaders on the KOMBI GPU; the render-side deadman
animation; whether 0.2.1 still blanks the cluster; drive-mode raw values and vehicle-state values (taken from other projects' notes); whether the speed signal equals the factory speedometer; the cluster-render version on the car.

## Licensing
Own code MIT (`LICENSE`, "Neskuchno authors"; keep personal names out of repo files). `shared/cluster_render_client.js` is MPL-2.0 with its header kept.
`kit/` is the MIT mgu App Kit. The glyph atlas is baked from Archivo and Jost, both SIL OFL 1.1 (`licenses/`, `NOTICE`). Do not copy code, shaders or themes from other apps. ALMSTRA/idv7lol is GPL-3.0-or-later: its docs may be read for
facts about the cluster, its code must not be copied here.

## Working with the owner
Russian speaker, reads on a phone: reply in Russian, short, lead with the answer, say plainly what is untested. Rejected "boring" designs twice, so visual quality matters.
Do not commit or push unless asked.
