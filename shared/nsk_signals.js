'use strict';
/**
 * nsk_signals.js - Neskuchno reads the car through ONE narrow, read-only door.
 *
 *   - A fixed whitelist (WHITELIST below) of SOME/IP fields. Every field is only SUBSCRIBED to (plus the one initial read
 *     the kit's watch() does when the provider appears; `pollMs` repeats that same read for a few slow, state-like
 *     fields). Nothing is ever written, no method is called, no diagnostic or CAN traffic of ours exists.
 *   - It uses `ctx.signals.watch` ONLY. The kit's signals.js that ships with this app is itself cut down to watch() +
 *     hasNative() (kit/runtime/signals.js), so there is no setter or method call to reach even by mistake. test/safety.test.js
 *     scans the shipped sources for anything else.
 *   - Per signal: { value, valid, age }. A value that is out of range is not valid. A cyclic signal (rpm, speed) older than
 *     its limit is not valid, EXCEPT that a standstill value of 0 stands while its provider is up (the car notifies on
 *     change, so a parked car says nothing): the moment it moves, a notification arrives; and if the provider goes away the
 *     value is invalid at once. A slow signal (temperatures) has a long limit. State-like signals (gear, drive mode, day /
 *     night) have no age limit but need their provider to be up.
 *   - The model never sees a last-known value as live: read() hands it null for everything that is not valid.
 *   - A cycle-time logger records, per signal, how often the car actually sends it (log lines at 20 s and every 120 s), so the
 *     limits can be set from facts after the first parked test (docs/PARKED_TEST_PLAN.md).
 *
 * Scalings are BMW's (the kit's car.js and cauliflowermossgrape's README section 7, MIT); written again here, not copied.
 * Plain Node 8: no optional chaining, no ??, no object spread.
 */

const isNum = (v) => typeof v === 'number' && isFinite(v);

const VEHICLE = 'de.bmw.infotainment.vehicle.Vehicle';
const VEHICLE2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const CDS = 'de.bmw.infotainment.vehicle.CDS';
const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const VINFO = 'de.bmw.infrastructure.VehicleInformation';
const VCOND = 'de.bmw.infrastructure.VehicleCondition';

/** The only fields this app reads. app.json "signals" must say the same (test/safety.test.js compares them). */
const WHITELIST = {
    [CDS]: { statusEngineSpeed2: 'rs', statusEngineTemperature: 'rs' },
    [VEHICLE2]: { statusCarSpeed2: 'rs' },
    [VINFO]: { statusGearboxDrive: 's', DataPowerTrain2: 's' },
    [FES]: { statusFESVehicleDynamicSwitchHMI: 'rs' },
    [VEHICLE]: { statusDayNightChangeOver: 'rs' },
    [VCOND]: { VehicleCondition: 's' },
};
// only the slow state-like interfaces are re-read (the same read as the initial one); the fast ones are never polled
const POLL_MS = { [VINFO]: 2000, [FES]: 2000, [VEHICLE]: 5000 };

// age limits in ms: cyclic signals are short, slow ones long, state-like ones have none (0)
const LIMITS = { rpm: 2000, speed: 2000, coolant: 60000, oil: 60000, stage: 0, gear: 0, driveMode: 0, dayNight: 0 };
const HOLD_ZERO = { rpm: true, speed: true };       // a 0 stands (the car notifies on change) while the provider is up
const PROVIDER = { rpm: CDS, speed: VEHICLE2, coolant: CDS, oil: CDS, stage: VINFO, gear: VINFO, driveMode: FES, dayNight: VEHICLE };

// ---- decoding (raw SOME/IP values: the kit's binding hands over raw numbers and enum names or wire numbers)
const raw = (v, f, o, invalid) => (isNum(v) && v !== invalid ? v * f + o : null);
const GEARS = { G1: 1, G2: 2, G3: 3, G4: 4, G5: 5, G6: 6, G7: 7, G8: 8, G9: 9, G10: 10, R: -1, N_OR_P: 0 };
// G1 = 3 ... G10 = 12, R = 1, N_OR_P = 2 as wire numbers
const gearOf = (x) => (typeof x === 'number' ? (x >= 3 && x <= 12 ? x - 2 : x === 1 ? -1 : x === 2 ? 0 : undefined) : GEARS[x]);
const STAGES = { P: 'P', R: 'R', N: 'N', D: 'D', 1: 'P', 2: 'R', 3: 'N', 4: 'D' };
/** DataPowerTrain2.statusGearSelectionDrive: N = 1, R = 2, P = 3, NP = 4, _1.._9 = 5..13 -> { stage, gear } | undefined. */
function selectionOf(x) {
    const n = typeof x === 'number' ? x : { N: 1, R: 2, P: 3, NP: 4 }[x] || (/^_\d$/.test(String(x)) ? 4 + Number(String(x).slice(1)) : undefined);
    if (n === 1) return { stage: 'N', gear: 0 };
    if (n === 2) return { stage: 'R', gear: -1 };
    if (n === 3) return { stage: 'P', gear: 0 };
    if (n === 4) return { stage: null, gear: 0 };
    if (n >= 5 && n <= 13) return { stage: 'D', gear: n - 4 };
    return undefined;
}
/** The gearbox programme (D / S / M) when the gearbox status carries one; 'D' otherwise. Field names differ between cars. */
function programOf(o) {
    for (const k of Object.keys(o || {})) {
        if (k === 'statusActualGearDrive' || /StageDrive/.test(k) || !/select|lever|position|program|mode|range|manual|sport|tip/i.test(k)) continue;
        const v = o[k];
        if (v === true || v === 1) { if (/manual|tip/i.test(k)) return 'M'; if (/sport/i.test(k)) return 'S'; continue; }
        const x = String(v).toUpperCase();
        if (/NOT|INACTIVE|INVALID|SIGNAL|UNKNOWN|OFF|NO_/.test(x)) continue;
        if (/MANU|TIPP|^M$|^M_|_M$|^M\d/.test(x)) return 'M';
        if (/SPORT|^S$|_S$|^DS$/.test(x)) return 'S';
    }
    return 'D';
}
const DAY_NIGHT = { KEINE_AENDERUNG: 0, TAG: 1, NACHT: 2, SIGNAL_UNGUELTIG: 3 };

class Signals {
    /**
     * ctx: { signals (the kit's: only .watch is used), log }.  opts: { now: () => ms (tests), limits: overrides }
     * `onVehicleCondition(raw)` is called with VehicleCondition's raw value (nsk VehicleState guard).
     */
    constructor(ctx, opts) {
        const o = opts || {};
        this.ctx = ctx;
        this.log = ctx.log;
        this.now = o.now || Date.now;
        this.limits = Object.assign({}, LIMITS, o.limits || {});
        this.onVehicleCondition = o.onVehicleCondition || (() => {});
        this.store = {};              // key -> { v, t, n, last, sum }
        this.subs = {};               // iface -> watch result (res.available)
        this.program = 'D';
        this.started = false;
        this.t0 = this.now();
        this.seenRaw = {};            // things logged once
        this.timers = [];
    }

    _put(key, v) {
        if (!isNum(v) && typeof v !== 'string') return;
        const t = this.now();
        let s = this.store[key];
        if (!s) { s = this.store[key] = { v: v, t: t, n: 0, last: t, sum: 0, max: 0 }; this._once('first ' + key, 'signal ' + key + ': first value ' + v); }
        if (s.n > 0) { const dt = t - s.last; s.sum += dt; if (dt > s.max) s.max = dt; }
        s.v = v; s.t = t; s.last = t; s.n++;
    }

    _once(k, msg) {
        if (this.seenRaw[k]) return;
        this.seenRaw[k] = true;
        this.log.info(msg);
    }

    /** Subscribe to the whitelist. Safe to call once; never throws. */
    start() {
        if (this.started) return Promise.resolve();
        this.started = true;
        const handlers = {};
        handlers[CDS] = {
            statusEngineSpeed2: (v) => this._put('rpm', raw(v && v.actualValueRPMEngineCrankshaft, 0.25, 0, 65535)),
            statusEngineTemperature: (v) => {
                const c = raw(v && v.temperatureEngineDrive, 1, -48, 255), oi = raw(v && v.temperatureEngineOilDrive, 1, -48, 255);
                if (c !== null && c > -41 && c < 216) this._put('coolant', c);
                if (oi !== null && oi > -41 && oi < 216) this._put('oil', oi);
            },
        };
        handlers[VEHICLE2] = { statusCarSpeed2: (v) => this._put('speed', raw(v && v.speedVehicleCentreOfGravity, 0.015625, 0, 65535)) };
        handlers[VINFO] = {
            statusGearboxDrive: (v) => {
                const g = gearOf(v && v.statusActualGearDrive), s = STAGES[v && v.statusActualStageDrive];
                if (s !== undefined) this._put('stage', s);
                if (g !== undefined) this._put('gear', g);
                this.program = programOf(v);
                this._once('gearbox fields', 'gearbox status fields: ' + Object.keys(v || {}).join(','));
            },
            DataPowerTrain2: (v) => {
                const rawSel = v && v.statusGearSelectionDrive, sel = selectionOf(rawSel);
                this._once('sel ' + rawSel, 'gear selection: ' + JSON.stringify(rawSel));
                if (!sel) return;
                if (sel.stage) this._put('stage', sel.stage);
                this._put('gear', sel.gear);
            },
        };
        handlers[FES] = { statusFESVehicleDynamicSwitchHMI: (v) => {
            const m = v && v.actualValueModeDrivingExperience;
            this._once('drive ' + m, 'drive mode value: ' + JSON.stringify(m));
            if (m !== undefined && m !== null) this._put('driveMode', m);
        } };
        handlers[VEHICLE] = { statusDayNightChangeOver: (v) => {
            const x = v && typeof v === 'object' ? v.dayNightChangeOver : v;
            const c = typeof x === 'string' ? DAY_NIGHT[x] : x;
            this._once('dn ' + x, 'day / night value: ' + JSON.stringify(x));
            if (c === 1 || c === 2) this._put('dayNight', c);
        } };
        handlers[VCOND] = { VehicleCondition: (v) => this.onVehicleCondition(v) };

        const jobs = Object.keys(handlers).map((iface) => {
            // the whitelist is the gate: a field that is not in it is never subscribed
            Object.keys(handlers[iface]).forEach((f) => { if (!WHITELIST[iface] || !WHITELIST[iface][f]) throw new Error('not whitelisted: ' + iface + '.' + f); });
            const opt = POLL_MS[iface] ? { pollMs: POLL_MS[iface] } : undefined;
            return Promise.resolve(this.ctx.signals.watch(iface, '1', handlers[iface], this.log, opt)).then((res) => {
                this.subs[iface] = res;
                this.log.info('signal ' + iface.split('.').pop() + (res && res.error ? ' error: ' + res.error : ' subscribed'));
            }, (e) => this.log.warn('signal ' + iface + ': ' + (e && e.message || e)));
        });
        const t1 = setTimeout(() => this.logCycles('after 20 s'), 20000);
        const t2 = setInterval(() => this.logCycles('every 120 s'), 120000);
        [t1, t2].forEach((t) => { if (t.unref) t.unref(); });
        this.timers = [t1, t2];
        return Promise.all(jobs).then(() => undefined);
    }

    stop() { this.timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); this.timers = []; }

    /** Per-signal cycle times seen so far (the logger's source). */
    cycles() {
        const out = {};
        Object.keys(this.store).forEach((k) => {
            const s = this.store[k];
            out[k] = { n: s.n, meanMs: s.n > 1 ? Math.round(s.sum / (s.n - 1)) : null, maxMs: s.max, ageMs: this.now() - s.t };
        });
        return out;
    }

    logCycles(why) {
        const c = this.cycles();
        const line = Object.keys(c).map((k) => k + ' n=' + c[k].n + ' mean=' + (c[k].meanMs === null ? '-' : c[k].meanMs + 'ms') + ' max=' + c[k].maxMs + 'ms age=' + c[k].ageMs + 'ms').join('; ');
        this.log.info('signal cycle times (' + why + '): ' + (line || 'no data yet'));
    }

    providerUp(key) {
        const s = this.subs[PROVIDER[key]];
        return !s || s.available !== false;       // no answer about availability (older binding, bench) counts as up
    }

    /** One signal: { value, valid, age } (age in ms, null if never seen). */
    sig(key) {
        const s = this.store[key];
        if (!s) return { value: null, valid: false, age: null };
        const age = this.now() - s.t;
        if (!this.providerUp(key)) return { value: s.v, valid: false, age: age };
        const lim = this.limits[key];
        let valid = true;
        if (lim > 0 && age > lim) valid = !!(HOLD_ZERO[key] && s.v === 0);
        // range plausibility
        if (valid && key === 'rpm' && (s.v < 0 || s.v > 9500)) valid = false;
        if (valid && key === 'speed' && (s.v < 0 || s.v > 420)) valid = false;
        return { value: s.v, valid: valid, age: age };
    }

    /** What the model gets: null for everything that is not valid. */
    read() {
        const g = (k) => { const r = this.sig(k); return r.valid ? r.value : null; };
        const stage = g('stage');
        const gear = g('gear');
        return {
            rpm: g('rpm'), speed: g('speed'), coolant: g('coolant'), oil: g('oil'),
            stage: stage, gear: gear, program: this.program, driveMode: g('driveMode'), dayNight: g('dayNight'),
        };
    }

    /** True when the key readings the driver needs are all valid (speed and rpm). Used for the status line. */
    healthy() { return this.sig('speed').valid && this.sig('rpm').valid; }
}

Signals.WHITELIST = WHITELIST;
Signals.LIMITS = LIMITS;
Signals.POLL_MS = POLL_MS;
Signals.decode = { gearOf: gearOf, selectionOf: selectionOf, programOf: programOf, raw: raw };
module.exports = Signals;
