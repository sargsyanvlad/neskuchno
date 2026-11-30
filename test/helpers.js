'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const APP = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', 'neskuchno', 'app.json'), 'utf8'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, what) {
    const end = Date.now() + (ms || 3000);
    for (;;) {
        const v = fn();
        if (v) return v;
        if (Date.now() > end) throw new Error('timed out waiting for ' + (what || fn.toString()));
        await sleep(5);
    }
}
let n = 0;
const sockPath = () => path.join(os.tmpdir(), 'nsk-test-' + process.pid + '-' + (n++) + '.sock');

function makeLog() {
    const l = { lines: [], info(m) { l.lines.push('I ' + m); }, warn(m) { l.lines.push('W ' + m); }, error(m) { l.lines.push('E ' + m); }, debug() {} };
    l.has = (re) => l.lines.some((x) => re.test(x));
    return l;
}

/** The kit's Settings, as a plain object: defaults from app.json, overrides, onChange. */
function makeSettings(over) {
    const values = {};
    APP.settings.forEach((s) => { values[s.key] = s.default; });
    Object.assign(values, over || {});
    const listeners = [];
    return {
        values: values, schema: APP.settings,
        get: (k) => values[k],
        set: (k, v) => { values[k] = v; listeners.forEach((f) => f(k, v)); },
        onChange: (f) => listeners.push(f),
    };
}

/** The kit's signals binding as a stand-in: watch() keeps the handlers, feed() calls them as a notification would. */
function makeSignals() {
    const subs = {};
    const calls = [];
    const s = {
        calls: calls, subs: subs,
        watch: async (iface, inst, handlers, log, opts) => {
            const res = { iface: iface, available: false, proxy: null, error: null, shutdown: () => Promise.resolve() };
            calls.push({ iface: iface, inst: inst, fields: Object.keys(handlers), opts: opts });
            (subs[iface] = subs[iface] || []).push({ h: handlers, res: res });
            return res;
        },
        feed(iface, field, value, avail) {
            (subs[iface] || []).forEach((x) => { if (x.h[field]) { if (avail !== false) x.res.available = true; x.h[field](value); } });
        },
        setAvailable(iface, on) { (subs[iface] || []).forEach((x) => { x.res.available = on; }); },
    };
    const I = {
        CDS: 'de.bmw.infotainment.vehicle.CDS', V2: 'de.bmw.infotainment.vehicle.Vehicle2', VINFO: 'de.bmw.infrastructure.VehicleInformation',
        FES: 'de.bmw.infotainment.drivingexcitement.FES', V: 'de.bmw.infotainment.vehicle.Vehicle', VCOND: 'de.bmw.infrastructure.VehicleCondition',
    };
    s.I = I;
    s.rpm = (v) => s.feed(I.CDS, 'statusEngineSpeed2', { actualValueRPMEngineCrankshaft: Math.round(v * 4) });
    s.speed = (v) => s.feed(I.V2, 'statusCarSpeed2', { speedVehicleCentreOfGravity: Math.round(v * 64) });
    s.temps = (coolant, oil) => s.feed(I.CDS, 'statusEngineTemperature', { temperatureEngineDrive: coolant + 48, temperatureEngineOilDrive: oil + 48 });
    s.gear = (stage, gear) => s.feed(I.VINFO, 'statusGearboxDrive', { statusActualGearDrive: gear === undefined ? 'N_OR_P' : 'G' + gear, statusActualStageDrive: stage });
    s.drive = (n) => s.feed(I.FES, 'statusFESVehicleDynamicSwitchHMI', { actualValueModeDrivingExperience: n });
    s.dayNight = (v) => s.feed(I.V, 'statusDayNightChangeOver', v);
    s.condition = (v) => s.feed(I.VCOND, 'VehicleCondition', { statusConditionVehicle: v });
    return s;
}

module.exports = { ROOT, APP, sleep, waitFor, sockPath, makeLog, makeSettings, makeSignals };
