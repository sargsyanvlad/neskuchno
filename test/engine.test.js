'use strict';
// Engine against the mock cluster-render socket: connect, hello check, layers, uniforms, fail-safe drops, stale signals.
const assert = require('assert');
const { test, run } = require('./harness');
const H = require('./helpers');
const { MockCluster } = require('../bench/mock_cluster');
const NskEngine = require('../shared/nsk_engine');
const { GLYPH, sq } = require('../shared/nsk_model');

const ALLOWED_OPS = ['hello', 'asset', 'layer', 'bind', 'uniform', 'set', 'animate', 'stop', 'drop', 'font', 'text', 'status'];
// the core scene's layers: the info block's plates come only with its text layers (a service whose hello has text 1)
const NAMES = NskEngine.LAYERS.filter((l) => !l.info && !l.text).map((l) => l.name);      // the mock has no text layers: no info plates, no hexa / rings (0.9.0)
const GLYPH_CH = {}; Object.keys(GLYPH).forEach((k) => { GLYPH_CH[GLYPH[k]] = k; });

/** An engine wired to a mock socket, fake signals and a fake clock (ticks are driven by step()). */
async function setup(o) {
    const x = o || {};
    // the core scene by default: a service without text layers (no info block); the info block's tests ask for text 1
    const mock = new MockCluster({ path: H.sockPath(), hello: Object.assign({ text: 0 }, x.hello || {}), limits: x.limits, silent: x.silent });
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
    f.layer = (name) => mock.layers.get(eng.refs[eng.layers.map((l) => l.name).indexOf(name)]);
    f.textOf = (key) => { const t = eng.texts.filter((x) => x.key === key)[0]; const l = t && mock.layers.get(t.ref); return l ? l.text : undefined; };
    f.u = (name, key) => { const l = f.layer(name); return l ? l.uniforms[key] : undefined; };
    // M's rev counters (the mside layer): the rpm, the red end, the (predicted) limit, as fractions of the scale (to 8000)
    f.rev = () => f.u('mside', 'u_st');
    f.text = (name, key) => { const v = f.u(name, key); return v ? v.slice(0, 3).map((g) => (g < 0 ? '' : GLYPH_CH[g])).join('') : undefined; };
    f.ready = async () => { sig.condition('FAHREN'); sig.speed(0); sig.rpm(0); sig.gear('P'); };   // a car that is drive-ready, parked
    // show(): on, every asset the engine made at the mock with all its pixels (they stream after the layers, and the two fonts' atlases after
    // the effect layers' assets: 0.10.0's larger M font took longer than the 30 ms that followed under load, the old timing flake), then 30 ms
    f.show = async () => {
        f.ready(); const r = eng.show(); assert.ok(r.ok, r.msg); await H.waitFor(() => eng.state === 'on', 3000, 'engine on');
        const made = 2 + (eng.textOn ? 2 : 0);          // the atlas and the grain; the two fonts' atlases where the service draws text
        await H.waitFor(() => mock.assets.size >= made
            && Array.from(mock.assets.values()).every((a) => a.bytes && a.bytes.length === a.opts.w * a.opts.h), 3000, 'every asset\'s pixels');
        await H.sleep(30);
    };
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

// --- 0.17.0, the automatic Show (setting autoShow, off by default) ------------------------------------------------------------------
// the automatic Show's clock: _autoTick() once per call after the fake clock moved (its timer runs once a second on the car)
const autoTicks = async (f, n, dt) => { for (let i = 0; i < n; i++) { f.clock.t += dt || 1000; f.eng._autoTick(); } await H.sleep(5); };

test('the automatic Show (0.17.0): off by default, nothing is drawn by itself, whatever the car says', async () => {
    const f = await setup();
    assert.strictEqual(f.settings.get('autoShow'), false, 'off by default (app.json)');
    f.ready();
    await autoTicks(f, 30);
    await H.sleep(50);
    assert.strictEqual(f.eng.state, 'off');
    assert.strictEqual(f.mock.conns.length, 0, 'no connection');
    assert.ok(!f.log.has(/automatic Show/));
    await f.done();
});

test('the automatic Show (0.17.0): with the setting, it shows once the car has been ready 3 s; again after the car was switched off and on; the user\'s Hide holds it off until then', async () => {
    const f = await setup({ settings: { autoShow: true } });
    assert.ok(/Shows by itself when the car is ready/.test(f.eng.status()), f.eng.status());
    await autoTicks(f, 5);
    assert.strictEqual(f.eng.state, 'off', 'no vehicle state yet: nothing');
    f.sig.condition('PARKEN_BN_IO');
    await autoTicks(f, 5);
    assert.strictEqual(f.eng.state, 'off', 'parked: nothing');
    f.ready();
    await autoTicks(f, 2);
    assert.strictEqual(f.eng.state, 'off', 'ready under 3 s: not yet');
    await autoTicks(f, 2);
    await H.waitFor(() => f.eng.state === 'on', 3000, 'shown by itself');
    assert.ok(f.log.has(/automatic Show \(try 1 of 6, vehicle state 10\)/), f.log.lines.join('\n'));
    assert.ok(Number(f.settings.get('autoShowAt')) > 0, 'the guard\'s mark while it is young');
    await autoTicks(f, 61);
    assert.strictEqual(Number(f.settings.get('autoShowAt')), 0, 'a clean minute: the mark cleared');
    assert.ok(f.log.has(/automatic Show: a clean minute/));
    // the car switches off: the layers go (the fail-safe); the next drive shows again by itself
    f.sig.condition('FAHRBEREITSCHAFT_BEENDEN');
    assert.strictEqual(f.eng.state, 'failed');
    assert.strictEqual(f.settings.get('autoShow'), true, 'a switch-off is no failure of ours');
    await autoTicks(f, 10);
    assert.strictEqual(f.eng.state, 'failed', 'not while it is switching off');
    f.sig.condition('FAHREN');
    await autoTicks(f, 4);
    await H.waitFor(() => f.eng.state === 'on', 3000, 'shown again on the next drive');
    // the user's Hide: off until the car is switched off and on (or Show)
    f.eng.hide();
    await autoTicks(f, 30);
    assert.strictEqual(f.eng.state, 'off', 'Hide holds it off');
    assert.strictEqual(Number(f.settings.get('autoShowAt')), 0);
    f.sig.condition('WOHNEN'); f.sig.condition('FAHREN');
    await autoTicks(f, 4);
    await H.waitFor(() => f.eng.state === 'on', 3000, 'the next drive');
    // the setting off: nothing by itself
    f.eng.hide();
    f.settings.set('autoShow', false);
    f.sig.condition('WOHNEN'); f.sig.condition('FAHREN');
    await autoTicks(f, 10);
    assert.strictEqual(f.eng.state, 'off');
    await f.done();
});

test('the automatic Show (0.17.0): a fail-safe within a minute of its layers coming up turns the setting off and it stays off; a later one keeps the setting but stays off this drive', async () => {
    const f = await setup({ settings: { autoShow: true } });
    f.ready();
    await autoTicks(f, 4);
    await H.waitFor(() => f.eng.state === 'on', 3000, 'shown by itself');
    await autoTicks(f, 20);
    f.eng.failSafe('layer bg error: a bench test');
    assert.strictEqual(f.eng.state, 'failed');
    assert.strictEqual(f.settings.get('autoShow'), false, 'turned off');
    assert.strictEqual(Number(f.settings.get('autoShowAt')), 0);
    assert.ok(f.log.has(/automatic Show turned off: a fail-safe 2\d s after its layers came up \(layer bg error: a bench test\)/), f.log.lines.join('\n'));
    f.settings.set('autoShow', true);           // even with the setting back on: a fail-safe stays off this drive
    await autoTicks(f, 30);
    assert.strictEqual(f.eng.state, 'failed', 'no automatic Show after a fail-safe this drive');
    // the user's Show; then a fail-safe after a clean minute keeps the setting (this drive stays off)
    const g = await setup({ settings: { autoShow: true } });
    g.ready();
    await autoTicks(g, 4);
    await H.waitFor(() => g.eng.state === 'on', 3000, 'shown by itself');
    await autoTicks(g, 61);
    g.eng.failSafe('the connection to cluster-render was lost');
    assert.strictEqual(g.settings.get('autoShow'), true, 'after a clean minute the setting stays');
    await autoTicks(g, 30);
    assert.strictEqual(g.eng.state, 'failed', 'but this drive stays off');
    await f.done(); await g.done();
});

test('the automatic Show (0.17.0): cluster-render not up yet is tried again, 10 s apart, 6 times a drive; then it waits for Show', async () => {
    const f = await setup({ settings: { autoShow: true }, connectTimeoutMs: 100 });
    await f.mock.stop();                          // no service yet (a boot)
    f.ready();
    await autoTicks(f, 3);
    for (let i = 1; i <= 6; i++) {
        await autoTicks(f, 1, i === 1 ? 1000 : 10000);
        await H.waitFor(() => f.eng.state === 'failed', 3000, 'try ' + i + ' failed');
        assert.ok(f.log.has(new RegExp('automatic Show \\(try ' + i + ' of 6')), 'try ' + i);
        assert.strictEqual(f.settings.get('autoShow'), true, 'no answer is no failure of ours');
    }
    await autoTicks(f, 2, 10000);
    assert.ok(f.log.has(/automatic Show: 6 tries this drive/), f.log.lines.join('\n'));
    assert.strictEqual(f.eng.state, 'failed');
    // the service comes up; the next drive tries again
    await f.mock.start();
    f.sig.condition('WOHNEN'); f.sig.condition('FAHREN');
    await autoTicks(f, 4);
    await H.waitFor(() => f.eng.state === 'on', 3000, 'shown on the next drive');
    await f.done();
});

test('the automatic Show (0.17.0): a Show the app did not live through (its mark still in the settings at the start) turns the setting off', async () => {
    const f = await setup({ settings: { autoShow: true, autoShowAt: 1700000000000 } });
    assert.strictEqual(f.settings.get('autoShow'), false);
    assert.strictEqual(Number(f.settings.get('autoShowAt')), 0);
    assert.ok(f.log.has(/automatic Show turned off: the last one \(2023-11-14T22:13:20.000Z\) did not live a clean minute/), f.log.lines.join('\n'));
    f.ready();
    await autoTicks(f, 10);
    assert.strictEqual(f.eng.state, 'off');
    const g = await setup({ settings: { autoShow: false, autoShowAt: 1700000000000 } });
    assert.strictEqual(Number(g.settings.get('autoShowAt')), 0, 'the mark goes');
    assert.ok(!g.log.has(/turned off/));
    await f.done(); await g.done();
});

// --- 0.17.1, the KOMBI's display going away under the layers ---------------------------------------------------------------------
const PANEL = (state, reason) => ({ ev: 'target', target: 'panel', state: state, reason: reason || '' });

test('the KOMBI\'s display going away under the layers (0.17.1): every layer goes at once and it stays off; unavailable before it was up, or another target, is no failure', async () => {
    const f = await setup();
    await f.show();
    f.mock.send(PANEL('unavailable', 'display service not available'));
    await f.sync(); await H.sleep(20);
    assert.strictEqual(f.eng.state, 'on', 'not up yet on this connection (a boot): the layers wait for it');
    f.mock.send(PANEL('shown'));
    f.mock.send({ ev: 'target', target: 'map', state: 'unavailable', reason: 'display service not available' });
    await f.sync(); await H.sleep(20);
    assert.strictEqual(f.eng.state, 'on', 'the map target is not ours');
    f.mock.send(PANEL('unavailable', 'display service not available'));
    await H.waitFor(() => f.eng.state === 'failed', 3000, 'failed');
    await H.waitFor(() => f.mock.liveLayers().length === 0 && f.mock.conns.length === 0, 3000, 'every layer gone, the connection closed');
    assert.ok(/^the KOMBI's display went away under Neskuchno's layers \(target panel unavailable: display service not available\)$/.test(f.eng.reason), f.eng.reason);
    assert.ok(!f.log.has(/automatic Show/), 'the setting is off: nothing about it');
    // the next connection starts afresh: unavailable before it is up is again no failure
    const r = f.eng.show();
    assert.ok(r.ok, r.msg);
    await H.waitFor(() => f.eng.state === 'on', 3000, 'on again by Show');
    f.mock.send(PANEL('unavailable', 'display service not available'));
    await f.sync(); await H.sleep(20);
    assert.strictEqual(f.eng.state, 'on');
    await f.done();
});

test('the KOMBI\'s display going away (0.17.1): the automatic Show turns off 10 s later, whenever it happens; not when the car switches off meanwhile', async () => {
    const f = await setup({ settings: { autoShow: true } });
    f.ready();
    await autoTicks(f, 4);
    await H.waitFor(() => f.eng.state === 'on', 3000, 'shown by itself');
    f.mock.send(PANEL('shown'));
    await f.sync();
    await autoTicks(f, 90);                       // past the guard's first minute: a KOMBI loss counts whenever
    f.mock.send(PANEL('unavailable', 'display service not available'));
    await H.waitFor(() => f.eng.state === 'failed', 3000, 'failed');
    assert.strictEqual(f.settings.get('autoShow'), true, 'not at once: the car may be switching off');
    assert.ok(f.log.has(/automatic Show: the KOMBI went away under the layers; the setting turns off in 10 s/), f.log.lines.join('\n'));
    await autoTicks(f, 9);
    assert.strictEqual(f.settings.get('autoShow'), true);
    await autoTicks(f, 2);
    assert.strictEqual(f.settings.get('autoShow'), false, 'turned off');
    assert.ok(f.log.has(/automatic Show turned off: the KOMBI's display went away under Neskuchno's layers/), f.log.lines.join('\n'));
    await autoTicks(f, 30);
    assert.strictEqual(f.eng.state, 'failed', 'stays off this drive');
    // the KOMBI going dark with the car switching off: the setting stays, the next drive shows by itself
    const g = await setup({ settings: { autoShow: true } });
    g.ready();
    await autoTicks(g, 4);
    await H.waitFor(() => g.eng.state === 'on', 3000, 'shown by itself');
    g.mock.send(PANEL('shown'));
    await g.sync();
    g.mock.send(PANEL('unavailable', 'display service not available'));
    await H.waitFor(() => g.eng.state === 'failed', 3000, 'failed');
    await autoTicks(g, 3);
    g.sig.condition('FAHRBEREITSCHAFT_BEENDEN');
    assert.ok(g.log.has(/automatic Show stays on: the KOMBI went dark with the car switching off/), g.log.lines.join('\n'));
    await autoTicks(g, 15);
    assert.strictEqual(g.settings.get('autoShow'), true);
    g.sig.condition('FAHREN');
    await autoTicks(g, 4);
    await H.waitFor(() => g.eng.state === 'on', 3000, 'the next drive');
    await f.done(); await g.done();
});

test('cluster-render\'s quarantine (0.17.1): it stays off with the reason, and the automatic Show turns off', async () => {
    const f = await setup({ settings: { autoShow: true } });
    f.ready();
    await autoTicks(f, 4);
    await H.waitFor(() => f.eng.state === 'on', 3000, 'shown by itself');
    f.mock.send({ ev: 'quarantine', reason: 'the display service went away twice within 10 min after this app\'s layers' });
    await H.waitFor(() => f.eng.state === 'failed', 3000, 'failed');
    await H.waitFor(() => f.mock.liveLayers().length === 0, 3000, 'every layer gone');
    assert.ok(/^cluster-render keeps Neskuchno off the display until the next ignition cycle \(quarantine: the display service went away twice/.test(f.eng.reason), f.eng.reason);
    await autoTicks(f, 11);
    assert.strictEqual(f.settings.get('autoShow'), false);
    assert.strictEqual(f.eng.state, 'failed');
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
        'de.bmw.infotainment.drivingexcitement.FES': ['statusActualValueTorque2', 'statusFESVehicleDynamicSwitchHMI', 'statusSwitchDriveDynamicSport2'],
        'de.bmw.infotainment.vehicle.Vehicle': ['statusDayNightChangeOver', 'statusNewCurrentUnitsStatusExt'],
        'de.bmw.infrastructure.VehicleCondition': ['VehicleCondition', 'vehicleConditionNoCrc'],     // 0.18.1: the copy without a CRC
        'de.bmw.infotainment.vehicle.TPMS': ['statusTyrePressure', 'statusTyreTemperature'],     // Dec 5 2026: the tyres' temperatures (M)
        'de.bmw.infotainment.KombiIF': ['statusBordcomputerAverage', 'statusBordcomputerTravelData', 'statusRangeTankStatus'],
        'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState': ['playerMetadata'],
        'de.bmw.infrastructure.analytics.BasicDataSet': ['basicDataSet'],              // 0.8.0: the gearbox oil (subscribed, never polled)
        'de.bmw.infotainment.displaydataserver.DisplayDataServer': ['functionalLibraryData'],      // 0.9.0: the cruise control, the speed limit sign
        'de.bmw.infotainment.displaydata.DisplayDataServer2': ['functionalLibraryData'],
        'de.bmw.body.Light': ['IndicatorSteeringColumn', 'IndicatorSteeringColumnComplete'],       // 0.9.4: the BC button (subscribed, never polled)
        'de.bmw.infotainment.a4a.carplay.CarPlayManager': ['projectedGuidanceActive'],             // 0.9.10: a route runs (CarPlay)
        'de.bmw.infotainment.navigation.guiding.Guidance': ['guidanceState', 'guidingProvider'],  // 0.9.10: a route runs (BMW's navigation); 0.9.14: whose route
        'de.bmw.infotainment.misc.MDrive': ['dataDisplayGearbox'],                                 // 0.10.1: the cluster's gearbox programme (subscribed, never polled)
    });
    const NAMED = { [f.sig.I.MEDIA]: 'HMI_CID', [f.sig.I.CARPLAY]: 'CarPlayManagerInst1', [f.sig.I.GUIDANCE]: 'Main_Instance' };
    f.sig.calls.forEach((c) => assert.strictEqual(c.inst, NAMED[c.iface] || '1', c.iface + ' instance'));
    assert.strictEqual(f.sig.queries.length, 0, 'no question asked without a route');
    // polled (a getter read, never a write): the speed every 2 s, the engine values 5 s, the tyres and the trip computer 10 s
    const poll = {}; f.sig.calls.forEach((c) => { poll[c.iface] = c.opts && c.opts.pollMs; });
    assert.strictEqual(poll[f.sig.I.V2], 2000);
    assert.strictEqual(poll[f.sig.I.TPMS], 10000);
    assert.strictEqual(poll[f.sig.I.KOMBI], 10000);
    assert.strictEqual(poll[f.sig.I.BDS], undefined);
    assert.deepStrictEqual([poll[f.sig.I.CARPLAY], poll[f.sig.I.GUIDANCE]], [2000, 2000], '0.9.14: the route flags re-read (a firmware may send no change)');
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

test('Show: hello logged, 2 assets with pixels, the core layers on the panel above nothing of the bottom strip, binds, u_a, deadman', async () => {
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
    assert.strictEqual(layers.length, NAMES.length);
    layers.forEach((l) => {
        assert.strictEqual(l.target, 'panel');
        assert.strictEqual(l.kind, 'effect');
        assert.ok(l.x >= 0 && l.y >= 0 && l.x + l.w <= 1920, 'layer within the panel width');
        assert.ok(l.y + l.h <= 652, 'no layer reaches the bottom telltale strip (y >= 652): ' + JSON.stringify([l.x, l.y, l.w, l.h]));
        assert.ok(l.fs.length > 500 && l.fs.indexOf('gl_FragColor') > 0);
    });
    // a bind per sampler: the background's grain, the atlas of temps, read and gear (the ribbons bound the atlas too until 0.9.6)
    assert.strictEqual(m.opsOf('bind').length, NskEngine.LAYERS.filter((l) => NAMES.indexOf(l.name) >= 0).reduce((n, l) => n + Object.keys(l.samplers).length, 0));
    assert.strictEqual(m.opsOf('bind').length, 4);
    // every layer: u_a 1 and a deadman animation on u_a that ends at 0
    NAMES.forEach((n) => assert.deepStrictEqual(f.u(n, 'u_a'), [1], n + ' u_a'));
    const an = m.opsOf('animate');
    assert.strictEqual(an.length, NAMES.length);
    an.forEach((a) => { assert.strictEqual(a.property, 'uniform'); assert.strictEqual(a.name, 'u_a'); assert.strictEqual(a.loop, 0); assert.ok(/^0:1 \d+:1 \d+:0$/.test(a.keys), a.keys); });
    assert.ok(f.log.has(/cluster-render hello: .*"backend":"id7"/), 'the whole hello is logged for the parked test');
    assert.ok(/^SHOWING/.test(f.eng.status()), f.eng.status());
    assert.strictEqual(m.liveLayers().length, NAMES.length);
    await f.done();
});

// 0.10.1 (the owner, Dec 9 2026: in S or M the cluster still said D): the programme BMW's cluster shows by the gear, from MDrive's gearbox display
test('the gearbox programme: the one the cluster shows (MDrive) wins; without it the gearbox status decides; an unknown value changes nothing', () => {
    const Signals = require('../shared/nsk_signals');
    const S = Signals.decode;
    assert.strictEqual(S.displayProgramOf('S_MINUS_PROGRAMM'), 'S');
    assert.strictEqual(S.displayProgramOf(1), 'S');
    assert.strictEqual(S.displayProgramOf('M_MINUS_PROGRAMM'), 'M');
    assert.strictEqual(S.displayProgramOf(2), 'M');
    assert.strictEqual(S.displayProgramOf('DUNKELSCHALTUNG'), 'D', 'nothing shown by the gear: D');
    assert.strictEqual(S.displayProgramOf(0), 'D');
    assert.strictEqual(S.displayProgramOf(3), null);
    assert.strictEqual(S.displayProgramOf(undefined), null);
    const fake = H.makeSignals(), log = H.makeLog();
    const s = new Signals({ signals: fake, log: log }, { now: () => 1000 });
    return s.start().then(() => {
        fake.gear('D', 3);
        assert.strictEqual(s.read().program, 'D', 'a gearbox status without a programme: D');
        fake.program('S_MINUS_PROGRAMM');
        assert.strictEqual(s.read().program, 'S');
        fake.program(2);
        assert.strictEqual(s.read().program, 'M');
        fake.program(7);
        assert.strictEqual(s.read().program, 'D', 'an unknown value: the gearbox status decides (here D), never the last programme');
        fake.program('DUNKELSCHALTUNG');
        assert.strictEqual(s.read().program, 'D');
        assert.ok(log.has(/gearbox programme shown: raw "S_MINUS_PROGRAMM" -> S$/), 'each raw value logged once');
        assert.ok(log.has(/gearbox programme shown: raw 7 -> unknown$/));
        fake.setAvailable(fake.I.MDRIVE, false);
        fake.feed(fake.I.VINFO, 'statusGearboxDrive', { statusActualGearDrive: 'G3', statusActualStageDrive: 'D', statusSelectorLever: 'SPORT' });
        assert.strictEqual(s.read().program, 'S', 'MDrive gone: the gearbox status\'s own field decides');
        s.stop();
    });
});

// 0.10.1 (the owner, Dec 9 2026: the lane assistant on, nothing of it shown): every new lane keeping value is in the log, whatever else came
test('the lane keeping: each new raw value logged once (16 at most), in the Log view\'s display data lines', () => {
    const Signals = require('../shared/nsk_signals');
    const fake = H.makeSignals(), log = H.makeLog();
    const s = new Signals({ signals: fake, log: log }, { now: () => 1000 });
    return s.start().then(() => {
        for (let i = 0; i < 70; i++) fake.cruise('LDM_ACTIVE', 50 + i);           // the cruise control's lines use up the 60 the display data keeps to
        fake.cruise('LDM_ACTIVE', 80, 0, { trafficJamAssist: { steeringWheel: 'LDM_STW_GREY', laneMarkingLeft: 1, laneMarkingRight: 1 } });
        fake.cruise('LDM_ACTIVE', 81, 0, { trafficJamAssist: { steeringWheel: 'LDM_STW_GREY', laneMarkingLeft: 1, laneMarkingRight: 1 } });
        fake.cruise('LDM_ACTIVE', 82, 0, { trafficJamAssist: { steeringWheel: 2, laneMarkingLeft: 3, laneMarkingRight: 4 } });
        const lines = log.lines.filter((l) => /lane keeping /.test(l));
        assert.strictEqual(lines.length, 3, 'none, grey, green: each once\n' + lines.join('\n'));
        assert.ok(/^I assist DisplayDataServer: lane keeping null -> \{"wheel":"off","left":-1,"right":-1\}$/.test(lines[0]), lines[0]);
        assert.ok(/lane keeping \{"steeringWheel":2,"laneMarkingLeft":3,"laneMarkingRight":4\} -> \{"wheel":"green","left":3,"right":4\}$/.test(lines[2]), lines[2]);
        assert.ok(require('../shared/nsk_logqr').keyLines(['2026-12-09T10:00:00.000Z INFO ' + lines[2].slice(2)])
            .filter((g) => g.name === 'display data')[0].items.length === 1, 'a display data key line');
        assert.deepStrictEqual(s.read().lane, { wheel: 'green', left: { green: true, dashed: false }, right: { green: true, dashed: true } });
        s.stop();
    });
});

test('signals reach the shaders: speed digits, rpm fill, gear, temperatures', async () => {
    const f = await setup({ settings: { modeSource: 'manual', manualMode: 'M' } });    // M without the service's text layers: the shaders' readings
    await f.show();
    f.sig.gear('D', 3); f.sig.temps(90, 100); f.sig.drive(4);
    await f.step(120, 33, () => { f.sig.rpm(3000); f.sig.speed(87); });                      // ~4 s: past the start-up
    assert.strictEqual(f.text('read', 'u_sd'), '87');
    assert.strictEqual(f.u('read', 'u_sd')[3], 1);
    assert.ok(Math.abs(f.rev()[0] - 3000 / 8000) < 0.002, 'the rpm on M\'s rev counters: ' + f.rev());
    assert.deepStrictEqual(f.u('gear', 'u_rg'), [3, 0, 0, 0], 'the rpm number: 3000 (not shown in M)');
    assert.strictEqual(f.u('gear', 'u_gd')[0], 3);
    assert.strictEqual(f.text('temps', 'u_da'), '90');
    assert.strictEqual(f.text('temps', 'u_db'), '100');
    await f.done();
});

test('the speed numeral is the car\'s value to the whole km/h, with no smoothing or scaling (its bar runs through the samples since 0.16.2)', async () => {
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
    const f = await setup({ settings: { modeSource: 'manual', manualMode: 'M' } });
    await f.show();
    f.sig.temps(90, 100);
    await f.step(120, 33, () => { f.sig.rpm(5000); f.sig.speed(80); });
    assert.strictEqual(f.text('read', 'u_sd'), '80');
    f.clock.t += 2500;               // past the 2 s limit of rpm and speed, nothing arrives
    await f.step(6);
    assert.strictEqual(f.text('read', 'u_sd'), '--', 'speed 80 is not shown once it is stale');
    assert.strictEqual(f.u('read', 'u_sd')[3], 0, 'dimmed');
    assert.strictEqual(f.rev()[0], -1, 'no rpm on the rev counters, never the last value: ' + f.rev());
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
    assert.strictEqual(f.mock.opsOf('drop').length, NAMES.length + 2, 'every layer and both assets dropped explicitly');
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
    assert.strictEqual(f.mock.liveLayers().length, NAMES.length);
    assert.strictEqual(f.mock.opsOf('hello').length, 2);
    await f.done();
});

test('the log (0.6.0): a health line every minute while showing (state, mode, traffic, signals), none while off', async () => {
    const f = await setup();
    f.ready(); f.sig.rpm(2400); f.sig.speed(70);
    await f.step(3, 30000);
    assert.ok(!f.log.has(/health:/), 'nothing while off');
    await f.show();
    const n0 = f.log.lines.filter((l) => /health:/.test(l)).length;
    await f.step(10, 33);
    assert.strictEqual(f.log.lines.filter((l) => /health:/.test(l)).length, n0, 'not every tick');
    await f.step(2, 31000, () => { f.sig.rpm(2400); f.sig.speed(70); });
    const h = f.log.lines.filter((l) => /health:/.test(l));
    assert.strictEqual(h.length, n0 + 1, 'one a minute: ' + h.join(' / '));
    assert.ok(/health: on, mode M, \d+ layers \+ \d+ text, frames \d+, messages \d+, pop-ups 0, fail-safes 0, deadman (on|off), text layers no, rss \d+ MB, BC presses 0 \[info:trip m:avg id8m:trip ring:boost curve:media lens:tyres amber:tyres hz:media pk:gauges\] \| rpm .* speed /.test(h[h.length - 1]), h[h.length - 1]);
    assert.ok(/^health: on/.test(f.eng.health()));
    await f.done();
});

test('the smoothness line (0.16.2): a minute of the frames\' own pace, how the car sent the rpm and the speed, how far the bars run behind', async () => {
    const f = await setup();
    f.ready(); f.sig.rpm(2400); f.sig.speed(70);
    await f.show();
    await f.step(30, 33);
    assert.ok(!f.log.has(/smoothness:/), 'not before a minute');
    // the car sends the rpm every 3rd frame (99 ms) and the speed every 6th; one frame comes 150 ms late
    await f.step(1830, 33, (i) => {
        if (i % 3 === 0) f.sig.rpm(2000 + (i % 300));
        if (i % 6 === 0) f.sig.speed(60 + (i % 120) / 10);
        if (i === 900) f.clock.t += 117;
    });
    const l = f.log.lines.filter((x) => /smoothness:/.test(x)).pop();
    assert.ok(l, 'one a minute');
    const m = /frames (\d+) \(longest gap (\d+) ms, over 50 ms (\d+), over 100 ms (\d+), longest work \d+ ms\) \| car rpm (\d+) samples \(usual gap (\d+) ms, longest (\d+) ms\), speed (\d+) samples \(usual gap (\d+) ms, longest \d+ ms\) \| bars run (\d+) \/ (\d+) ms behind$/.exec(l);
    assert.ok(m, l);
    const n = m.slice(1).map(Number);
    assert.ok(n[0] > 1700 && n[1] === 150 && n[2] === 1 && n[3] === 1, 'the frames and the late one: ' + l);
    assert.ok(n[4] > 550 && n[5] === 99 && n[7] > 280 && n[8] === 198, 'the samples: ' + l);
    assert.ok(n[9] >= 100 && n[9] <= 140 && n[10] >= 220 && n[10] <= 270, 'about one interval behind: ' + l);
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
    assert.strictEqual(f.mock.opsOf('animate').length, 3 * NAMES.length);
    await f.done();
});

test('connection lost: fail-safe, no reconnect, no replay of layers', async () => {
    const f = await setup();
    await f.show();
    f.mock.killConnections();
    await H.waitFor(() => f.eng.state === 'failed', 2000);
    await H.sleep(1500);
    assert.strictEqual(f.mock.opsOf('hello').length, 1, 'the client did not reconnect');
    assert.strictEqual(f.mock.opsOf('layer').length, NAMES.length, 'no replay');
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

// 0.18.1: some cars send the vehicle state only as vehicleConditionNoCrc (cauliflowermossgrape/idrive7-apps kit/runtime/condition.js)
test('a car that sends only the copy without a CRC: Show allowed by it, switch-off drops by it', async () => {
    const f = await setup();
    f.sig.conditionNoCrc('FAHREN'); f.sig.speed(0); f.sig.rpm(0); f.sig.gear('P');
    await H.sleep(20);
    assert.ok(f.log.has(/vehicle state: read from vehicleConditionNoCrc/), f.log.lines.join('\n'));
    assert.ok(f.eng.show().ok, 'the copy without a CRC lets Show');
    await H.waitFor(() => f.eng.state === 'on');
    f.sig.conditionNoCrc('FAHRBEREITSCHAFT_BEENDEN');
    await H.waitFor(() => f.eng.state === 'failed');
    assert.ok(/switching off/.test(f.eng.reason));
    await H.waitFor(() => f.mock.liveLayers().length === 0);
    await f.done();
});

test('both copies: the one with a CRC is read once it names a state; the other one is then ignored', async () => {
    const VehicleState = require('../shared/vehicle_state');
    const lines = [];
    const log = { info: (m) => lines.push(m), warn: (m) => lines.push(m) };
    // the copy with a CRC unfilled (15), the one without names the state: the one without is read, the 15 ignored
    let vs = new VehicleState(log);
    vs.feed({ statusConditionVehicle: 15 });
    assert.ok(vs.hold(), 'nothing known yet: an unknown state holds, as before');
    vs.feed({ statusConditionVehicle: 'FAHREN' }, true);
    assert.ok(!vs.hold() && !vs.drop(), 'the copy without a CRC names 10');
    vs.feed({ statusConditionVehicle: 15 });
    assert.ok(!vs.hold(), 'the copy with a CRC still unfilled: not read');
    vs.feed({ statusConditionVehicle: 'FAHRBEREITSCHAFT_BEENDEN' }, true);
    assert.ok(vs.drop(), 'switch-off from the copy without a CRC');
    vs.stop();
    // both send: the one with a CRC is read; a stale value of the other changes nothing
    vs = new VehicleState(log);
    vs.feed({ statusConditionVehicle: 'FAHREN' }, true);
    vs.feed({ statusConditionVehicle: 'FAHREN' });
    vs.feed({ statusConditionVehicle: 'WOHNEN' }, true);
    assert.ok(!vs.drop() && !vs.hold(), 'the copy with a CRC took over: the other is not read');
    vs.feed({ statusConditionVehicle: 'FAHRBEREITSCHAFT_BEENDEN' });
    assert.ok(vs.drop(), 'switch-off from the copy with a CRC');
    vs.feed({ statusConditionVehicle: 15 });
    assert.ok(vs.hold(), 'an unknown state of the copy read holds, as before');
    vs.stop();
    // a car with the copy with a CRC only (this car, Dec 7 2026): as before 0.18.1
    vs = new VehicleState(log);
    vs.feed({ statusConditionVehicle: 'FAHREN' });
    assert.ok(!vs.hold());
    vs.feed({ statusConditionVehicle: 'WOHNEN' });
    assert.ok(vs.drop());
    vs.stop();
    assert.ok(lines.some((l) => /read from VehicleCondition$/.test(l)) && lines.some((l) => /read from vehicleConditionNoCrc/.test(l)), lines.join('\n'));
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
    assert.strictEqual(f.mock.liveLayers().length, NAMES.length);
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

test('drive mode (0.7.0): follows the car (Sport and Sport+ M since SPORT went, Dec 7 2026; Individual and Eco Pro ID8M since COMFORT went, M without text layers), falls back to the manual choice', async () => {
    const f = await setup();
    await f.show();
    f.sig.drive(1); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'M', 'Sport gives M');
    f.sig.drive(2); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'M', 'Sport+ gives M');
    f.sig.drive(6); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'M', 'Individual gives M');
    f.sig.drive(7); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'M', 'Eco Pro gives M');
    f.settings.set('modeSource', 'manual'); f.settings.set('manualMode', 'SPORT'); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'M', 'a saved SPORT (gone Dec 7 2026) shows M');
    f.sig.drive(4); await f.step(3);
    assert.strictEqual(f.eng.model.mode, 'M', 'Comfort without text layers gives M');
    await f.done();
    const t = await setup({ hello: { text: 1 } });
    await t.show();
    t.sig.drive(4); await t.step(3);
    assert.strictEqual(t.eng.model.mode, 'ID8M', 'Comfort with text layers gives ID8M');
    t.sig.drive(6); await t.step(3);
    assert.strictEqual(t.eng.model.mode, 'ID8M', 'Individual with text layers gives ID8M');
    t.settings.set('modeSource', 'manual'); t.settings.set('manualMode', 'RING'); await t.step(3);
    assert.strictEqual(t.eng.model.mode, 'RING', 'manual wins');
    t.settings.set('modeSource', 'auto'); await t.step(3);
    assert.strictEqual(t.eng.model.mode, 'ID8M', 'the car again');
    t.sig.drive(1); await t.step(3);
    assert.strictEqual(t.eng.model.mode, 'M', 'Sport with text layers gives M');
    await t.done();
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
    const f = await setup({ settings: { modeSource: 'manual', manualMode: 'M' } });     // M's rev counters: the limit under the red end
    await f.show();
    f.sig.temps(60, 40); f.sig.rpm(1500); f.sig.speed(0); await f.step(120);
    const cold = f.rev()[2];
    f.sig.temps(90, 100); await f.step(5);
    const warm = f.rev()[2];
    assert.ok(cold < warm, 'cold limit is lower: ' + cold + ' < ' + warm);
    assert.ok(Math.abs(f.rev()[1] - 6500 / 8000) < 1e-3, 'the configured ceiling is marked as it is: ' + f.rev());
    f.settings.set('predictive', false); await f.step(2);
    assert.ok(Math.abs(f.rev()[2] - (6500 - 500) / 8000) < 1e-3, 'no prediction: the ceiling (the amber under it): ' + f.rev());
    await f.done();
});

// ---------------------------------------------------------------------------------------------- the info block (0.3.0)
const { INFO_SLOTS, SCALE_KEYS, M_KEYS, X_KEYS } = require('../shared/nsk_model');
const NTEXT = INFO_SLOTS.length + SCALE_KEYS.length + M_KEYS.length + X_KEYS.length + require('../shared/nsk_model').A_KEYS.length + require('../shared/nsk_model').WR_KEYS.length;      // the info block's text layers, the scales' numerals, M's readings (0.6.0), the assistants (0.9.0), WHITE RING's numerals
const unsq = (t) => String(t).replace(/[\ue000-\ue07f]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xe000));     // the M font's squared numerals, read back
const V = require('../shared/visible');
const outside = (t, r) => t.x + t.w <= r[0] || t.x >= r[2] || t.y + t.h <= r[1] || t.y >= r[3];

test('info block: a service that draws text (hello text 1) gets the plates, one font and a text layer per slot, clear of BMW\'s zones', async () => {
    const f = await setup({ hello: { text: 1 } });
    await f.show();
    await f.step(3);
    const m = f.mock;
    m.ops.forEach((o) => assert.ok(ALLOWED_OPS.indexOf(o.op) >= 0, 'op ' + o.op + ' is not one Neskuchno uses'));
    assert.strictEqual(m.opsOf('asset').length, 4, 'the atlas, the grain, the two fonts\' atlases');
    assert.ok(Array.from(m.assets.values()).every((a) => a.bytes && a.bytes.length === a.opts.w * a.opts.h), 'every asset has all its pixels');
    const fonts = m.opsOf('font');
    assert.strictEqual(fonts.length, 2);
    assert.ok(fonts[0].sdf > 0 && fonts[0].line > 0 && /(^| )1046:/.test(fonts[0].glyphs), 'a distance-field font with Cyrillic letters');
    assert.ok(fonts[1].sdf > 0 && fonts[1].line > 0 && /(^| )57424:/.test(fonts[1].glyphs), 'the M font, with the squared P (U+E050)');
    const byKey = {}; f.eng.texts.forEach((t) => { byKey[t.key] = m.layers.get(t.ref).opts.font; });
    SCALE_KEYS.concat(M_KEYS).forEach((k) => assert.strictEqual(byKey[k], fonts[1].ref, k + ' in the M font'));
    INFO_SLOTS.forEach((sl) => assert.strictEqual(byKey[sl.key], fonts[0].ref, sl.key + ' in the info block\'s font'));
    const texts = m.opsOf('layer').filter((l) => l.kind === 'text');
    assert.strictEqual(texts.length, NTEXT);
    texts.forEach((t) => {
        assert.strictEqual(t.target, 'panel');
        assert.ok(t.y + t.h <= 652, 'above BMW\'s bottom strip: ' + JSON.stringify([t.x, t.y, t.w, t.h]));
        Object.keys(V.ZONES).forEach((z) => assert.ok(outside(t, V.ZONES[z]), 'a text layer in the zone ' + z + ': ' + JSON.stringify([t.x, t.y, t.w, t.h])));
        assert.ok(t.y >= V.visibleFromY(t.x) + 40 && t.y >= V.visibleFromY(t.x + t.w) + 40, 'well under the hood');
    });
    assert.ok(f.layer('info'), 'the plates');
    assert.strictEqual(m.liveLayers().length, NAMES.length + NskEngine.LAYERS.filter((l) => l.info || l.text).length + NTEXT);     // + the plates and the route card (0.9.10), hexa, rings ... (0.9.0)
    // the deadman: the effect layers fade (u_a), the text layers shrink away (their colour is the client's)
    const sc = m.opsOf('animate').filter((a) => a.property === 'scale');
    assert.strictEqual(sc.length, NTEXT);
    sc.forEach((a) => assert.ok(/^0:1,1,1 \d+:1,1,1 \d+:0,0,0$/.test(a.keys), a.keys));
    assert.ok(f.log.has(new RegExp(NTEXT + ' text layers and 2 fonts, the info block')), 'the log says the info block is up');
    await f.done();
});

test('info block: the car\'s values reach the text layers in the car\'s units; what is not valid is a dash, never a last value', async () => {
    const f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'ID8' } });       // ID8: the info block (M has no range or now playing)
    await f.show();
    f.sig.units(1); f.sig.tyres(2.4, 2.4, 2.5, 2.6); f.sig.range(412, 38); f.sig.average(9.8, 51); f.sig.travel(0, 44, 37);
    await f.step(110, 33);                                         // past the start-up reveal
    // 0.9.12: ID8's card on the right; its first page the trip (0.17.3: the range page went, BMW's strip shows the range)
    assert.deepStrictEqual(['lbl0', 'tFL', 'tFR', 'tRL', 'tRR'].map(f.textOf), ['TRIP', '37', '0:44', '51', '9.8']);
    assert.ok(f.eng.texts.every((x) => !/412/.test(f.textOf(x.key))), 'the range sent, shown nowhere');
    const t = f.eng.texts.filter((x) => x.key === 'tFL')[0];
    const col = f.mock.layers.get(t.ref).opts.color;                // on the wire as 'r g b a'
    assert.strictEqual(Number(String(col).split(/[ ,]/).pop()), 1, 'fully shown after the start-up: ' + col);
    const page = async () => { f.sig.stalk(64); f.clock.t += 200; f.sig.stalk(0); await f.step(3, 33); };       // BC: the next page
    f.sig.stalk(0);
    await page();
    assert.strictEqual(f.textOf('lbl1'), 'TYRES · BAR');
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL', 'tRR'].map(f.textOf), ['2.4', '2.4', '2.5', '2.6']);
    f.sig.media('Группа крови', 'Кино');
    await page();
    assert.strictEqual(f.textOf('lbl2'), 'NOW PLAYING');
    assert.strictEqual(f.textOf('ln2a'), 'Группа крови');
    assert.strictEqual(f.textOf('ln2b'), 'Кино');
    f.clock.t += 300;
    await page(); await page();                                     // nothing, then the trip again
    assert.strictEqual(f.textOf('tRR'), '9.8');
    // the trip computer's provider goes away: dashes at once
    f.sig.setAvailable(f.sig.I.KOMBI, false);
    await f.step(2);
    assert.strictEqual(f.textOf('tRR'), '—');
    await f.done();
});

test('M\'s wings (Dec 5 2026): the tyres\' pressures and temperatures in the car\'s units, the averages; a corner the car reports as none is a dash at once', async () => {
    const f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'M' } });
    await f.show();
    f.sig.units(1, 1); f.sig.tyres(2.4, 2.4, 2.5, 2.6); f.sig.tyreTemps(34, 34, 24, 25); f.sig.average(7.1, 76);
    await f.step(110, 33);
    assert.deepStrictEqual(['tFL', 'tFR', 'tRL', 'tRR'].map(f.textOf), ['2.4', '2.4', '2.5', '2.6']);
    assert.deepStrictEqual(['wr0', 'wr1', 'wr2', 'wr3'].map(f.textOf), ['34\u00b0C', '34\u00b0C', '24\u00b0C', '25\u00b0C']);
    // 0.10.2: the units in the label (TYRES \u00b7 BAR) and after each temperature, not stacked beside TYRES
    assert.deepStrictEqual(['lbl0', 'val0', 'lbl2', 'ln2a', 'unit0', 'sub0', 'lbl1'].map(f.textOf), ['\u00d8 l/100 km', '7.1', '\u00d8 km/h', '76', '', '', 'TYRES \u00b7 BAR']);
    assert.ok(f.log.has(/tyre temperature: raw/), 'the raw values are logged once');
    // a corner reported as none: a dash at once (never the last value); the pressures the same
    f.sig.feed(f.sig.I.TPMS, 'statusTyreTemperature', { actualValueTemperatureTyreFLH: 65535, actualValueTemperatureTyreFRH: 74, actualValueTemperatureTyreRLH: 64, actualValueTemperatureTyreRRH: 65 });
    f.sig.feed(f.sig.I.TPMS, 'statusTyrePressure', { actualValuePressureTyreFLH: 65535, actualValuePressureTyreFRH: 24, actualValuePressureTyreRLH: 25, actualValuePressureTyreRRH: 26 });
    await f.step(3, 33);
    assert.strictEqual(f.textOf('wr0'), '\u2014\u00b0C');
    assert.strictEqual(f.textOf('tFL'), '\u2014');
    // the car set to degF: its temperatures are sent and shown in degF
    f.sig.units(1, 2); f.sig.tyreTemps(93, 93, 93, 93);
    await f.step(3, 33);
    assert.strictEqual(f.textOf('wr1'), '93\u00b0F');
    // TPMS goes away: dashes
    f.sig.setAvailable(f.sig.I.TPMS, false);
    await f.step(2);
    assert.deepStrictEqual([f.textOf('tFR'), f.textOf('wr1')], ['\u2014', '\u2014\u00b0F']);
    await f.done();
});

test('info block: none on a service without text layers (hello text 0); with the setting off no plates and no info text (the speedometer numerals stay)', async () => {
    let f = await setup({ hello: { text: 0 } });
    await f.show();
    assert.strictEqual(f.mock.opsOf('font').length, 0);
    assert.strictEqual(f.mock.opsOf('layer').filter((l) => l.kind === 'text').length, 0);
    assert.strictEqual(f.mock.liveLayers().length, NAMES.length);
    assert.ok(f.log.has(/draws no text layers/), 'the log says why there is no info block');
    await f.done();
    f = await setup({ hello: { text: 1 }, settings: { info: false, modeSource: 'manual', manualMode: 'ID8' } });
    await f.show();
    f.sig.range(400, 40);
    await f.step(110, 33);
    assert.strictEqual(f.layer('info'), undefined, 'no plates');
    assert.strictEqual(f.mock.opsOf('layer').filter((l) => l.kind === 'text').length, NTEXT);
    INFO_SLOTS.forEach((sl) => {
        const t = f.eng.texts.filter((x) => x.key === sl.key)[0];
        assert.strictEqual(Number(String(f.mock.layers.get(t.ref).opts.color).split(/[ ,]/).pop()), 0, sl.key + ' hidden');
    });
    assert.strictEqual(unsq(f.textOf('sn7')), '280', 'the speedometer numerals in ID8');
    assert.ok(f.log.has(/off in the settings/));
    await f.done();
});

test('M: the rev counters (the mside layer) with their numerals; the hairline under the gear never lit (COMFORT\'s shift lights gone Dec 5 2026)', async () => {
    const f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'M' } });
    await f.show();
    f.sig.gear('D', 3); f.sig.temps(90, 100);
    await f.step(110, 33, () => { f.sig.rpm(5900); f.sig.speed(140); });
    assert.ok(Math.abs(f.u('mside', 'u_st')[0] - 5900 / 8000) < 0.01, 'M: the rpm on its rev counters (to 8000) ' + f.u('mside', 'u_st'));
    assert.ok(f.eng.layers.every((l) => l.shader !== 'dial'), 'no ribbon layers (gone in 0.9.6)');
    assert.deepStrictEqual([0, 2, 4, 6].map((k) => unsq(f.textOf('rn' + k))), ['0', '2', '4', '6'], 'M: the rev counter\'s numerals');
    assert.deepStrictEqual(f.u('shift', 'u_sl').slice(0, 2), [0, 0], 'M: the hairline under the gear is never lit');
    f.settings.set('manualMode', 'ID8');
    await f.step(60, 33, () => { f.sig.rpm(5900); f.sig.speed(140); });
    assert.strictEqual(f.u('shift', 'u_sl')[2], 0, 'no shift lights in ID8');
    assert.deepStrictEqual(f.u('mside', 'u_t'), [0, 0, 0, 0], 'ID8: M\'s layer under its own, sent nothing that changes');
    await f.done();
});

test('info block: a font or text layer the service refuses is a fail-safe like any other; Hide drops text layers, font and atlas', async () => {
    let f = await setup({ hello: { text: 1 } });
    f.mock.refuse('font', 'boom', 1);
    f.ready();
    f.eng.show();
    await H.waitFor(() => f.eng.state === 'failed', 2000, 'fail-safe');
    assert.ok(/refused font/.test(f.eng.reason), f.eng.reason);
    await H.waitFor(() => f.mock.liveLayers().length === 0 && f.mock.conns.length === 0);
    await f.done();
    f = await setup({ hello: { text: 1 } });
    await f.show();
    f.eng.hide();
    await H.waitFor(() => f.mock.liveLayers().length === 0 && f.mock.assets.size === 0 && f.mock.fonts.size === 0 && f.mock.conns.length === 0, 1000, 'everything dropped');
    await f.done();
});

// ---------------------------------------------------------------------------------------------- giving way to BMW's pop-ups (0.3.0)
test('a pop-up of BMW\'s own (slot 0x202 shown in the slot table): every layer turns transparent, the slot stays ours, back 1.5 s after', async () => {
    const f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'M' } });
    await f.show();
    f.sig.range(400, 40);
    await f.step(110, 33);
    const shown = {}; NAMES.forEach((n) => { shown[n] = f.u(n, 'u_t')[3]; });      // a layer hidden in this look stays at 0
    assert.ok(['bg', 'mside', 'read', 'gear'].every((n) => shown[n] === 1), JSON.stringify(shown));
    const live = f.mock.liveLayers().length;
    f.mock.slotTable = 'slot 0x203 status 2: 0x10004f8 class 0 map 1\nslot 0x202 status 2: 0x1000351 class 0 map 1';
    await f.sync();                                                   // a status answer reaches the engine
    await f.step(10, 33);
    NAMES.concat(['info']).forEach((n) => assert.strictEqual(f.u(n, 'u_t')[3], 0, n + ' transparent'));
    const t = f.eng.texts.filter((x) => x.key === 'val0')[0];
    assert.strictEqual(Number(String(f.mock.layers.get(t.ref).opts.color).split(/[ ,]/).pop()), 0, 'the text too');
    assert.strictEqual(f.mock.liveLayers().length, live, 'nothing dropped: the slot stays ours');
    assert.ok(/giving way/.test(f.eng.status()), f.eng.status());
    assert.ok(f.log.has(/BMW pop-up shows \(slot 0x202\)/));
    f.mock.slotTable = 'slot 0x202 status 2: 0x1000351 class 0 map 0';    // gone (unmapped)
    await f.sync();
    await f.step(30, 33);                                             // 1 s: still holding
    assert.strictEqual(f.u('bg', 'u_t')[3], 0, 'held a moment after it went');
    await f.step(30, 33);                                             // 2 s: back
    NAMES.forEach((n) => assert.strictEqual(f.u(n, 'u_t')[3], shown[n], n + ' back'));
    await f.done();
});

// 0.18.1: cluster-render 0.9.0's loss guard puts its strikes, quarantines and the apps let back one at a time in the status text
test('cluster-render\'s loss guard lines are logged as they change (a Log view key line), nothing else follows from them', async () => {
    const f = await setup();
    await f.show();
    await f.sync();
    assert.ok(!f.log.has(/cluster-render loss guard/), 'no line while the guard says nothing');
    f.mock.slotTable = 'loss guard: robertn_waze_cluster: 1 strike of 2, the last 1800 ms after its layer map\nslot 0x203 status 2: 0x10004f8 class 0 map 1';
    await f.sync();
    await f.step(3, 33);
    assert.ok(f.log.has(/^I cluster-render loss guard: robertn_waze_cluster: 1 strike of 2, the last 1800 ms after its layer map$/), f.log.lines.join('\n'));
    const n = f.log.lines.filter((l) => /cluster-render loss guard/.test(l)).length;
    await f.sync();
    assert.strictEqual(f.log.lines.filter((l) => /cluster-render loss guard/.test(l)).length, n, 'the same lines are not logged again');
    f.mock.slotTable = 'slot 0x203 status 2: 0x10004f8 class 0 map 1';
    await f.sync();
    assert.ok(f.log.has(/^I cluster-render loss guard: no strikes now$/), f.log.lines.join('\n'));
    assert.strictEqual(f.eng.state, 'on', 'a line of the guard is only logged');
    const QR = require('../shared/nsk_logqr');
    const keys = QR.keyLines(f.log.lines.slice().reverse().map((l) => '2026-12-17T10:00:00.000Z INFO ' + l.slice(2)));
    const k = keys.filter((x) => x.name === 'loss guard')[0];
    assert.ok(k && k.items.length >= 1, JSON.stringify(keys.map((x) => x.name)));
    await f.done();
});

test('giving way can be turned off; a row of another slot or an unmapped pop-up row is no pop-up', async () => {
    let f = await setup({ settings: { giveWay: false } });
    await f.show();
    f.mock.slotTable = 'slot 0x202 status 2: 0x1000351 class 0 map 1';
    await f.sync();
    await f.step(10, 33);
    assert.strictEqual(f.u('bg', 'u_t')[3], 1);
    await f.done();
    f = await setup();
    await f.show();
    f.mock.slotTable = 'slot 0x200 status 2: 0x1000500 class 0 map 1\nslot 0x202 status 1: 0x1000351 class 0 map 0, 0x1000352 class 0 map 3';
    await f.sync();
    await f.step(10, 33);
    assert.strictEqual(f.u('bg', 'u_t')[3], 1, 'the media widget slot and unmapped rows are not pop-ups');
    await f.done();
});

test('BMW\'s assisted driving view (0.9.0, slot 0x111 shown): the layers give way while it shows (setting assistView); its row is logged as it changes', async () => {
    let f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'M' } });
    await f.show();
    await f.step(110, 33);
    const shown = {}; NAMES.forEach((n) => { shown[n] = f.u(n, 'u_t')[3]; });
    assert.ok(['bg', 'mside', 'read', 'gear'].every((n) => shown[n] === 1), JSON.stringify(shown));
    f.mock.slotTable = 'slot 0x203 status 2: 0x10004f8 class 0 map 1\nslot 0x111 status 2: 0x1000360 class 0 map 1';
    await f.sync();
    await f.step(10, 33);
    NAMES.forEach((n) => assert.strictEqual(f.u(n, 'u_t')[3], 0, n + ' transparent'));
    assert.ok(f.log.has(/assisted driving view shows \(slot 0x111\): giving way/));
    assert.ok(f.log.has(/BMW assisted driving view \(slot 0x111\): 0x1000360 class 0 map 1/));
    assert.ok(/giving way to BMW's assisted driving view/.test(f.eng.status()), f.eng.status());
    // a BMW pop-up while the assisted driving view keeps the give-way going: logged and counted all the same
    f.mock.slotTable = 'slot 0x111 status 2: 0x1000360 class 0 map 1\nslot 0x202 status 2: 0x1000351 class 0 map 1';
    await f.sync();
    await f.step(10, 33);
    assert.ok(f.log.has(/a BMW pop-up shows \(slot 0x202\): giving way/), 'the pop-up in the give-way');
    f.mock.slotTable = 'slot 0x111 status 2: 0x1000360 class 0 map 0';
    await f.sync();
    await f.step(60, 33);
    NAMES.forEach((n) => assert.strictEqual(f.u(n, 'u_t')[3], shown[n], n + ' back'));
    assert.ok(f.log.has(/BMW assisted driving view \(slot 0x111\): 0x1000360 class 0 map 0/), 'the change is logged');
    await f.done();
    f = await setup({ settings: { assistView: false, giveWay: false } });
    await f.show();
    f.mock.slotTable = 'slot 0x111 status 2: 0x1000360 class 0 map 1';
    await f.sync();
    await f.step(10, 33);
    assert.strictEqual(f.u('bg', 'u_t')[3], 1, 'both turned off: no give-way');
    await f.done();
    f = await setup({ settings: { assistView: false } });
    await f.show();
    f.mock.slotTable = 'slot 0x111 status 2: 0x1000360 class 0 map 1';
    await f.sync();
    await f.step(10, 33);
    assert.strictEqual(f.u('bg', 'u_t')[3], 1, 'turned off: no give-way');
    assert.ok(f.log.has(/BMW assisted driving view \(slot 0x111\): 0x1000360/), 'still logged');
    await f.done();
});

test('the CarPlay route check (0.9.7): the KOMBI\'s shown slots are logged as they change (60 lines a Show at most), nothing gives way to them; the panel target\'s guide_disabled is logged as it came; 0.9.8: the turn box\'s slots shown or not, in the health line too', async () => {
    const f = await setup({ settings: { modeSource: 'manual', manualMode: 'M' } });
    await f.show();
    const lines = () => f.log.lines.filter((l) => /KOMBI slots shown:/.test(l));
    f.mock.slotTable = 'slot 0x203 status 2: 0x10004f8 class 0 map 1\nslot 0x105 status 2: 0x1000200 class 0 map 0';
    await f.sync(); await f.sync();
    assert.ok(f.log.has(/KOMBI slots shown: 0x203: 0x10004f8 class 0 map 1$/), 'only the shown rows: ' + lines().join(' | '));
    const n0 = lines().length;
    await f.sync(); await f.sync();
    assert.strictEqual(lines().length, n0, 'the same set is not logged again');
    // a turn box of BMW's in a slot of its own (the slot is made up here): logged, and our layers stay as they are
    f.mock.slotTable = 'slot 0x203 status 2: 0x10004f8 class 0 map 1\nslot 0x105 status 2: 0x1000200 class 0 map 1';
    await f.sync();
    await f.step(10, 33);
    assert.ok(f.log.has(/KOMBI slots shown: 0x203: 0x10004f8 class 0 map 1, 0x105: 0x1000200 class 0 map 1/), lines().join(' | '));
    assert.strictEqual(f.u('bg', 'u_t')[3], 1, 'no give-way to a slot that is not a pop-up');
    assert.ok(!/giving way/.test(f.eng.status()), f.eng.status());
    // at most 60 such lines a Show, the last one says so
    for (let i = 0; i < 70; i++) { f.mock.slotTable = 'slot 0x' + (0x300 + i).toString(16) + ' status 2: 0x1 class 0 map 1'; await f.sync(); }
    assert.strictEqual(lines().length, 60, 'capped');
    assert.ok(/the last such line this Show/.test(lines()[59]), lines()[59]);
    // 0.9.8: the CarPlay turn box's slots (0x103 / 0x105, or its content anywhere) as they change, shown or not; in the health line too
    const turns = () => f.log.lines.filter((l) => /CarPlay turn box/.test(l));
    assert.ok(/turn box no row/.test(f.eng.health()), f.eng.health());
    f.mock.slotTable = 'slot 0x203 status 2: 0x10004f8 class 0 map 1\nslot 0x105 status 2: 0x1000310 class 0 map 0';
    await f.sync();
    assert.ok(f.log.has(/CarPlay turn box \(slots 0x103 \/ 0x105, content 0x1000310\): 0x105: 0x1000310 class 0 map 0$/), turns().join(' | '));
    assert.ok(/turn box 0x105: 0x1000310 class 0 map 0/.test(f.eng.health()), f.eng.health());
    const t0 = turns().length;
    await f.sync();
    assert.strictEqual(turns().length, t0, 'the same row is not logged again');
    f.mock.slotTable = 'slot 0x203 status 2: 0x10004f8 class 0 map 1\nslot 0x107 status 2: 0x1000310 class 0 map 1';
    await f.sync();
    assert.ok(f.log.has(/CarPlay turn box .*: 0x107: 0x1000310 class 0 map 1$/), 'its content in another slot');
    assert.strictEqual(f.u('bg', 'u_t')[3], 1, 'no give-way to it');
    // the panel target's guide_disabled as cluster-render sent it: 1, 0, or '-' when the event has none
    f.mock.send({ ev: 'target', target: 'panel', state: 'shown', guide_disabled: 1 });
    f.mock.send({ ev: 'target', target: 'panel', state: 'shown', guide_disabled: 0 });
    f.mock.send({ ev: 'target', target: 'panel', state: 'shown', holder: 'neskuchno' });
    await f.sync();
    assert.ok(f.log.has(/target panel shown guide_disabled 1$/), 'guide_disabled 1');
    assert.ok(f.log.has(/target panel shown guide_disabled 0$/), 'guide_disabled 0');
    assert.ok(f.log.has(/target panel shown holder neskuchno guide_disabled -$/), 'not sent');
    assert.strictEqual(f.eng.state, 'on', 'a target event alone changes nothing');
    // a new Show logs the slots afresh
    f.eng.hide();
    await f.show();
    await f.sync(); await f.sync();
    assert.strictEqual(lines().length, 61, 'one more line after the new Show: ' + lines().slice(-2).join(' | '));
    assert.ok(/CarPlay turn box .*: 0x107: 0x1000310 class 0 map 1$/.test(turns()[turns().length - 1]), 'the turn box logged afresh too');
    await f.done();
});

test('the BC button (0.9.4): a short press turns the shown look\'s widget to its next page, saved in the settings; nothing while off, giving way or turned off', async () => {
    let f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'ID8' } });
    const press = async (ms, field) => { f.sig.stalk(64, field); f.clock.t += ms || 200; f.sig.stalk(0, field); await f.step(3, 33); };
    f.sig.stalk(0); f.sig.stalk(0, 'IndicatorSteeringColumnComplete');
    await press();
    assert.ok(f.log.has(/BC press \(200 ms, IndicatorSteeringColumn\): Neskuchno is not showing: nothing changes/), f.log.lines.join('\n'));
    assert.strictEqual(f.settings.get('bcPage'), undefined, 'not saved (bcPage is no setting of the settings screen)');
    await f.show();
    await f.step(110, 33);
    assert.deepStrictEqual(['lbl0', 'tFL', 'wr0'].map(f.textOf), ['TRIP', '\u2014', 'km'], 'the first page: the trip (no trip sent: a dash; 0.17.0: its units in wr0..wr3; 0.17.3: the range page went)');
    await press(180);
    assert.ok(f.log.has(/BC press \(180 ms, IndicatorSteeringColumn\): info page 2 of 4: tyres/), f.log.lines.join('\n'));
    assert.strictEqual(f.settings.get('bcPage'), 'info:tyres m:avg id8m:trip ring:boost curve:media lens:tyres amber:tyres hz:media pk:gauges');
    await f.step(3, 33);
    assert.deepStrictEqual(['lbl1', 'tFL', 'wr0'].map(f.textOf), ['TYRES', '\u2014', ''], 'the tyres page on the panel (no tyres sent: dashes, no unit)');
    f.clock.t += 300;
    f.sig.stalk(64); f.sig.stalk(64, 'IndicatorSteeringColumnComplete'); f.clock.t += 150;
    f.sig.stalk(0); f.sig.stalk(0, 'IndicatorSteeringColumnComplete');        // one press in both fields
    await f.step(3, 33);
    assert.strictEqual(f.settings.get('bcPage').split(' ')[0], 'info:media', 'one page on');
    await press(1500);
    assert.ok(f.log.has(/BC held 1500 ms \(IndicatorSteeringColumn\): a long press, left to BMW/));
    assert.strictEqual(f.settings.get('bcPage').split(' ')[0], 'info:media', 'a long press: BMW\'s');
    assert.ok(/BC presses 3 \(\+1 long\) \[info:media m:avg id8m:trip ring:boost curve:media lens:tyres amber:tyres hz:media pk:gauges\]/.test(f.eng.health()), f.eng.health());
    f.mock.slotTable = 'slot 0x202 status 2: 0x1000351 class 0 map 1';
    await f.sync(); await f.step(10, 33);
    await press();
    assert.ok(f.log.has(/BMW's own view covers the panel: nothing changes/));
    assert.strictEqual(f.settings.get('bcPage').split(' ')[0], 'info:media');
    f.mock.slotTable = '';
    await f.sync(); await f.step(60, 33);
    f.settings.set('manualMode', 'M');
    await f.step(60, 33);
    await press();
    assert.strictEqual(f.settings.get('bcPage'), 'info:media m:trip id8m:trip ring:boost curve:media lens:tyres amber:tyres hz:media pk:gauges', 'M\'s own page');
    f.settings.set('bcButton', false);
    await press();
    assert.ok(f.log.has(/the BC button is off in the settings/));
    assert.strictEqual(f.settings.get('bcPage'), 'info:media m:trip id8m:trip ring:boost curve:media lens:tyres amber:tyres hz:media pk:gauges');
    await f.done();
    // the saved pages come back after a restart
    f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'ID8', bcPage: 'info:media' } });
    f.sig.media('Song', 'Singer');
    await f.show();
    await f.step(110, 33, () => f.sig.media('Song', 'Singer'));
    assert.deepStrictEqual(['lbl2', 'ln2a', 'ln2b'].map(f.textOf), ['NOW PLAYING', 'Song', 'Singer']);
    await f.done();
});

test('the route card (0.9.10): a route runs, the one question is asked, the card shows the next turn in its own place (0.17.0), the widget keeps its page; nothing asked while hidden; the route over, no card', async () => {
    const f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'M' } });
    const flush = () => new Promise((res) => setImmediate(res));
    const ask = async () => { f.eng.route.tick(); await flush(); await flush(); await f.step(3, 33); };
    f.sig.answer = (iface, inst, method) => ({ GuidanceEventListError: 'NO_ERROR', viewContent: [{ eventsInView: [
        { intersection: { direction: 'RIGHT', formattedDistance: { distance: '350', unit: 'METER' }, description: { elements: [{ text: 'Tverskaya St' }] } } }] }] });
    f.sig.carplayGuiding(true);
    await ask();
    assert.strictEqual(f.sig.queries.length, 0, 'nothing asked before Show');
    await f.show();
    await f.step(110, 33);
    const avg = f.textOf('lbl0');
    assert.ok(/l\/100 km/.test(avg), 'no turn read yet (none asked before Show): M\'s averages as they were: ' + avg);
    await ask();
    assert.strictEqual(f.sig.queries.length, 1);
    assert.deepStrictEqual(f.sig.queries.map((q) => [q.iface, q.inst, q.method]), [['de.bmw.infotainment.navigation.guiding.GuidanceEventList', 'Main_Instance', 'queryContent']]);
    assert.deepStrictEqual(['unit0', 'wr6', 'sub0'].map(f.textOf), ['TURN RIGHT', sq('350') + ' m', 'Tverskaya St'], 'M\'s card under the speed');
    assert.strictEqual(f.textOf('lbl0'), avg, 'the averages stay');
    assert.strictEqual(f.u('route', 'u_ra')[3], 1, 'the arrow');
    assert.ok(f.log.has(/route flag CarPlay guiding: raw true -> yes/), f.log.lines.join('\n'));
    assert.ok(f.log.has(/route: next: TURN RIGHT \(intersection RIGHT\), street <12 chars> in 350 m/));
    assert.ok(!f.log.has(/Tverskaya/), 'no street in the log');
    assert.ok(/route TURN RIGHT 350 m, asked 1, replies 1/.test(f.eng.health()), f.eng.health());
    // the turn not read again for over 3 s: dashes, no arrow
    f.sig.answer = null;
    f.clock.t += 3500;
    await ask();
    assert.deepStrictEqual(['unit0', 'wr6'].map(f.textOf), ['ROUTE', '\u2014']);
    assert.strictEqual(f.u('route', 'u_ra')[3], 0);
    // the setting off: no card and nothing more is asked
    const n = f.sig.queries.length;
    f.settings.set('route', false);
    f.clock.t += 40000;
    await ask(); await f.step(10, 33);
    assert.deepStrictEqual(['unit0', 'wr6', 'sub0', 'lbl0'].map(f.textOf), ['', '', '', avg]);
    assert.strictEqual(f.sig.queries.length, n);
    f.settings.set('route', true);
    f.sig.carplayGuiding(false);
    await ask(); await f.step(10, 33);
    assert.deepStrictEqual(['unit0', 'wr6', 'sub0', 'lbl0'].map(f.textOf), ['', '', '', avg], 'the route over');
    assert.strictEqual(f.sig.queries.length, n);
    // Hide: no question, whatever the car says
    f.sig.bmwGuiding('GUIDANCE_STATE_ACTIVE');
    f.eng.hide();
    await ask();
    assert.strictEqual(f.sig.queries.length, n, 'nothing asked while hidden');
    await f.done();
});

test('the tachometer\'s word (0.9.11): READY with the car drive-ready and the engine stopped, OFF at ignition on, the unit while it runs; each change logged with the state and the rpm', async () => {
    const f = await setup({ hello: { text: 1 } });                 // M: the word in the rev counters' unit text (bstL)
    await f.show();                                                 // drive-ready (FAHREN), rpm 0, parked
    await f.step(110, 33);                                          // past the start-up and the hold
    assert.strictEqual(f.textOf('bstL'), 'READY');
    assert.ok(f.log.has(/tachometer word: READY \(vehicle state 10, rpm 0\)/), 'logged');
    f.sig.rpm(720);
    await f.step(2, 33);
    assert.strictEqual(f.textOf('bstL'), '1/min x 1000', 'the engine runs');
    assert.ok(f.log.has(/tachometer word: none \(vehicle state 10, rpm 720\)/));
    f.sig.rpm(0); f.sig.condition('PRUEFEN_ANALYSE_DIAGNOSE');
    await f.step(2, 33);
    assert.strictEqual(f.textOf('bstL'), 'OFF', 'ignition on, the engine off');
    f.sig.condition('SOMETHING_NEW');                               // a state we do not know: no word (the layers stay)
    await f.step(2, 33);
    assert.strictEqual(f.eng.state, 'on');
    assert.strictEqual(f.textOf('bstL'), '1/min x 1000');
    await f.done();
});

test('the route card (0.9.14): CarPlay\'s route found by the guidance\'s provider while CarPlay\'s flag says nothing; once the flag has said yes, it alone counts', async () => {
    const f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'M' } });
    const flush = () => new Promise((res) => setImmediate(res));
    const ask = async () => { f.eng.route.tick(); await flush(); await flush(); await f.step(3, 33); };
    f.sig.answer = () => ({ GuidanceEventListError: 'NO_ERROR', viewContent: [{ eventsInView: [
        { intersection: { direction: 'LEFT', formattedDistance: { distance: '200', unit: 'METER' } } }] }] });
    await f.show();
    await f.step(110, 33);
    const avg = f.textOf('lbl0');
    f.sig.carplayGuiding(false);                  // a car whose flag never changes
    f.sig.guidingProvider('NONE');
    await ask();
    assert.strictEqual(f.sig.queries.length, 0, 'no route');
    f.sig.guidingProvider('CAR_PLAY');
    await ask();
    assert.strictEqual(f.sig.queries.length, 1, 'the provider says CarPlay guides: the question is asked');
    assert.strictEqual(f.textOf('unit0'), 'TURN LEFT');
    assert.strictEqual(f.textOf('lbl0'), avg, 'the averages stay (0.17.0: the card in its own place)');
    assert.ok(f.log.has(/route: a route runs \(provider CAR_PLAY\): asking/), f.log.lines.join('\n'));
    assert.ok(f.log.has(/route flag guiding provider: raw "CAR_PLAY" -> CAR_PLAY/));
    // the provider stays CAR_PLAY after a cancel: replies without a turn, and after 15 s the page is back
    f.sig.answer = () => ({ GuidanceEventListError: 'NO_ERROR', viewContent: [{ eventsInView: [] }] });
    for (let i = 0; i < 16; i++) { f.clock.t += 1000; await ask(); }
    await f.step(10, 33);
    assert.deepStrictEqual(['unit0', 'lbl0'].map(f.textOf), ['', avg], 'no turn for 15 s: no card');
    assert.ok(f.log.has(/route: no turn for 15 s/));
    f.sig.guidingProvider(1);                     // by number: CAR_PLAY
    assert.strictEqual(f.eng.sig.routeWhy(), 'provider CAR_PLAY');
    // the flag says yes once: from then on the provider alone is no route
    f.sig.carplayGuiding(true);
    assert.strictEqual(f.eng.sig.routeWhy(), 'CarPlay');
    assert.ok(f.log.has(/route flag CarPlay guiding said yes/));
    f.sig.carplayGuiding(false);
    assert.strictEqual(f.eng.sig.routeWhy(), null, 'the flag ends the route though the provider stays CAR_PLAY');
    await f.done();
});

test('HORIZON: map requires an advancing hosted video, follows placement and yields to BMW', async () => {
    const f = await setup({ hello: { text: 1 }, settings: { modeSource: 'manual', manualMode: 'HORIZON' } });
    const rect = require('../shared/nsk_map').BOX;
    const closed = [0, 0, 0, 0];
    function video(n) {
        return 'layer 72 video of waze-on-cluster on panel, content z 0: shown\n  ' + n + ' sent, 1 unchanged, 0 within threshold';
    }
    const windowIs = (box) => {
        assert.deepStrictEqual(f.u('bg', 'u_map'), box, 'the sky');
        assert.deepStrictEqual(f.u('rings', 'u_map'), box, 'the dawn');
    };
    try {
        await f.show();
        await f.step(22, 200);
        assert.strictEqual(f.mock.opsOf('host').length, 0, 'opt in only');
        f.settings.set('clusterMap', true);
        await f.step(2);
        assert.strictEqual(f.mock.opsOf('host').length, 1);
        assert.strictEqual(f.mock.liveLayers().length, 64, 'no extra layer owned by the panel');
        assert.ok(/^TRIP/.test(f.textOf('lbl0')));
        windowIs(closed);
        f.mock.slotTable = video(10);
        await f.sync();
        await f.step(2);
        windowIs(closed);
        f.mock.slotTable = video(12);
        await f.sync();
        await f.step(2);
        windowIs(rect);
        assert.strictEqual(f.textOf('lbl0'), '');
        assert.deepStrictEqual(f.eng.model.rect('route').slice(2), [1, 1]);
        f.eng._bcPress(130, 'test');
        await f.step(2);
        windowIs(rect);
        assert.strictEqual(f.mock.opsOf('host').length, 1, 'BC does not move the map');
        f.mock.slotTable = video(13) + '\nslot 0x202 status 2: 0x1000351 class 0 map 1';
        await f.sync();
        await f.step(1, 100);
        windowIs(closed);
        const h = f.mock.opsOf('host')[1];
        assert.strictEqual(h.shown, 0);
        assert.strictEqual(h.hide, 1);
        f.mock.slotTable = video(14);
        await f.step(10, 200);
        windowIs(closed);
        f.mock.slotTable = video(15);
        await f.sync();
        await f.step(1);
        windowIs(rect);
        f.mock.slotTable = video(15).replace('shown', 'stalled');
        await f.sync();
        await f.step(1);
        windowIs(closed);
        assert.ok(/^TRIP/.test(f.textOf('lbl0')));
        f.settings.set('manualMode', 'M');
        await f.step(1);
        assert.strictEqual(f.mock.opsOf('unhost').length, 1);
        f.settings.set('manualMode', 'HORIZON');
        await f.step(20, 150);
        assert.strictEqual(f.mock.opsOf('host').length, 4);
        f.eng.hide();
        await H.waitFor(() => !f.mock.conns.length, 1500);
        assert.strictEqual(f.eng.model.mapRect, null);
        assert.strictEqual(f.mock.liveLayers().length, 0);
    } finally { await f.done(); }
});

test('HORIZON refuses a map host without hidden-host support, and fails safe on a rejected request', async () => {
    const settings = { modeSource: 'manual', manualMode: 'HORIZON', clusterMap: true };
    const f = await setup({ hello: { text: 1, host_hide: 0 }, settings });
    try {
        await f.show(); await f.step(22, 200);
        assert.strictEqual(f.mock.opsOf('host').length, 0);
        assert.ok(/^TRIP/.test(f.textOf('lbl0')));
    } finally { await f.done(); }
    const g = await setup({ hello: { text: 1 }, settings });
    try {
        g.mock.refuse('host', 'rejected');
        await g.show(); await g.step(22, 200);
        await H.waitFor(() => g.eng.state === 'failed', 1500);
        assert.strictEqual(g.eng.model.mapRect, null);
        await H.waitFor(() => !g.mock.liveLayers().length, 1500);
    } finally { await g.done(); }
});

run('engine.test.js').then((n) => process.exit(n ? 1 : 0));
