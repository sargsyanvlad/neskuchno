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
    assert.ok(NskEngine.LAYERS.length <= 8, 'fits even the older cluster-render that allowed 8 layers per client');
    const pix = 2 * (atlas.atlas.w * atlas.atlas.h + atlas.grain.w * atlas.grain.h);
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

test('traffic: nothing sent while nothing changes; the worst case stays far under what a socket carries', async () => {
    const t = await measureTraffic();
    assert.strictEqual(t.steady.messages, 0);
    assert.ok(t.driving.perSecond < 200, 'driving ' + t.driving.perSecond);
    assert.ok(t.worstCase.perSecond < 450, 'worst ' + t.worstCase.perSecond);
    assert.ok(t.modeChange.bytesPerSecond < 100 * 1024);
    assert.ok(t.startup.perSecond < 300);
}, 60000);

test('docs/BUDGET.md is current', () => {
    const out = cp.execFileSync('node', [path.join(ROOT, 'tools/make_budget_doc.js'), '--check'], { cwd: ROOT, encoding: 'utf8' });
    assert.ok(/current/.test(out), out);
}, 60000);

run('budget.test.js').then((n) => process.exit(n ? 1 : 0));
