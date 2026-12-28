'use strict';
/**
 * nsk_fuel.js - the current fuel consumption (0.22.0; the owner, Dec 28 2026: "add a widget for the current consumption"), from the car's counter of
 * injected fuel. Pure: values and times in, numbers out; nothing here talks to the car.
 *
 * What the car sends: CDS2.statusInjectionVolume.injectionVolumeFuelEngine, a 16 bit counter that runs up with the fuel injected and starts again
 * after 65535 (other apps for this unit read it so, on a G05 diesel among others; facts from their notes, cauliflowermossgrape/idrive7-apps and
 * adivro-hub/Cluster-threeads, both MIT; written here from scratch). The car's own finished number (ResetLogic.currentConsumption) stays empty or 0
 * on the cars those projects tried, so it is not read.
 *
 * Its step is not documented: taken as a microlitre, as those apps take it, and NOT confirmed on this car. So check() holds the counter against the
 * car's own trip computer (its length times its average) and the engine logs both ("fuel counter: over 12 km ..."): the step can be set from that line.
 *
 * Plain Node 8.
 */
const isNum = (v) => typeof v === 'number' && isFinite(v);

const STEP_L = 1e-6;            // a step, in litres (assumed: above)
const TURN = 65536;
const WINDOW_MS = 1200, MIN_MS = 800;       // the flow is the counter's rise over this long; none before there is this much of it
const GAP_MS = 2500;            // no sample for so long: the counter may have gone round, so it starts anew (at full load a turn takes about 2.6 s)
const TOP_LPH = 150;            // more than this engine can burn (340 hp: about 100 l/h): no flow, the counter was set back
const TOP_STEPS = TOP_LPH / 3600 / STEP_L / 1000;          // that in steps a ms
const CHECK_KM = 10;            // the first check after so many km, the next ones after twice as many each

class FuelCounter {
    constructor() {
        this.at = [];           // the samples of the last WINDOW_MS (and the one before them): { t, raw, sum }
        this.sum = 0;           // steps since the counter was first read, without the gaps
        this.run = 0;           // how many times it started anew
        this.base = null;       // check(): where the comparison with the trip computer started
        this.next = CHECK_KM;
    }

    /** One sample -> the flow in l/h, or null: not known yet (a first sample, after a gap) or no counter in it (65535: none). */
    feed(raw, t) {
        if (!isNum(raw) || raw < 0 || raw >= TURN - 1) return null;
        const last = this.at[this.at.length - 1];
        const rise = last ? (raw - last.raw + TURN) % TURN : 0;
        // (a second on top: two samples may come close together, a late one with the next)
        if (last && (t - last.t > GAP_MS || rise > TOP_STEPS * (t - last.t + 1000))) { this.at = []; this.run++; } else this.sum += rise;
        this.at.push({ t: t, raw: raw, sum: this.sum });
        while (this.at.length > 2 && this.at[1].t <= t - WINDOW_MS) this.at.shift();
        const a = this.at[0], ms = t - a.t;
        if (ms < MIN_MS) return null;
        const lph = (this.sum - a.sum) / ms * STEP_L * 3.6e6;
        return lph <= TOP_LPH ? lph : null;
    }

    /**
     * The counter against the trip computer's length (whole km) and average (l/100 km, in tenths): null, or once there is enough of both
     * { km, own, car, err }: the litres over the same km by the counter and by the car, and how far the car's own rounding may put it out.
     * A gap in the counter or a trip set back starts it anew.
     */
    check(km, avg) {
        if (!isNum(km) || !isNum(avg) || !this.at.length) return null;
        const car = km * avg / 100, err = (0.05 * km + 0.5 * avg) / 100, b = this.base;
        if (!b || b.run !== this.run || km < b.km) { this.base = { km: km, car: car, err: err, sum: this.sum, run: this.run }; this.next = CHECK_KM; return null; }
        if (km - b.km < this.next) return null;
        this.next = (km - b.km) * 2;
        return { km: km - b.km, own: (this.sum - b.sum) * STEP_L, car: car - b.car, err: err + b.err };
    }
}

// ---- what a look shows
const HOLD_MS = 500, EASE_MS = 900;          // the number changes this often; the flow and the speed are evened out over about this long
const STAND = [4, 6];                        // under the first (km/h) the car stands, over the second it moves: per hour, per distance
const TOP = 99.9;                            // the most shown (a hill rolled down in mpg has no end)
const SCALES = { 'l/100km': 20, 'km/l': 30, mpg: 60 };       // the bar's end in each unit
const GALLON = { uk: 4.54609, us: 3.785412 }, MILE = 1.609344;

/** Consumption now in the trip computer's unit (null: l/100km): { v, unit } from the flow (l/h) and the speed (km/h); null where it cannot be said. */
function consumption(lph, kmh, stands, unit, gallon) {
    const g = GALLON[gallon], per = unit || 'l/100km';
    if (!SCALES[per] || (per === 'mpg' && !g)) return null;
    if (stands) return { v: Math.min(TOP, per === 'mpg' ? lph / g : lph), unit: per === 'mpg' ? 'gal/h' : 'l/h' };
    const v = per === 'l/100km' ? lph / kmh * 100 : (lph > 0 ? kmh / lph * (per === 'mpg' ? g / MILE : 1) : TOP);
    return { v: Math.min(TOP, v), unit: per };
}

/** The current consumption as it is shown: step() once a frame; shown: { v, unit } | null; share: the bar's 0..1, -1 none (no data, or standing). */
class ConsNow {
    constructor() { this.clear(); }
    clear() { this.f = null; this.s = 0; this.stands = false; this.age = 0; this.shown = null; this.share = -1; }
    step(dt, i) {
        if (!isNum(i.flow) || !isNum(i.speed)) { this.clear(); return; }
        const first = this.f === null, k = first ? 1 : 1 - Math.exp(-dt / EASE_MS);
        this.f = first ? i.flow : this.f + (i.flow - this.f) * k;
        this.s = first ? i.speed : this.s + (i.speed - this.s) * k;
        const stood = this.stands;
        this.stands = i.speed < STAND[0] || (this.stands && i.speed < STAND[1]);
        this.age += dt;
        const now = consumption(this.f, Math.max(this.s, STAND[0]), this.stands, i.consUnit, i.consGal);
        if (first || !now || stood !== this.stands || this.age >= HOLD_MS) { this.age = 0; this.shown = now; }
        this.share = now && !this.stands ? shareOf(now.v, now.unit) : -1;
    }
}
/** A consumption's share of the bar in its unit, in steps of a 1/250 (about a pixel: nothing is sent for less). */
const shareOf = (v, unit) => (isNum(v) ? Math.round(Math.min(1, Math.max(0, v / SCALES[unit || 'l/100km'])) * 250) / 250 : -1);

module.exports = { FuelCounter: FuelCounter, ConsNow: ConsNow, consumption: consumption, shareOf: shareOf, SCALES: SCALES, STEP_L: STEP_L };
