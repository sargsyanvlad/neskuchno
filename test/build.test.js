'use strict';
// The real kit build (kit/tools/build.py, as the Store runs it) in a TEMPORARY copy with a stub oap-sdk (never in the project tree),
// then the built app run inside the kit's stubbed head unit against the mock cluster-render: main.js, app.json, settings, Show / Hide.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const { test, run } = require('./harness');
const H = require('./helpers');
const { MockCluster } = require('../bench/mock_cluster');
const { copyTree } = require('../tools/stage');

let tmp = null, stage = null;

test('the settings\' names (0.19.1) fit their row of the settings sheet, none cut (kit/runtime/sheet.js: 1520 px wide, the value on the right)', () => {
    const r = new (require('../kit/runtime/record').Recorder)(1600, 520), bad = [];
    H.APP.settings.forEach((s) => {
        const value = s.type === 'bool' ? '' : s.type === 'choice' ? s.options.map((o) => o[1]).sort((a, b) => r.textWidth(b, 26) - r.textWidth(a, 26))[0] : '8000 rpm';
        const room = 1520 - 28 - 68 - (s.type === 'bool' ? 100 : 34 + Math.min(560, r.textWidth(value, 26)));
        if (r.textWidth(s.label, 28) > room) bad.push(s.key + ': ' + Math.round(r.textWidth(s.label, 28)) + ' px in ' + Math.round(room));
    });
    assert.deepStrictEqual(bad, []);
});

test('the kit build (build.py) accepts app.json and produces the package, in a temp copy', () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nsk-build-'));
    ['apps', 'shared', 'kit'].forEach((d) => copyTree(path.join(H.ROOT, d), path.join(tmp, d)));
    ['LICENSE', 'NOTICE'].forEach((f) => fs.copyFileSync(path.join(H.ROOT, f), path.join(tmp, f)));
    fs.mkdirSync(path.join(tmp, 'oap-sdk'));
    fs.writeFileSync(path.join(tmp, 'oap-sdk', 'index.js'), "'use strict';\n// stands in for BMW's oap-sdk in this TEMPORARY copy only. Never ship.\nthrow new Error('BENCH_STUB oap-sdk');\n");
    fs.writeFileSync(path.join(tmp, 'oap-sdk', 'package.json'), '{"name":"oap-sdk","version":"0.0.0-bench-stub","main":"index.js"}\n');
    const out = cp.execFileSync('python3', ['-I', path.join(tmp, 'kit/tools/build.py'), 'neskuchno'], { cwd: tmp, encoding: 'utf8' });
    const v = H.APP.version;
    assert.ok(out.indexOf('neskuchno ' + v + ':') >= 0, out);
    stage = path.join(tmp, 'dist', 'neskuchno');
    ['neskuchno@' + v + '.mgu', 'neskuchno@' + v + '.tgz'].forEach((f) => assert.ok(fs.existsSync(path.join(tmp, 'dist', f)), f));
    const js = fs.readdirSync(path.join(stage, 'source/javascript')).sort();
    ['NOTICE', 'nsk_atlas.js', 'nsk_textfont.js', 'nsk_textfont_m.js', 'nsk_engine.js', 'nsk_model.js', 'nsk_shaders.js', 'nsk_signals.js', 'app.js', 'cluster_render_client.js', 'kit', 'vehicle_state.js'].forEach((f) => assert.ok(js.indexOf(f) >= 0, 'missing ' + f));
    assert.ok(js.indexOf('visible.js') < 0, 'preview-only files do not ship');
});

test('the built manifest asks for every interface of app.json as attributes only: no broadcast, no write flag, one method: queryContent (0.9.10)', () => {
    const m = JSON.parse(fs.readFileSync(path.join(stage, 'source/manifest.json'), 'utf8'));
    const mine = Object.keys(H.APP.signals);
    const Q = 'de.bmw.infotainment.navigation.guiding.GuidanceEventList';
    mine.forEach((i) => {
        const p = m.proxies[i];
        assert.ok(p && typeof p === 'object', i);
        if (i === Q) {      // the one question the owner allowed (Dec 8 2026): no attribute, no broadcast, the one method
            assert.deepStrictEqual(p, { instances: 'Main_Instance', methods: ['queryContent'] });
            return;
        }
        assert.deepStrictEqual(Object.keys(p).sort(), ['attributes', 'instances'], i + ' has more than attributes');
        if (H.APP.signals[i]._instances) assert.deepStrictEqual([].concat(p.instances), [H.APP.signals[i]._instances], i + ': its named instance');
        Object.keys(p.attributes).forEach((a) => assert.ok(['r', 's', 'rs'].indexOf(p.attributes[a]) >= 0, i + '.' + a + ' = ' + p.attributes[a]));
    });
    const pkg = JSON.parse(fs.readFileSync(path.join(stage, 'source/package.json'), 'utf8'));
    assert.strictEqual(pkg.mguAppStartType, 'autostart');
    assert.ok(/^custom$/.test(pkg.author));
});

test('the built app runs in the stub head unit: starts OFF and draws nothing; Show draws; Hide gives it all back', async () => {
    const mock = new MockCluster({ path: H.sockPath() });
    await mock.start();
    process.env.NSK_BENCH = '1';              // the bench's socket override only counts together with this
    process.env.NSK_BENCH_SOCKET = mock.path;
    const { headUnit } = require(path.join(H.ROOT, 'kit/tools/hu-stub.js'));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nsk-data-'));
    const log = H.makeLog();
    let lastFrame = null;           // the app page's newest frame (a kit canvas, 1600 x 520)
    const hu = headUnit(stage, { live: true, dataDir, log, image: (name, cv) => { lastFrame = cv; return Promise.resolve(); } });
    hu.start();
    await H.waitFor(() => hu.ctx.background, 4000, 'the background engine');
    const eng = hu.ctx.background;
    assert.strictEqual(eng.state, 'off', 'OFF after start');
    await H.sleep(200);
    assert.strictEqual(mock.ops.length, 0, 'nothing reaches cluster-render before Show');
    // the car: drive-ready, parked
    const sig = hu.feed;
    const I = { CDS: 'de.bmw.infotainment.vehicle.CDS', V2: 'de.bmw.infotainment.vehicle.Vehicle2', VI: 'de.bmw.infrastructure.VehicleInformation', VC: 'de.bmw.infrastructure.VehicleCondition' };
    await H.waitFor(() => (hu.subs[I.VC] || []).length, 3000, 'subscriptions');
    sig(I.VC, 'VehicleCondition', { statusConditionVehicle: 'FAHREN' });
    sig(I.V2, 'statusCarSpeed2', { speedVehicleCentreOfGravity: 0 });
    sig(I.CDS, 'statusEngineSpeed2', { actualValueRPMEngineCrankshaft: 0 });
    sig(I.VI, 'statusGearboxDrive', { statusActualGearDrive: 'N_OR_P', statusActualStageDrive: 'P' });
    hu.ui.comp('BTN_SHOW').emit('action', {});
    await H.waitFor(() => eng.state === 'on', 4000, 'Show');
    // the effect layers with the info block's plates, the text layers (the mock's hello has text 1: the info block, the scales' numerals, M's readings) and their two fonts
    const SM = require(path.join(stage, 'source/javascript/nsk_model.js'));
    const NE = require(path.join(stage, 'source/javascript/nsk_engine.js'));
    const want = NE.LAYERS.filter((l) => !l.noText).length + 1 + SM.INFO_SLOTS.length + SM.SCALE_KEYS.length + SM.M_KEYS.length + SM.X_KEYS.length + SM.A_KEYS.length + SM.WR_KEYS.length;      // 0.9.0: the assistants, the seven wr (each look's own); 0.24.0: the words of BMW's message
    await H.waitFor(() => mock.liveLayers().length === want, 2000, want + ' layers at the service');
    assert.strictEqual(mock.fonts.size, 2, 'the info block\'s font and the M font');
    // the page is the look picker (0.9.13): AUTO framed (the settings' default), each look's picture drawn
    const PK = require(path.join(stage, 'source/javascript/nsk_picker.js'));
    const rgb = (x, y) => [0, 1, 2].map((k) => lastFrame.d[(y * 1600 + x) * 4 + k]);
    const framed = (i) => { const c = PK.cell(i), p = rgb(c.x - 4, c.y + Math.round(c.h / 2)); return p[0] === 0x4a && p[1] === 0xa8 && p[2] === 0xff; };
    // a picture: bright pixels on three rows across it (0.12.0: the pictures 296 x 111, one row had too few in the dark looks; lit: well over the page's dark)
    const pictured = (i) => {
        const c = PK.cell(i);
        let n = 0;
        [1, 2, 3].forEach((q) => { for (let x = c.x; x < c.x + c.w; x += 4) { const p = rgb(x, c.y + Math.round(c.h * q / 4)); if (p[0] + p[1] + p[2] > 90) n++; } });
        return n > 3;
    };
    const others = PK.LOOKS.map((l, i) => i).slice(1);         // 0.10.0: six looks, CURVE among them; 0.11.0: seven, LENS; 0.12.0: eight, AMBER; 0.15.0: nine, HORIZON; 0.16.0: ten, POKER; 0.19.2: nine, LENS gone; 0.19.3: eight, WHITE RING gone; 0.25.0: nine, WHITE
    await H.waitFor(() => lastFrame && lastFrame.w === 1600 && framed(0) && others.every((i) => !framed(i)), 3000, 'the look picker, AUTO chosen');
    assert.ok(others.every(pictured), 'the looks\' pictures on the page');
    // Log (0.6.0): a snapshot line first, then the log a screen per press (0.9.8: as QR codes, two a screen; 0.9.9: the key lines first),
    // back to the status after the last; the page draws them (the loop runs 4 times a second); nothing reaches cluster-render
    const ops0 = mock.ops.length;
    hu.ui.comp('BTN_LOG').emit('action', {});
    await H.waitFor(() => log.has(/log opened, version \d+\.\d+\.\d+: health: on, mode /), 2000, 'the snapshot in the log, with the version');
    await H.waitFor(() => log.has(/log as QR: export [0-9A-Z]+, \d+ codes, \d+ lines/), 2000, 'the export');
    const LQ = require(path.join(stage, 'source/javascript/nsk_logqr.js'));
    const at = (x, y) => lastFrame.d[(y * 1600 + x) * 4];
    const x0 = LQ.QR_X, y0 = LQ.QR_Y, side = LQ.QR_SIDE;
    const bright = (x1, x2, y1, y2) => { for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) if (at(x, y) > 150) return true; return false; };
    // the first screen: the key lines (text in the title row and the first key line's row, no code on the right)
    await H.waitFor(() => lastFrame && lastFrame.w === 1600 && bright(40, 400, 50, 80) && bright(28, 600, 125, 150) && at(x0 + 4, 260) < 40, 3000, 'the key lines on the page');
    // the next press: two white code squares on the right (their top left finder patterns dark), inside the part the car shows
    hu.ui.comp('BTN_LOG').emit('action', {});
    await H.waitFor(() => lastFrame && at(x0 + 4, 260) === 255, 3000, 'a QR screen on the page');
    [x0, x0 + side].forEach((ox) => { assert.strictEqual(at(ox + 4, 260), 255, 'the quiet zone'); assert.strictEqual(at(ox + 16 + 2, y0 + 16 + 2), 0, 'a finder pattern'); });
    assert.ok(y0 >= 38 && x0 + 2 * side <= 1588, 'inside the part shown');
    assert.ok(at(x0 - 30, 300) < 40, 'the left column is the page\'s dark');
    for (let i = 0; i < 20; i++) { hu.ui.comp('BTN_LOG').emit('action', {}); await H.sleep(5); }
    assert.ok(mock.ops.slice(ops0).every((o) => o.op !== 'layer' && o.op !== 'drop'), 'reading the log draws nothing on the cluster');
    hu.ui.comp('BTN_HIDE').emit('action', {});
    await H.waitFor(() => eng.state === 'off' && mock.liveLayers().length === 0 && mock.conns.length === 0, 2000, 'Hide');
    // the mode button cycles auto -> M -> ID8 -> ID8 M -> Curve -> Amber -> Horizon -> Poker -> White -> auto (0.9.13: shared/nsk_picker.js CYCLE; 0.9.0: seven looks; Dec 5 2026: six,
    // COMFORT gone; Dec 6 2026: five, FIVE DIAL gone; Dec 7 2026: four, SPORT gone; 0.10.0: five, CURVE; 0.11.0: six, LENS; 0.12.0: seven, AMBER; 0.15.0: eight, HORIZON; 0.16.0: nine, POKER; 0.19.2: eight, LENS gone; 0.19.3: seven, WHITE RING gone; 0.25.0: eight, WHITE)
    const seen = [];
    for (let i = 0; i < 9; i++) {
        hu.ui.comp('BTN_MODE').emit('action', {});
        await H.sleep(30);
        seen.push(hu.settings.get('modeSource') === 'manual' ? hu.settings.get('manualMode') : 'AUTO');
        // the page frames the look chosen (here, the HMI's own PNG page, taps do not reach it: the Mode button stays)
        if (i === 0) await H.waitFor(() => framed(1) && !framed(0), 3000, 'M framed after Mode');
    }
    assert.deepStrictEqual(seen, ['M', 'ID8', 'ID8M', 'CURVE', 'AMBER', 'HORIZON', 'POKER', 'WHITE', 'AUTO']);     // 0.10.0: CURVE last; 0.12.0: AMBER after it; 0.15.0: HORIZON; 0.16.0: POKER; 0.25.0: WHITE
    assert.ok(!log.has(/^E /), 'no error logged: ' + log.lines.filter((l) => /^E /.test(l)).join(' | '));
    eng.stop();
    await mock.stop();
    delete process.env.NSK_BENCH; delete process.env.NSK_BENCH_SOCKET;
});

test('the description the store shows names every look there is and none that went (0.19.2 left LENS in it at first)', () => {
    const d = H.APP.description;
    const opts = H.APP.settings.filter((x) => x.key === 'manualMode')[0].options;
    opts.forEach((o) => { const name = o[1].replace(/ \(.*/, ''); assert.ok(d.toLowerCase().indexOf(name.toLowerCase()) >= 0, o[0] + ' is not in the description'); });
    ['LENS', 'White Ring', 'COMFORT look', 'MOTORSPORT', 'EFFICIENCY', 'Five Dial'].forEach((w) => assert.ok(!new RegExp('\\b' + w + '\\b', 'i').test(d), w + ' went, the description still names it'));
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    const m = /and (\w+) more by hand/.exec(d);
    assert.ok(m, 'the description counts the looks chosen by hand');
    assert.strictEqual(m[1], words[opts.length - 2], 'M and ID8 SPORT by themselves, the others by hand');
});

test('a restart is OFF again whatever happened before (nothing about Show is stored; 0.17.0: only the user\'s setting autoShow, off by default, and its guard\'s mark, which can only turn it off)', () => {
    const auto = H.APP.settings.filter((x) => x.key === 'autoShow')[0];
    assert.ok(auto && auto.type === 'bool' && auto.default === false, 'the automatic Show is the user\'s choice, off by default');
    assert.ok(!H.APP.settings.some((x) => x.key === 'autoShowAt'), 'its guard\'s mark is no setting of the settings screen');
    const dataDir = fs.readdirSync(os.tmpdir()).filter((n) => /^nsk-data-/.test(n)).map((n) => path.join(os.tmpdir(), n));
    dataDir.forEach((d) => {
        const f = path.join(d, 'settings.json');
        if (!fs.existsSync(f)) return;
        const s = JSON.parse(fs.readFileSync(f, 'utf8'));
        Object.keys(s).forEach((k) => assert.ok(!/^(show|shown|visible|on|state)$/i.test(k), 'a stored key that could restore Show: ' + k));
    });
});

run('build.test.js').then((n) => {
    try { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* tmp */ }
    process.exit(n ? 1 : 0);
});
