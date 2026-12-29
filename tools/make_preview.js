'use strict';
/**
 * make_preview.js - the scenes for the offline preview: the SAME model the engine uses (shared/nsk_model.js) is stepped to
 * a state, and the uniforms of every layer are written out with each layer's real fragment shader to
 * tools/generated/scenes.json. tools/render.py draws them in headless Chrome (WebGL, SwiftShader) on a BMW-like backdrop.
 *
 *   node tools/make_preview.js [scene ...]
 */
const fs = require('fs');
const path = require('path');
const { NskModel } = require('../shared/nsk_model.js');
const atlas = require('../shared/nsk_atlas.js');
const shaders = require('../shared/nsk_shaders.js');
const Route = require('../shared/nsk_route.js');
const { Fitter } = require('../shared/nsk_fit.js');

const FIT = new Fitter({ j: require('../shared/nsk_textfont.js'), m: require('../shared/nsk_textfont_m.js') });      // titles and streets as the engine writes them (0.19.1)

const LAYERS = ['bg', 'mside', 'mgauge', 'hexa', 'horizon', 'isport', 'isrev', 'isgauge', 'curve', 'info', 'faces', 'route', 'shift', 'assist', 'msg'];     // draw order (z), as nsk_engine.js with text layers; those go on top, and msg over them (0.24.0)
const SHADER = { bg: 'bg', mside: 'mside', mgauge: 'mgauge', hexa: 'hexa', horizon: 'horizon', isport: 'isport', isrev: 'isrev', isgauge: 'isgauge', curve: 'curve', assist: 'assist', faces: 'faces', info: 'info', route: 'route', shift: 'shift', msg: 'msg' };

// the info block's inputs (0.3.0): range, consumption, tyres, trip; a scene may add now playing (title / artist)
const INFO_CAR = { range: 412, cons: 9.8, consUnit: 'l/100km', tyres: { FL: 2.4, FR: 2.4, RL: 2.5, RR: 2.5 }, pUnit: 'bar', tyreTemps: { FL: 34, FR: 34, RL: 24, RR: 25 }, tUnit: 'C', tripKm: 37, tripMin: 44,
    avgSpeed: 51, speedUnit: 'km/h', title: null, artist: null };
const CAR = Object.assign({ rpm: 2100, speed: 87, coolant: 91, oil: 98, stage: 'D', gear: 6, program: 'D', driveMode: 4, dayNight: 1, boost: 0.35 }, INFO_CAR);
// pv: 0 = not drawn as a preview picture (still in scenes.json for the zone check); zones: 1 = also a *_zones.png with strong outlines
const SCENES = [
    // the car's Sport+ in AUTO: M since SPORT went (Dec 7 2026), labelled SPORT PLUS
    { name: 'sport_plus_m', cfg: {}, car: { fuel: 31, rpm: 4750, speed: 142, gear: 4, program: 'S', driveMode: 2, oil: 106, coolant: 94, boost: 1.12, title: 'Группа крови', artist: 'Кино' } },
    { name: 'm_drive', zones: 1, cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 37, rpm: 1850, speed: 118, gear: 6, oil: 104, coolant: 93, cons: 7.1, avgSpeed: 76,       // as the owner's ID7 Sport picture
        tyres: { FL: 2.4, FR: 2.4, RL: 2.4, RR: 2.6 }, limitSign: 100, title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'm_park', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 62, rpm: 760, speed: 0, gear: 0, stage: 'P', coolant: 72, oil: 64 } },
    { name: 'redline_cold_oil', cfg: {}, car: { rpm: 4150, speed: 58, gear: 3, oil: 55, coolant: 58, driveMode: 4 } },
    { name: 'stale_signals', cfg: {}, car: { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, range: null, cons: null, tyres: null, tyreTemps: null, pUnit: null, tripKm: null, tripMin: null, avgSpeed: null } },
    { name: 'hot_oil_redline', cfg: {}, car: { rpm: 5100, speed: 176, gear: 5, oil: 138, coolant: 108, program: 'S', driveMode: 1 } },
    { name: 'shift_m', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 44, rpm: 6200, speed: 110, gear: 3, oil: 100, coolant: 92 } },
    { name: 'individual_id8m', cfg: {}, car: { rpm: 1600, speed: 62, gear: 5, driveMode: 6, oil: 96, coolant: 90 } },     // the car's Individual: ID8M (COMFORT until Dec 5 2026, then M for a day), labelled INDIVIDUAL
    { name: 'night_m', cfg: { modeSource: 'manual', manualMode: 'M', dayNight: 'night' }, car: { fuel: 58, rpm: 2600, speed: 112, gear: 6, dayNight: 2 } },
    { name: 'park_idle', cfg: {}, car: { rpm: 780, speed: 0, gear: 0, stage: 'P', coolant: 40, oil: 38 } },
    // 0.8.0, the warm-up line: a cold start driven gently for 3 minutes (the oil 2 degC a minute: N MIN LEFT), in each look; then a parked
    // stop after a hard drive (the turbo cool-down in P)
    { name: 'warmup_m', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 71, rpm: 1900, speed: 48, gear: 3, oil: 63, coolant: 77 }, history: { ms: 180000, oil: [57, 63], rpm: 1900 } },
    { name: 'cooldown_park', cfg: {}, car: { rpm: 820, speed: 0, gear: 0, stage: 'P', oil: 108, coolant: 97, boost: 0 },
        history: { ms: 90000, oil: [104, 108], rpm: 5400, torque: 430, speed: 150 } },
    // 0.9.0: more looks, chosen by hand (ID8, ID8 SPORT)
    { name: 'id8_drive', zones: 1, cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 3400, speed: 118, gear: 6, oil: 101, coolant: 92, title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'id8_cold', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2600, speed: 64, gear: 4, oil: 58, coolant: 70 } },
    { name: 'id8m_drive', zones: 1, cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 1900, speed: 118, gear: 6, program: 'D', driveMode: 1, oil: 98, coolant: 92, fuel: 60, torque: 265, range: 412,      // as the owner's ID8 Sport picture (0.14.0: the torque, the range)
        tyres: { FL: 2.4, FR: 2.4, RL: 2.6, RR: 2.6 }, tyreTemps: { FL: 24, FR: 25, RL: 24, RR: 25 }, limitSign: 100, tripKm: 284, tripMin: 197, avgSpeed: 86, cons: 9.6 } },
    { name: 'id8m_shift', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 6200, speed: 112, gear: 3, program: 'S', driveMode: 4, oil: 104, coolant: 93, fuel: 23, torque: 380, range: 158 } },
    { name: 'id8m_night', cfg: { modeSource: 'manual', manualMode: 'ID8M', dayNight: 'night' }, car: { rpm: 2900, speed: 64, gear: 4, program: 'D', dayNight: 2, driveMode: 7, oil: 97, coolant: 90, fuel: 71, torque: 180,      // 0.20.0: the pressures in kPa, one tyre without
        pUnit: 'kPa', tyres: { FL: 240, FR: 240, RL: 260, RR: null }, tyreTemps: { FL: 24, FR: 25, RL: 24, RR: null } } },
    // 0.9.0, the assistants: the cruise control's set speed (green: it holds the speed; grey: standby) and the speed limit sign, on every look
    { name: 'assist_m', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 49, rpm: 2400, speed: 129, gear: 7, oil: 100, coolant: 91, cruise: { state: 'on', speed: 130 }, limitSign: 130, lane: { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: false } } } },
    { name: 'assist_id8', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2100, speed: 88, gear: 6, oil: 99, coolant: 90, cruise: { state: 'on', speed: 90, lim: true }, limitSign: 90 } },
    { name: 'assist_standby', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2600, speed: 97, gear: 6, oil: 101, coolant: 92, driveMode: 2, cruise: { state: 'standby', speed: 110 }, limitSign: 100, lane: { wheel: 'grey', left: { green: false, dashed: false }, right: { green: false, dashed: true } } } },
    { name: 'assist_id8m', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 3100, speed: 118, gear: 6, program: 'S', driveMode: 1, oil: 103, coolant: 93, cruise: { state: 'on', speed: 120 }, limitSign: 100, lane: { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: false } } } },
    // 0.10.0: CURVE, after the owner's picture (98 km/h, D, ADAPTIVE, now playing); its widget's other pages; the assistants; the route card
    { name: 'curve_drive', zones: 1, cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 3600, speed: 98, gear: 6, program: 'D', driveMode: 10, oil: 99, coolant: 91,
        title: 'Indeed', artist: 'Jacob Thommsen' } },
    { name: 'curve_sport', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 6400, speed: 164, gear: 4, program: 'S', driveMode: 2, oil: 108, coolant: 95, title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'curve_night', cfg: { modeSource: 'manual', manualMode: 'CURVE', dayNight: 'night' }, car: { rpm: 1700, speed: 54, gear: 5, dayNight: 2, driveMode: 4 } },
    { name: 'assist_curve', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 2300, speed: 118, gear: 7, driveMode: 7, cruise: { state: 'on', speed: 120 }, limitSign: 120, lane: { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: true } } } },
    // 0.15.0: HORIZON, as its concept (87 km/h, D6, COMFORT, 2100 rpm, now playing); its sport, night, the assistants; its widget's other pages
    { name: 'hz_drive', zones: 1, cfg: { modeSource: 'manual', manualMode: 'HORIZON' }, car: { rpm: 2100, speed: 87, gear: 6, program: 'D', driveMode: 4, oil: 98, coolant: 91, fuel: 54, range: 412, torque: 180,
        title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'hz_sport', cfg: { modeSource: 'manual', manualMode: 'HORIZON' }, car: { rpm: 6700, speed: 168, gear: 4, program: 'S', driveMode: 2, oil: 108, coolant: 98, torque: 440 } },
    { name: 'hz_night', cfg: { modeSource: 'manual', manualMode: 'HORIZON', dayNight: 'night' }, car: { rpm: 900, speed: 32, gear: 3, dayNight: 2, driveMode: 4, torque: 60 } },
    // 0.18.0: POKER, as the owner's picture (82 km/h, D, SPORT+, about 1300 rpm, the oil 104, boost 1.2 bar, the coolant 90, the tyres 2.5 / 2.6
    // bar, the sign 90); its sport (S4 past the limit), night (M3) and P; its widget's other pages; a route
    { name: 'pk_drive', zones: 1, cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 1300, speed: 82, gear: 6, program: 'D', driveMode: 2, oil: 104, coolant: 90, fuel: 66, boost: 1.2,
        tyres: { FL: 2.5, FR: 2.5, RL: 2.6, RR: 2.6 }, pUnit: 'bar', limitSign: 90, lane: { wheel: null, left: { green: false, dashed: false }, right: { green: false, dashed: false } } } },
    { name: 'pk_sport', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 6800, speed: 168, gear: 4, program: 'S', driveMode: 2, oil: 112, coolant: 99, fuel: 30, boost: 1.9 } },
    { name: 'pk_night', cfg: { modeSource: 'manual', manualMode: 'POKER', dayNight: 'night' }, car: { rpm: 900, speed: 32, gear: 3, program: 'M', dayNight: 2, driveMode: 4, fuel: 12, boost: -0.4 } },
    { name: 'pk_park', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 760, speed: 0, gear: 0, stage: 'P', coolant: 62, oil: 55, fuel: 70, range: 560 } },
    { name: 'assist_pk', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 2300, speed: 118, gear: 7, driveMode: 7, cruise: { state: 'on', speed: 120 }, limitSign: 120, fuel: 60,
        lane: { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: true } } } },
    { name: 'assist_hz', cfg: { modeSource: 'manual', manualMode: 'HORIZON' }, car: { rpm: 2300, speed: 118, gear: 7, driveMode: 7, torque: 210, cruise: { state: 'on', speed: 120 }, limitSign: 120, lane: { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: true } } } },
    // 0.25.0: WHITE, after the owner's three photos of a white-faced cluster: by day (light discs, blue needles), in Sport (black discs, a red glow, violet
    // needles), by night (black discs, white rims), in P with a cold engine; the assistants; its widget's pages; a route; READY; no signals
    { name: 'wd_drive', zones: 1, cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 2100, speed: 87, gear: 6, program: 'D', driveMode: 4, oil: 98, coolant: 91, fuel: 54 } },
    { name: 'wd_sport', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 6700, speed: 168, gear: 4, program: 'S', driveMode: 2, oil: 112, coolant: 98, fuel: 30 } },
    { name: 'wd_night', cfg: { modeSource: 'manual', manualMode: 'WHITE', dayNight: 'night' }, car: { rpm: 1700, speed: 54, gear: 5, dayNight: 2, driveMode: 4, fuel: 12, title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'wd_park', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 760, speed: 0, gear: 0, stage: 'P', driveMode: 4, coolant: 62, oil: 55, fuel: 70 } },
    { name: 'wd_stale', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, fuel: null, cons: null, tyres: null, tyreTemps: null, pUnit: null, tripKm: null, tripMin: null, avgSpeed: null, driveMode: null } },
    { name: 'assist_wd', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 2300, speed: 118, gear: 7, driveMode: 7, cruise: { state: 'on', speed: 120 }, limitSign: 120, fuel: 60,
        lane: { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: true } } } },
    // 0.12.0: AMBER, after the owner's second picture (82 km/h, D, COMFORT, 1700 rpm, the range over 0 1/2 1, 90 degC); its other pages; the assistants
    { name: 'amber_drive', zones: 1, cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 1700, speed: 82, gear: 6, program: 'D', driveMode: 4, oil: 96, coolant: 90, fuel: 58, range: 780,
        tyres: { FL: 2.5, FR: 2.5, RL: 2.5, RR: 2.5 }, pUnit: 'bar' } },
    { name: 'amber_sport', cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 6500, speed: 176, gear: 4, program: 'S', driveMode: 2, oil: 108, coolant: 98, fuel: 30, range: 412 } },
    { name: 'amber_night', cfg: { modeSource: 'manual', manualMode: 'AMBER', dayNight: 'night' }, car: { rpm: 1500, speed: 46, gear: 4, dayNight: 2, driveMode: 4, fuel: 12, range: 96 } },
    { name: 'assist_amber', cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 2300, speed: 118, gear: 7, driveMode: 7, fuel: 60, range: 640, cruise: { state: 'on', speed: 120 }, limitSign: 120, lane: { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: true } } } },
    { name: 'id8m_stale', pv: 0, cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null, range: null, cons: null, tyres: null, tyreTemps: null, pUnit: null, tripKm: null, tripMin: null, avgSpeed: null } },
    // 0.9.4, the BC button's pages: each widget one press past the page before it, so the page dots show too (0.17.3: the range pages went)
    // 0.23.0: M's pages in every look: the consumption now (page_*_cons), a title too long for its line (page_*_media_long)
    { name: 'page_id8_cons', page: 'info:media', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2700, speed: 104, gear: 6, driveMode: 1, flow: 14.9, cons: 9.6 } },
    { name: 'page_id8_media_long', page: 'info:trip', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2700, speed: 104, gear: 6, driveMode: 1, title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Nirvana' } },
    { name: 'page_id8m_cons', page: 'id8m:media', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 1900, speed: 118, gear: 6, driveMode: 1, fuel: 60, torque: 265, flow: 14.9, cons: 9.6 } },
    { name: 'page_id8m_media_long', page: 'id8m:trip', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 1900, speed: 118, gear: 6, driveMode: 1, fuel: 60, torque: 265, title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Nirvana' } },
    { name: 'page_curve_cons', page: 'curve:media', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 2200, speed: 98, gear: 6, driveMode: 10, flow: 14.9, cons: 9.6 } },
    { name: 'page_curve_media_long', page: 'curve:trip', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 2200, speed: 98, gear: 6, driveMode: 10, title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Nirvana' } },
    { name: 'page_amber_cons', page: 'amber:media', cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, flow: 14.9, cons: 9.6 } },
    { name: 'page_amber_media_long', page: 'amber:trip', cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Nirvana' } },
    { name: 'page_hz_cons', page: 'hz:media', cfg: { modeSource: 'manual', manualMode: 'HORIZON' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, torque: 150, tripKm: 284, tripMin: 197, avgSpeed: 86, flow: 14.9, cons: 9.6 } },
    { name: 'page_hz_media_long', page: 'hz:tyres', cfg: { modeSource: 'manual', manualMode: 'HORIZON' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, torque: 150, tripKm: 284, tripMin: 197, avgSpeed: 86, title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Nirvana' } },
    { name: 'page_pk_cons', page: 'pk:media', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, flow: 14.9, cons: 9.6 } },
    { name: 'page_pk_media_long', page: 'pk:trip', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Nirvana' } },
    { name: 'page_id8_cons_idle', pv: 0, page: 'info:media', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 720, speed: 0, gear: 1, driveMode: 1, flow: 0.9, cons: 9.6 } },      // standing: per hour, no bar
    { name: 'page_curve_cons_none', pv: 0, page: 'curve:media', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 2200, speed: 98, gear: 6, driveMode: 10 } },      // no counter: a dash, the empty bar
    { name: 'page_id8_trip', page: 'info:off', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2700, speed: 104, gear: 6, driveMode: 1, tripKm: 284, tripMin: 197, avgSpeed: 86, cons: 9.6 } },
    { name: 'page_id8_media', page: 'info:trip', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2700, speed: 104, gear: 6, driveMode: 1, title: 'Midnight City', artist: 'M83' } },
    { name: 'page_id8_tyres', page: 'info:cons', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2400, speed: 96, gear: 6 } },
    { name: 'page_m_media', page: 'm:trip', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 37, rpm: 1850, speed: 118, gear: 6, title: '\u0413\u0440\u0443\u043f\u043f\u0430 \u043a\u0440\u043e\u0432\u0438', artist: '\u041a\u0438\u043d\u043e' } },      // 0.22.0: one page at a time: now playing
    { name: 'page_m_media_long', page: 'm:trip', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 37, rpm: 1850, speed: 118, gear: 6, title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Nirvana' } },      // a title in two lines
    { name: 'page_m_cons', zones: 1, page: 'm:media', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 37, rpm: 1850, speed: 118, gear: 6, flow: 14.9, cons: 9.6 } },      // 0.22.0: the consumption now, the average's mark
    { name: 'page_m_cons_idle', pv: 0, page: 'm:media', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 37, rpm: 720, speed: 0, gear: 1, flow: 0.9, cons: 9.6 } },      // standing: per hour, no bar
    { name: 'page_m_tyres', page: 'm:cons', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 37, rpm: 1850, speed: 118, gear: 6 } },
    // ID8 SPORT's widget in the plate (0.14.0; its first page, the tyres round the car since 0.20.0, is id8m_drive's)
    { name: 'page_id8m_trip', page: 'id8m:tyres', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 1900, speed: 118, gear: 6, driveMode: 1, fuel: 60, torque: 265, tripKm: 284, tripMin: 197, avgSpeed: 86, cons: 9.6 } },
    { name: 'page_id8m_media', page: 'id8m:trip', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 1900, speed: 118, gear: 6, driveMode: 1, fuel: 60, title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'page_id8m_tyres', page: 'id8m:cons', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 1900, speed: 118, gear: 6, driveMode: 1, fuel: 60, torque: 265,     // 0.14.0: the tyres a page
        tyres: { FL: 2.4, FR: 2.4, RL: 2.6, RR: 2.6 }, tyreTemps: { FL: 24, FR: 25, RL: 24, RR: 25 } } },
    { name: 'page_curve_trip', page: 'curve:tyres', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 2200, speed: 98, gear: 6, driveMode: 10, tripKm: 284, tripMin: 197, avgSpeed: 86, cons: 9.6 } },
    { name: 'page_curve_tyres', page: 'curve:cons', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 2200, speed: 98, gear: 6, driveMode: 10 } },
    { name: 'page_pk_media', page: 'pk:trip', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'page_pk_trip', page: 'pk:gauges', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, tripKm: 284, tripMin: 197, avgSpeed: 86 } },
    { name: 'page_wd_trip', page: 'wd:tyres', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, tripKm: 284, tripMin: 197, avgSpeed: 86 } },
    { name: 'page_wd_media', page: 'wd:trip', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'page_wd_media_long', page: 'wd:trip', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, title: 'Smells Like Teen Spirit (Remastered 2021)', artist: 'Nirvana' } },
    { name: 'page_wd_cons', page: 'wd:media', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, flow: 14.9, cons: 9.6 } },
    { name: 'page_hz_tyres', page: 'hz:cons', cfg: { modeSource: 'manual', manualMode: 'HORIZON' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, torque: 150,
        tyres: { FL: 2.4, FR: 2.4, RL: 2.5, RR: 2.5 }, pUnit: 'bar' } },
    { name: 'page_amber_media', page: 'amber:trip', cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 58, range: 780, title: 'Nightcall', artist: 'Kavinsky' } },
    { name: 'page_amber_trip', page: 'amber:tyres', cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 2000, speed: 82, gear: 6, driveMode: 4, fuel: 54, range: 780, tripKm: 284, tripMin: 197, avgSpeed: 86 } },
    // 0.9.10: the route card, the next turn as the car's guidance lists it (made by nsk_route.js's own decoder from an event as it comes)
    { name: 'route_m', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 49, rpm: 1850, speed: 62, gear: 4,
        route: RT({ intersection: { direction: 'RIGHT', formattedDistance: { distance: '350', unit: 'METER' }, description: { elements: [{ text: '\u0422\u0432\u0435\u0440\u0441\u043a\u0430\u044f \u0443\u043b\u0438\u0446\u0430' }] } } }) } },
    // 0.17.0: the card static, over another page of the widget
    { name: 'route_m_tyres', cfg: { modeSource: 'manual', manualMode: 'M', bcPage: 'm:tyres' }, car: { fuel: 49, rpm: 1850, speed: 62, gear: 4,
        route: RT({ intersection: { direction: 'LEFT', formattedDistance: { distance: '1.5', unit: 'KM' }, description: { elements: [{ text: 'Leningradskoye Sh' }] } } }) } },
    { name: 'route_id8', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 2100, speed: 74, gear: 5, driveMode: 1,
        route: RT({ roundabout: { exitNumber: 3, exitAngle: 270, driveDirection: 'RIGHT', formattedDistance: { distance: '1.2', unit: 'KM' }, description: { elements: [{ text: 'Leningradskoye Sh' }] } } }) } },
    { name: 'route_id8m', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 2300, speed: 108, gear: 7, driveMode: 1, fuel: 60,
        route: RT({ branch: { branchType: 'HIGHWAY_OUT_RIGHT', formattedDistance: { distance: '800', unit: 'METER' }, description: { elements: [{ text: 'Exit 41' }, { text: 'Moscow-City' }] } } }) } },
    { name: 'route_curve', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 1900, speed: 56, gear: 4, driveMode: 10,
        route: RT({ intersection: { direction: 'LEFT', formattedDistance: { distance: '200', unit: 'METER' }, description: { elements: [{ text: 'Leninsky Prospekt' }] } } }) } },
    { name: 'route_amber', cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 1900, speed: 56, gear: 4, driveMode: 4, fuel: 58, range: 780,
        route: RT({ intersection: { direction: 'RIGHT', formattedDistance: { distance: '350', unit: 'METER' }, description: { elements: [{ text: 'Tverskaya Ulitsa' }] } } }) } },
    { name: 'route_pk', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 1900, speed: 56, gear: 4, driveMode: 4, fuel: 54, title: 'Nightcall', artist: 'Kavinsky',
        route: RT({ intersection: { direction: 'RIGHT', formattedDistance: { distance: '300', unit: 'METER' }, description: { elements: [{ text: 'Tverskaya St' }] } } }) } },
    { name: 'route_wd', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 1900, speed: 56, gear: 4, driveMode: 4, fuel: 54,
        route: RT({ intersection: { direction: 'RIGHT', formattedDistance: { distance: '300', unit: 'METER' }, description: { elements: [{ text: 'Tverskaya St' }] } } }) } },
    { name: 'route_hz', cfg: { modeSource: 'manual', manualMode: 'HORIZON' }, car: { rpm: 1900, speed: 56, gear: 4, driveMode: 4, torque: 120, title: 'Nightcall', artist: 'Kavinsky',
        route: RT({ intersection: { direction: 'RIGHT', formattedDistance: { distance: '300', unit: 'METER' }, description: { elements: [{ text: 'Tverskaya St' }] } } }) } },
    { name: 'route_curve_home', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 1600, speed: 38, gear: 3, fuel: 52, title: 'Nightcall', artist: 'Kavinsky',
        route: RT({ destinationManeuver: { isCheckeredFlag: true, formattedDistance: { distance: '150', unit: 'METER' }, description: { elements: [{ text: 'Home' }] } } }) } },
    // 0.9.11: BMW's words in the tachometer: READY at a light, the engine stopped by Auto Start/Stop (drive-ready, state 10); OFF with the ignition on
    { name: 'ready_m', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 24, rpm: 0, speed: 0, gear: 1, vstate: 10, limitSign: 60 } },
    { name: 'ready_id8', cfg: { modeSource: 'manual', manualMode: 'ID8' }, car: { rpm: 0, speed: 0, gear: 1, vstate: 10 } },
    { name: 'ready_id8m', cfg: { modeSource: 'manual', manualMode: 'ID8M' }, car: { rpm: 0, speed: 0, gear: 1, vstate: 10, fuel: 60 } },
    { name: 'ready_amber', cfg: { modeSource: 'manual', manualMode: 'AMBER' }, car: { rpm: 0, speed: 0, gear: 1, vstate: 10, driveMode: 4, fuel: 58, range: 780 } },
    { name: 'ready_hz', cfg: { modeSource: 'manual', manualMode: 'HORIZON' }, car: { rpm: 0, speed: 0, gear: 1, vstate: 10, driveMode: 4 } },
    { name: 'ready_pk', cfg: { modeSource: 'manual', manualMode: 'POKER' }, car: { rpm: 0, speed: 0, gear: 1, vstate: 10, driveMode: 4, fuel: 54 } },
    { name: 'ready_wd', cfg: { modeSource: 'manual', manualMode: 'WHITE' }, car: { rpm: 0, speed: 0, gear: 1, vstate: 10, driveMode: 4, fuel: 54 } },
    { name: 'ready_curve', cfg: { modeSource: 'manual', manualMode: 'CURVE' }, car: { rpm: 0, speed: 0, gear: 1, vstate: 10, driveMode: 4 } },
    { name: 'off_m', cfg: { modeSource: 'manual', manualMode: 'M' }, car: { fuel: 62, rpm: 0, speed: 0, gear: 0, stage: 'P', vstate: 7, coolant: 62, oil: 58 } },
];
// 0.24.0: BMW's own message over each look, as the car words it (its list's name, its colour), with the assistants on and a route running
const CC = (text, tone, open) => ({ text: text, tone: tone, kind: open ? 'doors' : tone === 'white' || tone === 'green' ? 'info' : 'warn', open: open || null });
[['m', CC('Outside temperature +3 °C', 'yellow')], ['id8', CC('Engine too hot. Stop vehicle.', 'red')], ['id8m', CC('Driver\'s door open', 'white', { fl: true })],
    ['curve', CC('Tyre Pressure Monitor fault', 'yellow')], ['amber', CC('Осторожно, горячий двигатель', 'yellow')], ['hz', CC('Drive-ready state active', 'white')],
    ['pk', CC('2 doors, tailgate open', 'white', { fl: true, rr: true, boot: true })], ['wd', CC('Outside temperature +3 °C', 'yellow')]].forEach((p) => {
    const by = (kind) => { const d = SCENES.filter((s) => s.name === kind + '_' + p[0])[0]; if (!d) throw new Error('no scene ' + kind + '_' + p[0]); return d; };
    SCENES.push({ name: 'msg_' + p[0], message: p[1], cfg: by('assist').cfg, car: Object.assign({}, by('assist').car, { route: by('route').car.route }) });
});
/** a route running, its next turn read a moment ago (0.9.10) */
function RT(e) { return { active: true, turn: Route.turnOf(e) }; }
const STARTUP = [
    { name: 'startup_a', t: 0.16 }, { name: 'startup_b', t: 0.34 }, { name: 'startup_c', t: 0.52 }, { name: 'startup_d', t: 0.68 },
];

function sceneFor(def, setup) {
    const m = new NskModel(atlas.meta, Object.assign({}, def.cfg, def.page ? { bcPage: def.page } : {}));
    m.fit = FIT;
    const car = Object.assign({}, CAR, def.car);
    const h = def.history;
    if (h) {
        // what came before (0.8.0, the warm-up line): h.ms of driving, the oil from h.oil[0] to h.oil[1] in whole degrees, at h.rpm (and h.torque)
        for (let t = 0; t < h.ms; t += 250) {
            const f = t / h.ms;
            m.step(250, Object.assign({}, car, { stage: 'D', gear: car.gear || 4, rpm: h.rpm, speed: h.speed || car.speed || 60, torque: h.torque || null,
                oil: Math.floor(h.oil[0] + (h.oil[1] - h.oil[0]) * f) }));
        }
    }
    m.step(33, car);
    // settle the morph from M (the default) to the chosen mode, and the needle
    for (let i = 0; i < 80; i++) m.step(33, car);
    if (def.page) { m.nextPage(); for (let i = 0; i < 6; i++) m.step(33, car); }      // 0.9.4: a BC press a moment ago: the next page, its dots
    if (def.message) { m.message(def.message, true); m.step(33, car); }       // 0.24.0: BMW's own message over it
    if (setup) setup(m, car);
    return m;
}

function dump(name, m, def) {
    return {
        name: name,
        mode: m.mode,
        pv: def && def.pv === 0 ? 0 : 1,
        startup: def && def.startup ? 1 : 0,
        zones: def && def.zones ? 1 : 0,
        message: def && def.message ? 1 : 0,
        layers: LAYERS.map((l) => ({
            name: l, top: l === 'msg' ? 1 : 0, fs: shaders.layers[SHADER[l]].fs, rect: m.rect(l), uniforms: m.uniforms(l),
            samplers: shaders.layers[SHADER[l]].uniforms.filter((u) => u.type === 'sampler2D').map((u) => u.name),
        })),
        // the info block's text layers as the engine makes them (cluster-render lays them out; tools/render.py draws them with the same font)
        texts: (() => { const inf = m.info(); return m.slots().map((sl) => ({ key: sl.key, top: sl.key === 'cc' ? 1 : 0, x: sl.x, y: sl.y, w: sl.w, h: sl.h, align: sl.align, spacing: sl.spacing,
            font: sl.font || '', text: inf[sl.key] ? inf[sl.key].text : '', color: inf[sl.key] ? inf[sl.key].color : [0, 0, 0, 0] })); })(),
    };
}

const flags = process.argv.slice(2).filter((a) => /^--/.test(a));
const want = process.argv.slice(2).filter((a) => !/^--/.test(a));
const out = [];
if (flags.indexOf('--morphs') >= 0) {
    // every ordered pair of base modes caught at 35 % and 65 % of the morph: the zone check runs on these too
    const BASES = require('../shared/nsk_model.js').MODES;      // 0.9.0: seven looks, 42 ordered pairs; Dec 5 2026: six (COMFORT gone), 30
    const car = Object.assign({}, CAR, { rpm: 3100, speed: 95, gear: 4 });
    BASES.forEach((a) => BASES.forEach((b) => {
        if (a === b) return;
        [0.35, 0.65].forEach((t) => {
            const m = new NskModel(atlas.meta, { modeSource: 'manual', manualMode: a });
            m.fit = FIT;
            for (let i = 0; i < 20; i++) m.step(33, car);
            m.configure({ modeSource: 'manual', manualMode: b });
            for (let i = 0; i < 200 && m.morphT < t; i++) m.step(10, car);
            out.push(dump('morph_' + a + '_' + b + '_' + Math.round(t * 100), m, { pv: 0 }));
        });
    }));
    fs.mkdirSync(path.join(__dirname, 'generated'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, 'generated', 'scenes_morph.json'), JSON.stringify(out));
    console.log('wrote tools/generated/scenes_morph.json: ' + out.length + ' scenes');
    process.exit(0);
}
if (flags.indexOf('--designs') >= 0) {
    // the design candidates (DESIGNS in the model) side by side: every design in ID8 and M (a song each; SPORT until Dec 7 2026)
    const { DESIGNS } = require('../shared/nsk_model.js');
    const cases = [
        { mode: 'ID8', car: { rpm: 4750, speed: 142, gear: 4, program: 'S', oil: 106, coolant: 94, fuel: 38, title: '\u0413\u0440\u0443\u043f\u043f\u0430 \u043a\u0440\u043e\u0432\u0438', artist: '\u041a\u0438\u043d\u043e' } },
        { mode: 'M', car: { rpm: 4300, speed: 134, gear: 4, program: 'S', oil: 104, coolant: 93, fuel: 38, title: 'Nightcall', artist: 'Kavinsky' } },
    ];
    Object.keys(DESIGNS).forEach((dz) => cases.forEach((c) => {
        const def = { cfg: { modeSource: 'manual', manualMode: c.mode, design: dz }, car: c.car };
        out.push(dump('design_' + dz + '_' + c.mode.toLowerCase(), sceneFor(def), def));
    }));
    fs.mkdirSync(path.join(__dirname, 'generated'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, 'generated', 'scenes_designs.json'), JSON.stringify(out));
    console.log('wrote tools/generated/scenes_designs.json: ' + out.length + ' scenes');
    process.exit(0);
}
SCENES.forEach((d) => { if (!want.length || want.indexOf(d.name) >= 0) out.push(dump(d.name, sceneFor(d), d)); });
STARTUP.forEach((s) => {
    if (want.length && want.indexOf(s.name) < 0) return;
    const m = sceneFor({ cfg: {}, car: { rpm: 780, speed: 0, gear: 0, stage: 'P', coolant: 40, oil: 38 } });
    m.startupStart(true);
    for (let i = 0; i < 200 && m.startup.t < s.t; i++) m.step(10, Object.assign({}, CAR, { rpm: 780, speed: 0, gear: 0, stage: 'P', coolant: 40, oil: 38 }));
    out.push(dump(s.name, m, { startup: 1 }));
});
// a morph caught in the middle: ID8M (the car's Comfort, since Dec 5 2026; COMFORT before) -> M (the car's Sport: SPORT until Dec 7 2026)
if (!want.length || want.indexOf('morph_id8m_m') >= 0) {
    const m = new NskModel(atlas.meta, {});
    m.fit = FIT;
    const car = Object.assign({}, CAR, { rpm: 3200, speed: 90, gear: 4 });
    for (let i = 0; i < 40; i++) m.step(33, car);
    car.driveMode = 1; car.program = 'S';
    for (let i = 0; i < 16; i++) m.step(33, car);
    out.push(dump('morph_id8m_m', m));
}
fs.mkdirSync(path.join(__dirname, 'generated'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'generated', 'scenes.json'), JSON.stringify(out));
console.log('wrote tools/generated/scenes.json: ' + out.map((s) => s.name).join(', '));
