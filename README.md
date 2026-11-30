# Neskuchno

*"Neskuchno" is the Russian "нескучно", "not boring".*

A custom instrument-cluster app for the BMW G05 X5 (iDrive 7) with six modes, drawn on the 1920x720 cluster panel through
cluster-render (the cluster service of the idrive-apps project) and installed by mgu Store. Russian summary: [README.ru.md](README.ru.md).

> **Unofficial.** An independent hobby project, not affiliated with, endorsed by or connected to BMW AG. BMW and the names of its models are trademarks of their owners and are used here only to say which car this is for.

> **Status: not run on a car.** Everything here was built and tested on the bench only: a mock of the cluster-render socket, the mgu kit's stub head unit, and
> a software WebGL renderer that draws the app's real shaders. The pictures in `preview/` are not photos of a car. What must be checked on the car, and in what
> order, is in [docs/PARKED_TEST_PLAN.md](docs/PARKED_TEST_PLAN.md). Read [docs/SAFETY.md](docs/SAFETY.md) before the first Show.

![modes](preview/sheet_1.png)

(Open `preview/index.html` for every scene, with a switch that outlines BMW's own zones.)

## What it does

| Mode | Look | Follows the car's drive mode |
|---|---|---|
| COMFORT | two round dials, cool blue | Comfort |
| SPORT | slanted "bridge" dials, ember | Sport |
| MOTORSPORT | one wide arch across the top, numerals large | Sport Expert / Motorsport |
| EFFICIENCY | slim flowing rings, teal | Eco Pro |
| STEALTH | hairlines and amber numerals only | manual, or automatically at night |
| INDIVIDUAL | a layout and an accent colour of your choice | Individual |

- Always on screen: speed (large), rpm on the tach dial with the gear in its centre, coolant and oil temperatures, the mode name.
- **Mode follows the car's drive mode** where the car sends one; otherwise (or on your choice) the mode you pick with the Mode button.
- **Predicted redline**: an amber band on the tach that comes down when the oil is cold or very hot. It is advisory only; BMW's own limiter is untouched.
- **Shift cue**: a small chevron near the (predicted) redline in a forward gear.
- **Start-up animation**: a light sweep, the dials draw in; the needle sweeps once, only when the car is verified parked (speed 0, P).
- **Day / night**: dims with the car's own signal; the Stealth-at-night option switches to STEALTH.
- A missing or stale reading is never shown as a number: dashes, an empty dim track, `NO DATA`.
- Speed is the car's value to the whole km/h. Only the rpm needle is smoothed.

## What it does not do

It writes nothing to the car and adds no warnings, telltales or messages of its own. It keeps its readings out of BMW's own zones (the top cowl, the
gear bracket, the eDrive box, the bottom telltale strip), and it never paints the bottom strip at all. See [docs/SAFETY.md](docs/SAFETY.md).

## Install (mgu Store)

You need cluster-render **0.8.18 or newer** and mgu Store.
1. In mgu Store add a source with this repository (or put the folder in a repository of your own and add that).
2. Install **Neskuchno**. The Store builds it on the car with the real `oap-sdk`. This machine has no `oap-sdk`, so no package is shipped: the repository
   is the source, in the layout the kit expects (`mgu-repo.json`, `apps/neskuchno/`, `shared/`, `kit/`).
3. Open the app. It starts **OFF** after every boot. **Show** draws Neskuchno on the cluster, **Hide** gives BMW's own cluster back at once, **Mode** cycles
   AUTO / COMFORT / SPORT / MOTORSPORT / EFFICIENCY / STEALTH / INDIVIDUAL, **All settings** has the rest.

Then follow `docs/PARKED_TEST_PLAN.md`, parked, before using it on the road.

### Settings
Mode follows (car / my choice), my mode, Individual layout and accent colour, Stealth at night, Day / night (auto / day / night), Brightness (40-100 %),
tachometer maximum (6000 / 7000 / 8000), redline (advisory) 5500-7000, predictive redline on / off, shift cue margin, play the start-up now (parked only),
render-side deadman on / off, wait for the vehicle state on / off. The defaults are the safe ones.

## How it works

- `shared/nsk_engine.js` connects to the cluster-render socket only when you press Show, checks the service's `hello` (iDrive 7, a 1920x720 panel, protocol 1),
  then creates 2 small assets and 6 effect layers (background, two dials, temperatures, speed, gear) and pushes changed uniforms at up to 30 Hz.
  Anything unexpected drops everything and stays off (`failSafe`).
- `shared/nsk_model.js` is pure: drive mode, readings and clock in, uniforms out. `shared/nsk_signals.js` reads six interfaces through the kit's
  `signals.watch`, nothing else, with an age limit per signal. `shared/vehicle_state.js` keeps the app from starting a layer while the car is switching on or off.
- `shaders/*.glsl` are GLSL ES 1.00, packed into `shared/nsk_shaders.js` by `tools/pack_shaders.js`; `shared/nsk_atlas.js` is the glyph atlas baked by
  `tools/bake_atlas.py` from Inter (OFL).
- Budgets (measured on the bench, see [docs/BUDGET.md](docs/BUDGET.md)): 6 layers, 2 assets, 2.1 MiB pixel memory, largest shader 3841 tokens, 10 texture reads.

## Develop

Node 8.16.2 syntax everywhere (the head unit's version). On a machine with a recent Node and Python 3:

```
node test/run_all.js                 # model, engine (mock cluster-render), safety, kit build + stub head unit, zones (pixel check), budget
node tools/make_preview.js && python3 -I tools/render.py --sheets && python3 -I tools/zone_check.py && node tools/make_preview_html.js
node tools/pack_shaders.js           # after editing shaders/*.glsl
node tools/make_budget_doc.js        # regenerates docs/BUDGET.md
```
`tools/render.py` needs Playwright with Chrome (software WebGL). The kit's real build (`kit/tools/build.py`) needs `oap-sdk`; `test/build.test.js` runs it
against a stub SDK in a temporary copy to check `app.json` and the manifest, and the stub never leaves that copy.

## Licences
Our code: MIT (`LICENSE`). `shared/cluster_render_client.js`: MPL-2.0, unmodified, with its SPDX header (`licenses/MPL-2.0.txt`). `kit/`: the mgu app kit,
MIT (`licenses/MIT-mgu-app-kit.txt`); two small helpers adapted from MIT code (`licenses/MIT-bimmer-lab.txt`). Inter: SIL OFL 1.1 (`licenses/OFL-Inter.txt`). See `NOTICE`.
