'use strict';
/**
 * nsk_warmup.js - the warm-up and turbo cool-down line (0.8.0): one short line under the LIMIT chip of every look (in COMFORT, until Dec 5 2026, under the
 * temperatures), and a mark on the oil bar where the oil counts as warm (the model draws both). Pure: the model steps it with dt and the
 * car's valid signals (null = not valid); no clock, timer or I/O of its own, so the previews and the tests get what the car would.
 *
 *   warm-up    The engine runs (or stands in D: start / stop) and its oil is under `oilReady`, or the gearbox oil, when the car sends it,
 *              is under 60 degC. `oilReady` is the model's: the oil temperature from which the predicted redline is the ceiling, so the
 *              LIMIT chip and the warm-up end together (82 degC at a 6500 rpm ceiling). The line says 'WARM-UP  ·  6 MIN LEFT' once
 *              the warming rate is known (a straight line through the samples of the last 4 minutes, one every 10 s: at least 90 s of them
 *              and at least 0.3 degC a minute; at most 20 minutes ahead), else 'WARM-UP  ·  OIL TO 82 °C' (or GEARBOX TO 60 °C).
 *              The estimate is worked out only when a sample is taken, so its minutes change at most every 10 s.
 *              Then 'READY' for 8 s, once, when a warm-up was seen.
 *   cool-down  An estimate of the turbo's heat, 0..1, from the load: the highest of the power (torque x rpm), the sport display's boost
 *              and the rpm, of what the car sends. The heat follows a higher load with 40 s, and falls with 60 s while the engine runs
 *              gently (under 2500 rpm, no load), 300 s otherwise. In P or N with the engine running, while idling still has 5 s or more
 *              to cool it: 'TURBO COOL-DOWN  ·  1:05'; when that runs out there, 'TURBO COOLED' for 8 s. No temperature of the turbo
 *              is read: it is advice from an estimate, not a rule (the B58 also runs an electric coolant pump after switch-off).
 *
 * Warm once, the oil (and the gearbox oil) counts as cold again only WARM.back degrees lower (0.19.1): a reading that goes to and fro over the
 * threshold showed WARM-UP, READY and the LIMIT chip by turns.
 *
 * Nothing stands for a reading: without a valid oil temperature there is no warm-up line, without a valid rpm no line at all.
 * Plain Node 8: no optional chaining, no ??, no object spread.
 */
const isNum = (v) => typeof v === 'number' && isFinite(v);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// running: rpm from which the engine counts as running; the rest as described above
const WARM = { gearbox: 60, back: 3, sampleMs: 10000, windowMs: 240000, spanMs: 90000, minRate: 0.3, maxEta: 20, running: 400 };
const HEAT = { up: 40, gentle: 60, other: 300, min: 0.12, show: 5, gentleRpm: 2500, kw: [60, 170], boost: [0.6, 1.3], rpm: [3800, 5600] };
const FLASH_MS = 8000;
const DOT = '  ·  ';
const NONE = { phase: 'none', text: '', tone: 'ink' };

/** The slope of a straight line through [ms, value] points, in value a minute; null for fewer than two or no spread in time. */
function slope(pts) {
    const n = pts.length;
    if (n < 2) return null;
    let st = 0, sv = 0;
    pts.forEach((p) => { st += p[0]; sv += p[1]; });
    const mt = st / n, mv = sv / n;
    let num = 0, den = 0;
    pts.forEach((p) => { num += (p[0] - mt) * (p[1] - mv); den += (p[0] - mt) * (p[0] - mt); });
    return den > 0 ? num / den * 60000 : null;
}

/** The load 0..1 that heats the turbo: the highest of the power, the boost and the rpm, each between its two bounds (HEAT). */
function loadOf(s) {
    const lin = (x, r) => clamp((x - r[0]) / (r[1] - r[0]), 0, 1);
    let l = 0;
    if (isNum(s.rpm)) l = Math.max(l, lin(s.rpm, HEAT.rpm));
    if (isNum(s.rpm) && isNum(s.torque)) l = Math.max(l, lin(s.torque * s.rpm / 9549, HEAT.kw));
    if (isNum(s.boost)) l = Math.max(l, lin(s.boost, HEAT.boost));
    return l;
}

/** Seconds of idling that cool a heat down to HEAT.min (0 when it is there already). */
const coolSeconds = (heat) => (heat > HEAT.min ? HEAT.gentle * Math.log(heat / HEAT.min) : 0);
const mmss = (s) => { const n = Math.ceil(s); return Math.floor(n / 60) + ':' + ('0' + (n % 60)).slice(-2); };

class Warmup {
    constructor() { this.reset(); }

    reset() {
        this.t = 0;                 // ms stepped
        this.samples = [];          // [ms, oil, gearbox | null], one every WARM.sampleMs while the engine runs
        this.nextAt = 0;
        this.eta = null;            // minutes until warm, worked out at each sample (null: not known)
        this.oilWarm = false;       // the oil has reached oilReady, and is no more than WARM.back under it
        this.gbWarm = false;        // the gearbox oil likewise (true too while the car does not send it)
        this.seenCold = false;      // a warm-up was seen (READY follows it)
        this.readyAt = -1;
        this.heat = 0;              // the turbo's estimated heat, 0..1
        this.cooling = false;       // the cool-down line is up
        this.cooledAt = -1;
        this.state = NONE;
    }

    /** 0.19.1: ms went by without a step (Neskuchno was hidden, or the car was off): the turbo cooled, the samples and the notes are old. */
    away(ms) {
        const heat = this.heat * Math.exp(-Math.max(0, ms || 0) / 1000 / HEAT.gentle);
        this.reset();
        this.heat = heat;
    }

    /**
     * Advance by dtMs. s: { rpm, speed, stage, oil, gearbox, torque, boost } (null = not valid). oilReady: degC, the model's.
     * Returns { phase: 'none' | 'warmup' | 'ready' | 'cooldown' | 'cooled', text, tone (a palette key), eta (min | null), heat, left (s) }.
     */
    step(dtMs, s, oilReady) {
        const dt = Math.max(0, dtMs || 0), k = dt / 1000;
        this.t += dt;
        this.oilWarm = isNum(s.oil) && s.oil >= oilReady - (this.oilWarm ? WARM.back : 0);
        this.gbWarm = !isNum(s.gearbox) || s.gearbox >= WARM.gearbox - (this.gbWarm ? WARM.back : 0);
        const rpmOk = isNum(s.rpm), running = rpmOk && (s.rpm >= WARM.running || s.stage === 'D');
        // the turbo's heat
        const L = rpmOk && s.rpm >= WARM.running ? loadOf(s) : 0;
        if (L > this.heat) this.heat += (L - this.heat) * (1 - Math.exp(-k / HEAT.up));
        else this.heat *= Math.exp(-k / (L === 0 && (!rpmOk || s.rpm < HEAT.gentleRpm) ? HEAT.gentle : HEAT.other));
        // the warm-up's samples and its estimate
        if (running && isNum(s.oil) && this.t >= this.nextAt) {
            this.nextAt = this.t + WARM.sampleMs;
            this.samples.push([this.t, s.oil, isNum(s.gearbox) ? s.gearbox : null]);
            while (this.samples.length && this.samples[0][0] < this.t - WARM.windowMs) this.samples.shift();
            this.eta = this._eta(s, oilReady);
        }
        const left = coolSeconds(this.heat);
        const st = this._state(s, oilReady, running, left);
        st.eta = this.eta; st.heat = this.heat; st.left = left;
        this.state = st;
        return st;
    }

    /** Minutes until the oil (and the gearbox oil, when it is sent and cold) is warm, from the samples; null when it cannot be told yet. */
    _eta(s, oilReady) {
        const need = [];
        if (!this.oilWarm) need.push([this.samples.map((p) => [p[0], p[1]]), s.oil, oilReady]);
        if (!this.gbWarm) need.push([this.samples.filter((p) => p[2] !== null).map((p) => [p[0], p[2]]), s.gearbox, WARM.gearbox]);
        let eta = 0;
        for (let i = 0; i < need.length; i++) {
            const pts = need[i][0];
            if (pts.length < 2 || pts[pts.length - 1][0] - pts[0][0] < WARM.spanMs) return null;
            const r = slope(pts);
            if (r === null || r < WARM.minRate) return null;
            eta = Math.max(eta, (need[i][2] - need[i][1]) / r);
        }
        return need.length && eta <= WARM.maxEta ? eta : null;
    }

    _state(s, oilReady, running, left) {
        const t = this.t, engine = isNum(s.rpm) && s.rpm >= WARM.running;
        // the cool-down: in P or N with the engine running
        const parked = engine && (s.stage === 'P' || s.stage === 'N');
        if (parked && left >= HEAT.show) { this.cooling = true; return { phase: 'cooldown', text: 'TURBO COOL-DOWN' + DOT + mmss(left), tone: 'accent3' }; }
        if (this.cooling) { this.cooling = false; if (parked) this.cooledAt = t; }
        // the warm-up
        const oilOk = isNum(s.oil), oilCold = oilOk && !this.oilWarm, gbCold = !this.gbWarm;
        if (running && oilOk && (oilCold || gbCold)) {
            this.seenCold = true;
            this.readyAt = -1;
            const what = oilCold ? 'OIL TO ' + Math.round(oilReady) + ' °C' : 'GEARBOX TO ' + WARM.gearbox + ' °C';
            return { phase: 'warmup', text: 'WARM-UP' + DOT + (isNum(this.eta) ? Math.max(1, Math.ceil(this.eta)) + ' MIN LEFT' : what), tone: 'accent3' };
        }
        if (this.seenCold && running && oilOk) { this.seenCold = false; this.readyAt = t; }
        if (this.readyAt >= 0 && t - this.readyAt < FLASH_MS) return { phase: 'ready', text: 'READY', tone: 'ink' };
        if (this.cooledAt >= 0 && t - this.cooledAt < FLASH_MS && parked) return { phase: 'cooled', text: 'TURBO COOLED', tone: 'ink' };
        return Object.assign({}, NONE);
    }
}

module.exports = { Warmup, WARM, HEAT, FLASH_MS, slope, loadOf, coolSeconds };
