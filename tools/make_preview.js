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

const LAYERS = ['bg', 'dial_l', 'dial_r', 'temps', 'read', 'gear'];     // draw order (z)
const SHADER = { bg: 'bg', dial_l: 'dial', dial_r: 'dial', temps: 'temps', read: 'read', gear: 'gear' };

const CAR = { rpm: 2100, speed: 87, coolant: 91, oil: 98, stage: 'D', gear: 6, program: 'D', driveMode: 4, dayNight: 1 };
// pv: 0 = not drawn as a preview picture (still in scenes.json for the zone check); zones: 1 = also a *_zones.png with strong outlines
const SCENES = [
    { name: 'comfort_cruise', zones: 1, cfg: {}, car: {} },
    { name: 'sport_drive', zones: 1, cfg: {}, car: { rpm: 4750, speed: 142, gear: 4, program: 'S', driveMode: 1, oil: 106, coolant: 94 } },
    { name: 'motorsport_redline', cfg: {}, car: { rpm: 6350, speed: 171, gear: 5, program: 'M', driveMode: 2, oil: 112, coolant: 99 } },
    { name: 'efficiency_cruise', cfg: {}, car: { rpm: 1650, speed: 98, gear: 8, driveMode: 7, oil: 92, coolant: 88 } },
    { name: 'stealth_night', zones: 1, cfg: { modeSource: 'manual', manualMode: 'STEALTH', dayNight: 'night' }, car: { rpm: 1900, speed: 64, gear: 5, dayNight: 2 } },
    { name: 'individual_violet', cfg: { modeSource: 'manual', manualMode: 'INDIVIDUAL', indBase: 'SPORT', indAccent: 'violet' }, car: { rpm: 3300, speed: 119, gear: 4 } },
    { name: 'redline_cold_oil', cfg: {}, car: { rpm: 4150, speed: 58, gear: 3, oil: 55, coolant: 58, driveMode: 4 } },
    { name: 'stale_signals', cfg: {}, car: { rpm: null, speed: null, coolant: null, oil: null, stage: null, gear: null } },
    { name: 'shift_comfort', pv: 0, cfg: {}, car: { rpm: 6180, speed: 128, gear: 3, oil: 100, coolant: 92 } },
    { name: 'hot_oil_redline', cfg: {}, car: { rpm: 5100, speed: 176, gear: 5, oil: 138, coolant: 108, program: 'S', driveMode: 1 } },
    { name: 'shift_sport', cfg: {}, car: { rpm: 6150, speed: 120, gear: 3, program: 'S', driveMode: 1, oil: 105, coolant: 95 } },
    { name: 'shift_efficiency', pv: 0, cfg: {}, car: { rpm: 6200, speed: 110, gear: 3, driveMode: 7, oil: 100, coolant: 92 } },
    { name: 'shift_stealth', pv: 0, cfg: { modeSource: 'manual', manualMode: 'STEALTH' }, car: { rpm: 6200, speed: 110, gear: 3, oil: 100, coolant: 92 } },
    { name: 'night_comfort', cfg: { dayNight: 'night' }, car: { rpm: 2600, speed: 112, gear: 6, dayNight: 2 } },
    { name: 'park_idle', cfg: {}, car: { rpm: 780, speed: 0, gear: 0, stage: 'P', coolant: 40, oil: 38 } },
];
const STARTUP = [
    { name: 'startup_a', t: 0.16 }, { name: 'startup_b', t: 0.34 }, { name: 'startup_c', t: 0.52 }, { name: 'startup_d', t: 0.68 },
];

function sceneFor(def, setup) {
    const m = new NskModel(atlas.meta, Object.assign({}, def.cfg));
    const car = Object.assign({}, CAR, def.car);
    m.step(33, car);
    // settle the morph from COMFORT to the chosen mode, and the needle
    for (let i = 0; i < 80; i++) m.step(33, car);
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
        layers: LAYERS.map((l) => ({
            name: l, fs: shaders.layers[SHADER[l]].fs, rect: m.rect(l), uniforms: m.uniforms(l),
            samplers: shaders.layers[SHADER[l]].uniforms.filter((u) => u.type === 'sampler2D').map((u) => u.name),
        })),
    };
}

const flags = process.argv.slice(2).filter((a) => /^--/.test(a));
const want = process.argv.slice(2).filter((a) => !/^--/.test(a));
const out = [];
if (flags.indexOf('--morphs') >= 0) {
    // every ordered pair of base modes caught at 35 % and 65 % of the morph: the zone check runs on these too
    const BASES = ['COMFORT', 'SPORT', 'MOTORSPORT', 'EFFICIENCY', 'STEALTH'];
    const car = Object.assign({}, CAR, { rpm: 3100, speed: 95, gear: 4 });
    BASES.forEach((a) => BASES.forEach((b) => {
        if (a === b) return;
        [0.35, 0.65].forEach((t) => {
            const m = new NskModel(atlas.meta, { modeSource: 'manual', manualMode: a });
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
SCENES.forEach((d) => { if (!want.length || want.indexOf(d.name) >= 0) out.push(dump(d.name, sceneFor(d), d)); });
STARTUP.forEach((s) => {
    if (want.length && want.indexOf(s.name) < 0) return;
    const m = sceneFor({ cfg: {}, car: { rpm: 780, speed: 0, gear: 0, stage: 'P', coolant: 40, oil: 38 } });
    m.startupStart(true);
    for (let i = 0; i < 200 && m.startup.t < s.t; i++) m.step(10, Object.assign({}, CAR, { rpm: 780, speed: 0, gear: 0, stage: 'P', coolant: 40, oil: 38 }));
    out.push(dump(s.name, m, { startup: 1 }));
});
// a morph caught in the middle: COMFORT -> SPORT
if (!want.length || want.indexOf('morph_comfort_sport') >= 0) {
    const m = new NskModel(atlas.meta, {});
    const car = Object.assign({}, CAR, { rpm: 3200, speed: 90, gear: 4 });
    for (let i = 0; i < 40; i++) m.step(33, car);
    car.driveMode = 1; car.program = 'S';
    for (let i = 0; i < 16; i++) m.step(33, car);
    out.push(dump('morph_comfort_sport', m));
}
fs.mkdirSync(path.join(__dirname, 'generated'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'generated', 'scenes.json'), JSON.stringify(out));
console.log('wrote tools/generated/scenes.json: ' + out.map((s) => s.name).join(', '));
