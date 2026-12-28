#!/usr/bin/env node
'use strict';
// Builds the live web demo (one HTML page, no server): tools/demo_template.html with the app's own model (shared/nsk_model.js),
// its packed shaders (shared/nsk_shaders.js), the engine's layer table, the glyph atlas, the grain tile, the info block's text font
// and the factory's hood line, all inlined. The page draws the effect layers with WebGL the way cluster-render does (a quad per
// layer over its rectangle, straight alpha) and the text layers from the baked distance-field font the way the service lays them out.
// It is a bench view of the shaders and the model, not of the car: BMW's own gauges, telltales and pop-ups are not in it.
//
//   node tools/make_demo.js [out.html]              a whole page to open in a browser (default tools/generated/demo.html, not tracked;
//                                                   not dist/, which must stay empty: test/safety.test.js)
//   node tools/make_demo.js --fragment out.html     the page's body only, for a host that adds the document skeleton itself
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const args = process.argv.slice(2);
const fragment = args.indexOf('--fragment') >= 0;
const out = path.resolve(args.filter((a) => a !== '--fragment')[0] || path.join(ROOT, 'tools', 'generated', 'demo.html'));

const shaders = require('../shared/nsk_shaders').layers;
const atlas = require('../shared/nsk_atlas');
const textfont = require('../shared/nsk_textfont');
const textfontM = require('../shared/nsk_textfont_m');
const visible = require('../shared/visible');

// the engine's layer table (draw order), taken from its source so the demo cannot drift from it
const engineSrc = read('shared/nsk_engine.js');
const m = /const LAYERS = (\[[\s\S]*?\n\]);/.exec(engineSrc);
if (!m) throw new Error('LAYERS not found in shared/nsk_engine.js');
const layers = Function('"use strict"; return ' + m[1])().filter((L) => !L.noText);        // the page draws the text layers as well (0.24.0: read and gear are for a service without them)
layers.forEach((L) => { if (!shaders[L.shader]) throw new Error('no shader ' + L.shader); });

// the model, as it is on the head unit: a module shim is enough. It requires only the warm-up line (0.8.0) and the current consumption (0.22.0),
// which require nothing; the page gives the model a require() that knows those two modules.
const modelSrc = read('shared/nsk_model.js');
const warmSrc = read('shared/nsk_warmup.js');
const fuelSrc = read('shared/nsk_fuel.js');
const fitSrc = read('shared/nsk_fit.js');              // 0.19.1: the titles made to fit, given to the model as the engine does
const msgSrc = read('shared/nsk_messages.js');         // 0.24.0: the rules of BMW's own messages, fed as the car would
const reqs = (src) => (src.match(/require\(\s*'[^']*'\s*\)/g) || []).map((r) => r.replace(/require\(\s*'|'\s*\)/g, ''));
if (reqs(modelSrc).some((r) => r !== './nsk_warmup' && r !== './nsk_fuel')) throw new Error('nsk_model.js now requires more than ./nsk_warmup and ./nsk_fuel: the demo shim cannot load it');
if ([warmSrc, fitSrc, fuelSrc, msgSrc].some((x) => reqs(x).length)) throw new Error('nsk_warmup.js, nsk_fit.js, nsk_fuel.js or nsk_messages.js now requires something: the demo shim cannot load it');

// the line the driver sees from, every 8 px (the hood and the slanted corners)
const hood = [];
for (let x = 0; x <= 1920; x += 8) hood.push(Math.round(visible.visibleFromY(x) * 10) / 10);

/** An 8-bit texture as the page takes it: width, height and its bytes zlib-packed in base64 (the page inflates them, no image decoding). */
function packed(t) {
    const b = t.bytes();
    if (b.length !== t.w * t.h) throw new Error('texture size');
    return { w: t.w, h: t.h, z: zlib.deflateSync(b, { level: 9 }).toString('base64') };
}

const data = {
    shaders: shaders,
    layers: layers,
    meta: atlas.meta,
    atlas: packed(atlas.atlas),
    grain: packed(atlas.grain),
    text: Object.assign(packed({ w: textfont.w, h: textfont.h, bytes: textfont.bytes }), { line: textfont.line, sdf: textfont.sdf, glyphs: textfont.glyphs }),
    textm: Object.assign(packed({ w: textfontM.w, h: textfontM.h, bytes: textfontM.bytes }), { line: textfontM.line, sdf: textfontM.sdf, glyphs: textfontM.glyphs }),
    hood: hood, hoodStep: 8,
    bottom: 652,
    version: JSON.parse(read('apps/neskuchno/app.json')).version,
};

const json = JSON.stringify(data).replace(/</g, '\\u003c');            // nothing in it can close the script element
let html = read('tools/demo_template.html');
const parts = html.split('/*@@DATA@@*/');
if (parts.length !== 2) throw new Error('template: one /*@@DATA@@*/ expected');
html = parts[0] + 'const NSK = ' + json + ';' + parts[1];
const mp = html.split('/*@@MODEL@@*/');
if (mp.length !== 2) throw new Error('template: one /*@@MODEL@@*/ expected');
if ([modelSrc, warmSrc, fitSrc, fuelSrc, msgSrc].some((x) => /<\/script/i.test(x))) throw new Error('a module of the page contains </script');
const wp = mp[0].split('/*@@WARMUP@@*/');
if (wp.length !== 2) throw new Error('template: one /*@@WARMUP@@*/ expected');
const fp = wp[1].split('/*@@FIT@@*/');
if (fp.length !== 2) throw new Error('template: one /*@@FIT@@*/ expected');
const up = fp[1].split('/*@@FUEL@@*/');
if (up.length !== 2) throw new Error('template: one /*@@FUEL@@*/ expected');
const cp = up[1].split('/*@@MESSAGES@@*/');
if (cp.length !== 2) throw new Error('template: one /*@@MESSAGES@@*/ expected');
html = wp[0] + warmSrc + fp[0] + fitSrc + up[0] + fuelSrc + cp[0] + msgSrc + cp[1] + modelSrc + mp[1];

if (!fragment) html = '<!doctype html>\n<html lang="ru">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n</head>\n<body>\n' + html + '\n</body>\n</html>\n';
html = html.split('@@VERSION@@').join(data.version);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('wrote ' + path.relative(process.cwd(), out) + ' (' + (html.length / 1024).toFixed(0) + ' KiB, ' + layers.length + ' layers, model ' + data.version + ')');
