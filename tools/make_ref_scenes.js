'use strict';
/**
 * make_ref_scenes.js - scenes for the side-by-side with the APEX web prototype: the SAME model, set to the state of each
 * prototype reference shot (rpm, speed, gear, temperatures, mode, day / night, from <REF_DIR>/meta.json), written to
 * tools/generated/scenes_ref.json. This is only for the comparison sheets: it needs the reference shots, which are not part
 * of the app (REF_DIR, default /home/claude/ref_shots).
 *
 *   node tools/make_ref_scenes.js [name-part ...]
 */
const fs = require('fs');
const path = require('path');
const { NskModel } = require('../shared/nsk_model.js');
const atlas = require('../shared/nsk_atlas.js');
const shaders = require('../shared/nsk_shaders.js');

const REF = process.env.REF_DIR || '/home/claude/ref_shots';
const meta = JSON.parse(fs.readFileSync(path.join(REF, 'meta.json'), 'utf8'));
// the core layers (no text layers); the ribbons (dial_l, dial_r) were here until 0.9.6, M's rev counters (mside) stand in for them
const LAYERS = ['bg', 'mside', 'temps', 'read', 'gear'];
const SHADER = { bg: 'bg', mside: 'mside', temps: 'temps', read: 'read', gear: 'gear' };
const want = process.argv.slice(2);
const out = [];
Object.keys(meta).forEach((name) => {
    if (want.length && !want.some((w) => name.indexOf(w) >= 0)) return;
    const r = meta[name];
    const night = !r.day;
    const cfg = { modeSource: 'manual', manualMode: r.mode, dayNight: night ? 'night' : 'day', indAccent: 'orange', indBase: 'SPORT' };
    const stage = r.sel === 'P' ? 'P' : r.sel === 'R' ? 'R' : r.sel === 'N' ? 'N' : 'D';
    const car = { rpm: r.rpm, speed: r.speed, coolant: r.cool, oil: r.oil, stage: stage, gear: stage === 'D' ? r.gear : 0, program: 'D', driveMode: null, dayNight: night ? 2 : 1 };
    const m = new NskModel(atlas.meta, cfg);
    for (let i = 0; i < 90; i++) m.step(33, car);
    out.push({
        name: name, mode: m.mode, pv: 0,
        layers: LAYERS.map((l) => ({
            name: l, fs: shaders.layers[SHADER[l]].fs, rect: m.rect(l), uniforms: m.uniforms(l),
            samplers: shaders.layers[SHADER[l]].uniforms.filter((u) => u.type === 'sampler2D').map((u) => u.name),
        })),
    });
});
fs.mkdirSync(path.join(__dirname, 'generated'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'generated', 'scenes_ref.json'), JSON.stringify(out));
console.log('wrote tools/generated/scenes_ref.json: ' + out.length + ' scenes');
