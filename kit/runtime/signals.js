'use strict';
/**
 * signals.js - read live vehicle signals over SOME/IP.
 *
 * Interface configs come from the app's own oap_<uid>/someipInterfaces/,
 * which the installer generates from the app's manifest.json with BMW's own
 * generator (kit/tools/oapgen) against the unit's master catalog
 * /etc/oap/someip/someip-interfaces.json - exactly what MainApp does when it
 * installs an app. So any interface/field listed in app.json "signals" is
 * reachable, not just the trimmed MainApp subset.
 *
 *   const sub = await signals.watch('de.bmw.infotainment.vehicle.CDS', '1', {
 *       statusEngineSpeed2: (v) => rpm = v.actualValueRPMEngineCrankshaft,
 *   });
 *   sub.available  // true once the provider (the car) answers
 */
const fs = require('fs');
const path = require('path');

let someip = null;
try { someip = require('someip'); } catch (e) { /* host preview / not installed */ }

const APP_ROOT = path.resolve(__dirname, '..', '..', '..');
const DIRS = [path.join(APP_ROOT, 'someipInterfaces'), path.join(__dirname, '..', '..', 'someipdefs')];

// The native binding deadlocks (main thread stuck on a futex) when buildProxy/
// init run inline inside the app's promise chains next to the SDK's own SOME/IP
// traffic. The SDK always calls them from a fresh setImmediate tick, one at a
// time - do the same.
let chain = Promise.resolve();
function nativeTick(fn) {
    const run = () => new Promise((resolve, reject) => setImmediate(() => { try { Promise.resolve(fn()).then(resolve, reject); } catch (e) { reject(e); } }));
    const p = chain.then(run, run);
    chain = p.catch(() => {});
    return p;
}

function loadConfig(iface) {
    const f = iface.replace(/\./g, '_') + '.json';
    for (const d of DIRS) {
        try { return JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch (e) { /* next */ }
    }
    throw new Error('no SOME/IP config for ' + iface + ' (add it to app.json "signals")');
}

/**
 * Build a proxy and subscribe to fields. handlers = { fieldName: fn(value) }.
 * Also does an initial getValue() for fields that have a getter, so values
 * show up without waiting for the next change.
 * opts.pollMs: also re-read those fields that often while the provider is available - for
 * fields a car may not notify (BMW's x_call only ever reads TPMS, it never subscribes).
 */
async function watch(iface, instance, handlers, log, opts) {
    const res = { iface, available: false, proxy: null, error: null, shutdown: () => Promise.resolve() };
    if (!someip) { res.error = 'someip native module not available'; return res; }
    try {
        const cfg = loadConfig(iface);
        const p = await nativeTick(() => someip.buildProxy(cfg, String(instance)).then((px) => px.init().then(() => px)));
        res.proxy = p;
        res.shutdown = () => Promise.resolve().then(() => p.shutdown && p.shutdown()).catch(() => {});
        const fields = Object.keys(handlers || {});
        const fetchAll = () => fields.forEach((f) => {
            if (cfg.fields && cfg.fields[f] && cfg.fields[f].getter) {
                p.getValue(f, 3000).then((v) => handlers[f](v)).catch(() => {});
            }
        });
        await nativeTick(() => {
            try { return p.subscribeToAvailability((a) => { res.available = !!a; if (a) setImmediate(fetchAll); }); } catch (e) { return null; /* older binding */ }
        });
        for (const f of fields) {
            try {
                await nativeTick(() => p.subscribe({ name: f, onReceive: (v) => { try { handlers[f](v); } catch (e) { if (log) log.warn(iface + '.' + f + ': ' + e); } } }));
            } catch (e) {
                if (log) log.warn('subscribe ' + iface + '.' + f + ': ' + e);
            }
        }
        if (p.isAvailable && p.isAvailable()) { res.available = true; fetchAll(); }
        if (opts && opts.pollMs) setInterval(() => { if (res.available) setImmediate(fetchAll); }, opts.pollMs);
    } catch (e) {
        res.error = String(e);
        if (log) log.warn('signals ' + iface + ': ' + e);
    }
    return res;
}

/*
 * Neskuchno 0.9.10 (the owner's OK, Dec 8 2026: "разрешаю queryContent"): ONE method call, and only it. The car's guidance keeps the
 * route's next turns in a list that is read by asking for it (GuidanceEventList.queryContent: a question, it changes nothing; other apps for
 * this unit read CarPlay's turns so). QUERIES names the only interface and method that can be asked; anything else is refused before the
 * native binding is touched. Its proxy is made once and kept (made again after QUERY_FAILS failures in a row).
 */
const QUERIES = Object.freeze({ 'de.bmw.infotainment.navigation.guiding.GuidanceEventList': Object.freeze(['queryContent']) });
const asks = (iface, method) => Object.keys(QUERIES).indexOf(iface) >= 0 && QUERIES[iface].indexOf(method) >= 0;     // own names only
const QUERY_FAILS = 5;
const asked = {};               // iface|instance -> { proxy: Promise, fails }
function query(iface, instance, method, params, timeoutMs) {
    if (!asks(iface, method)) return Promise.reject(new Error('not a read-only query: ' + iface + '.' + method));
    if (!someip) return Promise.reject(new Error('someip native module not available'));
    const key = iface + '|' + instance;
    let q = asked[key];
    if (!q) {
        q = asked[key] = { fails: 0, proxy: null };
        q.proxy = Promise.resolve().then(() => loadConfig(iface)).then((cfg) => nativeTick(() => someip.buildProxy(cfg, String(instance)).then((px) => px.init().then(() => px))));
        q.proxy.catch(() => { if (asked[key] === q) delete asked[key]; });
    }
    return q.proxy.then((p) => nativeTick(() => p.callMethod(method, params || {}, timeoutMs || 1000))).then((r) => { q.fails = 0; return r; }, (e) => {
        if (++q.fails >= QUERY_FAILS && asked[key] === q) {
            delete asked[key];
            q.proxy.then((p) => { try { if (p.shutdown) p.shutdown(); } catch (x) { /* gone */ } }, () => {});
        }
        throw e;
    });
}

/* Neskuchno: this copy of the kit's signals.js is READ-ONLY by construction. proxy / call / set / on / onAvailable of the
 * upstream file (method calls and field writes) are removed on purpose, so an app built on this kit has no write path to the
 * car at all. Only watch() (subscribe + getValue), query() (the one question above) and hasNative() remain. */
module.exports = { watch, query, QUERIES, loadConfig, hasNative: () => !!someip };
