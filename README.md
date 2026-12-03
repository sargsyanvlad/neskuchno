# Neskuchno

*"Neskuchno" is the Russian "нескучно", "not boring".*

A custom instrument-cluster app for the BMW G05 X5 (iDrive 7) with six modes, drawn on the 1920x720 cluster panel through
cluster-render (the cluster service of the idrive-apps project) and installed by mgu Store. Russian summary: [README.ru.md](README.ru.md).

> **Unofficial.** An independent hobby project, not affiliated with, endorsed by or connected to BMW AG. BMW and the names of its models are trademarks of their owners and are used here only to say which car this is for.

> **Status: 0.8.0, not verified on a car.** Everything here was built and tested on the bench: a mock of the cluster-render socket, the mgu kit's stub head unit, and
> a software WebGL renderer that draws the app's real shaders. The pictures in `preview/` are not photos of a car. What must be checked on the car, and in what
> order, is in [docs/PARKED_TEST_PLAN.md](docs/PARKED_TEST_PLAN.md). Read [docs/SAFETY.md](docs/SAFETY.md) before the first Show.
>
> **What the car has shown so far:** 0.2.0 blanked the whole cluster about 1.5 s after its first Show. 0.2.1 (a much lighter ribbon shader) ran once, parked, for about 18 s and
> did not blank it. 0.3.0 fixed what that run showed (windows with bits of BMW's gauges, a dead right ribbon, an unreadable LIMIT line, BMW's media / tyre / trip widget gone);
> 0.3.0 to 0.8.0 have not been run on the car yet. If the cluster goes dark, press Hide, wait, and report.

![COMFORT: the APEX web prototype above, this app below](preview/compare_comfort.png)

(The APEX web prototype above, this app's real shaders below. Every mode is in [preview/compare_all.png](preview/compare_all.png); open `preview/index.html` for
every scene. What still differs from the prototype is listed in [STATUS.md](STATUS.md).)

## What it does

| Mode | Look | Follows the car's drive mode |
|---|---|---|
| COMFORT | in the manner of BMW's M cars' cluster: black, thin white scales, the speedometer (0-280, a numeral every 40) on the left and the rev counter on the right, the speed and the gear big in their bowls, shift lights at the top (no BMW logo) | Comfort, Comfort+, Individual, Eco Pro, Adaptive |
| SPORT | an arch across the top with the big gear on the left, the boost bar on the right, in hard colours: a black-red floor, electric blue and violet segments, a red end | Sport, Sport+ |
| M | the M cars' own cluster, measured on an F92 M8 photo (0.6.0): two mirrored boomerang rev counters with a white rim divided at every 1000 rpm, the M8's squared numerals, the gear big in the middle over a hairline and the speed, side screens: coolant and oil bars on the left, the info block on the right (no M logo) | by hand only (0.5.0, it replaced EFFICIENCY) |

Every look shows the car's own drive mode (COMFORT, INDIVIDUAL, ECO PRO, SPORT PLUS ...) and `· S` / `· M` when the gearbox is in its sport / manual programme (0.7.0).

- Always on screen: speed (large, in a shelf with a thin speed bar, and a ribbon as a speedometer, 0-350 km/h; in M both ribbons are rev counters), rpm on a ribbon (an rpm number and the rpm
  fill), the gear with the D / M / S selector, coolant and oil temperatures (two rows: number and a thin bar), the mode name.
- **Info block** (0.3.0) under the speed: range and average consumption, the four tyre pressures in the car's unit, and now playing (title and artist, Latin or Cyrillic) or,
  when nothing plays, the trip. BMW's own widget with this data is taken off screen by the cluster while the panel is up, so the block redraws it from the car's signals,
  with the service's text layers. A dash where there is no data.
- **Warm-up line** (0.8.0) under the LIMIT chip (in COMFORT under the temperatures): `WARM-UP · 12 MIN LEFT` while the oil (and the gearbox oil, when the car
  sends it) warms up, from the rate it warms at; `READY` when it is warm (where the cold-oil limit ends, 83 °C at a 6500 ceiling; a tick on the oil bar marks it).
  In P after a hard drive, `TURBO COOL-DOWN · 1:58`: an estimate from the load, advice only. Setting `warmup`.
- **Designs** (setting `design`): Neon (the default since 0.6.0: glowing), Bold (easiest to read), Classic and APEX (closest to the prototype), over the same layout. Nothing overlaps anything
  in any mode or design (`test/layout.test.js`).
- **Gives way to BMW's pop-ups**: while the cluster shows a pop-up of its own, every layer of Neskuchno turns see-through, and comes back 1.5 s after it.
- The look is the APEX web prototype's: the ribbons, the plates, the lit segments and ticks, the numerals, the mode label under the top cowl, the dark vignetted floor.
  Between modes the ribbons morph into each other in 1.1 s (no cross-fade; every frame stays out of BMW's zones).
- **Mode follows the car's drive mode** where the car sends one; otherwise (or on your choice) the mode you pick with the Mode button.
- **Predicted redline**: an amber strip on the tach that comes down when the oil is cold or very hot, with a small `LIMIT 4250 COLD OIL` line under the rpm. It is advisory only; BMW's own limiter is untouched.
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
  then creates 2 small assets and 6 effect layers (background, two ribbon dials, temperatures, speed, gear) and pushes changed uniforms at up to 30 Hz.
  Anything unexpected drops everything and stays off (`failSafe`).
- `shared/nsk_model.js` is pure: drive mode, readings and clock in, uniforms out. `shared/nsk_signals.js` reads six interfaces through the kit's
  `signals.watch`, nothing else, with an age limit per signal. `shared/vehicle_state.js` keeps the app from starting a layer while the car is switching on or off.
- `shaders/*.glsl` are GLSL ES 1.00, packed into `shared/nsk_shaders.js` by `tools/pack_shaders.js`; `shared/nsk_atlas.js` is the glyph atlas baked by
  `tools/bake_atlas.py` from Archivo and Jost (SIL OFL 1.1).
- Budgets (measured on the bench, see [docs/BUDGET.md](docs/BUDGET.md)): 6 layers, 2 assets, 2.1 MiB pixel memory, largest shader 2963 tokens, at most 8 texture reads, at most 20 uniform vectors (the ribbon shader 17). The ribbon shader is still the heaviest piece of GPU work and has never run on the KOMBI.

## Develop

Node 8.16.2 syntax everywhere (the head unit's version). On a machine with a recent Node and Python 3:

```
node test/run_all.js                 # model, engine (mock cluster-render), safety, kit build + stub head unit, zones (pixel check), budget
tools/make_previews.sh               # scenes -> preview/*.png, the zone check (also on 40 mid-morph scenes), the compare sheets, preview/index.html
node tools/pack_shaders.js           # after editing shaders/*.glsl
node tools/make_budget_doc.js        # regenerates docs/BUDGET.md
```
`tools/render.py` needs Playwright with Chrome (software WebGL). The compare sheets need the web prototype's reference shots (`REF_DIR`, default `/home/claude/ref_shots`); without them `make_previews.sh` leaves the old sheets alone. The kit's real build (`kit/tools/build.py`) needs `oap-sdk`; `test/build.test.js` runs it
against a stub SDK in a temporary copy to check `app.json` and the manifest, and the stub never leaves that copy.

## Licences
Our code: MIT (`LICENSE`). `shared/cluster_render_client.js`: MPL-2.0, unmodified, with its SPDX header (`licenses/MPL-2.0.txt`). `kit/`: the mgu app kit,
MIT (`licenses/MIT-mgu-app-kit.txt`); two small helpers adapted from MIT code (`licenses/MIT-bimmer-lab.txt`). Archivo and Jost (the baked glyph atlas): SIL OFL 1.1 (`licenses/OFL-Archivo.txt`, `licenses/OFL-Jost.txt`). See `NOTICE`.
