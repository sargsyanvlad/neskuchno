'use strict';
/**
 * Neskuchno - an instrument cluster for the iDrive 7 panel (1920x720), drawn through cluster-render.
 * MIT. The app page has the Show / Hide controls and the live status; everything else is in the settings.
 *
 * Safe by construction: the app reads signals and draws; it writes nothing to the car. It starts OFF after every boot
 * (nothing is drawn until Show is pressed) and Hide gives BMW's own cluster back at once.
 * Log (0.6.0): the page shows the app's log, newest first, a page per press of Log (shared/nsk_logbook.js); the last page goes back.
 * 0.9.8: as QR codes, two a screen (shared/nsk_logqr.js; the owner: photographing the text pages is impossible for the log's size). The
 * photos are read back with tools/read_log_qr.py. The left column says which screen it is and shows its newest lines.
 * 0.9.9: the first press shows the key lines in full (the CarPlay turn box, the KOMBI's slots, ...) for one photo read by eye; the QR
 * screens follow, inside the part of the page the car shows.
 */
const mgu = require('./kit/mgu');
const NskEngine = require('./nsk_engine');
const { LogBook } = require('./nsk_logbook');
const LogQR = require('./nsk_logqr');

const W = 1600, H = 520;
const MODE_CYCLE = ['AUTO', 'M', 'ID8', 'ID8M', 'RING'];     // 0.9.0: seven looks; Dec 5 2026: six (COMFORT gone); Dec 6 2026: five (FIVE DIAL gone); Dec 7 2026: four (SPORT gone)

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
        process.on('exit', () => { try { e.stop(); } catch (x) { /* exiting */ } });
        return e;
    } catch (err) {
        ctx.log.error('Neskuchno failed to start: ' + (err && err.stack || err));
        return null;
    }
}

function nextMode(settings) {
    const cur = settings.get('modeSource') === 'manual' ? settings.get('manualMode') : 'AUTO';
    const i = MODE_CYCLE.indexOf(cur);
    const n = MODE_CYCLE[(i + 1) % MODE_CYCLE.length];
    if (n === 'AUTO') settings.set('modeSource', 'auto');
    else { settings.set('manualMode', n); settings.set('modeSource', 'manual'); }
}

mgu.run({
    // the platform starts the app at boot ("autostart"): the engine is made and reads signals, it draws NOTHING until Show
    background(bg) { return startEngine(bg); },
    start(ctx) {
        const lb = bookFor(ctx);
        const eng = ctx.background || startEngine(ctx);         // (wraps ctx.log)
        if (ctx.background) ctx.log = lb.wrap(ctx.log);
        let note = '';
        // the Log view: 0 = the status page; 1 = the key lines (0.9.9); n > 1 = screen n - 1 of the log as QR codes (read once when the view
        // opens, newest first)
        let logPage = 0, exp = null, keys = null, codes = {};
        const screens = () => (exp ? LogQR.screens(exp) : 0);
        ctx.ui.onClick('BTN_SHOW', () => { logPage = 0; note = eng ? eng.show().msg : 'The engine did not start (see the log)'; });
        ctx.ui.onClick('BTN_HIDE', () => { if (eng) eng.hide(); logPage = 0; note = ''; });
        ctx.ui.onClick('BTN_MODE', () => { logPage = 0; nextMode(ctx.settings); });
        ctx.ui.onClick('BTN_LOG', () => {
            if (logPage === 0) {
                // a snapshot first, so the newest line says how things are now
                // 0.9.8: with the version, which the car's log of Dec 7 2026 did not say
                ctx.log.info('log opened, version ' + ((ctx.spec && ctx.spec.version) || '?') + ': ' + (eng ? eng.health() : 'the engine did not start'));
                let lines = [];
                exp = null; keys = null; codes = {};
                try {
                    lines = lb.lines();
                    keys = LogQR.keyLines(lines);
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
        ctx.loop('MAIN', 4, () => {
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
            const on = !!eng && eng.state === 'on';
            const failed = !!eng && eng.state === 'failed';
            const head = !eng ? 'NOT RUNNING' : on ? 'SHOWING' : eng.state === 'connecting' ? 'CONNECTING' : failed ? 'OFF (fail-safe)' : 'OFF';
            const col = on ? '#4fe08a' : failed ? '#ff9a3c' : '#9aa7b8';
            const src = ctx.settings.get('modeSource') === 'manual' ? 'my choice' : 'follows the car';
            cv.text('Neskuchno', 80, 56, 52, '#ffffff', { literal: true });
            cv.text(head, 80, 150, 104, col, { literal: true });
            // the Mode button's choice is always visible here, shown or not (AUTO = the look follows the car's drive mode)
            const sel = ctx.settings.get('modeSource') === 'manual' ? String(ctx.settings.get('manualMode')) : 'AUTO';
            let follows = '';
            try { if (sel === 'AUTO' && eng) follows = ' -> ' + eng.model.chosenMode(); } catch (x) { follows = ''; }
            cv.text('Mode: ' + sel + follows + '   (press Mode to change)', 80, 232, 36, '#e8eefc', { literal: true });
            cv.text(eng ? (on ? eng.model.mode + ' (' + src + ')' : 'BMW\'s own cluster is showing') : 'Engine failed to start (see the log)', 80, 290, 40, '#c8d0dc', { literal: true });
            cv.text(eng ? (note && !on ? note : eng.status()).slice(0, 78) : '', 80, 350, 28, '#9aa7b8', { literal: true });
            cv.text(eng ? eng.signalsLine().slice(0, 96) : '', 80, 404, 26, '#6f7b8c', { literal: true });
            cv.text('Show draws Neskuchno.  Hide gives BMW\'s own cluster back at once.', 80, 466, 26, '#6f7b8c', { literal: true });
            return ctx.ui.image('MAIN_GFX', cv);
        });
    },
});
