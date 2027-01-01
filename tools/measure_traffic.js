'use strict';
/**
 * measure_traffic.js - what the engine sends to cluster-render in a few typical situations, counted at the mock socket
 * (bench/mock_cluster.js) with a fake clock at the engine's real 30 Hz. Used by test/budget.test.js and tools/make_budget_doc.js.
 * The numbers are messages and bytes the engine writes; they are not cluster-render's own load. 0.25.1: with every layer there from the
 * start (on the car they come in turn, see nsk_engine.js _stageNext: the same messages over some 10 s, not more).
 */
const path = require('path');
const H = require('../test/helpers');
const { MockCluster } = require('../bench/mock_cluster');
const NskEngine = require('../shared/nsk_engine');

async function session() {
    const mock = new MockCluster({ path: H.sockPath() });
    await mock.start();
    const log = H.makeLog(), settings = H.makeSettings(), sig = H.makeSignals();
    const clock = { t: 5000000 };
    const eng = new NskEngine({ log, settings, signals: sig, spec: { id: 'neskuchno', config: {} } }, { manual: true, socketPath: mock.path, now: () => clock.t, tickMs: 2000000000, pace: H.ALL_AT_ONCE });
    await eng.start();
    sig.condition('FAHREN'); sig.speed(0); sig.rpm(0); sig.gear('P');
    eng.show();
    await H.waitFor(() => eng.state === 'on', 3000);
    const sync = () => new Promise((res) => { const t = setTimeout(res, 500); eng.cr.once('status', () => { clearTimeout(t); res(); }); eng.cr.status(); });
    // the atlas, the grain and (with text layers) the two fonts' atlases; frames can trail the layers
    await H.waitFor(() => mock.assets.size === (eng.textOn ? 4 : 2) && Array.from(mock.assets.values()).every((a) => a.bytes), 3000, 'the asset pixels');
    await sync();
    const b1 = mock.bytesIn; await sync();
    const syncBytes = mock.bytesIn - b1;            // what one sync() itself costs on the wire (subtracted below)
    const f = { mock, eng, sig, settings, clock, sync };
    f.run = async (ticks, feed) => {
        const m0 = mock.ops.length, b0 = mock.bytesIn;
        for (let i = 0; i < ticks; i++) { if (feed) feed(i); clock.t += 33; eng._tick(); }
        await sync();
        const msgs = mock.ops.length - m0 - 1, bytes = mock.bytesIn - b0 - syncBytes;          // minus the sync's status op
        const secs = ticks * 0.033;
        return { ticks, seconds: Math.round(secs * 10) / 10, messages: msgs, perSecond: Math.round(msgs / secs), bytesPerSecond: Math.round(bytes / secs) };
    };
    f.done = async () => { eng.stop(); await mock.stop(); };
    return f;
}

async function measureTraffic() {
    const out = {};
    let f = await session();
    f.sig.gear('D', 4); f.sig.temps(90, 95);
    await f.run(130, () => { f.sig.rpm(2400); f.sig.speed(70); });                       // past the start-up
    out.steady = await f.run(90, () => { f.sig.rpm(2400); f.sig.speed(70); });           // a steady cruise: nothing changes
    let k = 0;
    out.driving = await f.run(90, () => { k++; f.sig.rpm(2000 + 1500 * Math.sin(k / 12)); f.sig.speed(70 + 25 * Math.sin(k / 30)); });   // rpm and speed change every tick
    out.worstCase = await f.run(90, () => { k++; f.sig.rpm(1500 + (k * 53) % 4500); f.sig.speed(30 + (k * 7) % 200); f.sig.temps(60 + (k % 60), 60 + (k % 70)); });
    f.drive = 0;
    f.sig.drive(4);
    await f.run(2);
    f.sig.drive(1);
    out.modeChange = await f.run(45, () => { f.sig.rpm(3000); f.sig.speed(90); });
    await f.run(130, () => { f.sig.rpm(3000); f.sig.speed(90); });
    f.sig.ccList([[39, 'Engine too hot. Stop the vehicle.', 1]]); f.sig.ccShown(39);
    out.message = await f.run(15, () => { f.sig.rpm(3000); f.sig.speed(90); });          // 0.24.0: BMW's message comes onto the look (half a second)
    await f.done();
    f = await session();
    out.startup = await f.run(90, null);                                                  // the first 3 s after Show, parked
    await f.done();
    return out;
}

module.exports = { measureTraffic };
if (require.main === module) measureTraffic().then((r) => { console.log(JSON.stringify(r, null, 1)); process.exit(0); });
