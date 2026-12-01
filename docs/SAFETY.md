# Neskuchno - safety: the rules, and where each one lives in the code

Nothing in this document has been run on a car. "Bench" means: against `bench/mock_cluster.js` (a mock of the cluster-render socket), in the
stub head unit (`kit/tools/hu-stub.js`), or in a software WebGL renderer (`tools/render.py`). The rules are enforced by code and the code is
tested on the bench; whether the real cluster-render and the real KOMBI behave as their documents say is what `docs/PARKED_TEST_PLAN.md` is for.

## 1. What the app is and is not

Neskuchno reads a handful of signals through the mgu kit's `signals.watch` and draws six effect layers on the `panel` target (1920x720) through
cluster-render. It does not write to the car, does not talk CAN or diagnostics, and does not add, hide or imitate any warning, Check Control
message or telltale. The speed it shows is the car's value, rounded to a whole km/h, nothing else.

## 2. The rules

| # | Rule | How it is met | Code | Test |
|---|---|---|---|---|
| 1 | Read-only: nothing is written to the car | `app.json` asks for six interfaces with attribute flags `r` / `s` / `rs` only (no `_methods`, no `_broadcasts`, no `w`). `nsk_signals.js` has a whitelist and throws on a field that is not in it; the only call it makes on the kit binding is `watch()`. The kit's `signals.js` is pruned to `{watch, loadConfig, hasNative}`. | `apps/neskuchno/app.json` (`signals`), `shared/nsk_signals.js` (`WHITELIST`, `start()`), `kit/runtime/signals.js` | `safety.test.js`: whitelist equals `app.json`; refuses a non-whitelisted field; only `watch` is used; `build.test.js`: the built manifest has attributes only |
| 2 | No CAN / diagnostic traffic of our own, no coding, no DTC handling, no mileage | Nothing in what ships requires `codings`, `ecu`, `someip`, `smrf-native-cpp` or similar, calls a method of any interface, or contains a diagnostic or coding term. (The kit's `build.py` lists some of those natives as install metadata for every app it builds; our code never loads them. See section 5.) | all own files (`OWN` list in the test) | `safety.test.js`: "nothing in what ships can reach diagnostics, coding, mileage or the car's native modules" |
| 3 | No custom warnings, no fake Check Control or telltales, nothing that hides or mimics a factory warning | The only text Neskuchno draws is the numerals and labels of its own readings (speed, rpm, gear, two temperatures, the mode name) and `NO DATA`. There is no warning glyph, no telltale icon and no coloured lamp in the atlas. The shift cue is a small chevron next to the rpm numeral: it is advisory and uses no BMW warning colour pattern. The predicted redline is an amber hatched band on the tach scale (the tach's own end zone is red hatching); it is advisory, and BMW's own rev limiter is untouched. | `shaders/*.glsl`, `shared/nsk_model.js` (`predictRedline`, `shift` flags), `tools/bake_atlas.py` (the glyph set) | `model.test.js`: shift cue and redline; previews in `preview/` |
| 4 | Essential readings stay out of the factory zones; nothing may cover mandatory telltales | The zones (cowl, gear bracket, eDrive box, bottom telltale strip, belt light, slanted corners, hood curve) are one table, `shared/visible.js`. The layout tables put every reading outside them. No layer rectangle ever reaches y = 652 (the telltale strip is never painted). The background layer cuts the cowl, gear bracket and eDrive windows out with a 6 px margin. The dials may brush a zone with soft glow only (alpha <= 40 of 255); the pixel checker reports every such case. Mode changes involving MOTORSPORT dissolve instead of travelling, because an interpolated arch swept paint through the gear bracket. | `shared/visible.js`, `shared/nsk_model.js` (`GEOM`, `LAY`, `_blend`, `rect`), `shaders/bg.glsl` | `model.test.js` (rects stay in the panel and above y 652; centres of readings out of zones; the MOTORSPORT dissolve), `zones.test.js` (pixel check of every scene and 40 mid-morph scenes: no pixel with alpha >= 48 of any layer in a zone; reading layers have zero pixels in zones) |
| 5 | Layers must not be able to cover pop-ups and telltales | We rely on cluster-render drawing the panel layers below BMW's own telltales and pop-ups. **This is not confirmed on a real car and is the first check of the parked test.** Every layer is `klass: content`. If a pop-up or telltale is ever covered, press Hide: that restores the factory cluster at once. | `shared/nsk_engine.js` (`_build`: `klass: 'content'`) | none possible on the bench: `docs/PARKED_TEST_PLAN.md` step 4 |
| 6 | Per-signal validity and age; stale or missing is a dash or dim, not the last value | `nsk_signals.js` hands the model `null` for anything that is not valid. rpm and speed are valid for 2 s after their last notification (a value of 0 stands while its provider is up, because the car notifies on change); the temperatures for 60 s; state-like signals (gear, drive mode, day / night) need their provider to be up. A lost provider invalidates at once. A `null` is drawn as dashes, an empty dim track and a `NO DATA` label. Out-of-range values (rpm > 9500, speed > 420) are invalid. | `shared/nsk_signals.js` (`LIMITS`, `HOLD_ZERO`, `sig()`, `read()`), `shared/nsk_model.js` (`layoutText`, `_rpmTarget`) | `engine.test.js`: "stale or missing data shows dashes ...", "a standstill value of 0 stands ...", `model.test.js`: "no invented values" |
| 7 | Speed shown is the car's value; only whole-km/h rounding; smoothing only on needles | The speed numeral is `Math.round(speed)` of the signal; the bar under it is its fraction of 260. The only smoothed value is the rpm needle / fill (60 ms exponential approach); the temperatures, gear and speed are never smoothed. | `shared/nsk_model.js` (`step`, `uniforms('read')`) | `engine.test.js`: "speed is the car's value ..."; `model.test.js`: "the speed numeral is the rounded car speed", "the needle is the only smoothed value" |
| 8 | Only signals that exist; where missing, dash or hide, never invent | Nothing is computed from other data to stand in for a missing signal. The drive mode comes from the car; an unknown value falls back to the user's own mode choice (the page says so). The redline prediction is a separate, labelled, advisory marker; without an oil temperature it is simply the ceiling. | `shared/nsk_model.js` (`modeFromDrive`, `predictRedline`) | `model.test.js`: drive-mode mapping, predictive redline, "no invented values" |
| 9 | Drop everything on refused / error, socket loss, vehicle switch-off, a `hello` that lacks what we need, or our own exception; stay off | One function, `failSafe()`, drops every layer, then the assets, removes the listeners, closes the socket and leaves the state `failed`. It is called from: a refused op (except the optional deadman animation), a layer `error` event, the panel target being disabled, a lost connection, a vehicle state of 12 or <= 5 (the switch-off guard, also checked every tick), a `hello` with another backend / no 1920x720 panel / another protocol / no `hello` at all, a connect that is not answered within 5 s, any exception while building or in the draw loop. After a fail-safe nothing reconnects and nothing replays: only the user's next Show builds a fresh scene. | `shared/nsk_engine.js` (`failSafe`, `_teardown`, `_onReady`, `_onRefused`, `_onLayer`, `_onTarget`, `_vehicleChanged`, `_tick`, `show` connect timer) | `engine.test.js` (refused op, layer error, refused uniform, connection lost, vehicle state 12 / 5 / 8, exception in the draw loop, hello variants, no hello, no socket) |
| 10 | A visible Show / Hide control; Hide restores the factory cluster at once | The app page has Show and Hide (`BTN_SHOW`, `BTN_HIDE`). Hide drops all six layers and both assets, then closes the socket (the service also removes a client's layers when the client is gone, per its protocol notes). Hide is not conditional on anything: it works in every state, including `connecting`. | `apps/neskuchno/main.js`, `shared/nsk_engine.js` (`hide`, `_teardown`) | `engine.test.js`: "Hide: every layer and asset dropped, socket closed ..."; `build.test.js`: Show / Hide in the stub head unit |
| 11 | Default OFF after every head-unit boot | The app is `autostart` only so that it reads signals; the engine starts in state `off` and draws nothing until Show. Nothing about Show is stored anywhere. | `apps/neskuchno/main.js` (`background`), `shared/nsk_engine.js` (`start`) | `engine.test.js`: "starts OFF and draws nothing, whatever the car says"; `build.test.js`: "a restart is OFF again ..." |
| 12 | Show is refused while the car is not ready for a new layer | `show()` refuses while the car's vehicle state is off / parked (<= 5), drive-readiness starting (8) or ending (12), or a state we do not know, and (setting `requireVehicleState`, default on) until the car has sent a state at least once. cluster-render's own switch-off guard punishes a layer mapped while the car switches off; this keeps us out of it. | `shared/vehicle_state.js` (`hold`, `drop`), `shared/nsk_engine.js` (`show`) | `engine.test.js`: "Show is refused while ..." |
| 13 | A hung app must not leave the layers up | The render-side deadman: every layer's alpha multiplier `u_a` has an animation `0:1 4200:1 5000:0` that the engine re-arms every 2.5 s. If the app stops (a hang, a stalled event loop), the layers fade out by themselves within about 5 s. If cluster-render refuses the animation, the engine runs without it and the page says `deadman unavailable`. **Unverified on a car** (whether the animation replacement works as documented on iDrive 7 is a parked-test item). | `shared/nsk_engine.js` (`_armDeadman`, `_deadmanOff`, `DEADMAN_KEYS`), `shaders/common.glsl` (`finish`) | `engine.test.js`: deadman refused / off in the settings / re-armed, not stacked |
| 14 | The start-up needle sweep must never run while the car moves | The sweep plays only when speed is 0, the gear stage is P and rpm is unknown or < 1500; it ends the moment any of that stops being true; otherwise the start-up is a plain fade. The replay setting obeys the same rule. | `shared/nsk_engine.js` (`_standstill`, `_startup`, `_stepModel`, `replayStartup`) | `engine.test.js`: "start-up sweep only at a verified standstill in P ...", "the replay setting plays the sweep only when parked" |
| 15 | Budgets that could crash the cluster display | 6 layers (limit in the brief 64, aim 24); 2 assets; 2.13 MiB of pixel memory; the largest shader is 2963 inlined tokens (the ribbon shader; 0.2.0's was 4844 and blanked the whole cluster on its first real run, so `budget.test.js` now keeps it under 3000 tokens, its loop load under a quarter of 0.2.0's and its texture reads at 8 or fewer) against a margin of 7900 (8748 held on one car, 8724 crashed another); at most 8 texture reads (margin 20); at most 20 uniform vectors (margin 20; the ribbon shader 17). The ribbon shader needs fp32 `highp` and declares it. Nothing is sent while nothing changes; the changed uniforms are coalesced at 30 Hz. | `docs/BUDGET.md` (generated), `tools/shader_budget.js` | `budget.test.js` |
| 16 | No bench build ships | The bench hooks (`NSK_BENCH`, `NSK_BENCH_SOCKET`) only redirect the socket, and only together; nothing in `apps/` or `shared/` carries a stub. `dist/` is empty; `kit/tools/build.py` needs the real `oap-sdk`, which the car's mgu Store has and this machine does not. | `shared/nsk_engine.js` (constructor), `test/build.test.js` (the stub SDK exists only in a temp copy) | `safety.test.js`: "no bench leftovers in anything that ships" |
| 17 | Licences and provenance | MIT for our own code; the cluster-render client is the unmodified MPL-2.0 file with its SPDX header; the mgu kit is MIT with its notice; the glyph atlas is baked from Archivo and Jost, both SIL OFL-1.1. Nothing from the GPL reference project (read for facts only) and no theme data from other cluster projects. | `LICENSE`, `NOTICE`, `licenses/` | `safety.test.js`: the MPL file is unmodified; "no GPL reference material ..." |
| 18 | Node 8.16.2 on the head unit | No optional chaining, `??`, object spread, bare `catch {}`, `Object.fromEntries` or `flat`. | `tools/eslint.config.js` (ecmaVersion 2017) | `safety.test.js`: "Node 8 syntax ... and runtime APIs" |

## 3. The zones

All numbers are px on the 1920x720 panel.

| Zone | Rectangle | What BMW draws there |
|---|---|---|
| top cowl | x 730-1190, y 0-128 | telltales, driver camera |
| gear bracket | x 1406-1662, y 262-454 | the selector / gear display |
| eDrive box | x 1770-1920, y 170-265 | the eDrive meter |
| bottom telltale strip | x 560-1520, y 652-720 (BMW's strip: y 660-720 over the whole width) | telltales; the belt light is the rectangle x 587-626, y 663-700 |
| slanted corners | y < 217 - 0.55 * min(x, 1920 - x) | not visible |
| hood curve | `HOOD` table in `shared/visible.js` (measured) | not visible; the larger of the hood and the corner rule is used |

What the checker proves (`tools/zone_check.py`, run by `test/zones.test.js`): each layer of each scene is rendered alone on a transparent canvas
from the app's real GLSL and the uniforms the model produces; no layer has a pixel of alpha >= 48 in a zone; the reading layers (`read`, `gear`,
`temps`) have no pixel at all (alpha >= 6) in a zone; reading layers have no solid pixel outside the visible area; no layer is clipped by its own
rectangle. Soft glow of the two dial layers into a zone (alpha at most 21 of 255, listed by the checker every run) is accepted as decoration and is
reported, not hidden.

What it does not prove: how the real cluster composes our layers with BMW's own; the brightness, blur and colour of the real panel; whether
anything BMW draws is higher than our layers. That is the parked test.

## 4. What we depend on and cannot verify here

1. **cluster-render draws the panel under BMW's telltales and pop-ups** (rule 5). If not, the telltale strip is still never painted by us (no layer
   reaches y = 652), but a pop-up could be covered. Press Hide.
2. **The deadman** (rule 13) and **the cleanup of a client's layers when its socket closes** are as documented in cluster-render's PROTOCOL.md; neither
   has been seen on a car.
3. **The drive-mode wire values** (`FES.statusFESVehicleDynamicSwitchHMI`: 1 sport, 2 motorsport, 3 / 6 / 9 individual, 4 / 5 / 10 comfort, 7 / 8
   efficiency). An unknown value falls back to the user's mode choice. The app's page prints the raw value (`drive mode N`) so the mapping can be
   corrected from a photo.
4. **The `VehicleCondition` values** (1, 2, 3, 5, 7, 8, 10, 12) are from other projects' notes. A value we do not know holds the layers (no new Show)
   and is logged once.
5. **The KOMBI's GPU limits.** The marks are other people's cars (tokens 8748 held / 8724 crashed; texture reads 32 held / 38 restarted). Neskuchno is
   far under both by those counts, **and yet 0.2.0 blanked the whole cluster about 1.5 s after its layers appeared on its first real run** (4844 tokens in its ribbon shader, a heavy per-pixel loop
   over a large rectangle). So the counts above are not a safe limit; the cause is a hypothesis (the KOMBI display service restarting under one heavy shader). 0.2.1 has a much lighter ribbon shader (2963 tokens,
   about one seventh of the loop load) and has not been run on the car. If the cluster restarts, goes dark or flickers after Show, press Hide, and report which mode it was.
6. **The cluster-render version.** An older cluster-render allowed only 8 layers per client and dropped app layers about 10 s after they appeared
   (changelog 0.8.18). 6 layers fits the 8-layer limit; the 10-second drop shows as layers that disappear and come back, which is also a fail-safe.
   The parked test starts with the version check.

## 5. Platform notes

- The kit's `build.py` writes a fixed list of native components (`certmgr`, `codings`, `ecu`, `nare_logging`, `necemapaths`, `personalization`,
  `smrf-native-cpp`, `someip`, `wscpp-client`) into every app's install metadata. That is how the kit works for all its apps; Neskuchno never `require`s any
  of them (tested). It is a possible hardening after a first successful install to trim `codings` and `ecu` from that list in a copy of `build.py`.
  It was not done here because the build could not be run on this machine, and a change to the install metadata that was never built is worse than the
  documented kit default.
- The app is `autostart` so that it can watch signals from boot. Autostart only reads; it draws nothing until the user presses Show.
- The only data the app keeps is its own settings (through the kit). The Show state, and anything about a previous failure, are never stored.
- No network use: the only socket is the local cluster-render unix socket. No files are written by our code.

## 6. If something looks wrong on the car

Press **Hide** (or switch the app off). If the cluster does not return to normal within about a second, that is a STOP condition: see
`docs/PARKED_TEST_PLAN.md`, and do not drive with Neskuchno on until it is understood.
