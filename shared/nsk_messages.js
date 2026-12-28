'use strict';
/**
 * nsk_messages.js - when BMW's own messages (Check Control: "Door open", "Outside temperature below 3", a tyre's fault ...) need their place
 * at the bottom middle of the cluster (0.23.1; the owner, Dec 29 2026: they came up under Neskuchno's layers, cut off at their edge).
 *
 *   - Neskuchno shows no message of its own and repeats none: while the place is open none of its layers paints there (shared/visible.js
 *     MESSAGES; since 0.23.2 the whole look makes room, a little smaller: nsk_model.js ROOM), so BMW's own message shows whole.
 *   - The car's list of messages: KombiIF.statusMenuCCMessage, three members ending in Message1..3: a number while a message is listed, 0 or
 *     65534 an empty place, 65535 not available. Another app's author saw on a G20 that a pop-up's number is listed exactly while it shows, and that
 *     some stay listed after it (their notes, MIT, facts only). NOT seen on this car yet: every new value is logged.
 *   - In doubt it is open: until this car's list has carried a message once (`seen`, kept in the settings), while the list is not known
 *     (never sent, not available, not read again for STALE_MS, its provider away), while it lists any message, and HOLD_MS after the last one.
 *     It is closed only while the car itself says that no message is there.
 *   - Read only: nothing is ever sent to the car. Plain Node 8; never throws.
 */
const EMPTY = 65534, NONE = 65535;
const HOLD_MS = 3000;            // the place stays open this long after the list went empty (the message may still be going)
const STALE_MS = 35000;          // the list is read again every 10 s (nsk_signals.js POLL_MS); three times in vain: not known
const LOG_MAX = 80;

/** The list as the car sent it -> the numbers listed ([] none), or null: not known. */
function listOf(v) {
    if (!v || typeof v !== 'object') return null;
    const ns = Object.keys(v).filter((k) => /message\d*$/i.test(k)).map((k) => (typeof v[k] === 'string' && /^\d+$/.test(v[k]) ? Number(v[k]) : v[k]))
        .filter((n) => typeof n === 'number' && isFinite(n) && n >= 0 && n !== NONE);
    return ns.length ? ns.filter((n) => n > 0 && n < EMPTY) : null;
}

class BmwMessages {
    /** o: { log, now: () => ms, seen (this car's list has carried a message before), onSeen: () => void } */
    constructor(o) {
        this.log = o.log || { info() {} };
        this.now = o.now || Date.now;
        this.seen = !!o.seen;
        this.onSeen = o.onSeen || (() => {});
        this.list = null;             // the numbers listed, null: not known
        this.at = 0;                  // when the car last sent the list
        this.last = -Infinity;        // when it last carried a message
        this.raw = '';
        this.lines = 0;
        this.whyWas = null;           // why the place was free last ('' closed, null: not asked yet)
        this.said = 0;
    }

    /** One value of statusMenuCCMessage as the car sent it. */
    feed(v) {
        try {
            const l = listOf(v), raw = String(JSON.stringify(v)).slice(0, 200);
            if (this.list && this.list.length && l && !l.length) this.last = this.now();
            this.list = l;
            this.at = this.now();
            if (raw !== this.raw && this.lines < LOG_MAX) {
                this.raw = raw;
                this.lines++;
                this.log.info('BMW messages: list ' + (l === null ? 'not known' : l.length ? l.join(', ') : 'empty') + ', raw ' + raw + (this.lines === LOG_MAX ? ' (the last such line)' : ''));
            }
            if (l && l.length) {
                this.last = this.now();
                if (!this.seen) { this.seen = true; this.onSeen(); }
            }
        } catch (e) { this.list = null; /* a value we cannot read: not known, the place is open */ }
    }

    /** Why the place is open now ('' closed). up: the list's provider answers. */
    why(up) {
        if (this.list === null || !up || this.now() - this.at > STALE_MS) return 'the car\'s list is not known';
        if (this.list.length) return 'listed: ' + this.list.join(', ');
        if (!this.seen) return 'no message listed on this car yet';
        return this.now() - this.last < HOLD_MS ? 'just gone' : '';
    }

    /** Whether the place is to be free now (always: the setting), each change logged. */
    open(up, always) {
        const w = always ? 'always, by the setting' : this.why(up);
        if (w !== this.whyWas) {
            this.whyWas = w;
            if (this.said++ < LOG_MAX) this.log.info('BMW messages: their place is ' + (w ? 'free (' + w + ')' : 'closed (none listed)'));
        }
        return !!w;
    }

    /** For the health line. */
    status() { return 'messages ' + (this.list === null ? '--' : this.list.length ? this.list.join('+') : 'none') + (this.whyWas ? ', place free' : ''); }
}

module.exports = { BmwMessages, listOf, HOLD_MS, STALE_MS };
