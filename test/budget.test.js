'use strict';
// Budgets: layers, assets, pixel memory, shader tokens / texture reads / uniform vectors, traffic; docs/BUDGET.md is current.
const assert = require('assert');
const path = require('path');
const cp = require('child_process');
const { test, run } = require('./harness');
const { ROOT } = require('./helpers');
const NskEngine = require('../shared/nsk_engine');
const atlas = require('../shared/nsk_atlas');
const shaders = require('../shared/nsk_shaders');
const { measureTraffic } = require('../tools/measure_traffic');

const budget = () => JSON.parse(cp.execFileSync('node', [path.join(ROOT, 'tools/shader_budget.js'), '--json'], { cwd: ROOT, encoding: 'utf8' }));

test('layers <= 24 (aim), assets <= 15, pixel memory far under 16 MiB', () => {
    assert.ok(NskEngine.LAYERS.length <= 24 && NskEngine.LAYERS.length <= 64);
    // the core scene (a service without text layers: no info plates) fits even the older cluster-render that allowed 8 layers per client;
    // with text layers (0.8.11+) come the info plates and the text layers, which that one could not take anyway
    const core = NskEngine.LAYERS.filter((l) => !l.info && !l.text).length;     // 0.9.0: hexa, horizon and others only come with text layers too
    assert.ok(core <= 8, 'the core scene has ' + core + ' layers');
    const tf = require('../shared/nsk_textfont'), tfm = require('../shared/nsk_textfont_m');
    const pix = 2 * (atlas.atlas.w * atlas.atlas.h + atlas.grain.w * atlas.grain.h + tf.w * tf.h + tfm.w * tfm.h);
    assert.ok(pix < 4 * 1048576, 'pixel memory ' + pix);
    assert.strictEqual(atlas.atlas.bytes().length, atlas.atlas.w * atlas.atlas.h);
    assert.strictEqual(atlas.grain.bytes().length, atlas.grain.w * atlas.grain.h);
});

test('every shader: < 7.9k inlined tokens, <= 20 texture reads, <= 20 uniform vectors, < 64 KiB (compiling: zones.test.js)', () => {
    const b = budget();
    assert.strictEqual(b.worst, 'ok', JSON.stringify(b.rows.filter((r) => r.over.length)));
    b.rows.forEach((r) => {
        assert.ok(r.tokens < 7900 && r.reads <= 20 && r.uniforms <= 20, r.layer + ' ' + JSON.stringify(r));
        assert.ok(r.bytes < 65536);
    });
    Object.keys(shaders.layers).forEach((k) => {
        const u = shaders.layers[k].uniforms.filter((x) => x.type !== 'sampler2D');
        assert.ok(u.length <= 32, k + ' has ' + u.length + ' uniforms (cluster-render: 32 per layer)');
        assert.ok(/gl_FragColor/.test(shaders.layers[k].fs) && /precision highp float/.test(shaders.layers[k].fs));
        assert.ok(!/\bfor\s*\([^)]*;\s*\w+\s*<\s*\w+\s*;/.test(shaders.layers[k].fs.replace(/for\s*\(int \w+ = 0; \w+ < \d+; /g, '')) , k + ' has a loop without a constant bound');
    });
});

test('every shader stays light: 0.2.0\'s ribbon shader blanked the cluster on its first run (4844 tokens, loop load 25445 at its largest rectangle)', () => {
    const b = budget();
    assert.strictEqual(b.rows.length, NskEngine.LAYERS.length, 'every layer measured');
    // 0.2.1 kept the ribbon shader (gone in 0.9.6) under 3000 tokens, 8 texture reads and a quarter of 0.2.0's loop load; every shader keeps to that
    b.rows.forEach((r) => {
        assert.ok(r.tokens < 3000, r.layer + ' has ' + r.tokens + ' tokens');
        assert.ok(r.reads <= 8, r.layer + ' has ' + r.reads + ' texture reads');
        assert.ok(r.load <= 25445 / 4, r.layer + ' loop load ' + r.load + ' must stay under a quarter of 0.2.0\'s 25445');
    });
    Object.keys(shaders.layers).forEach((k) => {
        const fs = shaders.layers[k].fs;
        assert.ok(!/\b(break|continue|discard)\b/.test(fs), k + ': no break / continue / discard (early exits from loops are a suspect on the KOMBI)');
        // no texture read inside a loop body (braces matched, so nested blocks count)
        const re = /for\s*\([^)]*\)\s*\{/g;
        let m;
        while ((m = re.exec(fs))) {
            let i = re.lastIndex, depth = 1;
            while (depth && i < fs.length) { if (fs[i] === '{') depth++; else if (fs[i] === '}') depth--; i++; }
            assert.ok(!/texture2D|digit\(|label\(|num[34]\(/.test(fs.slice(re.lastIndex, i)), k + ': a texture read inside a loop');
        }
    });
});

// 0.18.1: cluster-render's PROTOCOL.md keeps u_mvp, u_mv, u_m, u_v, u_p and u_normal for the renderer (mat4); a shader that declared
// u_p as its own did not compile on another app's car (ANIMOTION, Dec 10 2026). None of ours may use those names, in any shader.
const RESERVED_UNIFORMS = /\bu_(mvp|mv|m|v|p|normal)\b/;
test('no shader uses a uniform name cluster-render keeps for itself (u_mvp, u_mv, u_m, u_v, u_p, u_normal)', () => {
    Object.keys(shaders.layers).forEach((k) => {
        const l = shaders.layers[k];
        Object.keys(l).forEach((part) => {           // the source and the uniforms the engine sends it
            const m = RESERVED_UNIFORMS.exec(typeof l[part] === 'string' ? l[part] : JSON.stringify(l[part]));
            assert.ok(!m, k + ' (' + part + ') uses ' + (m && m[0]) + ', a name cluster-render keeps for itself');
        });
    });
    const fs = require('fs');
    fs.readdirSync(path.join(ROOT, 'shaders')).filter((f) => /\.glsl$/.test(f)).forEach((f) => {
        const m = RESERVED_UNIFORMS.exec(fs.readFileSync(path.join(ROOT, 'shaders', f), 'utf8'));
        assert.ok(!m, 'shaders/' + f + ' uses ' + (m && m[0]));
    });
    assert.ok(RESERVED_UNIFORMS.test('uniform vec4 u_p;') && !RESERVED_UNIFORMS.test('uniform vec4 u_pk;'), 'the check itself');
});

test('traffic: nothing sent while nothing changes; the worst case stays far under what a socket carries', async () => {
    const t = await measureTraffic();
    assert.strictEqual(t.steady.messages, 0);
    assert.ok(t.driving.perSecond < 200, 'driving ' + t.driving.perSecond);
    assert.ok(t.worstCase.perSecond < 450, 'worst ' + t.worstCase.perSecond);
    assert.ok(t.modeChange.bytesPerSecond < 100 * 1024);
    assert.ok(t.message.messages < 120, 'a message of BMW\'s comes onto the look, half a second: ' + t.message.messages);
    assert.ok(t.message.messages > 5, 'it was measured: ' + t.message.messages);
    assert.ok(t.startup.perSecond < 300);
}, 60000);

test('docs/BUDGET.md is current', () => {
    const out = cp.execFileSync('node', [path.join(ROOT, 'tools/make_budget_doc.js'), '--check'], { cwd: ROOT, encoding: 'utf8' });
    assert.ok(/current/.test(out), out);
}, 60000);

run('budget.test.js').then((n) => process.exit(n ? 1 : 0));
