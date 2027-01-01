'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const APP = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', 'neskuchno', 'app.json'), 'utf8'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, what) {
    const end = Date.now() + Math.max(ms || 0, 15000);       // only a failing wait takes it: a loaded machine is no failure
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
            const x = { h: handlers, res: null };
            const res = x.res = { iface: iface, available: false, proxy: null, error: null, shutdown: () => { subs[iface] = subs[iface].filter((y) => y !== x); return Promise.resolve(); } };
            calls.push({ iface: iface, inst: inst, fields: Object.keys(handlers), opts: opts });
            (subs[iface] = subs[iface] || []).push(x);
            return res;
        },
        feed(iface, field, value, avail) {
            (subs[iface] || []).forEach((x) => { if (x.h[field]) { if (avail !== false) x.res.available = true; x.h[field](value); } });
        },
        setAvailable(iface, on) { (subs[iface] || []).forEach((x) => { x.res.available = on; }); },
    };
    const I = {
        CDS: 'de.bmw.infotainment.vehicle.CDS', CDS2: 'de.bmw.infotainment.vehicle.CDS2', V2: 'de.bmw.infotainment.vehicle.Vehicle2', VINFO: 'de.bmw.infrastructure.VehicleInformation',
        FES: 'de.bmw.infotainment.drivingexcitement.FES', V: 'de.bmw.infotainment.vehicle.Vehicle', VCOND: 'de.bmw.infrastructure.VehicleCondition',
        TPMS: 'de.bmw.infotainment.vehicle.TPMS', KOMBI: 'de.bmw.infotainment.KombiIF', MEDIA: 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState',
        BDS: 'de.bmw.infrastructure.analytics.BasicDataSet',
        DDS: 'de.bmw.infotainment.displaydataserver.DisplayDataServer', DDS2: 'de.bmw.infotainment.displaydata.DisplayDataServer2',      // 0.9.0
        LIGHT: 'de.bmw.body.Light',                                                                                                    // 0.9.4
        CARPLAY: 'de.bmw.infotainment.a4a.carplay.CarPlayManager', GUIDANCE: 'de.bmw.infotainment.navigation.guiding.Guidance',          // 0.9.10
        KOMBI2: 'de.bmw.infotainment.KombiInterface_2', DOORS: 'de.bmw.body.DoorsWindowsRoofMirrors',                                       // 0.24.0
        MDRIVE: 'de.bmw.infotainment.misc.MDrive',                                                                                     // 0.10.1
    };
    s.I = I;
    s.rpm = (v) => s.feed(I.CDS, 'statusEngineSpeed2', { actualValueRPMEngineCrankshaft: Math.round(v * 4) });
    s.speed = (v) => s.feed(I.V2, 'statusCarSpeed2', { speedVehicleCentreOfGravity: Math.round(v * 64) });
    s.temps = (coolant, oil) => s.feed(I.CDS, 'statusEngineTemperature', { temperatureEngineDrive: coolant + 48, temperatureEngineOilDrive: oil + 48 });
    s.gear = (stage, gear) => s.feed(I.VINFO, 'statusGearboxDrive', { statusActualGearDrive: gear === undefined ? 'N_OR_P' : 'G' + gear, statusActualStageDrive: stage });
    s.drive = (n) => s.feed(I.FES, 'statusFESVehicleDynamicSwitchHMI', { actualValueModeDrivingExperience: n });
    s.program = (v) => s.feed(I.MDRIVE, 'dataDisplayGearbox', { displayProgramGearbox: v, displayGear: 4 });     // 0.10.1: the programme the cluster shows
    s.dayNight = (v) => s.feed(I.V, 'statusDayNightChangeOver', v);
    s.condition = (v) => s.feed(I.VCOND, 'VehicleCondition', { statusConditionVehicle: v });
    s.conditionNoCrc = (v) => s.feed(I.VCOND, 'vehicleConditionNoCrc', { statusConditionVehicle: v });     // 0.18.1: the copy without a CRC
    // the info block (0.3.0), raw as the car sends them
    s.units = (p, t) => s.feed(I.V, 'statusNewCurrentUnitsStatusExt', t === undefined ? { unitOfMeasurementAirPressure: p } : { unitOfMeasurementAirPressure: p, unitOfMeasurementTemperature: t });
    s.tyres = (fl, fr, rl, rr) => s.feed(I.TPMS, 'statusTyrePressure', { actualValuePressureTyreFLH: Math.round(fl * 10), actualValuePressureTyreFRH: Math.round(fr * 10),
        actualValuePressureTyreRLH: Math.round(rl * 10), actualValuePressureTyreRRH: Math.round(rr * 10) });
    s.tyreTemps = (fl, fr, rl, rr) => s.feed(I.TPMS, 'statusTyreTemperature', { actualValueTemperatureTyreFLH: fl + 40, actualValueTemperatureTyreFRH: fr + 40,
        actualValueTemperatureTyreRLH: rl + 40, actualValueTemperatureTyreRRH: rr + 40 });          // Dec 5 2026: raw = degC + 40
    s.range = (km, litres) => s.feed(I.KOMBI, 'statusRangeTankStatus', { range: km, fluidLevelFuelTank: litres, mileageKilometre: 41234 });
    s.average = (cons, speed) => s.feed(I.KOMBI, 'statusBordcomputerAverage', { consumptionAverage1BC1: Math.round(cons * 10), speedAverage1BC1: Math.round(speed * 10),
        statusUnitOfMeasurementConsumptionBC: 1, statusUnitOfMeasurementSpeedBC: 1 });
    s.injected = (steps) => s.feed(I.CDS2, 'statusInjectionVolume', { injectionVolumeFuelEngine: Math.floor(steps), oilTemperature: 138 });      // 0.22.0: the counter of injected fuel
    s.messages = (a, b, c) => s.feed(I.KOMBI, 'statusMenuCCMessage', { numberCheckControlMessage1: a || 0, numberCheckControlMessage2: b || 65534, numberCheckControlMessage3: c || 65534 });       // 0.23.1
    // 0.24.0, BMW's own messages as the car sends them (the members' names as its interfaces spell them): the list [[id, words, colour]], one new, the number shown now, the doors
    s.ccList = (l) => s.feed(I.KOMBI2, 'ccList', l.map((e) => ({ cCListElement: { cCIdentifer: e[0], cCShortName: e[1], cCListSymbolID: 2, cCColor: e[2], cCIndentation: 0, ricResourceID: 0 } })));
    s.ccNew = (id, name, colour) => s.feed(I.KOMBI2, 'newCCMessage', { cCMessageStruct: { cCIdentifier: id, cCName: name, additionalDescription: '', cCColor: colour } });
    s.ccShown = (n) => s.feed(I.V2, 'statusDisplayedCCMessage', { statusNumberCheckControlMessageDisplay: n });
    s.doors = (o) => s.feed(I.DOORS, 'CentralLockingSystemAndPanelStatus2', Object.assign({ statusDoorSwitchDRD: 0, statusDoorSwitchPSD: 0, statusDoorSwitchDRDR: 0, statusDoorSwitchPSDR: 0,
        statusContactBootLid: 0, statusContactBonnet: 0 }, o || {}));
    s.travel = (h, m, km) => s.feed(I.KOMBI, 'statusBordcomputerTravelData', { rideDurationHours: h, rideDurationMinutes: m, wayPassed: km });
    // 0.9.0, the assistants: the older display data (ldmSymColor, cruiseCtrlSpeedHUD, the speed limit assist) and DisplayDataServer2's set speed
    s.cruise = (colour, speed, limit, extra) => s.feed(I.DDS, 'functionalLibraryData', Object.assign({ ldmSymColor: colour, cruiseCtrlSpeedHUD: speed, statusLimiter: 0,
        xSpeedLimitAssist: { vSLISpeedValue: limit === undefined ? 0 : limit, countryCode: 'ECE' } }, extra || {}));
    s.cruise2 = (colour, speed) => s.feed(I.DDS2, 'functionalLibraryData', { ldmSetSpeed: { ldmSetSpeedColour: colour, ldmSetSpeedValue: speed } });
    s.torque = (nm) => s.feed(I.FES, 'statusActualValueTorque2', { actualValueTorqueCrankshaft: Math.round((nm + 1023.5) * 2) });     // 0.8.0
    s.gearboxOil = (c) => s.feed(I.BDS, 'basicDataSet', { valueTemperatureTransmissionOil: c + 48 });
    s.stalk = (n, field) => s.feed(I.LIGHT, field || 'IndicatorSteeringColumn', { operationColumnStalks: n });     // 0.9.4: 64 while BC is held
    // 0.9.10, a route: CarPlay's flag, BMW's guidance state; query() is the kit's one question (GuidanceEventList.queryContent): s.answer(iface,
    // inst, method, params) gives the reply (a value, a promise, or a throw for a failure); every question is kept in s.queries
    s.carplayGuiding = (v) => s.feed(I.CARPLAY, 'projectedGuidanceActive', v);
    s.bmwGuiding = (v) => s.feed(I.GUIDANCE, 'guidanceState', v);
    s.guidingProvider = (v) => s.feed(I.GUIDANCE, 'guidingProvider', v);       // 0.9.14: whose route the guidance guides
    s.queries = [];
    s.answer = null;
    s.query = (iface, inst, method, params, timeoutMs) => {
        s.queries.push({ iface: iface, inst: inst, method: method, params: params, timeoutMs: timeoutMs });
        return Promise.resolve().then(() => { if (!s.answer) throw new Error('no reply'); return s.answer(iface, inst, method, params); });
    };
    s.media = (title, artist) => s.feed(I.MEDIA, 'playerMetadata', { sink: 0, firstLineText: artist, firstLineType: 1, secondLineText: title, secondLineType: 3 });
    return s;
}

// 0.25.1: on the car the layers come in turn (nsk_engine.js _stageNext); a test or a measure of the scene itself has them all at once: no pace
const ALL_AT_ONCE = { fx: 0, held: 0, text: 0, texts: 99, whole: 0, after: 0, rest: 0 };

module.exports = { ALL_AT_ONCE, ROOT, APP, sleep, waitFor, sockPath, makeLog, makeSettings, makeSignals };
