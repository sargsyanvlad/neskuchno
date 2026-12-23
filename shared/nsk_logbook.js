'use strict';
/**
 * nsk_logbook.js - Neskuchno's log, collected and readable on the head unit (0.6.0), as other apps of the store let you read theirs.
 *
 * Collected: the kit appends every log line of the app to <dataDir>/<id>.log (rotated to <id>.log.1 at 256 KB; kit/runtime/mgu.js). The
 * engine adds a health line every minute while it shows (state, mode, frames, messages, pop-ups, the signals, memory: NskEngine.health()),
 * and a snapshot whenever the log is opened, so a drive leaves a trace the owner can read back or send. The book also keeps the latest
 * lines in memory, for a unit (or a bench) where the file cannot be written.
 * Read: lines() gives the newest first, from the file's tail (and the rotated part's when the file is short), else from memory;
 * all() reads both files whole (0.19.1): the Log view's key lines, some of them logged once per start of the app, went out of the tail
 * after 40 to 60 minutes of showing.
 * page() cuts them into pages of whole rows for the app page's Log view.
 *
 * Read-only towards the car like everything else: it reads and writes only the app's own data directory.
 * Plain Node 8: no optional chaining, no ??, no object spread.
 */
const fs = require('fs');
const path = require('path');

const KEEP = 400;              // lines kept in memory
const TAIL = 96 * 1024;        // bytes read from the end of each log file
const WHOLE = 320 * 1024;      // 0.19.1: all() reads up to this much of each (the kit rotates the file at 256 KB)

/** The last `bytes` of a file as text (whole lines only), or '' when it cannot be read. */
function tail(file, bytes) {
    let fd = null;
    try {
        const size = fs.statSync(file).size;
        const n = Math.min(size, bytes);
        const buf = Buffer.alloc(n);
        fd = fs.openSync(file, 'r');
        fs.readSync(fd, buf, 0, n, size - n);
        const text = buf.toString('utf8');
        return n < size ? text.slice(text.indexOf('\n') + 1) : text;      // the first line may be cut: drop it
    } catch (e) {
        return '';
    } finally {
        if (fd !== null) { try { fs.closeSync(fd); } catch (e) { /* closed */ } }
    }
}

class LogBook {
    /** opts: { dataDir, id (the app's id: the kit's file is <id>.log), now (ms clock, tests) } */
    constructor(opts) {
        const o = opts || {};
        this.dir = o.dataDir || '';
        this.id = o.id || 'neskuchno';
        this.now = o.now || Date.now;
        this.ring = [];
    }

    get file() { return this.dir ? path.join(this.dir, this.id + '.log') : ''; }

    /** A log that also keeps each line here (debug lines are not kept, as the kit does not write them either). */
    wrap(log) {
        const out = {};
        ['error', 'warn', 'info', 'debug'].forEach((lvl) => {
            out[lvl] = (...a) => {
                if (lvl !== 'debug') this.keep(lvl, a);
                return log[lvl].apply(log, a);
            };
        });
        return out;
    }

    keep(level, args) {
        const msg = args.map((x) => (x && x.stack ? x.stack : typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ');
        this.ring.push(new Date(this.now()).toISOString() + ' ' + level.toUpperCase() + ' ' + msg.replace(/\s*\n\s*/g, ' | '));
        if (this.ring.length > KEEP) this.ring.splice(0, this.ring.length - KEEP);
    }

    /** The log, newest line first: the kit's file (its rotated part too when the file is short), else the lines kept in memory. */
    lines() {
        const f = this.file;
        let text = f ? tail(f, TAIL) : '';
        if (f && text.length < TAIL / 2) text = tail(f + '.1', TAIL) + text;
        const ls = text ? text.split('\n').filter((l) => l.trim() !== '') : this.ring.slice();
        return ls.reverse();
    }

    /** Every line the two files hold, newest first (0.19.1), else the lines kept in memory. */
    all() {
        const f = this.file, text = f ? tail(f + '.1', WHOLE) + tail(f, WHOLE) : '';
        return (text ? text.split('\n').filter((l) => l.trim() !== '') : this.ring.slice()).reverse();
    }
}

/**
 * One page of the log for a screen: the lines wrapped at `width` characters (a continued line indented), `rows` rows a page.
 * Returns { rows: [...], page, pages } (page counts from 1; a page past the last is the last).
 */
function page(lines, n, rows, width) {
    const out = [];
    lines.forEach((l) => {
        let s = l;
        let first = true;
        while (s.length) {
            const w = first ? width : width - 2;
            out.push((first ? '' : '  ') + s.slice(0, w));
            s = s.slice(w);
            first = false;
        }
    });
    const pages = Math.max(1, Math.ceil(out.length / rows));
    const p = Math.min(Math.max(1, n), pages);
    return { rows: out.slice((p - 1) * rows, p * rows), page: p, pages: pages };
}

module.exports = { LogBook, page, tail };
