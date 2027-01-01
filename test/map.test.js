'use strict';
// 0.19.0, HORIZON's map window (shared/nsk_map.js, setting mapWindow): hosted only while a source's frames come, open only while they come in our
// window, closed at once on a loss, a pop-up, another look, Hide or a fail-safe; the card comes back in its place. Against the mock service.
const assert = require('assert');
const { test, run } = require('./harness');
const H = require('./helpers');
const { MockCluster } = require('../bench/mock_cluster');
const NskEngine = require('../shared/nsk_engine');
const Map_ = require('../shared/nsk_map');
const M = require('../shared/nsk_model');
const visible = require('../shared/visible');

const HZ = { modeSource: 'manual', manualMode: 'HORIZON', mapWindow: true };
const TURN = { say: 'TURN RIGHT', dist: '300', unit: 'm', metres: 300, road: 'Main Street', kind: 'turn', angle: 90, other: 0, side: 1 };

async function setup(o) {
    const x = o || {};
    const mock = new MockCluster({ path: H.sockPath(), hello: x.hello });
    await mock.start();
    const log = H.makeLog(), settings = H.makeSettings(Object.assign({}, HZ, x.settings)), sig = H.makeSignals(), clock = { t: 1000000 };
    const eng = new NskEngine({ log: log, settings: settings, signals: sig, spec: { id: 'neskuchno', config: {} } },
        { socketPath: mock.path, now: () => clock.t, tickMs: 2000000000, pace: H.ALL_AT_ONCE });
    await eng.start();
    const f = { mock, log, settings, sig, clock, eng, kmh: 0 };
    const reply = () => new Promise((res) => { const t = setTimeout(res, 500); eng.cr.once('status', () => { clearTimeout(t); res(); }); eng.cr.status(); });
    /** ms of the fake clock in half seconds: the car's signals, the source (feed), a status reply, the ticks of it */
    f.run = async (ms, feed) => {
        for (let k = 0; k < ms / 500; k++) {
            if (feed) feed();
            sig.speed(f.kmh); sig.rpm(1500);
            if (eng.state !== 'on') { clock.t += 500; continue; }
            await reply();
            for (let i = 0; i < 5 && eng.state === 'on'; i++) { clock.t += 100; eng._tick(); }
        }
        if (eng.state === 'on') await reply();
    };
    f.u = (name, key) => { const l = mock.layers.get(eng.refs[eng.layers.map((y) => y.name).indexOf(name)]); return l && l.uniforms[key]; };
    f.text = (key) => { const t = eng.texts.filter((y) => y.key === key)[0]; return t && mock.layers.get(t.ref).text; };
    f.window = () => { const a = f.u('bg', 'u_mp'), b = f.u('horizon', 'u_mp'); assert.deepStrictEqual(a, b, 'both layers agree'); return a[2] > 0; };
    f.card = () => f.text('lbl0');
    f.n = (op) => mock.opsOf(op).length;
    f.show = async () => {
        sig.condition('FAHREN'); sig.speed(0); sig.rpm(0); sig.gear('P');
        assert.ok(eng.show().ok);
        await H.waitFor(() => eng.state === 'on', 3000, 'on');
        await H.sleep(30);
        await f.run(6000);                      // the start-up animation over
    };
    /** showing, with a source and the window open */
    f.live = async (src) => { f.src = mock.mapSource(src); await f.show(); await f.run(2000, f.src.frame); assert.ok(f.window(), 'open\n' + log.lines.slice(-6).join('\n')); };
    f.done = async () => { eng.stop(); await mock.stop(); };
    return f;
}

test('the window: the map target\'s proportions, the shaders\' numbers the module\'s, clear of the zones and of every other text of HORIZON', () => {
    const r = Map_.RECT;
    assert.deepStrictEqual(M.HZ_MAP, r);
    assert.strictEqual(r[2] * 480, r[3] * 1088);
    for (let x = r[0]; x < r[0] + r[2]; x++) for (let y = r[1]; y < r[1] + r[3]; y++) assert.ok(y - 4 >= visible.visibleFromY(x) && !visible.zonesAt(x, y, 4).length, x + ',' + y);
    const m = new M.NskModel(require('../shared/nsk_atlas').meta, { modeSource: 'manual', manualMode: 'HORIZON' });
    m.mapWindow(true);
    for (let i = 0; i < 80; i++) m.step(33, { rpm: 7000, speed: 188, coolant: 90, oil: 95, stage: 'D', gear: 6, program: 'D', driveMode: 4, title: 'A', artist: 'B', cruise: { on: true, speed: 130 }, limitSign: 100, tripKm: 37, tripMin: 44, route: { active: true, turn: TURN } });
    assert.ok(m.uniforms('bg').u_mp[2] > 0);
    // 0.24.0: also with a message of BMW's on the look: the map under the window does not move, so the window does not either
    [false, true].forEach((message) => {
        m.message(message ? { text: 'Door open', tone: 'white', kind: 'info' } : null, true); m.step(0, m.in);
        assert.deepStrictEqual(m.uniforms('bg').u_mp, r, 'the window where the map is');
        const t = m.info();
        m.slots().forEach((s) => {
            const over = s.x < r[0] + r[2] && s.x + s.w > r[0] && s.y < r[1] + r[3] && s.y + s.h > r[1];
            if (over) assert.strictEqual(t[s.key].text, '', s.key + ' is over the map' + (message ? ' beside a message' : '') + ': ' + t[s.key].text);
        });
    });
    assert.deepStrictEqual(m.rect('route'), [0, 0, 1, 1], 'no arrow over the map');
});

test('the status text: videos with their app, target, state and counters; other lines and videos without counters are left out', () => {
    const s = 'target map: slot 0x100 scene 0x1 1088x480: shown\nlayer 3 effect of neskuchno on panel, content z 0: shown\nlayer 7 video of waze-on-cluster on map, content z -5, guide_hold 0: waiting - target parked: parked behind stock\n' +
        '  12 sent, 3 unchanged, 4 within threshold, 9 superseded, 0 settled\nlayer 8 video of vlad-carplay-mirror on panel, content z 0: shown\n  drawn by the target\'s composite; 5 sent, 0 unchanged, 0 within threshold, 1 superseded, 0 settled\nlayer 9 video of x on map, content z 0: stalled\nlayer 10 text of y on panel, content z 0: shown';
    assert.deepStrictEqual(Map_.videos(s), [{ id: '7', app: 'waze-on-cluster', target: 'map', state: 'waiting', any: 28, fresh: 16 }, { id: '8', app: 'vlad-carplay-mirror', target: 'panel', state: 'shown', any: 6, fresh: 5 }]);
    assert.deepStrictEqual(Map_.videos(''), []);
});

test('off by default, and never asked for without a service that hosts, in another look, or without a source whose frames come', async () => {
    assert.strictEqual(H.APP.settings.filter((s) => s.key === 'mapWindow')[0].default, false);
    for (const o of [{ settings: { mapWindow: false } }, { hello: { host_layers: 0 } }, { settings: { manualMode: 'AMBER' } }]) {
        const f = await setup(o), src = f.mock.mapSource();
        await f.show(); await f.run(3000, src.frame);
        assert.strictEqual(f.n('host'), 0, JSON.stringify(o));
        assert.strictEqual(f.eng.state, 'on');
        await f.done();
    }
    const f = await setup();
    await f.show(); await f.run(2000);
    assert.strictEqual(f.n('host'), 0, 'no source');
    f.mock.mapSource(); await f.run(5000);
    assert.strictEqual(f.n('host'), 0, 'a layer whose counters stand still');
    f.mock.mapSource({ state: 'stalled' }); await f.run(3000, f.mock.source.frame);
    assert.strictEqual(f.n('host'), 0, 'stalled');
    assert.ok(/TRIP/.test(f.card()));
    await f.done();
});

test('a source comes: hosted at the window\'s place, open only once its frames come there; the trip card gives way', async () => {
    const f = await setup(), src = f.mock.mapSource({ follows: false });
    await f.show();
    await f.run(2000, src.frame);
    const h = f.mock.opsOf('host');
    assert.strictEqual(h.length, 1);
    assert.deepStrictEqual([h[0].into, h[0].target, h[0].x, h[0].y, h[0].w, h[0].h, h[0].shown], ['panel', 'map', 168, 220, 408, 180, 1]);
    assert.strictEqual(f.eng.map.hosting, 'live', 'the service says live');
    assert.ok(!f.window() && /TRIP/.test(f.card()), 'live without a picture: closed, the card stays');
    src.follows = true;
    await f.run(1500, src.frame);
    assert.ok(f.window());
    assert.strictEqual(f.card(), '');
    assert.strictEqual(f.eng.failCount, 0);
    assert.ok(/map window live \(waze-on-cluster\)/.test(f.eng.health()));
    await f.done();
});

test('a source that never follows the host (the old Mirror client): given back after 4 s, asked for again after a longer wait each time', async () => {
    const f = await setup(), src = f.mock.mapSource({ app: 'vlad-carplay-mirror', follows: false });
    await f.show();
    await f.run(6000, src.frame);
    assert.deepStrictEqual([f.n('host'), f.n('unhost'), f.window()], [1, 1, false]);
    await f.run(12000, src.frame);
    assert.strictEqual(f.n('host'), 2, 'again after 10 s');
    await f.run(12000, src.frame);
    assert.strictEqual(f.n('host'), 2, 'then not before 20 s');
    assert.ok(/TRIP/.test(f.card()));
    await f.done();
});

test('frames stop: closed within 3.5 s, the map given back, the turn of a running route in its place (the trip without one); frames again: open again, one host', async () => {
    const f = await setup();
    await f.live();
    let ms = 0;
    while (f.window() && ms < 10000) { await f.run(500); ms += 500; }
    assert.ok(ms <= 4000, 'closed after ' + ms + ' ms');
    assert.ok(!f.mock.hosted && /TRIP/.test(f.card()), f.card());
    f.eng.route.read = () => ({ active: true, turn: TURN });
    await f.run(500);
    assert.deepStrictEqual([f.card(), f.text('lbl1'), f.text('sub0')], ['TURN RIGHT', '300', 'Main Street']);
    await f.run(20000);
    assert.strictEqual(f.n('host'), 1, 'not asked for while nothing comes');
    await f.run(2000, f.src.frame);
    assert.ok(f.window() && f.card() === '', 'open again');
    assert.deepStrictEqual([f.n('host'), f.n('unhost')], [2, 1]);
    await f.done();
});

test('Mirror off the Dashboard hides its own layer: closed within a second, the place kept; back on it: open within a second, no wait, however often', async () => {
    const f = await setup();
    await f.live({ app: 'vlad_carplay_map' });
    for (let i = 0; i < 5; i++) {
        f.src.state = 'hidden';
        await f.run(1000);
        assert.ok(!f.window() && /TRIP/.test(f.card()), 'closed');
        await f.run(20000);
        f.src.state = 'shown';
        await f.run(1000, f.src.frame);
        assert.ok(f.window(), 'open again');
    }
    assert.deepStrictEqual([f.n('host'), f.n('unhost')], [1, 0]);
    f.src.state = 'hidden';
    await f.run(1000);
    f.mock.source = null;                       // its service stopped while hidden
    await f.run(6000);
    assert.ok(!f.mock.hosted && !f.window(), 'given back');
    await f.done();
});

test('a repeated picture keeps the window open standing; the car moving 10 s under the same picture: frozen, closed', async () => {
    const f = await setup();
    await f.live();
    await f.run(30000, f.src.repeat);
    assert.ok(f.window(), 'a parked map stands still');
    f.kmh = 60;
    await f.run(8000, f.src.repeat);
    assert.ok(f.window());
    await f.run(4000, f.src.repeat);
    assert.ok(!f.window() && f.log.has(/has not changed for 10 s while the car moves/));
    await f.done();
});

test('no status reply at all: nothing is known, closed', async () => {
    const f = await setup();
    await f.live();
    for (let i = 0; i < 40; i++) { f.clock.t += 100; f.sig.speed(0); f.eng._tick(); }
    await H.sleep(30);
    assert.ok(!f.window() && !f.mock.hosted);
    await f.done();
});

test('a BMW pop-up: the map leaves the panel at once (our layers are see-through then), and comes back after it', async () => {
    const f = await setup();
    await f.live();
    f.mock.slotTable = 'slot 0x202 status 2: 0x1000351 class 0 map 1';
    await f.run(500, f.src.frame);
    assert.ok(!f.mock.hosted && !f.window(), 'gone with the pop-up');
    f.mock.slotTable = '';
    await f.run(5000, f.src.frame);
    assert.ok(f.mock.hosted && f.window(), 'back');
    await f.done();
});

test('another look, the setting off, Hide, a fail-safe, the car switching off: the map given back, the layers after it', async () => {
    let f = await setup();
    await f.live();
    f.settings.set('manualMode', 'AMBER');
    await f.run(500, f.src.frame);
    assert.ok(!f.mock.hosted && f.u('bg', 'u_mp')[2] === 0, 'another look');
    await f.run(3000, f.src.frame);
    assert.strictEqual(f.n('host'), 1);
    f.settings.set('manualMode', 'HORIZON');
    await f.run(5000, f.src.frame);
    assert.ok(f.window(), 'HORIZON again');
    f.settings.set('mapWindow', false);
    await f.run(500, f.src.frame);
    assert.ok(!f.mock.hosted && !f.window() && /TRIP/.test(f.card()), 'the setting off while showing');
    assert.strictEqual(f.eng.state, 'on');
    await f.done();
    for (const end of [(g) => g.eng.hide(), (g) => g.eng.failSafe('a test'), (g) => g.sig.condition('PARKEN_BN_NIO')]) {
        f = await setup();
        await f.live();
        end(f);
        await H.waitFor(() => f.mock.conns.length === 0, 2000, 'closed');
        const ops = f.mock.ops.map((o) => o.op), u = ops.lastIndexOf('unhost');
        assert.ok(u >= 0 && u < ops.indexOf('drop'), 'unhost, then the drops');
        assert.ok(!f.mock.hosted && f.mock.liveLayers().length === 0 && f.eng.state !== 'on');
        await f.done();
    }
});

test('the host refused, or taken over by another app: HORIZON goes on with its card, no fail-safe', async () => {
    let f = await setup();
    f.mock.refuse('host', 'not here');
    const src = f.mock.mapSource();
    await f.show(); await f.run(15000, src.frame);
    assert.deepStrictEqual([f.eng.state, f.eng.failCount, f.n('host'), f.window()], ['on', 0, 1, false]);
    assert.ok(/refused: not here/.test(f.eng.map.status()));
    await f.done();
    f = await setup();
    await f.live();
    f.mock.send({ ev: 'hosting', target: 'map', into: 'panel', state: 'waiting', reason: 'target map is hosted by a scene', by: '' });
    await H.sleep(20);
    await f.run(500, f.src.frame);
    assert.ok(!f.window() && f.eng.state === 'on' && f.eng.failCount === 0);
    await f.done();
});

run('map.test.js').then((n) => process.exit(n ? 1 : 0));
