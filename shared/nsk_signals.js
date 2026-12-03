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
// 0.3.0, the info block (tyres, trip computer, now playing). Names and scalings as other apps for this unit read them on cars
// (cauliflowermossgrape/idrive7-apps live_data, car_vitals and redline; bimmer-lab/apps cluster_themes), written again here.
const TPMS = 'de.bmw.infotainment.vehicle.TPMS';
const KOMBI = 'de.bmw.infotainment.KombiIF';
const MEDIA = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState';
// 0.8.0, the warm-up line: the gearbox oil temperature from the car's analytics data set (cauliflowermossgrape/idrive7-apps warmup, MIT: some cars
// send it there, some hold it at one number). Read only, like everything here; the gearbox unit itself is never asked.
const BDS = 'de.bmw.infrastructure.analytics.BasicDataSet';

/** The only fields this app reads. app.json "signals" must say the same (test/safety.test.js compares them). */
const WHITELIST = {
    [CDS]: { statusEngineSpeed2: 'rs', statusEngineTemperature: 'rs' },
    [VEHICLE2]: { statusCarSpeed2: 'rs' },
    [VINFO]: { statusGearboxDrive: 's', DataPowerTrain2: 's' },
    [FES]: { statusFESVehicleDynamicSwitchHMI: 'rs', statusSwitchDriveDynamicSport2: 'rs',     // 0.7.0: the sport display's boost (SPORT's right bar)
        statusActualValueTorque2: 'rs' },                                                          // 0.8.0: the engine's torque (the turbo cool-down's load)
    [VEHICLE]: { statusDayNightChangeOver: 'rs', statusNewCurrentUnitsStatusExt: 'rs' },
    [VCOND]: { VehicleCondition: 's' },
    [TPMS]: { statusTyrePressure: 'rs' },
    [KOMBI]: { statusRangeTankStatus: 'rs', statusBordcomputerAverage: 'rs', statusBordcomputerTravelData: 'rs' },
    [MEDIA]: { playerMetadata: 'rs' },
    [BDS]: { basicDataSet: 's' },                  // 0.8.0: the gearbox oil temperature (warm-up)
};
/** The instance an interface is watched on: '1' unless named here (the head unit names HmiMediaState's instances; asking for "1"
 *  makes BMW's installer refuse the whole app, bimmer-lab/apps issue #29). app.json "_instances" says the same. */
const INSTANCES = { [MEDIA]: 'HMI_CID' };
// fields re-read now and then (the same read as the initial one, a getter, never a write). The car sends a value only when it
// changes, so a steady speed or temperature would otherwise go quiet; 0.3.0 polls the speed every 2 s and the engine values every
// 5 s, as the other apps for this unit do (their notes: a parked or cruising car sends no speed samples).
const POLL_MS = { [VINFO]: 2000, [FES]: 2000, [VEHICLE]: 5000, [VEHICLE2]: 2000, [CDS]: 5000, [TPMS]: 10000, [KOMBI]: 10000 };

// age limits in ms: cyclic signals are short, slow ones long, state-like ones have none (0)
const LIMITS = { rpm: 2000, speed: 2000, coolant: 60000, oil: 60000, stage: 0, gear: 0, driveMode: 0, dayNight: 0, boost: 6000, torque: 6000, gearbox: 120000,
    // the info block: the tyres come rarely while parked (10 min, as Redline holds them); the trip computer is polled every 10 s;
    // the units and now playing are state-like (no age limit, the provider must be up)
    tyreFL: 600000, tyreFR: 600000, tyreRL: 600000, tyreRR: 600000, range: 120000, fuel: 120000, cons: 120000, avgSpeed: 120000,
    tripKm: 120000, tripMin: 120000, pUnit: 0, consUnit: 0, speedUnit: 0, title: 0, artist: 0 };
const HOLD_ZERO = { rpm: true, speed: true };       // a 0 stands (the car notifies on change) while the provider is up
const PROVIDER = { rpm: CDS, speed: VEHICLE2, coolant: CDS, oil: CDS, stage: VINFO, gear: VINFO, driveMode: FES, boost: FES, torque: FES, gearbox: BDS, dayNight: VEHICLE,
    tyreFL: TPMS, tyreFR: TPMS, tyreRL: TPMS, tyreRR: TPMS, pUnit: VEHICLE, range: KOMBI, fuel: KOMBI, cons: KOMBI, consUnit: KOMBI,
    avgSpeed: KOMBI, speedUnit: KOMBI, tripKm: KOMBI, tripMin: KOMBI, title: MEDIA, artist: MEDIA };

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
// ---- the info block's decoding (0.3.0)
/** The car's pressure unit (statusNewCurrentUnitsStatusExt.unitOfMeasurementAirPressure: 1 bar, 2 kPa, 3 psi; or the enum's name). */
function pressureUnitOf(x) {
    if (x === 1 || x === 2 || x === 3) return ['bar', 'kPa', 'psi'][x - 1];
    const t = String(x === undefined || x === null ? '' : x).toUpperCase();
    return /KPA/.test(t) ? 'kPa' : /PSI/.test(t) ? 'psi' : /BAR/.test(t) ? 'bar' : null;
}
/** The trip computer's consumption and speed units (1..4: l/100km, mpg UK, mpg US, km/l; 1 / 2: km/h, mph; or the enum names). */
function consUnitOf(x) {
    const n = { 1: 'l/100km', 2: 'mpg', 3: 'mpg', 4: 'km/l' }[x];
    if (n) return n;
    const t = String(x === undefined || x === null ? '' : x).toUpperCase();
    return /100KM/.test(t) ? 'l/100km' : /MPG/.test(t) ? 'mpg' : /KM_S_L|KM\/L/.test(t) ? 'km/l' : null;
}
function speedUnitOf(x) {
    if (x === 1) return 'km/h';
    if (x === 2) return 'mph';
    const t = String(x === undefined || x === null ? '' : x).toUpperCase();
    return /MPH/.test(t) ? 'mph' : /KM/.test(t) ? 'km/h' : null;
}
/** The sport display's boost (FES.statusSwitchDriveDynamicSport2.displayBoostPressure, 0.7.0), in bar: a step is 0.01 bar (or 1 kPa) on a car
 *  set to bar or kPa, 0.1 psi on one set to psi (cauliflowermossgrape's Redline, MIT, issue #186); 255 means none. Not every car sends it,
 *  and its scaling is not confirmed on this one. */
const boostOf = (v, unit) => (isNum(v) && v >= 0 && v < 255 ? (unit === 'psi' ? v * 0.1 / 14.5038 : v * 0.01) : null);
/** The engine's torque at the crankshaft (FES.statusActualValueTorque2.actualValueTorqueCrankshaft, 0.8.0), in Nm: raw x 0.5 - 1023.5, 4095 means none
 *  (cauliflowermossgrape's Warm-Up, MIT). Plausible from -500 to 1500 Nm. Not confirmed on this car. */
const torqueOf = (v) => { const t = raw(v, 0.5, -1023.5, 4095); return t !== null && v >= 0 && t > -500 && t < 1500 ? t : null; };
/** The gearbox oil temperature (BasicDataSet.basicDataSet.valueTemperatureTransmissionOil, 0.8.0), in degC: raw - 48, 255 means none. */
const gearboxOf = (v) => { const t = raw(v, 1, -48, 255); return t !== null && t >= -40 && t <= 160 ? t : null; };
/** A tyre pressure, raw x 0.1 in the car's unit; 65532 and up mean none. Plausible in any unit: above 0, under 700 (kPa). */
const tyreOf = (v) => (isNum(v) && v < 65532 && v > 0 && v < 7000 ? v / 10 : null);
const MEDIA_TYPES = { 1: 'ARTIST', 2: 'ALBUM', 3: 'TITLE' };
/** A media string as the text layer gets it: control characters out, spaces collapsed, at most 64 characters. */
function cleanText(v) {
    const t = String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f-\u009f\ufffd]/g, ' ').replace(/\s+/g, ' ').trim();
    return Array.from(t).slice(0, 64).join('');
}
/** playerMetadata of the front screen -> { title, artist } (two lines tagged TITLE / ARTIST / ALBUM, else three rows), or null. */
function mediaOf(v) {
    if (!v || typeof v !== 'object') return null;
    if (v.sink !== undefined && v.sink !== 0 && v.sink !== 'FRONT') return null;
    const type = (t) => MEDIA_TYPES[t] || String(t || '').toUpperCase();
    const lines = [[cleanText(v.firstLineText), type(v.firstLineType)], [cleanText(v.secondLineText), type(v.secondLineType)]];
    let title = '', artist = '';
    lines.forEach((l) => { if (!l[0]) return; if (l[1] === 'TITLE' && !title) title = l[0]; else if (l[1] === 'ARTIST' && !artist) artist = l[0]; });
    if (!title) { const o = lines.filter((l) => l[0] && l[1] !== 'ARTIST' && l[0] !== artist)[0]; title = o ? o[0] : ''; }
    if (!artist) { const o = lines.filter((l) => l[0] && l[0] !== title)[0]; artist = o ? o[0] : ''; }
    if (!title && v.threeRowText) {
        const rows = String(v.threeRowText).split(/[\r\n]+/).map(cleanText).filter(Boolean);
        title = rows[0] || ''; artist = rows[1] || '';
    }
    return { title: title, artist: artist };
}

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
        this.gbFirst = null;          // the gearbox oil temperature counts only once it has moved from the first value (some cars hold one number)
        this.gbMoved = false;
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
        handlers[FES] = {
            statusFESVehicleDynamicSwitchHMI: (v) => {
                const m = v && v.actualValueModeDrivingExperience;
                this._once('drive ' + m, 'drive mode value: ' + JSON.stringify(m));
                if (m !== undefined && m !== null) this._put('driveMode', m);
            },
            statusSwitchDriveDynamicSport2: (v) => {
                const r = v && v.displayBoostPressure;
                this._once('boost', 'sport display boost: raw ' + JSON.stringify(r));
                const b = boostOf(r, this.sig('pUnit').value);
                if (b !== null) this._put('boost', b);
            },
            statusActualValueTorque2: (v) => {
                const r = v && v.actualValueTorqueCrankshaft;
                this._once('torque', 'engine torque: raw ' + JSON.stringify(r));
                const t = torqueOf(r);
                if (t !== null) this._put('torque', t);
            },
        };
        handlers[VEHICLE] = { statusDayNightChangeOver: (v) => {
            const x = v && typeof v === 'object' ? v.dayNightChangeOver : v;
            const c = typeof x === 'string' ? DAY_NIGHT[x] : x;
            this._once('dn ' + x, 'day / night value: ' + JSON.stringify(x));
            if (c === 1 || c === 2) this._put('dayNight', c);
        } };
        handlers[VCOND] = { VehicleCondition: (v) => this.onVehicleCondition(v) };
        // the info block (0.3.0). The units are read with the day / night on the same interface.
        handlers[VEHICLE].statusNewCurrentUnitsStatusExt = (v) => {
            const u = pressureUnitOf(v && v.unitOfMeasurementAirPressure);
            this._once('units ' + JSON.stringify(v && v.unitOfMeasurementAirPressure), 'pressure unit: ' + JSON.stringify(v && v.unitOfMeasurementAirPressure));
            if (u) this._put('pUnit', u);
        };
        handlers[TPMS] = { statusTyrePressure: (v) => {
            ['FL', 'FR', 'RL', 'RR'].forEach((c) => { const p = tyreOf(v && v['actualValuePressureTyre' + c + 'H']); if (p !== null) this._put('tyre' + c, p); });
        } };
        handlers[KOMBI] = {
            statusRangeTankStatus: (v) => {
                const r = raw(v && v.range, 1, 0, 4095), f = raw(v && v.fluidLevelFuelTank, 1, 0, 255);
                if (r !== null && r >= 0 && r < 4095) this._put('range', r);
                if (f !== null && f >= 0 && f < 255) this._put('fuel', f);
            },
            statusBordcomputerAverage: (v) => {
                const c = raw(v && v.consumptionAverage1BC1, 0.1, 0, 65535), sp = raw(v && v.speedAverage1BC1, 0.1, 0, 65535);
                if (c !== null && c >= 0 && c < 1000) this._put('cons', c);
                if (sp !== null && sp >= 0 && sp < 500) this._put('avgSpeed', sp);
                const cu = consUnitOf(v && v.statusUnitOfMeasurementConsumptionBC), su = speedUnitOf(v && v.statusUnitOfMeasurementSpeedBC);
                if (cu) this._put('consUnit', cu);
                if (su) this._put('speedUnit', su);
            },
            statusBordcomputerTravelData: (v) => {
                const h = v && v.rideDurationHours, m = v && v.rideDurationMinutes, w = raw(v && v.wayPassed, 1, 0, 65535);
                if (isNum(h) && isNum(m) && h >= 0 && h < 65535 && m >= 0 && m < 60) this._put('tripMin', h * 60 + m);
                if (w !== null && w >= 0) this._put('tripKm', w);
            },
        };
        handlers[BDS] = { basicDataSet: (v) => {
            const r = v && v.valueTemperatureTransmissionOil;
            this._once('gearbox oil', 'gearbox oil (BasicDataSet): raw ' + JSON.stringify(r) + ', fields ' + Object.keys(v || {}).length);
            const g = gearboxOf(r);
            if (g === null) return;
            if (this.gbFirst === null) this.gbFirst = g;
            if (Math.abs(g - this.gbFirst) >= 1 && !this.gbMoved) { this.gbMoved = true; this.log.info('gearbox oil: it moves (' + this.gbFirst + ' -> ' + g + ' C): used from now'); }
            if (this.gbMoved) this._put('gearbox', g);
        } };
        handlers[MEDIA] = { playerMetadata: (v) => {
            const md = mediaOf(v);
            this._once('media', 'now playing (first value): ' + JSON.stringify(v).slice(0, 240));
            if (md) { this._put('title', md.title); this._put('artist', md.artist); }
        } };

        const jobs = Object.keys(handlers).map((iface) => {
            // the whitelist is the gate: a field that is not in it is never subscribed
            Object.keys(handlers[iface]).forEach((f) => { if (!WHITELIST[iface] || !WHITELIST[iface][f]) throw new Error('not whitelisted: ' + iface + '.' + f); });
            const opt = POLL_MS[iface] ? { pollMs: POLL_MS[iface] } : undefined;
            return Promise.resolve(this.ctx.signals.watch(iface, INSTANCES[iface] || '1', handlers[iface], this.log, opt)).then((res) => {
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
            stage: stage, gear: gear, program: this.program, driveMode: g('driveMode'), dayNight: g('dayNight'), boost: g('boost'),
            torque: g('torque'), gearbox: g('gearbox'),       // 0.8.0: the warm-up line
            // the info block
            tyres: { FL: g('tyreFL'), FR: g('tyreFR'), RL: g('tyreRL'), RR: g('tyreRR') }, pUnit: g('pUnit'),
            range: g('range'), fuel: g('fuel'), cons: g('cons'), consUnit: g('consUnit'), avgSpeed: g('avgSpeed'), speedUnit: g('speedUnit'),
            tripKm: g('tripKm'), tripMin: g('tripMin'), title: g('title'), artist: g('artist'),
        };
    }

    /** True when the key readings the driver needs are all valid (speed and rpm). Used for the status line. */
    healthy() { return this.sig('speed').valid && this.sig('rpm').valid; }
}

Signals.WHITELIST = WHITELIST;
Signals.INSTANCES = INSTANCES;
Signals.LIMITS = LIMITS;
Signals.POLL_MS = POLL_MS;
Signals.decode = { gearOf: gearOf, selectionOf: selectionOf, programOf: programOf, raw: raw, pressureUnitOf: pressureUnitOf, consUnitOf: consUnitOf, boostOf: boostOf,
    torqueOf: torqueOf, gearboxOf: gearboxOf,
    speedUnitOf: speedUnitOf, tyreOf: tyreOf, mediaOf: mediaOf, cleanText: cleanText };
module.exports = Signals;
