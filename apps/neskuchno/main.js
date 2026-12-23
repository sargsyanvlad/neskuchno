'use strict';
/**
 * Neskuchno - an instrument cluster for the iDrive 7 panel (1920x720), drawn through cluster-render.
 * MIT. The app page has the Show / Hide controls and the live status; everything else is in the settings.
 *
 * Safe by construction: the app reads signals and draws; it writes nothing to the car. It starts OFF after every boot
 * (nothing is drawn until Show is pressed; 0.17.0: or, by the setting autoShow, off by default, until the car is ready: nsk_engine.js
 * _autoTick, with its guard) and Hide gives BMW's own cluster back at once.
 * Log (0.6.0): the page shows the app's log, newest first, a page per press of Log (shared/nsk_logbook.js); the last page goes back.
 * 0.9.8: as QR codes, two a screen (shared/nsk_logqr.js; the owner: photographing the text pages is impossible for the log's size). The
 * photos are read back with tools/read_log_qr.py. The left column says which screen it is and shows its newest lines.
 * 0.9.9: the first press shows the key lines in full (the CarPlay turn box, the KOMBI's slots, ...) for one photo read by eye; the QR
 * screens follow, inside the part of the page the car shows.
 * 0.9.13: the page is the look picker (shared/nsk_picker.js): a picture of each look, a tap (or the iDrive controller) chooses it, and
 * the status in the last place of the grid. Where taps do not reach the page (the HMI's own PNG page) the Mode button goes round them.
 */
const mgu = require('./kit/mgu');
const NskEngine = require('./nsk_engine');
const { LogBook } = require('./nsk_logbook');
const LogQR = require('./nsk_logqr');
const Picker = require('./nsk_picker');
const { setImage } = require('./kit/record');

const W = 1600, H = 520;

// one log book for the background engine and the page: the log the engine writes to keeps its lines here too
let book = null;
function bookFor(c) {
    if (!book) book = new LogBook({ dataDir: c.dataDir, id: (c.spec && c.spec.id) || 'neskuchno' });
    return book;
}

function startEngine(ctx) {
    try {
        ctx.log = bookFor(ctx).wrap(ctx.log);
        const e = new NskEngine(ctx);
        e.start();
        process.on('exit', (code) => { try { e.stop(code === 0); } catch (x) { /* exiting */ } });
        return e;
    } catch (err) {
        ctx.log.error('Neskuchno failed to start: ' + (err && err.stack || err));
        return null;
    }
}

mgu.run({
    // the platform starts the app at boot ("autostart"): the engine is made and reads signals, it draws NOTHING until Show (0.17.0: or, with
    // the user's setting autoShow, until the car is ready)
    background(bg) { return startEngine(bg); },
    start(ctx) {
        const lb = bookFor(ctx);
        const eng = ctx.background || startEngine(ctx);         // (wraps ctx.log)
        if (ctx.background) ctx.log = lb.wrap(ctx.log);
        let note = '';
        // the Log view: 0 = the status page; 1 = the key lines (0.9.9); n > 1 = screen n - 1 of the log as QR codes (read once when the view
        // opens, newest first)
        let logPage = 0, exp = null, keys = null, codes = {};
        let pickerFailed = false;
        const screens = () => (exp ? LogQR.screens(exp) : 0);
        ctx.ui.onClick('BTN_SHOW', () => { logPage = 0; note = eng ? eng.show().msg : 'The engine did not start (see the log)'; });
        ctx.ui.onClick('BTN_HIDE', () => { if (eng) eng.hide(); logPage = 0; note = ''; });
        // the Mode button goes round the looks (Picker.CYCLE) where taps do not reach the page; where the kit runs the screen the
        // picker's pictures do its job, so it is left out of the bar there
        ctx.ui.onClick('BTN_MODE', () => { logPage = 0; ctx.log.info('look by the Mode button: ' + Picker.next(ctx.settings)); });
        if (ctx.hideButton) ctx.hideButton('BTN_MODE');
        const choose = (id) => { logPage = 0; if (Picker.choose(ctx.settings, id)) ctx.log.info('look picked on the page: ' + id); };
        ctx.ui.onClick('BTN_LOG', () => {
            if (logPage === 0) {
                // a snapshot first, so the newest line says how things are now
                // 0.9.8: with the version, which the car's log of Dec 7 2026 did not say
                ctx.log.info('log opened, version ' + ((ctx.spec && ctx.spec.version) || '?') + ': ' + (eng ? eng.health() : 'the engine did not start'));
                let lines = [];
                exp = null; keys = null; codes = {};
                try {
                    lines = lb.lines();
                    keys = LogQR.keyLines(lb.all());         // 0.19.1: from the whole log, not its last 96 KB
                } catch (e) {
                    ctx.log.warn('log key lines failed: ' + (e && e.stack || e));
                }
                try {
                    exp = LogQR.exportLog(lines, { now: Date.now() });
                    exp.src = lines;
                    ctx.log.info('log as QR: export ' + exp.id + ', ' + exp.codes.length + ' codes, ' + exp.lines + ' lines' + (exp.left ? ', ' + exp.left + ' older left out' : ''));
                } catch (e) {
                    ctx.log.warn('log as QR failed: ' + (e && e.stack || e));
                    exp = null;
                }
                logPage = keys ? 1 : exp ? 2 : 0;
            } else {
                logPage = exp && logPage < screens() + 1 ? logPage + 1 : 0;
            }
        });
        // 2 frames a second where the HMI shows the page as a PNG (0.9.13: with the looks' pictures a frame is about 2.5 times the work of the
        // words alone, 17 against 7 ms on a PC, so the page costs about what it did at 4); where the renderer shows the page the loop goes at
        // its pace (recording a frame: about 0.1 ms on a PC)
        ctx.loop('MAIN', 2, () => {
            const cv = ctx.canvas(W, H);
            cv.clear('#05070b');
            if (logPage > 0) {
                try {
                    if (logPage === 1) LogQR.drawKeys(cv, keys, { version: ctx.spec && ctx.spec.version, screens: screens() });
                    else LogQR.drawScreen(cv, exp, logPage - 1, codes);
                } catch (e) {
                    ctx.log.warn('log view: screen ' + logPage + ' failed: ' + (e && e.stack || e));
                    logPage = 0;
                }
                return ctx.ui.image('MAIN_GFX', cv);
            }
            // the look picker and the status (0.9.13); should it fail, the status in words (logged once)
            try {
                Picker.draw(cv, Picker.state(eng, ctx.settings, note), { choose, setImage });
            } catch (e) {
                if (!pickerFailed) { pickerFailed = true; ctx.log.warn('look picker failed: ' + (e && e.stack || e)); }
                cv.clear('#05070b');
                cv.text('Neskuchno', 80, 90, 52, '#ffffff', { literal: true });
                cv.text(eng ? eng.state.toUpperCase() + ' \u00b7 ' + Picker.current(ctx.settings) + ' (Mode changes it)' : 'Engine failed to start (see the log)', 80, 180, 40, '#c8d0dc', { literal: true });
            }
            return ctx.ui.image('MAIN_GFX', cv);
        });
    },
});
