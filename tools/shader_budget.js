'use strict';
/**
 * What an effect shader asks of the instrument cluster's GPU (the KOMBI), measured against shaders that ran or failed
 * on cars. Past some size the KOMBI restarts or drops our content about 2 s after the layer shows. The real limits
 * are unknown; these are the known points.
 *
 * From james10424's cars (idrive7-custom tools/shader_budget.js, ported, MIT notice below):
 *   38 texture reads (Custom HUD 0.1.15 Miku)                 restarted the KOMBI
 *   32 texture reads (Custom HUD 0.1.16 / 0.1.17)             holds
 *   8724 tokens, inlined (Custom Cluster M, one layer)         crashed the display (Nov 10 2026)
 *   7835 tokens, inlined (Custom Cluster Sport)                holds
 * Tokens are counted as the compiler sees them: comments and #ifdef'd-out code gone, every function inlined into
 * main (a function called 6 times counts 6 times), a loop's body once.
 *
 * Our own (bimmer-lab's 2020 X3, G01):
 *   8748 tokens, inlined (Cluster Themes M "mdash", one whole-panel layer)  holds (Nov 10 2026, cluster-render 0.5.3)
 * That is over the 8724 that crashed james10424's display, so tokens alone are no hard limit: past 8748 is only
 * "untested". Texture reads keep their crash mark (no conflicting data).
 *
 * Uniform vectors, two counts: "declared" (a float, vec or sampler 1, mat3 3, mat4 4, arrays by length: what a driver
 * that gives every uniform its own vec4 row uses, the worst case) and "packed" (GLSL ES 1.00 Appendix A.7's packing:
 * vec4 / mat rows whole, vec3s one row each with a float in the 4th column, vec2s two to a row, floats filling what is
 * left; samplers take texture units, not rows). About 70 with 80-step loops restarted a G21 (kit Redline README), ~22
 * ran fine; the HUD rule (Nov 13 2026): a HUD shader stays at 20 or fewer, declared, so it holds on any driver. Over
 * 20 on the HUD target is a warning ("!"); elsewhere uniform vectors are shown, not judged.
 * Loop load (shown, not judged): tokens with each constant-bound loop's body counted as often as it runs, times the
 * layer's share of the 1920 x 720 panel. Dyno 0.14.0's whole-panel "tiles" (load 8306) dropped the cluster, yet M's
 * mdash (8748) holds: static counts don't explain Dyno, so they stay numbers.
 *
 * Neskuchno adaptation: the CLI below measures the packed layer shaders (the engine's LAYERS) of shared/nsk_shaders.js at the largest rectangle
 * each layer takes in any mode, against Neskuchno's own margins (NSK_TOKENS 7900 inlined tokens, NSK_READS 20 texture reads,
 * NSK_UNIFORMS 20 uniform vectors) which sit under every mark above. docs/BUDGET.md is written from this output.
 *
 *   node tools/shader_budget.js            table of every layer (exits 1 over a crash mark, over an Neskuchno margin, or if it does not compile)
 *   node tools/shader_budget.js --json     the same as JSON (test/budget.test.js)
 *   require('./tools/shader_budget').layer(fs, w, h, target)   one effect layer: { level, text }
 * glslangValidator, when installed, also compiles each shader as GLSL ES 1.00.
 *
 * ---
 * Ported from https://github.com/james10424/idrive7-custom (tools/shader_budget.js, f4fa569) under the MIT License, via the
 * tach-styles project (bimmer-lab, MIT); adapted for Neskuchno:
 *
 * Copyright (c) 2026 bimmer-lab
 * Copyright (c) 2026 James Zhao
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
 * IN THE SOFTWARE.
 */

const READS_GOOD = 32, READS_CRASH = 38;
const TOKENS_GOOD = 8748, TOKENS_THEIRS = 8724;   // ours holds (G01), theirs crashed (see the header)
const PANEL = 1920 * 720;
const HUD_UNIFORMS = 20;     // the HUD rule (see the header)
const NAME_COL = 10;
const NSK_TOKENS = 7900, NSK_READS = 20, NSK_UNIFORMS = 20;   // Neskuchno's own margins, under every mark above

/** The source as the GPU compiles it: no comments, #define NAME / #ifdef / #ifndef / #else / #endif applied. */
function preprocess(src) {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const defs = new Set(), active = [], out = [], macros = {};
    for (const line of code.split('\n')) {
        const t = line.trim();
        let m;
        if ((m = t.match(/^#ifdef\s+(\w+)/))) { active.push(defs.has(m[1])); continue; }
        if ((m = t.match(/^#ifndef\s+(\w+)/))) { active.push(!defs.has(m[1])); continue; }
        if (t.startsWith('#else')) { active.push(!active.pop()); continue; }
        if (t.startsWith('#endif')) { active.pop(); continue; }
        if (!active.every(Boolean)) continue;
        if ((m = t.match(/^#define\s+(\w+)(?:\s+(.+))?$/))) { defs.add(m[1]); if (m[2]) macros[m[1]] = m[2]; }   // (Neskuchno) object-like macros are expanded
        if (!t.startsWith('#')) out.push(line);
    }
    let text = out.join('\n');
    Object.keys(macros).forEach((k) => { text = text.replace(new RegExp('\\b' + k + '\\b', 'g'), macros[k]); });
    return text;
}

const TOKEN = /[A-Za-z_]\w*|\d+\.?\d*(?:[eE][-+]?\d+)?|[-+*/<>=!&|]=?|[(){}[\];,.?:]/g;
const tokens = (s) => (s.match(TOKEN) || []).length;

/** The text from `open` (an index just past a "{") to its matching "}", and the index after it. */
function block(code, open) {
    let i = open, depth = 1;
    while (depth && i < code.length) {
        if (code[i] === '{') depth++;
        else if (code[i] === '}') depth--;
        i++;
    }
    return { body: code.slice(open, i - 1), end: i };
}

/** Work of a piece of code: its tokens, with each loop's body counted as many times as it runs (bound read from
 *  "< N" or "< NAME" with NAME a const int; unknown bounds count once) and called functions' work added per call. */
function work(code, consts, fnWork) {
    let total = 0, i = 0;
    const loop = /\bfor\s*\(([^)]*)\)\s*\{/g;
    let m;
    while ((m = loop.exec(code))) {
        total += tokens(code.slice(i, m.index)) + calls(code.slice(i, m.index), fnWork);
        const b = block(code, loop.lastIndex);
        const bound = m[1].match(/<=?\s*(\w+)/);
        let n = 1;
        if (bound) n = /^\d+$/.test(bound[1]) ? Number(bound[1]) : consts[bound[1]] || 1;
        total += tokens(m[0]) + n * work(b.body, consts, fnWork);
        i = b.end;
        loop.lastIndex = b.end;
    }
    return total + tokens(code.slice(i)) + calls(code.slice(i), fnWork);
}
function calls(code, fnWork) {
    let t = 0;
    Object.keys(fnWork).forEach((f) => { t += ((code.match(new RegExp('\\b' + f + '\\s*\\(', 'g')) || []).length) * fnWork[f]; });
    return t;
}

/** { reads, tokens, work, uniforms } of main with every function inlined; null without a main. */
function measure(src) {
    const code = preprocess(src);
    const bodies = {}, order = [];
    const head = /\b(?:void|bool|int|float|vec[234]|ivec[234]|bvec[234]|mat[234])\s+(\w+)\s*\([^)]*\)\s*\{/g;
    let m;
    while ((m = head.exec(code))) {
        const b = block(code, head.lastIndex);
        bodies[m[1]] = b.body; order.push(m[1]);
        head.lastIndex = b.end;
    }
    if (!bodies.main) return null;
    const consts = {};
    (code.match(/const\s+int\s+\w+\s*=\s*\d+/g) || []).forEach((d) => { const p = d.match(/(\w+)\s*=\s*(\d+)/); consts[p[1]] = Number(p[2]); });
    const memo = {};
    const cost = (name, seen) => {
        if (memo[name]) return memo[name];
        const body = bodies[name];
        const others = {}, fnWork = {};
        const total = { reads: (body.match(/\btexture2D\s*\(/g) || []).length, tokens: tokens(body), work: 0 };
        Object.keys(bodies).forEach((f) => {
            if (f === name || f === 'main' || seen.indexOf(f) >= 0) return;
            const n = (body.match(new RegExp('\\b' + f + '\\s*\\(', 'g')) || []).length;
            if (!n) return;
            const c = cost(f, seen.concat(name));
            total.reads += n * c.reads; total.tokens += n * c.tokens;
            others[f] = c; fnWork[f] = c.work;
        });
        total.work = work(body, consts, fnWork);
        return (memo[name] = total);
    };
    const r = cost('main', []);
    const u = uniformVectors(code);
    return { reads: r.reads, tokens: r.tokens, work: r.work, uniforms: u.declared, packed: u.packed };
}

/** { declared, packed } uniform vectors of preprocessed code (see the header). The packing follows GLSL ES 1.00
 *  Appendix A.7 in its counting: whole rows for vec4, mat2 (2), mat4 (4), mat3 (3) and vec3 (columns 0..2), then vec2s two to a
 *  row, then floats into the free 4th columns of the vec3 / mat3 rows, the half row a lone vec2 leaves, and new rows. */
function uniformVectors(code) {
    let declared = 0, rows = 0, col3 = 0, vec2s = 0, floats = 0;
    (code.match(/uniform\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+\w+\s*(\[\s*\d+\s*\])?/g) || []).forEach((d) => {
        const parts = d.split(/\s+/), t = /^(lowp|mediump|highp)$/.test(parts[1]) ? parts[2] : parts[1];
        const arr = d.match(/\[\s*(\d+)\s*\]/), n = arr ? Number(arr[1]) : 1;
        declared += (t === 'mat3' ? 3 : t === 'mat4' ? 4 : t === 'mat2' ? 2 : 1) * n;
        if (/^sampler/.test(t)) return;
        if (t === 'mat4') rows += 4 * n;
        else if (t === 'mat2') rows += 2 * n;
        else if (/vec4$/.test(t)) rows += n;
        else if (t === 'mat3') { rows += 3 * n; col3 += 3 * n; }
        else if (/vec3$/.test(t)) { rows += n; col3 += n; }
        else if (/vec2$/.test(t)) vec2s += n;
        else floats += n;
    });
    rows += Math.ceil(vec2s / 2);
    let free = col3 + (vec2s % 2 ? 2 : 0);
    const left = Math.max(0, floats - free);
    rows += Math.ceil(left / 4);
    return { declared, packed: rows };
}

/** One effect layer: { level 'ok' | 'warn' | 'crash', text, ... } for fragment shader `src` on a w x h layer
 *  (w, h default the whole panel). */
function layer(src, w, h, target) {
    const m = measure(src);
    if (!m) return { level: 'ok', text: 'no main', reads: 0, tokens: 0, work: 0, uniforms: 0, packed: 0, load: 0 };
    const share = ((w || 1920) * (h || 720)) / PANEL, load = Math.round(m.work * share);
    const sum = m.reads + ' reads, ' + m.tokens + ' tokens, ' + m.uniforms + ' uniform vectors (' + m.packed + ' packed), loop load ' + load;
    const out = Object.assign({ load }, m);
    if (m.reads >= READS_CRASH) return Object.assign(out, { level: 'crash', text: sum + ': ' + READS_CRASH + ' reads restarted a cluster; cut to ' + READS_GOOD + ' or fewer' });
    const over = [];
    if (m.reads > READS_GOOD) over.push('reads over the ' + READS_GOOD + ' known to hold');
    if (target === 'hud' && m.uniforms > HUD_UNIFORMS) over.push('uniform vectors over the HUD\'s ' + HUD_UNIFORMS + ' (~70 restarted a cluster)');
    if (m.tokens > TOKENS_GOOD) over.push('size over the ' + TOKENS_GOOD + ' tokens known to hold (M; ' + TOKENS_THEIRS + ' crashed another car)');
    if (over.length) return Object.assign(out, { level: 'warn', text: sum + ': ' + over.join(', ') + '; untested on the car' });
    return Object.assign(out, { level: 'ok', text: sum });
}

/** Compiles a fragment shader as GLSL ES 1.00 with glslangValidator: { ok, missing, errors }. */
function compile(src) {
    const run = require('child_process').spawnSync('glslangValidator', ['--stdin', '-S', 'frag'], { input: src, encoding: 'utf8' });
    if (run.error) return { ok: false, missing: true, errors: String(run.error.message) };
    const errors = (run.stdout + run.stderr).split('\n')
        .filter((l) => /^(ERROR|WARNING):/.test(l) && !/compilation (terminated|errors)/.test(l)).join('\n');
    return { ok: run.status === 0, errors };
}

module.exports = { measure, layer, compile, uniformVectors, READS_GOOD, READS_CRASH, TOKENS_GOOD, HUD_UNIFORMS, NSK_TOKENS, NSK_READS, NSK_UNIFORMS };

if (require.main === module) {
    const shaders = require('../shared/nsk_shaders');
    const atlas = require('../shared/nsk_atlas');
    const { NskModel, MODES } = require('../shared/nsk_model');
    const LAYERS = require('../shared/nsk_engine').LAYERS.map((l) => l.name);
    const SHADER = {}; require('../shared/nsk_engine').LAYERS.forEach((l) => { SHADER[l.name] = l.shader; });
    // the largest rectangle each layer has in any mode (and while a mode change is under way)
    const big = {};
    const note = (l, r) => { const a = r[2] * r[3]; if (!big[l] || a > big[l][2] * big[l][3]) big[l] = r; };
    const car = { rpm: 3000, speed: 90, coolant: 90, oil: 95, stage: 'D', gear: 4, program: 'D', driveMode: 4, dayNight: 1 };
    MODES.forEach((a) => MODES.forEach((b) => {
        const m = new NskModel(atlas.meta, { modeSource: 'manual', manualMode: a });
        for (let i = 0; i < 20; i++) m.step(33, car);
        m.configure({ modeSource: 'manual', manualMode: b });
        for (let i = 0; i < 40; i++) { m.step(33, car); LAYERS.forEach((l) => note(l, m.rect(l))); }
        m.message({ text: 'Engine too hot. Stop the vehicle.', tone: 'red', kind: 'warn' }, true);       // 0.24.0: BMW's message on the look
        m.step(0, car); LAYERS.forEach((l) => note(l, m.rect(l)));
    }));
    const rows = [];
    let worst = 'ok';
    const compiled = {};
    let compiler = true;
    LAYERS.forEach((l) => {
        const src = shaders.layers[SHADER[l]].fs;
        const r = layer(src, big[l][2], big[l][3], 'panel');
        if (compiler && !(SHADER[l] in compiled)) {
            const b = compile(src);
            if (b.missing) compiler = false; else compiled[SHADER[l]] = b;
        }
        const b = compiled[SHADER[l]];
        const over = [];
        if (r.level === 'crash') over.push('crash mark');
        if (r.tokens > NSK_TOKENS) over.push('tokens over Neskuchno ' + NSK_TOKENS);
        if (r.reads > NSK_READS) over.push('reads over Neskuchno ' + NSK_READS);
        if (r.uniforms > NSK_UNIFORMS) over.push('uniform vectors over Neskuchno ' + NSK_UNIFORMS);
        if (b && !b.ok) over.push('does not compile: ' + b.errors);
        if (over.length) worst = 'crash';
        rows.push({ layer: l, shader: SHADER[l], rect: big[l], bytes: Buffer.byteLength(src), reads: r.reads, tokens: r.tokens, uniforms: r.uniforms, packed: r.packed, load: r.load, level: r.level, compiled: b ? b.ok : null, over: over });
    });
    if (process.argv.includes('--json')) {
        console.log(JSON.stringify({ rows: rows, margins: { tokens: NSK_TOKENS, reads: NSK_READS, uniforms: NSK_UNIFORMS }, worst: worst, compiler: compiler }));
    } else {
        console.log('layer'.padEnd(8) + 'rect (max)'.padEnd(22) + 'tokens'.padStart(7) + 'reads'.padStart(7) + 'uniform vec'.padStart(18) + 'load'.padStart(8) + '  status');
        rows.forEach((r) => console.log(r.layer.padEnd(8) + r.rect.join(',').padEnd(22) + String(r.tokens).padStart(7) + String(r.reads).padStart(7) + ('  ' + r.uniforms + ' (' + r.packed + ' packed)').padStart(18) + String(r.load).padStart(8) + '  ' + (r.over.length ? 'X ' + r.over.join('; ') : 'ok') + (r.compiled === null ? '' : r.compiled ? ', compiles' : '')));
        if (!compiler) console.log('(glslangValidator not installed: shaders compiled only in Chrome / SwiftShader by tools/render.py)');
        console.log(worst === 'crash' ? 'OVER A MARGIN' : 'every layer is under the Neskuchno margins (' + NSK_TOKENS + ' tokens, ' + NSK_READS + ' reads, ' + NSK_UNIFORMS + ' uniform vectors)');
    }
    process.exit(worst === 'crash' ? 1 : 0);
}
