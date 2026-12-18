'use strict';
/**
 * vehicle_state.js - the switch-off guard (Neskuchno), from the tach-styles project (MIT, bimmer-lab) after cauliflowermossgrape's Redline (apps/redline/hud.js
 * holdOff / switchingOff, README "The mapping guard", MIT).
 *
 * cluster-render counts the cluster's display service going away within 10 s of a HUD layer being mapped as a
 * "strike"; two strikes turn the HUD off for good (until cluster-render is updated or its guard reset). At the car's
 * switch-off the cluster goes away, so a layer mapped just then earns a strike. So:
 *   - no NEW layer is made while BMW's vehicle state is 5 or lower (off / parked / living), 8 (drive readiness
 *     starting) or 12 (drive readiness ending), or is a state we don't know (15 "no value" among them: the last known
 *     one may be stale);
 *   - layers already up are dropped at 12 or 5 and lower, so cluster-render (and our client's replay after a
 *     reconnect) has nothing to map again as the cluster goes; at 8 or an unknown state they stay;
 *   - when the state is back to normal (7 ignition on, 10 drive-ready) the layout is built again.
 * A car (or the bench) that never sends the state is not held back at all by this class (logged once); the Neskuchno engine decides what that means:
 * it can require a known state before the first Show (cfg requireVehicleState), see nsk_engine.js.
 * VehicleState.anySeen() says whether any state arrived.
 *
 * The state: de.bmw.infrastructure.VehicleCondition / VehicleCondition.statusConditionVehicle, names or wire numbers
 * (kit/runtime/car.js conditionOf: 1 PARKEN_BN_NIO, 2 PARKEN_BN_IO, 3 STANDFUNKTIONEN_KUNDE_NICHT_IM_FZG, 5 WOHNEN,
 * 7 PRUEFEN_ANALYSE_DIAGNOSE, 8 FAHRBEREITSCHAFT_HERSTELLEN, 10 FAHREN, 12 FAHRBEREITSCHAFT_BEENDEN).
 * 0.18.1: the car sends it twice, VehicleCondition and vehicleConditionNoCrc, and some cars only the copy without a CRC
 * (cauliflowermossgrape/idrive7-apps kit/runtime/condition.js, MIT: facts). Both are fed; one copy is read: the one with a
 * CRC once it has named a state we know, the one without while only it has. Before either has, both are read as one
 * (an unknown state holds, as before). This car's copy with a CRC came (Dec 7 2026, the Log view), so here nothing changes.
 *
 *   const vs = new VehicleState(log, onChange)   // onChange() when hold() or drop() changes
 *   extra['de.bmw.infrastructure.VehicleCondition'] = { VehicleCondition: (v) => vs.feed(v), vehicleConditionNoCrc: (v) => vs.feed(v, true) }
 *   vs.hold()  -> true: make no new layer now          vs.drop() -> true: drop the layers that are up
 *   vs.text()  -> "vehicle state 12" for the status line
 * Plain Node 8 (the car's 8.16.2). Never throws out of feed().
 */

const NOT_SEEN_LOG_MS = 30000;   // no state by then: say once that nothing is held back
const isNum = (v) => typeof v === 'number' && isFinite(v);
// VehicleCondition.statusConditionVehicle: names or wire numbers -> number (1 PARKEN_BN_NIO, 2 PARKEN_BN_IO, 3 STANDFUNKTIONEN_KUNDE_NICHT_IM_FZG,
// 5 WOHNEN, 7 PRUEFEN_ANALYSE_DIAGNOSE, 8 FAHRBEREITSCHAFT_HERSTELLEN, 10 FAHREN, 12 FAHRBEREITSCHAFT_BEENDEN). Anything else: undefined.
const CONDITIONS = { PARKEN_BN_NIO: 1, PARKEN_BN_IO: 2, STANDFUNKTIONEN_KUNDE_NICHT_IM_FZG: 3, WOHNEN: 5,
    PRUEFEN_ANALYSE_DIAGNOSE: 7, FAHRBEREITSCHAFT_HERSTELLEN: 8, FAHREN: 10, FAHRBEREITSCHAFT_BEENDEN: 12 };
const conditionOf = (x) => { const n = typeof x === 'number' ? x : CONDITIONS[x]; return n >= 1 && n <= 12 ? n : undefined; };

class VehicleState {
    constructor(log, onChange) {
        this.log = log;
        this.onChange = onChange || (() => {});
        this.state = undefined;      // the last KNOWN state (number)
        this.known = null;           // null: nothing sent yet; false: the last one sent isn't a state we know
        this.raw = null;
        this.seen = [];              // raw values logged so far (each once)
        this.copy = null;            // 0.18.1: the copy read: null (neither has named a known state yet), 'crc' or 'nocrc'
        this.was = this._key();
        this.timer = setTimeout(() => {
            if (this.known === null) this.log.info('vehicle state: not seen (bench, or a car that does not send it); layers are not held back at switch-off');
        }, NOT_SEEN_LOG_MS);
        if (this.timer.unref) this.timer.unref();
    }

    /** One VehicleCondition notification; noCrc: it came as vehicleConditionNoCrc (0.18.1). */
    feed(v, noCrc) {
        try {
            const raw = v && v.statusConditionVehicle;
            if (raw === undefined || raw === null) return;
            const n = conditionOf(raw);
            const copy = noCrc ? 'nocrc' : 'crc', tag = noCrc ? ' (vehicleConditionNoCrc)' : '';
            if (this.seen.length < 16 && this.seen.indexOf(copy + String(raw)) < 0) {
                this.seen.push(copy + String(raw));
                this.log.info('vehicle state' + tag + ': ' + JSON.stringify(raw) + (n === undefined ? ' (not known: no new layer while it lasts)' : ''));
            }
            // the copy read: the one with a CRC once it names a known state, the one without while only it has
            if (n !== undefined && copy !== this.copy && (copy === 'crc' || this.copy === null)) {
                this.log.info('vehicle state: read from ' + (noCrc ? 'vehicleConditionNoCrc (the copy with a CRC has named no state we know)' : 'VehicleCondition'));
                this.copy = copy;
            }
            if (this.copy !== null && copy !== this.copy) return;
            this.raw = raw;
            this.known = n !== undefined;
            if (n !== undefined) this.state = n;
            const k = this._key();
            if (k !== this.was) {
                const before = this.was;
                this.was = k;
                this.log.info('vehicle state ' + this.text() + ': ' + (this.drop() ? 'layers dropped (the car is switching off)'
                    : this.hold() ? 'no new layer until the car is on' : 'layers allowed') + ' (was ' + before + ')');
                this.onChange();
            }
        } catch (e) { this.log.warn('vehicle state: ' + (e && e.message || e)); }
    }

    /** No new layer now: off / parked (5 and lower), drive readiness starting (8) or ending (12), or a state we don't know. */
    hold() {
        const c = this.state;
        return this.known === false || (isNum(c) && (c <= 5 || c === 8 || c === 12));
    }
    /** Drop what is up: drive readiness ending (12) or off (5 and lower), by the last known state (as Redline). */
    drop() {
        const c = this.state;
        return isNum(c) && (c <= 5 || c === 12);
    }
    /** Has any VehicleCondition arrived (known or not)? */
    anySeen() { return this.known !== null; }
    text() { return this.known === false ? JSON.stringify(this.raw) + ' (not known)' : isNum(this.state) ? String(this.state) : 'not seen'; }
    _key() { return this.drop() ? 'drop' : this.hold() ? 'hold' : 'free'; }
    stop() { clearTimeout(this.timer); }
}

module.exports = VehicleState;
