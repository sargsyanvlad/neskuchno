# WORKLOG (v0.2.0 visual port of the APEX prototype)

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
