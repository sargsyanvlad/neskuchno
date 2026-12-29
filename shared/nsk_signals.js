'use strict';
/**
 * nsk_signals.js - Neskuchno reads the car through ONE narrow, read-only door.
 *
 *   - A fixed whitelist (WHITELIST below) of SOME/IP fields. Every field is only SUBSCRIBED to (plus the one initial read
 *     the kit's watch() does when the provider appears; `pollMs` repeats that same read for a few slow, state-like
 *     fields). Nothing is ever written, no method is called here, no diagnostic or CAN traffic of ours exists.
 *   - It uses `ctx.signals.watch` ONLY. The kit's signals.js that ships with this app is itself cut down to watch(), hasNative() and
 *     (0.9.10, the owner's OK) query() for ONE question, the route's turns (GuidanceEventList.queryContent, asked by shared/nsk_route.js),
 *     so there is no setter or other method call to reach even by mistake. test/safety.test.js scans the shipped sources for anything else.
 *   - Per signal: { value, valid, age }. A value that is out of range is not valid. A cyclic signal (rpm, speed) older than
 *     its limit is not valid, EXCEPT that a standstill value of 0 stands while its provider is up (the car notifies on
 *     change, so a parked car says nothing): the moment it moves, a notification arrives; and if the provider goes away the
 *     value is invalid at once. A slow signal (temperatures) has a long limit. State-like signals (gear, drive mode, day /
 *     night) have no age limit but need their provider to be up.
 *   - The model never sees a last-known value as live: read() hands it null for everything that is not valid.
 *   - A cycle-time logger records, per signal, how often the car actually sends it (log lines at 20 s and every 10 minutes; every 2 until 0.19.1: half the log), so the
 *     limits can be set from facts after the first parked test (docs/PARKED_TEST_PLAN.md).
 *
 * Scalings are BMW's (the kit's car.js and cauliflowermossgrape's README section 7, MIT); written again here, not copied.
 * Plain Node 8: no optional chaining, no ??, no object spread.
 */

const Fuel = require('./nsk_fuel');

const isNum = (v) => typeof v === 'number' && isFinite(v);

const VEHICLE = 'de.bmw.infotainment.vehicle.Vehicle';
const VEHICLE2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const CDS = 'de.bmw.infotainment.vehicle.CDS';
// 0.22.0, the current consumption (the owner, Dec 28 2026: a widget for it in M): the car's counter of injected fuel (shared/nsk_fuel.js). Read
// only, like everything here; not read on this car yet: its first raw value and a check against the trip computer are logged.
const CDS2 = 'de.bmw.infotainment.vehicle.CDS2';
const FES = 'de.bmw.infotainment.drivingexcitement.FES';
const VINFO = 'de.bmw.infrastructure.VehicleInformation';
const VCOND = 'de.bmw.infrastructure.VehicleCondition';
// 0.3.0, the info block (tyres, trip computer, now playing). Names and scalings as other apps for this unit read them on cars
// (cauliflowermossgrape/idrive7-apps live_data, car_vitals and redline; bimmer-lab/apps cluster_themes), written again here.
const TPMS = 'de.bmw.infotainment.vehicle.TPMS';
const KOMBI = 'de.bmw.infotainment.KombiIF';
const KOMBI2 = 'de.bmw.infotainment.KombiInterface_2';           // 0.24.0: BMW's own messages with their words
const DOORS = 'de.bmw.body.DoorsWindowsRoofMirrors';               // 0.24.0: the switches of the doors, the tailgate, the bonnet
const MEDIA = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState';
// 0.8.0, the warm-up line: the gearbox oil temperature from the car's analytics data set (cauliflowermossgrape/idrive7-apps warmup, MIT: some cars
// send it there, some hold it at one number). Read only, like everything here; the gearbox unit itself is never asked.
const BDS = 'de.bmw.infrastructure.analytics.BasicDataSet';
// 0.9.0, the driving assistants (the owner, Dec 5 2026: the cruise control and the lane keeping were not shown; the panel is drawn over BMW's
// speedometer, where the set speed's marker is, and over the middle, where its assisted driving view is): the cruise control's set speed and
// state, and the speed limit sign, from the display data the cluster and the head-up display are fed with. The older DisplayDataServer is in a
// G05 plug-in hybrid's own catalog (get + notify); other apps for this unit read its cruise members on an F98 X4 M and a G01, DisplayDataServer2
// on cars that fill it (their notes, read for facts only). Its speed limit assist is in the catalog only. None of it has been read on this car:
// the raw values are logged.
const DDS = 'de.bmw.infotainment.displaydataserver.DisplayDataServer';
const DDS2 = 'de.bmw.infotainment.displaydata.DisplayDataServer2';
// 0.9.4, the BC button at the end of the left stalk (shared/nsk_bc.js): the stalk's switches, a bit field (64 while BC is held). Notify only
// (subscribed, never read or polled); other apps for this unit read it on an X3 G01 LCI and an iDrive 7 5 Series (their notes, facts only).
const LIGHT = 'de.bmw.body.Light';
// 0.9.10, whether a route runs (shared/nsk_route.js asks for its turns only then): CarPlay's guiding flag (BMW's own guidance state stays
// INACTIVE during a CarPlay route) and BMW's own guidance state. Other apps for this unit read both so (their notes, facts only); neither has
// been read on this car: their raw values are logged as they change.
// 0.9.14: also the guidance's provider (guidingProvider: CAR_PLAY while CarPlay's route is the one guided), the sign of a CarPlay route the
// other apps for this unit fall back on (proven on a G21, Nov 2026: CarPlay's own flag did not come there); it counts until CarPlay's flag
// has said yes once (that car sends it). And both are re-read every 2 s: a firmware without the flag's notifier sends no change.
const GUIDANCE = 'de.bmw.infotainment.navigation.guiding.Guidance';
// 0.10.1, the gearbox programme (the owner, Dec 9 2026: in S or M the cluster still said D): the programme BMW's cluster shows by the gear,
// MDrive.dataDisplayGearbox.displayProgramGearbox (S_MINUS_PROGRAMM 1 = S, M_MINUS_PROGRAMM 2 = M, DUNKELSCHALTUNG 0 = none shown, D). Other
// apps for this unit read it so on their owners' cars, which, like this one, send no programme with the gearbox status (their notes, MIT, facts
// only). Subscribed only. Not read on this car yet: its raw values are logged.
const MDRIVE = 'de.bmw.infotainment.misc.MDrive';
const CARPLAY = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';

/** The only fields this app reads. app.json "signals" must say the same (test/safety.test.js compares them). */
const WHITELIST = {
    [CDS]: { statusEngineSpeed2: 'rs', statusEngineTemperature: 'rs' },
    [CDS2]: { statusInjectionVolume: 'rs' },       // 0.22.0: the counter of injected fuel (the current consumption)
    [VEHICLE2]: { statusCarSpeed2: 'rs', statusDisplayedCCMessage: 'rs' },      // 0.24.0: the number of BMW's own message on the cluster now
    [VINFO]: { statusGearboxDrive: 's', DataPowerTrain2: 's' },
    [FES]: { statusFESVehicleDynamicSwitchHMI: 'rs', statusSwitchDriveDynamicSport2: 'rs',     // 0.7.0: the sport display's boost (POKER's boost card; SPORT's right bar until Dec 7 2026, WHITE RING's boost dial until 0.19.3)
        statusActualValueTorque2: 'rs' },                                                          // 0.8.0: the engine's torque (the turbo cool-down's load)
    [VEHICLE]: { statusDayNightChangeOver: 'rs', statusNewCurrentUnitsStatusExt: 'rs' },
    [VCOND]: { VehicleCondition: 's', vehicleConditionNoCrc: 's' },     // 0.18.1: the copy without a CRC (some cars send only it)
    [TPMS]: { statusTyrePressure: 'rs', statusTyreTemperature: 'rs' },     // Dec 5 2026: the tyres' temperatures (M's left wing)
    [KOMBI]: { statusRangeTankStatus: 'rs', statusBordcomputerAverage: 'rs', statusBordcomputerTravelData: 'rs',
        statusMenuCCMessage: 'rs' },               // 0.23.1: the numbers of BMW's own messages listed (shared/nsk_messages.js)
    [KOMBI2]: { ccList: 'rs', newCCMessage: 'rs' },     // 0.24.0: their words and colours (drawn on the look; watched only while Neskuchno shows: LATE)
    [DOORS]: { CentralLockingSystemAndPanelStatus: 's', CentralLockingSystemAndPanelStatus2: 's' },     // 0.24.0: the switches of the doors, the tailgate, the bonnet
    [MEDIA]: { playerMetadata: 'rs' },
    [BDS]: { basicDataSet: 's' },                  // 0.8.0: the gearbox oil temperature (warm-up)
    [DDS]: { functionalLibraryData: 'rs' },        // 0.9.0: the cruise control and the speed limit sign
    [DDS2]: { functionalLibraryData: 'rs' },
    [LIGHT]: { IndicatorSteeringColumn: 's', IndicatorSteeringColumnComplete: 's' },     // 0.9.4: the BC button (its presses turn the widgets' pages)
    [GUIDANCE]: { guidanceState: 'rs', guidingProvider: 'rs' },     // 0.9.10: BMW's own navigation guides; 0.9.14: whose route it guides (CAR_PLAY ...)
    [CARPLAY]: { projectedGuidanceActive: 'rs' },    // 0.9.10: CarPlay guides
    [MDRIVE]: { dataDisplayGearbox: 's' },            // 0.10.1: the gearbox programme the cluster shows (S / M)
};
/** The instance an interface is watched on: '1' unless named here (the head unit names HmiMediaState's instances; asking for "1"
 *  makes BMW's installer refuse the whole app, bimmer-lab/apps issue #29). app.json "_instances" says the same. */
// 0.24.0: watched only while Neskuchno shows: another project's app for this unit saw another app disturbed while it watched KombiInterface_2 in the background
const LATE = { [KOMBI2]: true };
const INSTANCES = { [MEDIA]: 'HMI_CID', [GUIDANCE]: 'Main_Instance', [CARPLAY]: 'CarPlayManagerInst1' };       // 0.9.10: the guidance's, CarPlay's
// fields re-read now and then (the same read as the initial one, a getter, never a write). The car sends a value only when it
// changes, so a steady speed or temperature would otherwise go quiet; 0.3.0 polls the speed every 2 s and the engine values every
// 5 s, as the other apps for this unit do (their notes: a parked or cruising car sends no speed samples). 0.19.1: the speed and the rpm
// every second: a value nothing but the read refreshes came back at 2 s and a little, just past its own age limit (LIMITS), and blinked to a
// dash at a steady speed; at a second one lost read is no dash either.
const POLL_MS = { [VINFO]: 2000, [FES]: 2000, [VEHICLE]: 5000, [VEHICLE2]: 1000, [CDS]: 1000, [CDS2]: 1000, [TPMS]: 10000, [KOMBI]: 10000, [DDS]: 5000, [DDS2]: 5000,
    [GUIDANCE]: 2000, [CARPLAY]: 2000 };       // 0.9.14: the route flags (a firmware may not send their changes)

// age limits in ms: cyclic signals are short, slow ones long, state-like ones have none (0)
const LIMITS = { rpm: 2000, speed: 2000, coolant: 60000, oil: 60000, stage: 0, gear: 0, driveMode: 0, dayNight: 0, boost: 6000, torque: 6000, gearbox: 120000,
    // the info block: the tyres come rarely while parked (10 min, as Redline holds them); the trip computer is polled every 10 s;
    // the units and now playing are state-like (no age limit, the provider must be up)
    tyreFL: 600000, tyreFR: 600000, tyreRL: 600000, tyreRR: 600000, range: 120000, fuel: 120000, flow: 3000, cons: 120000, avgSpeed: 120000,
    tripKm: 120000, tripMin: 120000, pUnit: 0, consUnit: 0, consGal: 0, speedUnit: 0, title: 0, artist: 0,
    tyreTFL: 600000, tyreTFR: 600000, tyreTRL: 600000, tyreTRR: 600000, tUnit: 0,          // Dec 5 2026: the tyres' temperatures, as their pressures
    // the assistants (0.9.0): state-like (sent on change), their provider must be up
    ccState: 0, ccSpeed: 0, ccKind: 0, cc2State: 0, cc2Speed: 0, limitSign: 0, laneW: 0, laneL: 0, laneR: 0,
    navCarPlay: 0, navBmw: 0, navProvider: 0,
    program: 0 };       // 0.10.1: the cluster's gearbox programme (state-like: sent on change, its provider must be up)       // 0.9.10: a route runs (state-like: sent on change, their provider must be up); 0.9.14: the provider
// 0.19.1: a value the car itself then reports as none (65535, 255, 'SIGNAL_UNGUELTIG', a gear no one knows) is gone this much later (a gear change may
// pass through one); a state-like value whose provider was away longer than GONE_MS is gone until it is sent again
const NONE_MS = 500, GONE_MS = 5000;
const HOLD_ZERO = { rpm: true, speed: true };
const ARRIVALS = { rpm: true, speed: true }, ARRIVALS_KEPT = 3000;        // 0.16.2: the samples' arrival times kept (a minute at 50 a second)       // a 0 stands (the car notifies on change) while the provider is up
const PROVIDER = { rpm: CDS, speed: VEHICLE2, coolant: CDS, oil: CDS, stage: VINFO, gear: VINFO, driveMode: FES, boost: FES, torque: FES, gearbox: BDS, dayNight: VEHICLE,
    tyreFL: TPMS, tyreFR: TPMS, tyreRL: TPMS, tyreRR: TPMS, pUnit: VEHICLE, range: KOMBI, fuel: KOMBI, cons: KOMBI, consUnit: KOMBI, consGal: KOMBI, flow: CDS2,
    avgSpeed: KOMBI, speedUnit: KOMBI, tripKm: KOMBI, tripMin: KOMBI, title: MEDIA, artist: MEDIA,
    tyreTFL: TPMS, tyreTFR: TPMS, tyreTRL: TPMS, tyreTRR: TPMS, tUnit: VEHICLE,
    ccState: DDS, ccSpeed: DDS, ccKind: DDS, limitSign: DDS, laneW: DDS, laneL: DDS, laneR: DDS, cc2State: DDS2, cc2Speed: DDS2,
    navCarPlay: CARPLAY, navBmw: GUIDANCE, navProvider: GUIDANCE, program: MDRIVE };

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
/** The programme BMW's cluster shows by the gear (MDrive.dataDisplayGearbox.displayProgramGearbox: DUNKELSCHALTUNG 0, S_MINUS_PROGRAMM 1,
 *  M_MINUS_PROGRAMM 2; names or wire numbers) -> 'D' (none shown), 'S', 'M' | null (anything else: unknown, the gearbox status decides). */
function displayProgramOf(x) {
    const n = typeof x === 'number' ? x : { DUNKELSCHALTUNG: 0, S_MINUS_PROGRAMM: 1, M_MINUS_PROGRAMM: 2 }[String(x)];
    return n === 0 ? 'D' : n === 1 ? 'S' : n === 2 ? 'M' : null;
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
/** The car's temperature unit (statusNewCurrentUnitsStatusExt.unitOfMeasurementTemperature: 1 degC, 2 degF; or the enum's name). */
function tempUnitOf(x) {
    if (x === 1 || x === 2) return x === 1 ? 'C' : 'F';
    const t = String(x === undefined || x === null ? '' : x).toUpperCase();
    return /^C$|CELS|_C$/.test(t) ? 'C' : /^F$|FAHR|_F$/.test(t) ? 'F' : null;
}
function consUnitOf(x) {
    const n = { 1: 'l/100km', 2: 'mpg', 3: 'mpg', 4: 'km/l' }[x];
    if (n) return n;
    const t = String(x === undefined || x === null ? '' : x).toUpperCase();
    return /100KM/.test(t) ? 'l/100km' : /MPG/.test(t) ? 'mpg' : /KM_S_L|KM\/L/.test(t) ? 'km/l' : null;
}
/** Which gallon an mpg is in: 'uk' / 'us' | null (0.22.0). */
function gallonOf(x) { const t = String(x === undefined || x === null ? '' : x).toUpperCase(); return x === 2 || /MPG_UK/.test(t) ? 'uk' : x === 3 || /MPG_US/.test(t) ? 'us' : null; }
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
/** A tyre temperature (TPMS.statusTyreTemperature.actualValueTemperatureTyre..H, Dec 5 2026), in degC: raw - 40 in the car's temperature unit
 *  (two other apps for this unit read it so; not confirmed on this car), 65532 and up mean none. Plausible from -40 to 150 degC. */
const tyreTempOf = (v, unit) => {
    if (!isNum(v) || v < 0 || v >= 65532) return null;
    const t = v - 40, c = unit === 'F' ? (t - 32) * 5 / 9 : t;
    return c >= -40 && c <= 150 ? c : null;
};
// ---- the assistants' decoding (0.9.0). Enums come as wire numbers or as their names.
const enumNum = (x, names) => (typeof x === 'number' ? x : typeof x === 'string' && names[x.toUpperCase()] !== undefined ? names[x.toUpperCase()] : null);
/** The older display data's cruise symbol colour (ldmSymColor: LDM_OFF 0, LDM_ACTIVE 1, LDM_UEBERTRETEN 2 (the driver's foot overrides it),
 *  LDM_STANDBY 3, LDM_CRITICAL 4, LDM_BRAKE_ONLY 5) -> 'on' (it controls the speed), 'standby' (also while the driver overrides it), 'off',
 *  'warn' | null. LDM_CRITICAL is a warning of BMW's own (take over): Neskuchno shows none of its own marks then ('warn'). */
function ldmStateOf(x) {
    const n = enumNum(x, { LDM_OFF: 0, LDM_ACTIVE: 1, LDM_UEBERTRETEN: 2, LDM_STANDBY: 3, LDM_CRITICAL: 4, LDM_BRAKE_ONLY: 5 });
    return n === 0 ? 'off' : n === 4 ? 'warn' : n === 1 || n === 5 ? 'on' : n === 2 || n === 3 ? 'standby' : null;
}
/** What the older display data's symbol is (ldmSym, catalog: LDM_SYM_NONE 0, LDM_SYM_DCC 1, _DCC_ASSIST 2, _ACC 3, _ACC_ASSIST 4, _ACC_AUTO 5, _HDC 6,
 *  LDM_SYM_SLD 7 .. _SLD_AUTO_FLASH_OFF 12 (the speed limiter), _EDP 13, _STA 16, LDM_SYM_ASSIST 35..37, LDM_ASSIST_PLUS 67..69): 'cc' the cruise control,
 *  'lim' the speed limiter (its set speed comes in the same member), 'assist' the driving assistant (a cruise control only with a set speed), null
 *  anything else. Not sent at all: 'cc' (the colour alone decides). On a G20 DCC, SLD and NONE were seen; nothing from this car. */
function ldmKindOf(x) {
    if (x === undefined || x === null) return 'cc';
    if (typeof x === 'string') { const n = x.toUpperCase(); return n.indexOf('SLD') >= 0 ? 'lim' : /DCC|ACC/.test(n) ? 'cc' : n.indexOf('ASSIST') >= 0 ? 'assist' : null; }
    return !isNum(x) ? null : x >= 1 && x <= 5 ? 'cc' : x >= 7 && x <= 12 ? 'lim' : (x >= 35 && x <= 37) || (x >= 67 && x <= 69) ? 'assist' : null;
}
/** DisplayDataServer2's set speed colour (ldmSetSpeedColour: OFF 0, ACTIVE_GREEN 1, INACTIVE_GREY 2) -> 'on', 'standby', 'off' | null. */
function setColourOf(x) {
    const n = enumNum(x, { OFF: 0, ACTIVE_GREEN: 1, INACTIVE_GREY: 2 });
    return n === 0 ? 'off' : n === 1 ? 'on' : n === 2 ? 'standby' : null;
}
/** A set speed in the cluster's own unit, as the cluster shows it: plausible above 0 and under 255 (0.19.1; a byte's 255 means none
 *  elsewhere in these messages, and no cruise control holds so much); -1 (none) otherwise. */
const setSpeedOf = (v) => (isNum(v) && v > 0 && v < 255 ? Math.round(v) : -1);
/** The speed limit sign (xSpeedLimitAssist.vSLISpeedValue, the car's own unit): a sign's number, 5 to 150 in steps of 5, while its symbol
 *  (vSLISymbol: LDM_VZA_VSLI_NO_SYMBOL 0, _NO_RESTRICTION 1, _SPEED_LIMIT 2, ...) is the speed limit or is not sent; -1 (none) otherwise.
 *  Not confirmed on any car. */
function limitOf(v, sym) {
    const isLimit = sym === undefined || sym === null || sym === 2 || (typeof sym === 'string' && /SPEED_LIMIT$/.test(sym.toUpperCase()));
    return isLimit && isNum(v) && v >= 5 && v <= 150 && v % 5 === 0 ? v : -1;
}
/** The lane keeping as the older display data shows it (trafficJamAssist, catalog only): the steering wheel (steeringWheel: LDM_STW_OFF 0,
 *  _GREY 1, _GREEN 2, _YELLOW 4, _RED 8) -> 'off', 'grey', 'green', 'warn' (yellow and red are BMW's own take-over warnings, as is
 *  staESA LDM_ESA_WARNING_ON 1) | null; a lane line (laneMarkingLeft / Right: LDM_LINE_OFF 0, _GREY_CONTINOUS 1, _GREY_INTERRUPTED 2,
 *  _GREEN_CONTINOUS 3, _GREEN_INTERRUPTED 4; spelled so in the catalog) -> 0..4, -1 unknown. */
function wheelOf(x, esa) {
    if (enumNum(esa, { LDM_ESA_WARNING_OFF: 0, LDM_ESA_WARNING_ON: 1 }) === 1) return 'warn';
    const n = enumNum(x, { LDM_STW_OFF: 0, LDM_STW_GREY: 1, LDM_STW_GREEN: 2, LDM_STW_YELLOW: 4, LDM_STW_RED: 8 });
    return n === 0 ? 'off' : n === 1 ? 'grey' : n === 2 ? 'green' : n === 4 || n === 8 ? 'warn' : null;
}
function lineOf(x) {
    const n = enumNum(x, { LDM_LINE_OFF: 0, LDM_LINE_GREY_CONTINOUS: 1, LDM_LINE_GREY_INTERRUPTED: 2, LDM_LINE_GREEN_CONTINOUS: 3, LDM_LINE_GREEN_INTERRUPTED: 4 });
    return n !== null && n >= 0 && n <= 4 ? n : -1;
}
/** The lane keeping as the model gets it: { wheel: 'grey' | 'green' | null, left, right: { green, dashed } | null } while something of it shows,
 *  null otherwise and while the car warns (BMW's own warning then shows; Neskuchno draws none of its own). */
function laneOf(w, l, r) {
    const line = (n) => (n >= 1 && n <= 4 ? { green: n >= 3, dashed: n === 2 || n === 4 } : null);
    if (w === 'warn') return null;
    const o = { wheel: w === 'grey' || w === 'green' ? w : null, left: line(l), right: line(r) };
    return o.wheel || o.left || o.right ? o : null;
}
const MEDIA_TYPES = { 1: 'ARTIST', 2: 'ALBUM', 3: 'TITLE' };
/** A media string as the text layer gets it: control characters out, spaces collapsed, at most 64 characters. */
const pos = (v) => (isNum(v) && v > 0 ? v : null);
/** The cruise control as the model gets it: { state: 'on' | 'standby', speed (null: none), lim (the speed limiter) } while it is on or in standby,
 *  null otherwise and while the older display data warns (a critical cruise control: DisplayDataServer2 is not asked then). The older display
 *  data first (its set speed was seen on a G20), DisplayDataServer2 where only it reports one. */
function cruiseOf(st, sp, kind, st2, sp2) {
    if (st === 'warn') return null;
    const one = kind === 'cc' || kind === 'lim' || (kind === 'assist' && pos(sp) !== null);
    if ((st === 'on' || st === 'standby') && one) return { state: st, speed: pos(sp), lim: kind === 'lim' };
    return st2 === 'on' || st2 === 'standby' ? { state: st2, speed: pos(sp2), lim: false } : null;
}
/** 0.9.10: CarPlay's guiding flag (a Bool; a struct with it on some bindings) -> 'yes' | 'no' | null. */
function yesNo(v) {
    const x = v && typeof v === 'object' ? v.projectedGuidanceActive : v;
    return x === true || x === 1 || x === 'true' || x === 'TRUE' ? 'yes' : x === false || x === 0 || x === 'false' || x === 'FALSE' ? 'no' : null;
}
/** 0.9.10: BMW's guidance state (GuidanceState: ACTIVE is 2 by the catalogue other apps read) -> 'yes' while it guides, 'no' otherwise, null unknown. */
function guidingOf(v) {
    const x = v && typeof v === 'object' ? v.guidanceState : v;
    if (typeof x === 'number') return x === 2 ? 'yes' : 'no';
    if (typeof x !== 'string') return null;
    const t = x.toUpperCase();
    return t === 'ACTIVE' || (/(^|_)ACTIVE$/.test(t) && !/INACTIVE$/.test(t)) ? 'yes' : 'no';
}
/** 0.9.14: the guidance's provider (ProjectedModeGuidingProvider: NONE, CAR_PLAY, ANDROID_AUTO, CAR_LIFE, OTHER, in the catalogue's order other
 *  apps for this unit read; a struct with it on some bindings) -> its name, or null unknown. */
const PROVIDERS = ['NONE', 'CAR_PLAY', 'ANDROID_AUTO', 'CAR_LIFE', 'OTHER'];
function providerOf(v) {
    const x = v && typeof v === 'object' ? v.guidingProvider : v;
    if (isNum(x)) return x >= 0 && x < PROVIDERS.length && x === Math.floor(x) ? PROVIDERS[x] : null;
    if (typeof x !== 'string') return null;
    const t = x.toUpperCase();
    return PROVIDERS.indexOf(t) >= 0 ? t : null;
}
/**
 * 0.9.14: whether a route runs, and by what: 'CarPlay' (its flag), 'BMW' (BMW's own guidance), 'provider CAR_PLAY' (the guidance names a phone
 * as the one guiding, counted only until CarPlay's flag has said yes once: a car that sends the flag ends its routes with it), or null.
 * carplay, bmw: 'yes' | 'no' | 'none' | null; provider: a PROVIDERS name or null; flagSeen: CarPlay's flag has said yes.
 */
function routeOf(carplay, bmw, provider, flagSeen) {
    if (carplay === 'yes') return 'CarPlay';
    if (bmw === 'yes') return 'BMW';
    if (flagSeen && provider === 'CAR_PLAY') return null;       // 0.19.1: the flag speaks for CarPlay alone
    return provider && provider !== 'NONE' && PROVIDERS.indexOf(provider) >= 0 ? 'provider ' + provider : null;
}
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
     * `onVehicleCondition(raw, noCrc)` is called with VehicleCondition's raw value, noCrc true for its copy vehicleConditionNoCrc (0.18.1; nsk VehicleState guard); `onStalk(field, raw)` with the left stalk's
     * (the BC button, 0.9.4).
     */
    constructor(ctx, opts) {
        const o = opts || {};
        this.ctx = ctx;
        this.log = ctx.log;
        this.now = o.now || Date.now;
        this.limits = Object.assign({}, LIMITS, o.limits || {});
        this.onVehicleCondition = o.onVehicleCondition || (() => {});
        this.onStalk = o.onStalk || (() => {});           // 0.9.4: (field, raw value) of the left stalk's switches (the BC button)
        this.onMessages = o.onMessages || (() => {});     // 0.24.0: (what, raw value, field) of BMW's own messages (shared/nsk_messages.js reads them)
        this.store = {};              // key -> { v, t, n, last, sum }
        this.arr = { rpm: { t: [], i: 0, n: 0 }, speed: { t: [], i: 0, n: 0 } };     // 0.16.2: the rpm's and the speed's arrival times (a ring)
        this.subs = {};               // iface -> watch result (res.available)
        this.lateN = this.lates = 0;  // 0.24.0: the watch of what is watched only while Neskuchno shows (LATE), how many so far
        this.program = 'D';
        this.gbFirst = null;          // the gearbox oil temperature counts only once it has moved from the first value (some cars hold one number)
        this.gbMoved = false;
        this.started = false;
        this.away = {};               // 0.19.1: iface -> since when its provider is away (0: it is up)
        this.t0 = this.now();
        this.seenRaw = {};            // things logged once
        this.fuel = new Fuel.FuelCounter();      // 0.22.0: the counter of injected fuel
        this.cpFlagSeen = false;      // 0.9.14: CarPlay's guiding flag has said yes (then the provider alone no longer means a route)
        this.assistLog = { n: 0, last: {}, t: 0, keys: {} };     // 0.9.0: the assistants' raw values, logged as they change (a few dozen lines at most)
        this.laneSeen = [];           // 0.10.1: the lane keeping's raw values logged, each once (16 at most)
        this.laneRead = [];           // 0.19.1: and each new set of the members read (16 more), should the others change all the time
        this.timers = [];
    }

    /** src: which message it came in, where two carry the same reading (the gear). */
    _put(key, v, src) {
        if (!isNum(v) && typeof v !== 'string') return this._none(key, src);
        const t = this.now();
        let s = this.store[key];
        if (!s) { s = this.store[key] = { v: v, t: t, n: 0, last: t, sum: 0, max: 0, none: null, src: src }; this._once('first ' + key, 'signal ' + key + ': first value ' + v); }
        if (s.n > 0) { const dt = t - s.last; s.sum += dt; if (dt > s.max) s.max = dt; }
        s.v = v; s.t = t; s.last = t; s.n++; s.none = null; s.src = src;
        if (ARRIVALS[key]) { const a = this.arr[key]; a.t[a.i] = t; a.i = (a.i + 1) % ARRIVALS_KEPT; a.n = Math.min(ARRIVALS_KEPT, a.n + 1); }
    }

    /** 0.19.1: the car says it has no value for a key now (NONE_MS); only the message that gave the last value can say so. */
    _none(key, src) { const s = this.store[key]; if (s && s.none === null && s.src === src) s.none = this.now() + NONE_MS; }

    /** 0.19.1: once a second: a provider back after more than GONE_MS away: its state-like values (no age limit) are none until sent again. */
    _watchProviders() {
        const t = this.now();
        Object.keys(this.subs).forEach((iface) => {
            const res = this.subs[iface];
            if (!res) return;
            if (res.available === false) { if (!this.away[iface]) this.away[iface] = t; return; }
            const since = this.away[iface];
            if (!since) return;
            this.away[iface] = 0;
            if (t - since > GONE_MS) Object.keys(this.store).forEach((k) => { const s = this.store[k]; if (PROVIDER[k] === iface && this.limits[k] === 0 && s.t < since) s.none = t; });
        });
    }

    /** 0.16.2: how the car sent a key (rpm, speed) over the last `ms`: { n samples, usual (the median gap under 400 ms; a car at a steady
     *  value sends nothing, and the polls come every few seconds), max (the longest gap) } in ms; the last ARRIVALS_KEPT samples at most. */
    arrivals(key, ms) {
        const a = this.arr[key], now = this.now(), ts = [];
        if (!a) return { n: 0, usual: null, max: null };
        for (let k = 0; k < a.n; k++) { const t = a.t[(a.i - 1 - k + 2 * ARRIVALS_KEPT) % ARRIVALS_KEPT]; if (now - t > ms) break; ts.push(t); }
        const gaps = [];
        for (let k = 1; k < ts.length; k++) gaps.push(ts[k - 1] - ts[k]);
        const short = gaps.filter((g) => g < 400).sort((x, y) => x - y);
        return { n: ts.length, usual: short.length ? short[Math.floor(short.length / 2)] : null, max: gaps.length ? Math.max.apply(null, gaps) : null };
    }

    /** The assistants' raw values in the log (0.9.0: never read on this car; their members and scalings come from these lines): the struct's
     *  member names once, then the members the decoders read (all of them, however long the struct) with what they decoded to: the first
     *  line, and each change after it at most every 5 s, 60 lines in all. 0.19.1: a change of what is read (the decoded values, the plain
     *  members), not of any other member of the structs, which could use the lines up within minutes. */
    _logAssist(name, v, used, got) {
        const L = this.assistLog, t = this.now();
        if (!L.keys[name] && v && typeof v === 'object') { L.keys[name] = true; this.log.info('assist ' + name + ' members: ' + Object.keys(v).join(' ').slice(0, 400)); }
        const raw = {};
        used.forEach((k) => { raw[k] = v && typeof v === 'object' ? v[k] : v; });
        const sees = JSON.stringify([got, used.map((k) => (raw[k] && typeof raw[k] === 'object' ? 0 : raw[k]))]);
        if (L.last[name] === sees || L.n >= 60 || (L.last[name] !== undefined && t - L.t < 5000)) return;
        L.last[name] = sees; L.t = t; L.n++;
        this.log.info('assist ' + name + ': ' + JSON.stringify(raw) + ' -> ' + JSON.stringify(got));
    }

    /** 0.22.0: the fuel counter's step is not confirmed on this car: its litres against the trip computer's, in the log (after 10 km, 20, 40 ...). */
    _checkFuel() {
        const g = (k) => { const x = this.sig(k); return x.valid ? x.value : null; };
        if (g('consUnit') !== 'l/100km') return;
        const c = this.fuel.check(g('tripKm'), g('cons'));
        if (c) this.log.info('fuel counter: over ' + c.km + ' km ' + c.own.toFixed(2) + ' l by the counter (a step a microlitre), ' + c.car.toFixed(2) + ' l by the trip computer (+-' + c.err.toFixed(2) + ')');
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
                this._put('coolant', c !== null && c > -41 && c < 216 ? c : null);
                this._put('oil', oi !== null && oi > -41 && oi < 216 ? oi : null);
            },
        };
        // 0.22.0: the counter of injected fuel -> l/h (null: not known yet, not a value)
        handlers[CDS2] = { statusInjectionVolume: (v) => {
            const c = v && typeof v === 'object' ? v.injectionVolumeFuelEngine : null, f = this.fuel.feed(c, this.now());
            this._once('fuel counter', 'fuel counter: raw ' + String(JSON.stringify(v)).slice(0, 160));
            if (f !== null) this._put('flow', f);
        } };
        handlers[VEHICLE2] = { statusCarSpeed2: (v) => this._put('speed', raw(v && v.speedVehicleCentreOfGravity, 0.015625, 0, 65535)) };
        handlers[VINFO] = {
            statusGearboxDrive: (v) => {
                const g = gearOf(v && v.statusActualGearDrive), s = STAGES[v && v.statusActualStageDrive];
                this._put('stage', s, 'gearbox');        // (undefined: none)
                this._put('gear', g, 'gearbox');
                this.program = programOf(v);
                this._once('gearbox fields', 'gearbox status fields: ' + Object.keys(v || {}).join(','));
            },
            DataPowerTrain2: (v) => {
                const rawSel = v && v.statusGearSelectionDrive, sel = selectionOf(rawSel);
                this._once('sel ' + rawSel, 'gear selection: ' + JSON.stringify(rawSel));
                if (!sel) { this._none('stage', 'selection'); this._none('gear', 'selection'); return; }
                if (sel.stage) this._put('stage', sel.stage, 'selection');
                this._put('gear', sel.gear, 'selection');
            },
        };
        // 0.10.1: the programme the cluster shows by the gear (each new raw value logged, a dozen at most)
        handlers[MDRIVE] = { dataDisplayGearbox: (v) => {
            const rawP = v && v.displayProgramGearbox, p = displayProgramOf(rawP);
            this._once('prog ' + rawP, 'gearbox programme shown: raw ' + JSON.stringify(rawP) + ' -> ' + (p || 'unknown'));
            this._once('prog fields', 'gearbox display fields: ' + Object.keys(v || {}).join(','));
            this._put('program', p || '');        // unknown: '' (the gearbox status's own fields decide), never the last one
        } };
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
                this._put('boost', b);
            },
            statusActualValueTorque2: (v) => {
                const r = v && v.actualValueTorqueCrankshaft;
                this._once('torque', 'engine torque: raw ' + JSON.stringify(r));
                const t = torqueOf(r);
                this._put('torque', t);
            },
        };
        handlers[VEHICLE] = { statusDayNightChangeOver: (v) => {
            const x = v && typeof v === 'object' ? v.dayNightChangeOver : v;
            const c = typeof x === 'string' ? DAY_NIGHT[x] : x;
            this._once('dn ' + x, 'day / night value: ' + JSON.stringify(x));
            if (c === 1 || c === 2) this._put('dayNight', c);
        } };
        handlers[VCOND] = { VehicleCondition: (v) => this.onVehicleCondition(v), vehicleConditionNoCrc: (v) => this.onVehicleCondition(v, true) };
        // the info block (0.3.0). The units are read with the day / night on the same interface.
        handlers[VEHICLE].statusNewCurrentUnitsStatusExt = (v) => {
            const u = pressureUnitOf(v && v.unitOfMeasurementAirPressure);
            this._once('units ' + JSON.stringify(v && v.unitOfMeasurementAirPressure), 'pressure unit: ' + JSON.stringify(v && v.unitOfMeasurementAirPressure));
            if (u) this._put('pUnit', u);
            const tu = tempUnitOf(v && v.unitOfMeasurementTemperature);          // Dec 5 2026: the tyres' temperatures are sent in it
            this._once('tunits ' + JSON.stringify(v && v.unitOfMeasurementTemperature), 'temperature unit: ' + JSON.stringify(v && v.unitOfMeasurementTemperature));
            if (tu) this._put('tUnit', tu);
        };
        // the tyres: a corner the car reports as none shows a dash at once (Dec 5 2026; before, its last pressure stood until the age limit)
        handlers[TPMS] = { statusTyrePressure: (v) => {
            ['FL', 'FR', 'RL', 'RR'].forEach((c) => { const p = tyreOf(v && v['actualValuePressureTyre' + c + 'H']); this._put('tyre' + c, p === null ? 'none' : p); });
        }, statusTyreTemperature: (v) => {
            this._once('tyre temp', 'tyre temperature: raw ' + JSON.stringify(v));
            const u = this.sig('tUnit').value;
            ['FL', 'FR', 'RL', 'RR'].forEach((c) => { const t = tyreTempOf(v && v['actualValueTemperatureTyre' + c + 'H'], u); this._put('tyreT' + c, t === null ? 'none' : t); });
        } };
        handlers[KOMBI] = {
            statusRangeTankStatus: (v) => {
                const r = raw(v && v.range, 1, 0, 4095), f = raw(v && v.fluidLevelFuelTank, 1, 0, 255);
                this._put('range', r !== null && r >= 0 && r < 4095 ? r : null);
                this._put('fuel', f !== null && f >= 0 && f < 255 ? f : null);
            },
            statusBordcomputerAverage: (v) => {
                const c = raw(v && v.consumptionAverage1BC1, 0.1, 0, 65535), sp = raw(v && v.speedAverage1BC1, 0.1, 0, 65535);
                this._put('cons', c !== null && c >= 0 && c < 1000 ? c : null);
                this._put('avgSpeed', sp !== null && sp >= 0 && sp < 500 ? sp : null);
                const cu = consUnitOf(v && v.statusUnitOfMeasurementConsumptionBC), su = speedUnitOf(v && v.statusUnitOfMeasurementSpeedBC);
                if (cu) this._put('consUnit', cu);
                const gal = gallonOf(v && v.statusUnitOfMeasurementConsumptionBC);
                if (gal) this._put('consGal', gal);
                if (su) this._put('speedUnit', su);
            },
            statusBordcomputerTravelData: (v) => {
                const h = v && v.rideDurationHours, m = v && v.rideDurationMinutes, w = raw(v && v.wayPassed, 1, 0, 65535);
                this._put('tripMin', isNum(h) && isNum(m) && h >= 0 && h < 65535 && m >= 0 && m < 60 ? h * 60 + m : null);
                this._put('tripKm', w !== null && w >= 0 ? w : null);
                this._checkFuel();
            },
        };
        handlers[KOMBI].statusMenuCCMessage = (v) => this.onMessages('menu', v);
        handlers[VEHICLE2].statusDisplayedCCMessage = (v) => this.onMessages('shown', v);
        handlers[KOMBI2] = { ccList: (v) => { if (this.lateN) this.onMessages('list', v); }, newCCMessage: (v) => { if (this.lateN) this.onMessages('fresh', v); } };
        handlers[DOORS] = {
            CentralLockingSystemAndPanelStatus: (v) => this.onMessages('doors', v, '1'),
            CentralLockingSystemAndPanelStatus2: (v) => this.onMessages('doors', v, '2'),
        };
        handlers[BDS] = { basicDataSet: (v) => {
            const r = v && v.valueTemperatureTransmissionOil;
            this._once('gearbox oil', 'gearbox oil (BasicDataSet): raw ' + JSON.stringify(r) + ', fields ' + Object.keys(v || {}).length);
            const g = gearboxOf(r);
            if (g === null) return this._none('gearbox');
            if (this.gbFirst === null) this.gbFirst = g;
            if (Math.abs(g - this.gbFirst) >= 1 && !this.gbMoved) { this.gbMoved = true; this.log.info('gearbox oil: it moves (' + this.gbFirst + ' -> ' + g + ' C): used from now'); }
            if (this.gbMoved) this._put('gearbox', g);
        } };
        // the assistants (0.9.0): the set speed and its state; the speed limit sign. Nothing valid: -1, never a last value
        handlers[DDS] = { functionalLibraryData: (v) => {
            const sla = v && v.xSpeedLimitAssist, tja = v && v.trafficJamAssist;
            const tj = tja && typeof tja === 'object' ? tja : {};        // not in this message: nothing of it shows (never the last one)
            const d = { ccState: ldmStateOf(v && v.ldmSymColor) || 'none', ccKind: ldmKindOf(v && v.ldmSym) || 'none', ccSpeed: setSpeedOf(v && v.cruiseCtrlSpeedHUD),
                limitSign: limitOf(sla && sla.vSLISpeedValue, sla && sla.vSLISymbol),
                laneW: wheelOf(tj.steeringWheel, tj.staESA) || 'off', laneL: lineOf(tj.laneMarkingLeft), laneR: lineOf(tj.laneMarkingRight) };
            this._logAssist('DisplayDataServer', v, ['ldmSym', 'ldmSymColor', 'cruiseCtrlSpeedHUD', 'xSpeedLimitAssist', 'trafficJamAssist'], d);
            // 0.10.1 (the owner, Dec 9 2026: with the lane assistant on nothing of it showed): each new value of the lane keeping logged once,
            // apart from the 5 s and 60 lines the other display data lines keep to, in the Log view's display data key lines
            const lk = JSON.stringify(tja === undefined ? null : tja);
            const rk = JSON.stringify([tja === undefined, tj.steeringWheel, tj.staESA, tj.laneMarkingLeft, tj.laneMarkingRight]);
            const isNew = (list, k) => list.indexOf(k) < 0 && list.length < 16 && !!list.push(k);
            const seen = isNew(this.laneSeen, lk), read = isNew(this.laneRead, rk);
            if (seen || read) {
                this.log.info('assist DisplayDataServer: lane keeping ' + lk + ' -> ' + JSON.stringify({ wheel: d.laneW, left: d.laneL, right: d.laneR }));
            }
            Object.keys(d).forEach((k) => this._put(k, d[k]));       // every member each time, unknown ones as none: never a last value
        } };
        handlers[DDS2] = { functionalLibraryData: (v) => {
            const ss = v && v.ldmSetSpeed;
            const d = { cc2State: setColourOf(ss && ss.ldmSetSpeedColour) || 'none', cc2Speed: setSpeedOf(ss && ss.ldmSetSpeedValue) };
            this._logAssist('DisplayDataServer2', v, ['ldmSetSpeed'], d);
            Object.keys(d).forEach((k) => this._put(k, d[k]));
        } };
        // the BC button (0.9.4): every value goes to the press counter (shared/nsk_bc.js), nothing of it is a reading
        handlers[LIGHT] = {
            IndicatorSteeringColumn: (v) => this.onStalk('IndicatorSteeringColumn', v),
            IndicatorSteeringColumnComplete: (v) => this.onStalk('IndicatorSteeringColumnComplete', v),
        };
        // 0.9.10: whether a route runs (nsk_route.js asks for its turns only then); the raw values in the log as they change (20 lines at most)
        const navLog = (name, v, got) => { const k = 'nav ' + name + ' ' + JSON.stringify(v); if (Object.keys(this.seenRaw).filter((x) => /^nav /.test(x)).length < 20) this._once(k, 'route flag ' + name + ': raw ' + String(JSON.stringify(v)).slice(0, 120) + ' -> ' + got); };
        handlers[CARPLAY] = { projectedGuidanceActive: (v) => {
            const x = yesNo(v);
            navLog('CarPlay guiding', v, x);
            if (x === 'yes' && !this.cpFlagSeen) { this.cpFlagSeen = true; this.log.info('route flag CarPlay guiding said yes: from now on it alone says a CarPlay route runs'); }
            this._put('navCarPlay', x || 'none');
        } };
        handlers[GUIDANCE] = {
            guidanceState: (v) => { const x = guidingOf(v); navLog('BMW guidance', v, x); this._put('navBmw', x || 'none'); },
            guidingProvider: (v) => { const x = providerOf(v); navLog('guiding provider', v, x); this._put('navProvider', x || 'none'); },     // 0.9.14
        };
        handlers[MEDIA] = { playerMetadata: (v) => {
            const md = mediaOf(v);
            this._once('media', 'now playing (first value): ' + String(JSON.stringify(v)).slice(0, 240));
            if (md) { this._put('title', md.title); this._put('artist', md.artist); }
        } };

        const watch = (iface, n) => {
            // the whitelist is the gate: a field that is not in it is never subscribed
            Object.keys(handlers[iface]).forEach((f) => { if (!WHITELIST[iface] || !WHITELIST[iface][f]) throw new Error('not whitelisted: ' + iface + '.' + f); });
            const opt = POLL_MS[iface] ? { pollMs: POLL_MS[iface] } : undefined;
            return Promise.resolve(this.ctx.signals.watch(iface, INSTANCES[iface] || '1', handlers[iface], this.log, opt)).then((res) => {
                if (LATE[iface] && n !== this.lateN) { if (res && res.shutdown) res.shutdown(); return; }       // hidden again meanwhile
                this.subs[iface] = res;
                this.log.info('signal ' + iface.split('.').pop() + (res && res.error ? ' error: ' + res.error : ' subscribed'));
            }, (e) => this.log.warn('signal ' + iface + ': ' + (e && e.message || e)));
        };
        const jobs = Object.keys(handlers).filter((iface) => !LATE[iface]).map((iface) => watch(iface));
        this.watchLate = () => Object.keys(LATE).map((iface) => watch(iface, this.lateN));
        const t1 = setTimeout(() => this.logCycles('after 20 s'), 20000);
        const t2 = setInterval(() => this.logCycles('every 10 min'), 600000);
        const t3 = setInterval(() => this._watchProviders(), 1000);
        [t1, t2, t3].forEach((t) => { if (t.unref) t.unref(); });
        this.timers = [t1, t2, t3];
        return Promise.all(jobs).then(() => undefined);
    }

    /** 0.24.0: Neskuchno shows (what is LATE is watched from now on) or is hidden (no more). lateN: the watch that counts, 0 none. */
    showing() {
        if (this.lateN || !this.watchLate) return Promise.resolve();
        this.lateN = ++this.lates;
        return Promise.all(this.watchLate()).then(() => undefined);
    }
    hiding() {
        this.lateN = 0;
        Object.keys(LATE).forEach((iface) => { const s = this.subs[iface]; delete this.subs[iface]; try { if (s && s.shutdown) s.shutdown(); } catch (e) { /* gone */ } });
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

    providerUp(key) { return this._up(PROVIDER[key]); }
    _up(iface) { const s = this.subs[iface]; return !s || s.available !== false; }       // no answer about availability (older binding, bench) counts as up
    /** 0.24.0: whether what each source of BMW's messages comes from answers (shared/nsk_messages.js view()). */
    messagesUp() { return { list: this._up(KOMBI2), shown: this._up(VEHICLE2), menu: this._up(KOMBI), doors: this._up(DOORS) }; }

    /** One signal: { value, valid, age } (age in ms, null if never seen). */
    sig(key) {
        const s = this.store[key];
        if (!s) return { value: null, valid: false, age: null };
        const age = this.now() - s.t;
        if (!this.providerUp(key)) return { value: s.v, valid: false, age: age };
        if (s.none !== null && this.now() >= s.none) return { value: s.v, valid: false, age: age };      // 0.19.1: the car says it has none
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
        const n = (k) => { const x = g(k); return isNum(x) ? x : null; };       // 'none' (the car said so) is null
        const stage = g('stage');
        const gear = g('gear');
        // the assistants: while the car warns (a critical cruise control, a yellow or red steering wheel, the evasive steering warning) BMW's own
        // warning shows and Neskuchno draws none of its own marks: no cruise mark, no sign, no lane mark
        const warn = g('ccState') === 'warn' || g('laneW') === 'warn';
        return {
            rpm: g('rpm'), speed: g('speed'), coolant: g('coolant'), oil: g('oil'),
            stage: stage, gear: gear, program: g('program') || this.program, driveMode: g('driveMode'), dayNight: g('dayNight'), boost: g('boost'),
            torque: g('torque'), gearbox: g('gearbox'),       // 0.8.0: the warm-up line
            // the info block
            tyres: { FL: n('tyreFL'), FR: n('tyreFR'), RL: n('tyreRL'), RR: n('tyreRR') }, pUnit: g('pUnit'),
            tyreTemps: { FL: n('tyreTFL'), FR: n('tyreTFR'), RL: n('tyreTRL'), RR: n('tyreTRR') }, tUnit: g('tUnit'),      // in degC; shown in tUnit
            range: g('range'), fuel: g('fuel'), cons: g('cons'), consUnit: g('consUnit'), consGal: g('consGal'), flow: g('flow'), avgSpeed: g('avgSpeed'), speedUnit: g('speedUnit'),
            tripKm: g('tripKm'), tripMin: g('tripMin'), title: g('title'), artist: g('artist'),
            // the assistants (0.9.0): DisplayDataServer2 where the car fills it, the older display data otherwise
            cruise: warn ? null : cruiseOf(g('ccState'), g('ccSpeed'), g('ccKind'), g('cc2State'), g('cc2Speed')),
            limitSign: warn ? null : pos(g('limitSign')), lane: warn ? null : laneOf(g('laneW'), g('laneL'), g('laneR')),
            routing: this.routing(),       // 0.9.10; 0.9.14: or the guidance names CarPlay as the one guiding
        };
    }

    /** 0.9.10: a route runs: CarPlay guides, or BMW's own navigation does; 0.9.14: or the guidance names a phone as the one guiding, until
     *  CarPlay's flag has said yes once. */
    routing() { return !!this.routeWhy(); }
    /** 0.9.14: what says a route runs ('CarPlay', 'BMW', 'provider CAR_PLAY'), or null: none does. */
    routeWhy() { const g = (k) => { const r = this.sig(k); return r.valid ? r.value : null; }; return routeOf(g('navCarPlay'), g('navBmw'), g('navProvider'), this.cpFlagSeen); }

    /** True when the key readings the driver needs are all valid (speed and rpm). Used for the status line. */
    healthy() { return this.sig('speed').valid && this.sig('rpm').valid; }
}

Signals.WHITELIST = WHITELIST;
Signals.INSTANCES = INSTANCES;
Signals.LIMITS = LIMITS;
Signals.POLL_MS = POLL_MS;
Signals.decode = { gearOf: gearOf, selectionOf: selectionOf, programOf: programOf, displayProgramOf: displayProgramOf, raw: raw, pressureUnitOf: pressureUnitOf, consUnitOf: consUnitOf, gallonOf: gallonOf, boostOf: boostOf,
    torqueOf: torqueOf, gearboxOf: gearboxOf, ldmStateOf: ldmStateOf, ldmKindOf: ldmKindOf, setColourOf: setColourOf, setSpeedOf: setSpeedOf, limitOf: limitOf, cruiseOf: cruiseOf,
    wheelOf: wheelOf, lineOf: lineOf, laneOf: laneOf, yesNo: yesNo, guidingOf: guidingOf, providerOf: providerOf, routeOf: routeOf,
    speedUnitOf: speedUnitOf, tyreOf: tyreOf, tyreTempOf: tyreTempOf, tempUnitOf: tempUnitOf, mediaOf: mediaOf, cleanText: cleanText };
module.exports = Signals;
