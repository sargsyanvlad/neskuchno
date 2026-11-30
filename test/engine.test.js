'use strict';
// Engine against the mock cluster-render socket: connect, hello check, layers, uniforms, fail-safe drops, stale signals.
const assert = require('assert');
const { test, run } = require('./harness');
const H = require('./helpers');
const { MockCluster } = require('../bench/mock_cluster');
const NskEngine = require('../shared/nsk_engine');
const { GLYPH } = require('../shared/nsk_model');

const ALLOWED_OPS = ['hello', 'asset', 'layer', 'bind', 'uniform', 'set', 'animate', 'stop', 'drop'];
const NAMES = NskEngine.LAYERS.map((l) => l.name);
const GLYPH_CH = {}; Object.keys(GLYPH).forEach((k) => { GLYPH_CH[GLYPH[k]] = k; });

/** An engine wired to a mock socket, fake signals and a fake clock (ticks are driven by step()). */
async function setup(o) {
    const x = o || {};
    const mock = new MockCluster({ path: H.sockPath(), hello: x.hello, limits: x.limits, silent: x.silent });
    await mock.start();
    const log = H.makeLog();
    const settings = H.makeSettings(x.settings);
    const sig = H.makeSignals();
    const clock = { t: 1000000 };
    const eng = new NskEngine({ log: log, settings: settings, signals: sig, spec: APP_SPEC }, {
        socketPath: mock.path, now: () => clock.t, tickMs: 2000000000, connectTimeoutMs: x.connectTimeoutMs || 5000, limits: x.limits_signals,
    });
    await eng.start();
    const f = { mock, log, settings, sig, clock, eng };
    // sync(): a round trip through the socket (status op), so everything sent before has reached the mock
    f.sync = () => new Promise((res) => {
        const cr = eng.cr;
        if (!cr || eng.state !== 'on') return setTimeout(res, 25);
        const t = setTimeout(res, 500);
        cr.once('status', () => { clearTimeout(t); res(); });
        cr.status();
    });
    // step(n, dt, feed): n ticks of dt ms of the fake clock; feed() is called before every tick (a car re-sends its cyclic signals)
    f.step = async (n, dt, feed) => { for (let i = 0; i < (n || 1); i++) { if (feed) feed(i); clock.t += dt || 33; eng._tick(); } await f.sync(); };
    f.layer = (name) => mock.layers.get(eng.refs[NAMES.indexOf(name)]);
    f.u = (name, key) => { const l = f.layer(name); return l ? l.uniforms[key] : undefined; };
    f.text = (name, key) => { const v = f.u(name, key); return v ? v.slice(0, 3).map((g) => (g < 0 ? '' : GLYPH_CH[g])).join('') : undefined; };
    f.ready = async () => { sig.condition('FAHREN'); sig.speed(0); sig.rpm(0); sig.gear('P'); };   // a car that is drive-ready, parked
    f.show = async () => { f.ready(); const r = eng.show(); assert.ok(r.ok, r.msg); await H.waitFor(() => eng.state === 'on', 3000, 'engine on'); await H.sleep(30); };
    f.done = async () => { eng.stop(); await mock.stop(); };
    return f;
}
const APP_SPEC = { id: 'neskuchno', config: { target: 'panel' } };

test('starts OFF and draws nothing, whatever the car says', async () => {
    const f = await setup();
    f.ready(); f.sig.rpm(3000); f.sig.speed(80);
    await f.step(5);
    await H.sleep(150);
    assert.strictEqual(f.eng.state, 'off');
    assert.strictEqual(f.mock.ops.length, 0, 'no op may reach cluster-render before Show');
    assert.strictEqual(f.mock.conns.length, 0, 'no connection before Show');
    await f.done();
});

test('subscribes only to the whitelisted fields (read-only), nothing else is called', async () => {
    const f = await setup();
    const all = {};
    f.sig.calls.forEach((c) => { all[c.iface] = c.fields.sort(); });
    assert.deepStrictEqual(all, {
        'de.bmw.infotainment.vehicle.CDS': ['statusEngineSpeed2', 'statusEngineTemperature'],
        'de.bmw.infotainment.vehicle.Vehicle2': ['statusCarSpeed2'],
        'de.bmw.infrastructure.VehicleInformation': ['DataPowerTrain2', 'statusGearboxDrive'],
        'de.bmw.infotainment.drivingexcitement.FES': ['statusFESVehicleDynamicSwitchHMI'],
        'de.bmw.infotainment.vehicle.Vehicle': ['statusDayNightChangeOver'],
        'de.bmw.infrastructure.VehicleCondition': ['VehicleCondition'],
    });
    await f.done();
});

test('Show is refused while the car has no vehicle state, or is off / parked / starting', async () => {
    const f = await setup();
    let r = f.eng.show();
    assert.ok(!r.ok && /vehicle state/i.test(r.msg), 'no state seen yet: ' + r.msg);
    f.sig.condition('PARKEN_BN_IO');
    r = f.eng.show();
    assert.ok(!r.ok, 'parked/off state 2');
    f.sig.condition('FAHRBEREITSCHAFT_HERSTELLEN');
    assert.ok(!f.eng.show().ok, 'drive readiness starting (8)');
    f.sig.condition('FAHRBEREITSCHAFT_BEENDEN');
    assert.ok(!f.eng.show().ok, 'drive readiness ending (12)');
    f.sig.condition('SOMETHING_NEW');
    assert.ok(!f.eng.show().ok, 'an unknown state');
    assert.strictEqual(f.mock.conns.length, 0);
    f.sig.condition('FAHREN');
    assert.ok(f.eng.show().ok, 'drive-ready 10');
    await H.waitFor(() => f.eng.state === 'on');
    await f.done();
});

test('the setting "Wait for the vehicle state" can be turned off (a car that never sends it)', async () => {
    const f = await setup({ settings: { requireVehicleState: false } });
    assert.ok(f.eng.show().ok);
    await H.waitFor(() => f.eng.state === 'on');
    await f.done();
});

test('Show: hello logged, 2 assets with pixels, 6 layers on the panel above nothing of the bottom strip, binds, u_a, deadman', async () => {
    const f = await setup();
    await f.show();
    const m = f.mock;
    assert.strictEqual(m.ops[0].op, 'hello');
    assert.strictEqual(m.ops[0].proto, 1);
    assert.strictEqual(m.ops[0].app, 'neskuchno');
    m.ops.forEach((o) => assert.ok(ALLOWED_OPS.indexOf(o.op) >= 0, 'op ' + o.op + ' is not one Neskuchno uses'));
    assert.strictEqual(m.opsOf('asset').length, 2);
    assert.ok(Array.from(m.assets.values()).every((a) => a.bytes && a.bytes.length === a.opts.w * a.opts.h), 'both assets have all their pixels');
    const layers = m.opsOf('layer');
    assert.strictEqual(layers.length, 6);
    layers.forEach((l) => {
        assert.strictEqual(l.target, 'panel');
        assert.strictEqual(l.kind, 'effect');
        assert.ok(l.x >= 0 && l.y >= 0 && l.x + l.w <= 1920, 'layer within the panel width');
        assert.ok(l.y + l.h <= 652, 'no layer reaches the bottom telltale strip (y >= 652): ' + JSON.stringify([l.x, l.y, l.w, l.h]));
        assert.ok(l.fs.length > 500 && l.fs.indexOf('gl_FragColor') > 0);
    });
    assert.strictEqual(m.opsOf('bind').length, 6);
    // every layer: u_a 1 and a deadman animation on u_a that ends at 0
    NAMES.forEach((n) => assert.deepStrictEqual(f.u(n, 'u_a'), [1], n + ' u_a'));
    const an = m.opsOf('animate');
    assert.strictEqual(an.length, 6);
    an.forEach((a) => { assert.strictEqual(a.property, 'uniform'); assert.strictEqual(a.name, 'u_a'); assert.strictEqual(a.loop, 0); assert.ok(/^0:1 \d+:1 \d+:0$/.test(a.keys), a.keys); });
    assert.ok(f.log.has(/cluster-render hello: .*"backend":"id7"/), 'the whole hello is logged for the parked test');
    assert.ok(/^SHOWING/.test(f.eng.status()), f.eng.status());
    assert.strictEqual(m.liveLayers().length, 6);
    await f.done();
});

test('signals reach the shaders: speed digits, rpm fill, gear, temperatures', async () => {
    const f = await setup();
    await f.show();
    f.sig.gear('D', 3); f.sig.temps(90, 100); f.sig.drive(4);
    await f.step(120, 33, () => { f.sig.rpm(3000); f.sig.speed(87); });                      // ~4 s: past the start-up
    assert.strictEqual(f.text('read', 'u_sd'), '87');
    assert.strictEqual(f.u('read', 'u_sd')[3], 1);
    const d0 = f.u('dial_l', 'u_d0');
    assert.ok(Math.abs(d0[0] - 30) < 0.1, 'rpm idx ' + d0[0]);
    assert.deepStrictEqual(f.u('gear', 'u_rg'), [3, 0, 0, 0], 'the rpm number: 3000');
    assert.strictEqual(f.u('gear', 'u_rp')[3], 1);
    assert.strictEqual(f.u('gear', 'u_gd')[0], 3);
    assert.strictEqual(f.text('temps', 'u_da'), '90');
    assert.strictEqual(f.text('temps', 'u_db'), '100');
    await f.done();
});

test('speed is the car\'s value to the whole km/h, with no smoothing or scaling', async () => {
    const f = await setup();
    await f.show();
    await f.step(120);
    for (const v of [0, 1, 7, 49.6, 87, 100, 130.4, 199.9, 250]) {
        f.sig.speed(v);
        await f.step(1);
        const raw = Math.round(v * 64) / 64;                 // what the car's 1/64 km/h scale can carry
        assert.strictEqual(f.text('read', 'u_sd'), String(Math.round(raw)), 'speed ' + v);
    }
    f.sig.speed(100); await f.step(1);
    f.sig.speed(50); await f.step(1);
    assert.strictEqual(f.text('read', 'u_sd'), '50', 'a falling speed shows at once');
    await f.done();
});

test('stale or missing data shows dashes and an empty dim dial, never the last value', async () => {
    const f = await setup();
    await f.show();
    f.sig.temps(90, 100);
    await f.step(120, 33, () => { f.sig.rpm(5000); f.sig.speed(80); });
    assert.strictEqual(f.text('read', 'u_sd'), '80');
    f.clock.t += 2500;               // past the 2 s limit of rpm and speed, nothing arrives
    await f.step(6);
    assert.strictEqual(f.text('read', 'u_sd'), '--', 'speed 80 is not shown once it is stale');
    assert.strictEqual(f.u('read', 'u_sd')[3], 0, 'dimmed');
    const d0 = f.u('dial_l', 'u_d0');
    assert.ok(d0[0] < 0.5, 'the needle fell to zero, it does not stand at the last value: ' + d0[0]);
    assert.deepStrictEqual(f.u('gear', 'u_rg'), [17, 17, 17, 17], 'the rpm number is dashes');
    assert.ok(f.u('gear', 'u_rp')[3] < 1, 'and dimmed');
    // the slow temperatures stay good for a minute, then they go too
    assert.strictEqual(f.text('temps', 'u_da'), '90');
    f.clock.t += 61000; await f.step(2);
    assert.strictEqual(f.text('temps', 'u_da'), '--');
    assert.strictEqual(f.u('temps', 'u_da')[3], 0);
    await f.done();
});

test('a standstill value of 0 stands while the provider is up; a lost provider invalidates at once', async () => {
    const f = await setup();
    await f.show();
    f.sig.speed(0); f.sig.rpm(0);
    await f.step(120);
    f.clock.t += 20000; await f.step(3);
    assert.strictEqual(f.text('read', 'u_sd'), '0');
    assert.strictEqual(f.u('read', 'u_sd')[3], 1);
    f.sig.setAvailable(f.sig.I.V2, false);
    await f.step(2);
    assert.strictEqual(f.text('read', 'u_sd'), '--');
    await f.done();
});

test('steady state sends almost nothing (changed uniforms only)', async () => {
    const f = await setup();
    await f.show();
    f.sig.gear('D', 4); f.sig.temps(90, 95);
    const feed = () => { f.sig.rpm(2500); f.sig.speed(60); };
    await f.step(120, 33, feed);
    const before = f.mock.ops.length;
    await f.step(60, 33, feed);
    const sent = f.mock.ops.length - before - 1;     // minus the status op of sync()
    assert.ok(sent <= 12, 'unchanged state, ' + sent + ' ops in 60 ticks');
    await f.step(30, 33, () => { f.sig.rpm(3200); f.sig.speed(60); });
    assert.ok(f.mock.ops.length - before < 120, 'a moving needle stays cheap');
    await f.done();
});

test('Hide: every layer and asset dropped, socket closed, within a moment; state off', async () => {
    const f = await setup();
    await f.show();
    const t0 = Date.now();
    const r = f.eng.hide();
    assert.ok(r.ok);
    await H.waitFor(() => f.mock.liveLayers().length === 0 && f.mock.assets.size === 0 && f.mock.conns.length === 0, 1000, 'drop');
    assert.ok(Date.now() - t0 < 500, 'took ' + (Date.now() - t0) + ' ms');
    assert.strictEqual(f.eng.state, 'off');
    assert.strictEqual(f.mock.opsOf('drop').length, 8, '6 layers + 2 assets dropped explicitly');
    // Hide in every state is harmless
    f.eng.hide(); f.eng.hide();
    await f.done();
});

test('Show again after Hide builds a fresh scene', async () => {
    const f = await setup();
    await f.show();
    f.eng.hide();
    await H.waitFor(() => f.mock.conns.length === 0);
    await f.show();
    assert.strictEqual(f.mock.liveLayers().length, 6);
    assert.strictEqual(f.mock.opsOf('hello').length, 2);
    await f.done();
});

test('a refused op (too many layers) drops everything, stays off and does not retry', async () => {
    const f = await setup();
    f.mock.refuse('layer', 'too many layers', 1);
    f.ready();
    assert.ok(f.eng.show().ok);
    await H.waitFor(() => f.eng.state === 'failed', 3000, 'failed');
    assert.ok(/too many layers/.test(f.eng.reason), f.eng.reason);
    await H.sleep(1500);
    assert.strictEqual(f.mock.liveLayers().length, 0);
    assert.strictEqual(f.mock.conns.length, 0, 'closed');
    assert.strictEqual(f.mock.opsOf('hello').length, 1, 'no reconnect');
    assert.ok(/^OFF \(fail-safe\)/.test(f.eng.status()));
    await f.done();
});

test('the layer limit of the service is respected: a service that allows 8 layers is fine with 6', async () => {
    const f = await setup({ limits: { layers: 8 } });
    await f.show();
    assert.strictEqual(f.eng.state, 'on');
    await f.done();
});

test('a service that allows only 4 layers refuses the 5th: fail-safe, nothing left up', async () => {
    const f = await setup({ limits: { layers: 4 } });
    f.ready();
    f.eng.show();
    await H.waitFor(() => f.eng.state === 'failed', 3000);
    await H.sleep(100);
    assert.strictEqual(f.mock.liveLayers().length, 0);
    await f.done();
});

test('a layer error event drops everything', async () => {
    const f = await setup();
    await f.show();
    f.mock.setLayerState(f.eng.refs[2], 'error', 'shader did not compile');
    await H.waitFor(() => f.eng.state === 'failed');
    await H.waitFor(() => f.mock.liveLayers().length === 0 && f.mock.conns.length === 0);
    assert.ok(/shader did not compile/.test(f.eng.reason));
    await f.done();
});

test('a refused uniform while running drops everything', async () => {
    const f = await setup();
    await f.show();
    f.mock.refuse('uniform', 'bad uniform', 1);
    f.sig.speed(120); await f.step(2);
    await H.waitFor(() => f.eng.state === 'failed');
    await H.waitFor(() => f.mock.liveLayers().length === 0);
    await f.done();
});

test('layers that are waiting / suspended are reported, not a failure', async () => {
    const f = await setup();
    await f.show();
    f.mock.setLayerState(f.eng.refs[1], 'waiting', 'target not shown');
    await H.sleep(50);
    assert.strictEqual(f.eng.state, 'on');
    assert.ok(/waiting/.test(f.eng.status()), f.eng.status());
    await f.done();
});

test('the render-side deadman refused: the engine runs without it, layers stay opaque and say so', async () => {
    const f = await setup();
    f.mock.refuse('animate', 'no animations here', 99);
    await f.show();
    await H.sleep(100);
    assert.strictEqual(f.eng.state, 'on');
    assert.strictEqual(f.eng.deadman.ok, false);
    NAMES.forEach((n) => { assert.deepStrictEqual(f.u(n, 'u_a'), [1]); assert.deepStrictEqual(Object.keys(f.layer(n).anims), [], 'no animation left running on ' + n); });
    assert.ok(/deadman unavailable/.test(f.eng.status()));
    await f.done();
});

test('the deadman can be turned off in the settings: no animation, u_a stays 1', async () => {
    const f = await setup({ settings: { deadman: false } });
    await f.show();
    assert.strictEqual(f.mock.opsOf('animate').length, 0);
    NAMES.forEach((n) => assert.deepStrictEqual(f.u(n, 'u_a'), [1]));
    await f.done();
});

test('the deadman is re-armed while the engine is alive (the animation is replaced, not stacked)', async () => {
    const f = await setup();
    await f.show();
    f.eng._armDeadman(false);
    f.eng._armDeadman(false);
    await H.sleep(60);
    const l = f.layer('bg');
    assert.deepStrictEqual(Object.keys(l.anims), ['1'], 'one animation per layer, replaced in place');
    assert.strictEqual(f.mock.opsOf('animate').length, 18);
    await f.done();
});

test('connection lost: fail-safe, no reconnect, no replay of layers', async () => {
    const f = await setup();
    await f.show();
    f.mock.killConnections();
    await H.waitFor(() => f.eng.state === 'failed', 2000);
    await H.sleep(1500);
    assert.strictEqual(f.mock.opsOf('hello').length, 1, 'the client did not reconnect');
    assert.strictEqual(f.mock.opsOf('layer').length, 6, 'no replay');
    assert.strictEqual(f.mock.liveLayers().length, 0);
    await f.done();
});

test('vehicle state 12 or <=5 while showing: dropped, stays off when the state returns; 8 holds the layers', async () => {
    const f = await setup();
    await f.show();
    f.sig.condition('FAHRBEREITSCHAFT_HERSTELLEN');
    await H.sleep(50);
    assert.strictEqual(f.eng.state, 'on', 'state 8 does not drop what is up');
    f.sig.condition('FAHRBEREITSCHAFT_BEENDEN');
    await H.waitFor(() => f.eng.state === 'failed');
    assert.ok(/switching off/.test(f.eng.reason));
    await H.waitFor(() => f.mock.liveLayers().length === 0 && f.mock.conns.length === 0);
    f.sig.condition('FAHREN');
    await H.sleep(1200);
    assert.strictEqual(f.eng.state, 'failed', 'no automatic return');
    assert.strictEqual(f.mock.opsOf('hello').length, 1);
    assert.ok(f.eng.show().ok, 'the user can press Show again');
    await H.waitFor(() => f.eng.state === 'on');
    await f.done();
});

test('vehicle state 5 (off) while showing drops everything too', async () => {
    const f = await setup();
    await f.show();
    f.sig.condition('WOHNEN');
    await H.waitFor(() => f.eng.state === 'failed');
    await H.waitFor(() => f.mock.liveLayers().length === 0);
    await f.done();
});

test('an exception in the draw loop drops everything', async () => {
    const f = await setup();
    await f.show();
    f.eng.model.step = () => { throw new Error('boom'); };
    await f.step(1);
    assert.strictEqual(f.eng.state, 'failed');
    assert.ok(/boom/.test(f.eng.reason));
    await H.waitFor(() => f.mock.liveLayers().length === 0 && f.mock.conns.length === 0);
    await f.done();
});

test('hello: a service that is not iDrive 7 / has no 1920x720 panel / speaks another protocol is not used', async () => {
    for (const [hello, re] of [[{ backend: 'id8' }, /backend/], [{ targets: 'map:1088x480,hud:800x480' }, /panel/], [{ proto: 2 }, /protocol/]]) {
        const f = await setup({ hello: hello });
        f.ready();
        f.eng.show();
        await H.waitFor(() => f.eng.state === 'failed', 2000, JSON.stringify(hello));
        assert.ok(re.test(f.eng.reason), f.eng.reason);
        assert.strictEqual(f.mock.opsOf('layer').length, 0, 'no layer is made on a service we do not trust');
        assert.strictEqual(f.mock.opsOf('asset').length, 0);
        await f.done();
    }
});

test('hello without the optional features (no text, no hosting, no canvas, ...) still works: Neskuchno uses none of them', async () => {
    const f = await setup({ hello: { text: undefined, host_layers: undefined, host_hide: undefined, canvas: undefined, values: undefined, curves: undefined, render_state: undefined, samplers: undefined } });
    await f.show();
    assert.strictEqual(f.eng.state, 'on');
    assert.strictEqual(f.mock.liveLayers().length, 6);
    f.mock.ops.forEach((o) => assert.ok(ALLOWED_OPS.indexOf(o.op) >= 0));
    await f.done();
});

test('hello with text 0 (text shaders refused) is fine', async () => {
    const f = await setup({ hello: { text: 0 } });
    await f.show();
    assert.strictEqual(f.eng.state, 'on');
    await f.done();
});

test('no answer to the hello: fail-safe after the timeout, nothing is built', async () => {
    const f = await setup({ silent: true, connectTimeoutMs: 300 });
    f.ready();
    f.eng.show();
    await H.waitFor(() => f.eng.state === 'failed', 2000);
    assert.ok(/did not answer/.test(f.eng.reason));
    assert.strictEqual(f.mock.opsOf('layer').length, 0);
    await f.done();
});

test('no cluster-render socket at all: fail-safe after the timeout, no exception', async () => {
    const f = await setup({ connectTimeoutMs: 300 });
    await f.mock.stop();
    f.ready();
    assert.ok(f.eng.show().ok);
    await H.waitFor(() => f.eng.state === 'failed', 2000);
    assert.ok(/did not answer/.test(f.eng.reason));
    f.eng.stop();
});

test('drive mode: follows the car, falls back to the manual choice, STEALTH at night on request', async () => {
    const f = await setup();
    await f.show();
    f.sig.drive(1); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'SPORT');
    f.sig.drive(2); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'MOTORSPORT');
    f.sig.drive(7); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'EFFICIENCY');
    f.settings.set('modeSource', 'manual'); f.settings.set('manualMode', 'SPORT'); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'SPORT', 'manual wins');
    f.settings.set('modeSource', 'auto'); f.settings.set('manualMode', 'COMFORT');
    await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'EFFICIENCY');
    f.sig.drive(4); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'COMFORT');
    f.settings.set('nightStealth', true); f.sig.dayNight('NACHT'); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'STEALTH');
    f.sig.dayNight('TAG'); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'COMFORT');
    await f.done();
});

test('start-up sweep only at a verified standstill in P; it ends the moment the car moves', async () => {
    let f = await setup();
    f.sig.condition('FAHREN'); f.sig.speed(0); f.sig.rpm(0); f.sig.gear('P');
    f.eng.show();
    await H.waitFor(() => f.eng.state === 'on');
    assert.strictEqual(f.eng.model.startup.sweep, true, 'parked: sweep');
    await f.step(30);
    f.sig.speed(5); await f.step(1);
    assert.strictEqual(f.eng.model.startup.sweep, false, 'moving: the sweep ends');
    await f.done();
    f = await setup();
    f.sig.condition('FAHREN'); f.sig.speed(60); f.sig.rpm(2000); f.sig.gear('D', 3);
    f.eng.show();
    await H.waitFor(() => f.eng.state === 'on');
    assert.strictEqual(f.eng.model.startup.sweep, false, 'driving: fade only');
    await f.done();
    f = await setup();
    f.sig.condition('FAHREN');            // no speed / gear known at all: not verified
    f.eng.show();
    await H.waitFor(() => f.eng.state === 'on');
    assert.strictEqual(f.eng.model.startup.sweep, false, 'unknown: fade only');
    await f.done();
});

test('the replay setting plays the sweep only when parked', async () => {
    const f = await setup();
    await f.show();
    await f.step(120);
    f.sig.speed(30); f.sig.gear('D', 2); await f.step(1);
    f.settings.set('replayStart', true);
    assert.strictEqual(f.eng.model.startup.on, false, 'refused while moving');
    assert.strictEqual(f.settings.get('replayStart'), false, 'the switch goes back');
    f.sig.speed(0); f.sig.gear('P'); f.sig.rpm(0); await f.step(1);
    f.settings.set('replayStart', true);
    assert.strictEqual(f.eng.model.startup.on, true, 'parked: plays');
    await f.done();
});

test('predictive redline follows the oil temperature and is advisory only', async () => {
    const f = await setup();
    await f.show();
    f.sig.temps(60, 40); f.sig.rpm(1500); f.sig.speed(0); await f.step(120);
    const cold = f.u('dial_l', 'u_d1')[0];
    f.sig.temps(90, 100); await f.step(5);
    const warm = f.u('dial_l', 'u_d1')[0];
    assert.ok(cold < warm, 'cold limit is lower: ' + cold + ' < ' + warm);
    assert.ok(Math.abs(f.u('dial_l', 'u_d0')[2] - 65) < 1e-3, 'the configured ceiling is marked as it is');
    f.settings.set('predictive', false); await f.step(2);
    assert.ok(Math.abs(f.u('dial_l', 'u_d1')[0] - 65) < 1e-3);
    await f.done();
});

run('engine.test.js').then((n) => process.exit(n ? 1 : 0));
