'use strict';
// Static safety checks of what ships: read-only by construction, no bench leftovers, Node 8 syntax and runtime APIs.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { test, run } = require('./harness');
const { ROOT, APP } = require('./helpers');
const Signals = require('../shared/nsk_signals');
const Route = require('../shared/nsk_route');

const rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
/** source without comments and string contents of // and block comments (good enough for token scans) */
const code = (f) => rd(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
const OWN = ['apps/neskuchno/main.js', 'shared/nsk_engine.js', 'shared/nsk_model.js', 'shared/nsk_warmup.js', 'shared/nsk_fuel.js', 'shared/nsk_fit.js', 'shared/nsk_signals.js', 'shared/nsk_bc.js', 'shared/nsk_route.js', 'shared/nsk_map.js', 'shared/vehicle_state.js',
    'shared/nsk_shaders.js', 'shared/nsk_atlas.js', 'shared/nsk_picker.js', 'shared/nsk_thumbs.js'];

// the one question the owner allowed (Dec 8 2026, "разрешаю queryContent"): the route's next turn; nothing else may be asked
const ASK = { 'de.bmw.infotainment.navigation.guiding.GuidanceEventList': ['queryContent'] };

test('app.json signals are exactly the whitelist, read / subscribe flags only; the one method is the allowed question', () => {
    const got = {};
    Object.keys(APP.signals).forEach((i) => {
        if (ASK[i]) {         // 0.9.10: GuidanceEventList, asked by nsk_route.js: its instance and the one method, nothing to read or watch
            assert.deepStrictEqual(APP.signals[i]._methods, ASK[i], i + ' methods');
            assert.strictEqual(APP.signals[i]._instances, Route.INST);
            assert.deepStrictEqual(Object.keys(APP.signals[i]).filter((k) => k !== '_optional').sort(), ['_instances', '_methods'], i);
            return;
        }
        got[i] = {};
        Object.keys(APP.signals[i]).forEach((k) => {
            if (k === '_optional') return;
            if (k === '_instances') { assert.strictEqual(APP.signals[i][k], Signals.INSTANCES[i], i + ': only the instances nsk_signals.js watches'); return; }
            assert.ok(!/^_/.test(k), 'no _methods / _broadcasts: ' + i + '.' + k);
            got[i][k] = APP.signals[i][k];
        });
    });
    assert.deepStrictEqual(got, Signals.WHITELIST);
    Object.keys(Signals.INSTANCES).forEach((i) => assert.strictEqual(APP.signals[i]._instances, Signals.INSTANCES[i], i + ' needs "_instances" in app.json'));
    Object.keys(got).forEach((i) => Object.keys(got[i]).forEach((k) => assert.ok(['r', 's', 'rs'].indexOf(got[i][k]) >= 0, i + '.' + k + ' flag ' + got[i][k] + ' (no "w")')));
});

test('nsk_signals refuses a field that is not whitelisted', async () => {
    const S = require('../shared/nsk_signals');
    const log = { info() {}, warn() {} };
    const s = new S({ signals: { watch: async () => ({}) }, log: log });
    // the handlers table is built inside start(); tamper with the whitelist and start must throw before any watch()
    const saved = S.WHITELIST['de.bmw.infotainment.vehicle.CDS'].statusEngineSpeed2;
    delete S.WHITELIST['de.bmw.infotainment.vehicle.CDS'].statusEngineSpeed2;
    try { assert.throws(() => s.start(), /not whitelisted/); } finally { S.WHITELIST['de.bmw.infotainment.vehicle.CDS'].statusEngineSpeed2 = saved; }
});

test('only watch() and the one question of the kit signals binding are used; the shipped kit signals.js has no write path', () => {
    const all = code('kit/runtime/signals.js');
    const exp = /module\.exports\s*=\s*\{([^}]*)\}/.exec(all)[1].split(',').map((x) => x.trim().split(':')[0]).filter(Boolean).sort();
    assert.deepStrictEqual(exp, ['QUERIES', 'hasNative', 'loadConfig', 'query', 'watch']);
    // 0.9.10: query() asks only what QUERIES names (its first line refuses anything else), and QUERIES is the one allowed question
    assert.deepStrictEqual(require('../kit/runtime/signals').QUERIES, ASK);
    const q = /\nfunction query\(iface, instance, method, params, timeoutMs\) \{\n([\s\S]*?)\n\}\n/.exec(all);
    assert.ok(q, 'query() as written');
    assert.ok(/^\s*if \(!asks\(iface, method\)\) return Promise\.reject\(/.test(q[1]), 'query() refuses first');
    assert.ok(/\nconst asks = \(iface, method\) => Object\.keys\(QUERIES\)\.indexOf\(iface\) >= 0 && QUERIES\[iface\]\.indexOf\(method\) >= 0;/.test(all), 'asks(): own names only');
    assert.ok(Object.isFrozen(require('../kit/runtime/signals').QUERIES) && Object.isFrozen(require('../kit/runtime/signals').QUERIES[Route.IFACE]), 'QUERIES cannot grow');
    assert.strictEqual((q[1].match(/callMethod/g) || []).length, 1, 'one method call');
    assert.ok(/p\.callMethod\(method, /.test(q[1]), 'the method asked is the one checked');
    const k = all.replace(q[0], '\n');           // everything else: as strict as before
    assert.ok(!/callMethod/.test(k), 'no method call outside query()');
    const methods = {};
    k.replace(/\bp\.(\w+)\s*\(/g, (m, n) => { methods[n] = 1; return m; });
    k.replace(/\bproxy\.(\w+)\s*\(/g, (m, n) => { methods[n] = 1; return m; });
    const allowed = ['init', 'shutdown', 'subscribeToAvailability', 'subscribe', 'getValue', 'isAvailable', 'then', 'catch'];
    Object.keys(methods).forEach((m) => assert.ok(allowed.indexOf(m) >= 0, 'kit signals.js calls proxy method ' + m));
    assert.ok(!/\.(setValue|setField|call|callMethod|invoke|sendRequest|fire|write)\s*\(/.test(k.replace(/fs\.writeFileSync/g, '')), 'a call that could write');
    const sg = code('shared/nsk_signals.js');
    const uses = {};
    sg.replace(/ctx\.signals\.(\w+)/g, (m, n) => { uses[n] = 1; return m; });
    assert.deepStrictEqual(Object.keys(uses), ['watch']);
    // nsk_route.js asks the one question and nothing else of the binding
    const rt = code('shared/nsk_route.js');
    const ru = {};
    rt.replace(/signals\.(\w+)/g, (m, n) => { ru[n] = 1; return m; });
    assert.deepStrictEqual(Object.keys(ru), ['query']);
    assert.deepStrictEqual(rt.match(/signals\.query\([^,]*,[^,]*,[^,]*,/g), ['signals.query(IFACE, INST, METHOD,']);
    assert.deepStrictEqual([Route.IFACE, Route.METHOD], ['de.bmw.infotainment.navigation.guiding.GuidanceEventList', 'queryContent']);
    OWN.filter((f) => f !== 'shared/nsk_route.js').forEach((f) => assert.ok(!/\.query\(/.test(code(f)), f + ' asks the car something'));
    OWN.forEach((f) => {
        const c = code(f);
        assert.ok(!/signals\.(proxy|call|set|on|onAvailable)\b/.test(c), f + ' reaches a method of the signals binding');
        assert.ok(!/\bsetValue\b|\bcallMethod\b|\bsendRequest\b|buildProxy|require\(['"]someip['"]\)/.test(c.replace(/ui\.setValue/g, '')), f);
    });
});

test('the kit refuses any other question before the native binding is touched (0.9.10)', async () => {
    const S = require('../kit/runtime/signals');
    const no = (p) => p.then(() => { throw new Error('answered'); }, (e) => String(e));
    assert.ok(/not a read-only query/.test(await no(S.query('de.bmw.infotainment.navigation.guiding.GuidanceEventList', 'Main_Instance', 'cancelGuidance', {}))));
    assert.ok(/not a read-only query/.test(await no(S.query('de.bmw.infotainment.vehicle.CDS', '1', 'queryContent', {}))));
    assert.ok(/not a read-only query/.test(await no(S.query('de.bmw.infotainment.navigation.guiding.GuidanceEventList', 'Main_Instance', 'constructor', {}))));
    assert.ok(/not a read-only query/.test(await no(S.query('toString', '1', 'indexOf', {}))));
    // the allowed one goes on to the binding (none on the bench)
    assert.ok(/native module not available/.test(await no(S.query('de.bmw.infotainment.navigation.guiding.GuidanceEventList', 'Main_Instance', 'queryContent', {}))));
});

test('nothing in what ships can reach diagnostics, coding, mileage or the car\'s native modules', () => {
    const bad = /readDataByIdentifier|writeDataByIdentifier|\bUDS\b|\bDTC\b|diagnos|\bcoding|certmgr|necemapaths|personalization|wscpp|smrf-native|\becu\b|\bodometer\b|\bmileage\b|checkcontrol|CheckControl|telltale\.(set|show)/i;
    const files = OWN.filter((f) => !/nsk_atlas|nsk_shaders|nsk_thumbs/.test(f)).concat(fs.readdirSync(path.join(ROOT, 'kit/runtime')).filter((f) => /\.js$/.test(f)).map((f) => 'kit/runtime/' + f));
    files.forEach((f) => {
        const m = bad.exec(code(f).replace(/PRUEFEN_ANALYSE_DIAGNOSE/g, ''));   // a BMW vehicle-state name, read only
        assert.ok(!m, f + ' mentions ' + (m && m[0]));
    });
    ['diag', 'dids', 'ecus', 'sgbd', 'car', 'readonly-diag', 'engine', 'sim', 'parked', 'hud_claim'].forEach((n) => assert.ok(!fs.existsSync(path.join(ROOT, 'kit/runtime', n + '.js')), 'kit/runtime/' + n + '.js must not ship'));
});

test('our code writes no files and opens no sockets other than the cluster-render unix socket', () => {
    OWN.filter((f) => !/nsk_atlas|nsk_shaders|nsk_thumbs/.test(f)).forEach((f) => {
        const c = code(f);
        assert.ok(!/child_process|writeFile|appendFile|createWriteStream|http\.|https\.|dgram|\bnet\.(connect|createServer)/.test(c), f);
    });
    const e = code('shared/nsk_engine.js');
    assert.ok(/new this\.Client\(this\.appId, this\.socketPath\)/.test(e));
});

test('no bench leftovers in anything that ships', () => {
    assert.ok(!fs.existsSync(path.join(ROOT, 'oap-sdk')), 'no oap-sdk stub in the tree');
    const walk = (d, out) => { fs.readdirSync(d).forEach((n) => { const p = path.join(d, n); const st = fs.statSync(p); if (st.isDirectory()) { if (n !== 'node_modules' && n !== '.git') walk(p, out); } else out.push(p); }); return out; };
    walk(path.join(ROOT), []).forEach((p) => {
        if (/\.(png|zip|npy|tgz|mgu)$/.test(p) || /test[\\/](safety|build)\.test\.js$/.test(p)) return;
        const t = fs.readFileSync(p, 'utf8');
        assert.ok(!/BENCH_STUB/.test(t), p + ' mentions BENCH_STUB');
    });
    const dist = path.join(ROOT, 'dist');
    assert.ok(!fs.existsSync(dist) || fs.readdirSync(dist).length === 0, 'dist/ must hold no bench build');
});

test('the MPL client file is unmodified from the cluster-render project and keeps its SPDX header', () => {
    const mine = rd('shared/cluster_render_client.js');
    assert.ok(/^\/\/ SPDX-License-Identifier: MPL-2.0\n\/\/ Copyright \(C\) 2026 Robert Nisipeanu\n/.test(mine));
    const ref = '/home/claude/ref/robertnisipeanu_idrive-apps/native/cluster-render/js/cluster_render_client.js';
    if (fs.existsSync(ref)) assert.strictEqual(mine, fs.readFileSync(ref, 'utf8'), 'differs from the upstream file');
});

test('no GPL reference material: nothing copied from the read-only GPL project, no theme data from other cluster projects', () => {
    const ref = '/home/claude/ref/ALMSTRA_idv7lol';
    if (!fs.existsSync(ref)) return;
    // every shipped GLSL line of 40+ characters must not occur in that tree's shader / source files
    const lines = {};
    fs.readdirSync(path.join(ROOT, 'shaders')).filter((n) => /\.glsl$/.test(n)).map((n) => rd('shaders/' + n)).join('\n')
        .split('\n').map((l) => l.trim()).filter((l) => l.length >= 40 && !/^\/\//.test(l)).forEach((l) => { lines[l] = 1; });
    const hits = [];
    const walk = (d) => fs.readdirSync(d).forEach((n) => {
        const p = path.join(d, n);
        let st; try { st = fs.statSync(p); } catch (e) { return; }
        if (st.isDirectory()) { if (n !== '.git') walk(p); return; }
        if (st.size > 2e6 || !/\.(glsl|frag|vert|js|json|c|cpp|h|py|txt|md)$/.test(n)) return;
        const t = fs.readFileSync(p, 'utf8').split('\n').map((l) => l.trim());
        t.forEach((l) => { if (lines[l]) hits.push(p + ': ' + l.slice(0, 60)); });
    });
    walk(ref);
    assert.deepStrictEqual(hits, [], 'a shader line also occurs in the GPL reference');
});

test('Node 8 syntax (eslint ecmaVersion 2017) and runtime APIs', () => {
    let out = '';
    try {
        out = cp.execFileSync('eslint', ['-c', path.join(ROOT, 'tools/eslint.config.js'), 'shared', 'kit/runtime', 'apps', 'bench', 'test', 'tools/pack_shaders.js', 'tools/make_preview.js'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
        if (e.code === 'ENOENT') { console.log('       (eslint not installed: syntax gate skipped here)'); } else throw new Error('eslint:\n' + e.stdout + e.stderr);
    }
    assert.strictEqual(out, '');
    // APIs newer than Node 8.16.2, in the code that runs on the head unit
    const newer = /\.flat\(|\.flatMap\(|Object\.fromEntries|\.trimStart|\.trimEnd|\.matchAll\(|allSettled|\.replaceAll\(|\bBigInt\b|\.at\(-?\d|structuredClone|globalThis|fs\.promises|\.finally\(|for await|\bqueueMicrotask\b|\bURL\b|\.\?\.|\?\?|\bAbortController\b/;
    OWN.filter((f) => !/nsk_thumbs/.test(f)).concat(['shared/cluster_render_client.js', 'kit/runtime/mgu.js', 'kit/runtime/signals.js']).forEach((f) => {
        const m = newer.exec(code(f));
        assert.ok(!m, f + ' uses ' + (m && m[0]) + ' (not in Node 8.16.2)');
    });
});

run('safety.test.js').then((n) => process.exit(n ? 1 : 0));
