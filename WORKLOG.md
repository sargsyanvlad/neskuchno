# WORKLOG (v0.2.0 visual port of the APEX prototype; v0.2.1 lighter shader; v0.3.0 after the first run on the car; v0.4.0 designs, SPORT, no overlaps; v0.5.0 M; v0.6.0 M as on the M8; v0.7.0 three looks; v0.8.0 the warm-up line)

Short, updated at each milestone. The owner compared v0.1.0 previews with the web prototype and said they do not correspond; this round ports the look.

## M1 - reference shots + analysis: DONE
- 36 prototype shots in `/home/claude/ref_shots/` (6 modes x idle / cruise / cruise-night / redline / cold oil / hot oil), made by `/tmp/work/shot_ref.py`, `shot_ref2.py`
  (own scripts, outside the prototype's tests folder). Metadata of every shot (rpm, speed, gear, oil, redline) in `/tmp/work/ref_meta.json`.
- Design language read from `src/engine/geometry.ts`, `track.ts`, `src/theme/tokens.ts`, `src/cluster/*`:
  - a gauge is a *ribbon*: a centre line of 71 points (one per 100 rpm), a dark channel (24 px comfort / 40 sport) with the lit part, three stacked translucent
    "titanium" plates around it (pads 88/58/28 px out, 26/17/9 in, tapered at the ends) with white hairline edges, fine ticks + numerals on the inside;
  - per look the centre line is: COMFORT superellipse n 2.5 (C shape), SPORT a six-point chamfered polyline (hatched slanted segments), MOTORSPORT a long shallow
    arch across the top (aux: a vertical bar), EFFICIENCY an S-shaped bezier (thin channel, strong taper), STEALTH the comfort contour as a hairline;
  - type: Archivo (variable width / weight; speed 300/72 comfort, 420/62 sport, 500/66 motor, 220/84 eff), Jost 500 uppercase with 0.34 em tracking for labels;
  - palette: graphite-blue floor with a radial vignette, a faint accent spot behind the speed, brushed-metal soft-light grain, two thin vertical rim lights at the panel edges;
    accents per mode (tokens.ts) pulled toward the ambient colour (default #7fb2ff) so the *rendered* accents are softer than the token values;
  - the default state of the prototype is night (day = false): lit elements x0.64, floor x0.5; day: floor x1.35.
- Collisions with factory zones in the prototype composition (to be adapted, listed in STATUS.md): mode tray at y 55-98 (cowl), MOTORSPORT bar across the cowl,
  MOTORSPORT vertical bar through the eDrive box, right-hand readouts (range / rows / big gear) inside the gear bracket, right ribbon plates into the eDrive box.


## M2 - atlas rebake + licences: DONE
- `tools/nsk_fonts.py` instantiates Archivo (wght / wdth) and Jost (wght) from the variable fonts; `tools/bake_atlas.py` bakes the 1024x1024 R8 signed-distance atlas (numerals, P R N D M S E -,
  label strips as fixed rectangles); `licenses/OFL-Archivo.txt`, `OFL-Jost.txt`, `NOTICE`, README, SAFETY row 17 and CLAUDE.md name them (Inter is gone).

## M3/M4 - model, shaders, per-mode look: mostly done (details in STATUS.md at the end)
- shared/nsk_model.js rewritten: 71-point prototype tracks as 16 spline knots (two coordinates packed per float, 0.5 px), style tables, per-index stagger morph (1.1 s), prototype palette (resolveTheme, ambient #7fb2ff), per-mode layout.
- shaders: dial.glsl (spline ribbon, 18 uniform vectors, 4.8k tokens), bg / read / gear / temps rewritten. Zone check 0 violations (20 scenes + 40 mid-morph scenes); budget under all margins.
- tests updated to the new uniform interface (model, engine); traffic worst case brought under its limit by fixed-pitch digit layouts.

## M5 - previews and compare sheets: DONE
- `tools/make_previews.sh` runs everything. `preview/` is 26 files, about 5.7 MB: 13 scene pictures (1280 px, faint zone outlines + the legend line, no fake telltales or gear text), `startup.png`
  (four frames), three `*_zones.png`, `atlas.png`, `compare_<mode>.png` x6 and `compare_all.png` (prototype on top, app below, cruise by day), `index.html`. Palette PNGs (160 / 128 colours).
- Last visual fixes: the LIMIT chip is one line now (it used to run into the RPM label) and takes the palette's zoneB colour like the prototype; the MOTORSPORT temperature rows sit 34 px lower
  (they collided with the arch numeral 5); the INDIVIDUAL compare uses the SPORT layout, as the prototype's shot does.

## M6 - version, docs, zip: DONE
- Version 0.2.0 (`apps/neskuchno/app.json`, `test/build.test.js`); README.md, README.ru.md, STATUS.md, CLAUDE.md, docs/SAFETY.md row 17 updated; docs/BUDGET.md regenerated.
- `node test/run_all.js`: 67 tests green; eslint ecmaVersion 2017 clean; zone check 0 violations (20 scenes + 40 mid-morph scenes).
- Source zip `/home/claude/neskuchno.zip`; the tests were run again from a clean extraction.

## 0.2.1 - a lighter ribbon shader after the first real run: DONE on the bench, unverified on the car
- The owner ran 0.2.0 on the car for the first time: the whole cluster went blank about 1.5 s after the layers appeared. Working hypothesis: the KOMBI display service restarted under one heavy shader
  (cf. idrive7-apps #120 in the ALMSTRA docs). Not proven; 0.2.1 only removes work.
- Measured with `tools/shader_budget.js` (0.2.0 -> 0.2.1): ribbon tokens 4844 -> 2963; `dial_l` loop load 25445 -> 3493 (rectangle 1726x652 -> 1666x623 at its largest); `dial_r` 10039 -> 1259;
  texture reads (temps / read / gear) 10 / 10 / 14 -> 6 / 6 / 8; ribbon uniforms 18 -> 17. v0.1.0 for scale: 3841 tokens, 2583 / 1096.
- `shaders/dial.glsl` rewritten: no shadows, two plates instead of three, no lane loop (the right ribbon has no lit lane), 12 knots (was 16; SPORT pins [0,4,5,6,7,11] so no corner sits on a numeral),
  one nearest-chord pass plus 3 Gauss-Newton steps on one span (smooth spans extend 0.3 past their knots so span choice leaves no step), early exit outside the plates' reach, fewer ticks / hairlines,
  numerals placed with the local frame and the curvature of the span, cheaper `put()`; `num3` / `num4` read only the nearest slot's glyph.
- `shared/nsk_model.js`: NK = 12, `reachOf` / `extent` / `knotBox` / `morphExtent` (rectangles from the knot boxes plus the largest style reach of the blend, so nothing is cut off mid-morph).
  Not touched: `shared/vehicle_state.js`, the engine's fail-safe, `apps/neskuchno/main.js`, the factory-zone window mask.
- Tests: model (aux lane assertions, 12 knots in 3 vectors), `budget.test.js` (new guard: under 3000 tokens, at most 8 reads, loop load at most a quarter of 0.2.0's, no break / continue / discard,
  no texture read in a loop), `build.test.js` (0.2.1 names): 68 tests green; eslint ecmaVersion 2017 clean; zone check 0 violations (20 scenes, 40 mid-morph scenes, plus 180 dense and 160 interrupted
  morph frames checked once).
- Previews regenerated (`tools/make_previews.sh`); the compare sheets show what got worse (flatter plates, no right-ribbon lanes, SPORT hatch width); the list is in STATUS.md.
- Version 0.2.1 in `apps/neskuchno/app.json`, `test/build.test.js`, README.md, README.ru.md, STATUS.md, CLAUDE.md, docs/SAFETY.md rows 15 and "not verified" 5, docs/PARKED_TEST_PLAN.md (RU + EN: the blanking,
  what to record if it happens again, the highp symptom); docs/BUDGET.md regenerated.
- Source zip `/home/claude/neskuchno.zip` rebuilt; the tests were run again from a clean extraction.

## 0.3.0 - after the first run on the car: DONE on the bench, unverified on the car
- The owner ran 0.2.1 parked for about 18 s (Dec 1 2026; video and an annotated photo): no blanking. Remarks: the three background windows showed bits of BMW's gauges (marked
  red); BMW's media / tyre / trip widget (BC button) was gone; the right ribbon stayed dead whatever the speed. Also seen: the SPORT LIMIT line on the hexagon, small labels.
- Research (subagents, read-only, facts only): cluster-render's source (robertnisipeanu/idrive-apps native/cluster-render v0.8.20), about ten apps for this unit, the web.
  Findings: the panel is over BMW's gauges and under its telltales; the KOMBI takes the media widget (slot 0x200) off screen while the panel is up; no source has pixel geometry
  of BMW's stock layout; text layers since 0.8.11; one big shader drawing many pieces has restarted a KOMBI; the speed notifies only on change (others poll it); TPMS, KombiIF,
  HmiMediaState (instance HMI_CID) names and scalings.
- Code: windows out of `bg.glsl` / `dial.glsl`; `visible.js` NEVER_PAINT / NO_READING; the right ribbon lit with the speed; speed / engine / tyre / trip polls; SPORT limit line moved,
  labels larger; the info block (`shaders/info.glsl`, `INFO` / `INFO_SLOTS` / `info()` in the model, `_buildInfo` / `_pushInfo` in the engine, `tools/bake_textfont.py` ->
  `shared/nsk_textfont.js`); the give-way to BMW pop-ups (`status` twice a second, slots 0x201 / 0x202, `u_t.w` and the text alpha); the text layers' deadman (`scale`);
  settings `info` and `giveWay`; the mock takes fonts, text layers and a slot table; render.py draws the text from the baked font; Chrome / Python paths configurable.
- Tests: 77 green (model 17, engine 40, safety 9, build 4, zones 2, budget 5); eslint ecmaVersion 2017 clean; the pixel zone check ran here (macOS Chrome, scratch Python):
  21 scenes and 40 mid-morph scenes, 0 violations.
- Version 0.3.0 in `apps/neskuchno/app.json`, `test/build.test.js`, README.md, README.ru.md, STATUS.md, CLAUDE.md, docs/SAFETY.md, docs/PARKED_TEST_PLAN.md (RU + EN: pop-ups,
  the info block, the speedometer); docs/BUDGET.md regenerated. Previews regenerated; the compare sheets (`preview/compare_*.png`) need the prototype's reference shots, which are
  not on this machine, so they still show 0.2.1.

## 0.4.0 - designs, SPORT after an M car's cluster, nothing overlaps: DONE on the bench, unverified on the car
- The owner wanted better designs (flat, hard to read in the car, not like the prototype, the layout): four designs as numbers over one geometry (`DESIGNS`, setting
  `design`), rendered side by side for COMFORT / SPORT / MOTORSPORT (+ EFFICIENCY / STEALTH for APEX). Not chosen yet; Classic stays the default.
- Then: SPORT like the F95 X5 M (looked up on photos of the M clusters of the F95 / F90 / G80, iDrive 7), and nothing may overlap. SPORT: C-shaped scales (speed left,
  rpm right), text-layer speed numerals, the speed and the gear in the bowls, shift lights (`shaders/shift.glsl`); `test/layout.test.js` with `layoutBoxes()` and the
  ribbons' paths; 60 overlaps found and fixed; reading layer rectangles from the layout.
- Tests: 79 green (model 17, layout 1, engine 41, safety 9, build 4, zones 2, budget 5); eslint clean; the zone check 21 + 40 + 20 scenes, 0 violations.
- Then the owner picked **Bold** (now the default) and asked for the M look in COMFORT (with 100 on the speed scale) and for SPORT to take MOTORSPORT's arch in harder
  red / blue colours. Done: the per-look tables moved (COMFORT <- the M look, SPORT <- MOTORSPORT's geometry and layout with its own palette), the speed scale is 0..350
  (a numeral every 50 km/h on the major ticks), the rev counter's numerals are text layers too (16 scale numerals), the ribbons' own numerals are full ink in Bold, text
  layers change colour at most every third tick (the start-up traffic stayed under its limit). 79 tests green, eslint clean, the zone check 21 + 40 + 20 scenes, 0 violations.

## v0.5.0 - M in EFFICIENCY's place: DONE (bench)
- The owner sent photos of the F92 M8 and F90 M5 clusters and asked for that look "1:1" instead of EFFICIENCY; chose the name M, Eco Pro -> COMFORT, M by hand only.
- Read from the photos: two mirrored rev counters (0 2 4 6 8, the M8's numerals inside, a white rim, a red fill), P and the speed in the middle with a line between, coolant /
  boost bars on the left, drive settings on the right, LIMIT on the left, fuel and oil gauges in the bottom corners. Kept: the rev counters (0..7 here), the gear over the
  line and the speed, the left panel (coolant and oil: there is no boost signal), the right panel (the info block: no M setup on this car), LIMIT. Left out: the M8 / M
  logo, the fuel and oil corner gauges (range is in the info block, oil on the left), the M settings rows.
- Model only, no shader change; the layout test, the pixel zone check (22 scenes, 40 mid-morph) and the new model test cover M in every design and as INDIVIDUAL base.
- Then the owner: "M is very bad, crooked lines", with a design package (an SVG sketch, configs, and the M8 photo). The SVG's rev counter is one rough Bezier, so the
  line was taken from the photo instead: both band edges traced row by row and fitted with a hyperbola branch each (0.6 / 1.6 px rms; a polynomial fit had inflection
  points, i.e. the same wobble), the centre line the middle of the two, the band 70 px (Bold), the inner ticks 9 px so the larger numerals (text layers 72 px) clear it.

## v0.6.0 - M as on the M8: DONE (bench)
- The owner: the scales must be the M8's, "not plain ribbons but boomerangs, with divisions", the M8's font, the screens left and right.
- Measured on the M8 photo (design package): three edges of the left rev counter (rim, the band's outer and inner edge), each a hyperbola branch (0.9 / 0.9 / 0.4 px rms);
  the ticks at every thousand (even along the rim within a few %), 34 / 19 px long. The ribbon shader could not taper or carry a divided rim under its 3000-token cap, so
  a new small layer `mside` draws the rev counters and both side screens analytically (three square roots per pixel, no texture, no loop); the ribbons fade out in M.
- rpm along the rim: a cubic in y missed the rim's length by 2.4 px (ticks 8 % uneven); the rim's own terms (1, y, q, d / q) fit it within 0.6 px (1 %).
- The font: Orbitron (squared, closest to the M8's digits of the OFL fonts tried; Saira was rounder), 900, 1.22 times as wide; its 0 has a slash (the O instead) and its 7 a
  hook (Saira's expanded 7 instead). Words in Saira 600. One baked font with both sets; the squared set at U+E000 + ASCII.
- M keeps a fallback for a service without text layers (the shaders' readings). COMFORT's scale numerals moved to the squared set (smaller, further in: the layout test).
- 81 tests green, eslint clean, zone check 22 + 40 mid-morph scenes with 0 violations. Not run on the car.
- Then the owner: the grey under the red bar looked dull; keep it, but richer. The fill is now shaded like brushed titanium (outer light, a polished streak, a dark
  core, darker towards 0 and the edges), the bar casts a shadow on it and has a hot top edge. mside.glsl 2939 tokens (under 3000).
- Then: the speedometer had no 120 (0..350 every 50): now 0..280 every 40. Neon is the default design. The ribbons' lit part fades in over its last 30 px
  (the ribbon shader 2996 -> 2990 tokens: a plain clamp instead of cov). The M font one step lighter (Orbitron 800, Saira 500). A Log page on the app
  (shared/nsk_logbook.js): the kit's log file read back newest first, a health line a minute while showing, a snapshot when it opens. 86 tests.
- Then: the speedometer's numerals were not proportional (80..120 far apart, 160..240 crowded). The superellipse's angle is not its length; the curved
  scales' knots are now taken at equal lengths (COMFORT, STEALTH): 142..146 px a step. A model test keeps it. 87 tests.

## v0.7.0 - three looks, the drive label, SPORT's boost, sizes: DONE (bench)
- The owner: keep Individual as Comfort, Sport as Sport, M as M; the dashboards are small next to BMW's own (COMFORT has room above, below and at the sides; M can
  come down about 1 cm); SPORT's right bar should be the turbo, not the speed; show the car's real drive mode, and the gearbox's sport programme.
- MODES COMFORT / SPORT / M; MOTORSPORT, STEALTH, INDIVIDUAL and their settings removed. The drive label (`drv`, M font) on every look; `· S` / `· M` in D.
- Boost: found in the MIT Redline app (and a GPL project's notes, read for facts): FES.statusSwitchDriveDynamicSport2.displayBoostPressure, whitelisted read-only.
- COMFORT's superellipses 474/1446 x 360, 348 x 255 (were 500/1420 x 378, 322 x 226); M_DY 66. 89 tests, zone check 19 + 12 mid-morph scenes clean.

## v0.8.0 - the warm-up line: DONE (bench)
- The owner asked which mgu Store apps are worth writing anew; of the list (warm-up, timed runs, a trip log, ...) picked the warm-up.
- The store's Warm-Up (cauliflowermossgrape, MIT; clones in six more repositories) read for facts only: the gearbox oil in BasicDataSet (raw - 48, counts once it
  moves), the torque in FES (raw x 0.5 - 1023.5). It also asks the gearbox unit over diagnostics: not here (read-only signals only).
- Own logic in `shared/nsk_warmup.js`: warm when the predicted redline reaches the ceiling (`oilReadyAt`, 83 degC at 6500), the estimate from a straight line
  through 4 minutes of samples, the turbo heat as a first-order estimate of the load, the cool-down countdown only in P / N.
- One text layer `wrm` under the LIMIT chip (COMFORT: under the temperatures), a warm mark on the oil bars. `~12 MIN` read as `-12` on the preview: `12 MIN LEFT`.
- 98 tests (warmup 9 new), eslint clean, zone check 23 + 12 mid-morph scenes clean. Not run on the car.
