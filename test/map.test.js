'use strict';
const assert = require('assert');
const { test, run } = require('./harness');
const { MapWindow, BOX, sample } = require('../shared/nsk_map');
const visible = require('../shared/visible');
const { NskModel } = require('../shared/nsk_model');
const atlas = require('../shared/nsk_atlas');

const hello = { host_layers: 1, host_hide: 1, targets: 'map:1088x480,panel:1920x720' };
const model = { to: { key: 'hz' }, morphT: 1, startupActive: () => false, reveal: 1, vis: 1 };
const state = (s) => ({ into: 'panel', state: s });
const video = (n, app, id) => 'layer ' + (id || 10) + ' video of ' + (app || 'waze-on-cluster') +
    ' on panel, content z 0, guide_hold 0: shown\n  ' + n + ' sent, 2214 unchanged, 0 within threshold, 0 superseded, 0 settled';
function host(opts) {
    return new MapWindow({ host() {}, unhost() {} }, Object.assign({}, hello, opts));
}

test('map box keeps the map aspect ratio and clears the hood and all BMW zones by four pixels', () => {
    const [x, y, w, h] = BOX;
    assert.strictEqual(w * 480, h * 1088);
    for (let i = x; i < x + w; ++i) {
        assert.ok(y - 4 >= visible.visibleFromY(i));
        for (let j = y; j < y + h; ++j) assert.strictEqual(visible.zonesAt(i, j, 4).length, 0);
    }
});

test('only a single known shown video on the panel can open the window', () => {
    const line = video(17);
    assert.strictEqual(sample(line).sent, 17);
    assert.strictEqual(sample(video(42, 'vlad_carplay_map')).sent, 42);
    for (const bad of ['hidden', 'waiting', 'suspended', 'error', 'stalled']) {
        assert.strictEqual(sample(line.replace('shown', bad)), null);
    }
    for (const bad of [line.replace('panel', 'map'), line.replace('panel', 'hud'), line.replace('video', 'image'),
        line.replace('17 sent', 'drawn by the target\'s composite; 17 sent'), video(3, 'other'),
        line + '\n' + video(42, 'vlad_carplay_map'), 'no layers']) assert.strictEqual(sample(bad), null);
});

test('ownership, unchanged counters and old frames are not evidence of current content', () => {
    const win = host();
    const tick = (t) => win.step(t, true, model, false);
    const report = (t, n, id) => { win.status(video(n, 'waze-on-cluster', id), t); return tick(t); };
    assert.strictEqual(tick(0), null);
    win.hosting('hud', state('live'));
    assert.strictEqual(report(100, 1), null);
    win.hosting('map', state('live'));
    assert.strictEqual(report(500, 5), null);
    assert.strictEqual(report(1000, 5), null);
    assert.strictEqual(report(1500, 6), BOX);
    for (let t = 2000; t <= 4500; t += 500) assert.strictEqual(report(t, 6), BOX);
    assert.strictEqual(report(5000, 6), null);
    assert.strictEqual(report(5500, 7), BOX);
    assert.strictEqual(report(6000, 1), null);
    assert.strictEqual(report(6500, 9, 22), null);
    assert.strictEqual(report(7000, 10, 22), BOX);
    assert.strictEqual(tick(9000), null);
    assert.strictEqual(report(9500, 15, 22), null);
    assert.strictEqual(report(10000, 16, 22), BOX);
    win.hosting('map', state('waiting'));
    assert.strictEqual(tick(10001), null);
    win.hosting('map', state('live'));
    assert.strictEqual(report(10500, 17, 22), null);
    assert.strictEqual(report(11000, 18, 22), BOX);
    assert.strictEqual(tick(3), null);
    assert.strictEqual(win.step(4, false, model, false), null);
    assert.strictEqual(win.mode, 'off');
});

test('no host during startup, a morph, another look or an incompatible hello', () => {
    for (const opts of [{host_layers: 0}, {host_hide: 0}, {targets: 'map:800x480,panel:1920x720'}]) {
        const win = host(opts);
        win.step(500, true, model, false);
        assert.strictEqual(win.mode, 'off');
    }
    for (const m of [{morphT: 0.5}, {startupActive: () => true}, {reveal: 0.7}, {to: {key: 'm'}}]) {
        const win = host();
        win.step(500, true, Object.assign({}, model, m), false);
        assert.strictEqual(win.mode, 'off');
    }
});

test('fresh directions return after video loss and the route ending restores Trip', () => {
    const m = new NskModel(atlas.meta, { modeSource:'manual', manualMode:'HORIZON' });
    const route = { active: true, turn: { say:'TURN RIGHT', dist:'250', unit:'m', road:'Street', kind:'turn', angle:90 } };
    for (let t = 0; t < 80; t++) m.step(33, {route});
    assert.strictEqual(m.info().lbl0.text, 'TURN RIGHT');
    m.mapRect = BOX;
    assert.strictEqual(m.info().lbl0.text, '');
    m.mapRect = null;
    assert.strictEqual(m.info().lbl0.text, 'TURN RIGHT');
    m.step(33, {route: {active:false}});
    assert.ok(/^TRIP/.test(m.info().lbl0.text));
});
run('map.test.js').then((n) => process.exit(n ? 1 : 0));
