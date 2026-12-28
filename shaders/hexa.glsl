// Neskuchno ID8 (0.9.0): the look of the curved-display clusters, in Neskuchno's own drawing. One layer for both
// sides: the right half is the mirror image of the left (x -> 1920 - x); the left scale is the speed, the right one the rpm.
//   the scale: a chevron, two straight edges from the bottom point B up to the vertex V (the panel's edge side) and on to the
//     top point T. The value runs along it, 0 at B; the vertex sits at a numeral (u_hb.w of the way). 0.13.0: the edge and the glass
//     go on u_hv.x px up and down past T and B (no ticks there, unlit below 0), so the end numerals sit inside.
//   a glass wedge inside each chevron (to the wedge's inner x), a silver edge, a light strip along the edge up to the value with
//     a warm glow in the glass, ticks inside; a faint triangle mesh behind the speed;
//   the red end of the rpm scale from the ceiling, amber dashes from a lower predicted limit (cold oil); the coolant and
//     oil bars in the left wedge. The numerals, the gear, the speed and every word are text layers.
// POKER (0.18.0): its dials' ticks and needles in this layer too, each part skipped while its alpha is 0 (in a change between ID8 and POKER
// both show): the ticks inside the bronze ring along each scale, every other one longer; the needle a glare from the inner disc to the ring at
// the value, the speedometer's red, the rev counter's bronze (their faces and bands: the mgauge layer's; shared/nsk_model.js's PK).
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_hg;   // T.x, T.y, V.x, V.y of the left chevron
uniform vec4 u_hb;   // B.x, B.y, the wedge's inner x, the vertex's place on the scale (0..1)
uniform vec4 u_hv;   // the glass and the edge past the scale's ends (px down the panel; 0.13.0), the layer's alpha, -, the mesh's alpha
uniform vec4 u_fl;   // the left scale's value (-1: none), the right one's, the red end's start, the predicted limit
uniform vec4 u_b0;   // the coolant bar: x, y, width, fill (-1: none)
uniform vec4 u_b1;   // the oil bar
uniform vec4 u_bz;   // the coolant bar's red start, the oil bar's, the bars' alpha, the oil bar's warm mark (-1: none)
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), the shift flash 0..1
uniform vec4 u_c2;   // amber (rgb), -
uniform vec4 u_c3;   // the speed's light (rgb), -
uniform vec4 u_c4;   // glass (rgb), -
uniform vec4 u_c5;   // the rpm's light (rgb), -
uniform vec4 u_pv;   // POKER (0.18.0): its alpha, the rpm's share of its scale (-1: none), the speed's (-1: none), -

// a bar of the left wedge: track, red end, fill, the warm mark (red, wm: fractions)
void bar(inout vec4 acc, vec2 q, vec4 b, float red, float wm, float a) {
    q -= b.xy;
    float inb = step(0.0, q.x) * step(q.x, b.z);
    put(acc, vec3(0.45), cov(abs(q.y) - 1.0) * inb * a);
    put(acc, u_c1.rgb, cov(abs(q.y) - 2.0) * step(red * b.z, q.x) * inb * a);
    put(acc, u_c0.rgb, cov(abs(q.y) - 3.0) * cov(q.x - max(b.w, 0.0) * b.z) * step(0.0, q.x) * step(0.0, b.w) * a);
    put(acc, u_c2.rgb, step(abs(q.x - wm * b.z), 1.0) * step(abs(q.y), 6.0) * step(0.0, wm) * a);     // none at wm -1
}

// POKER: the ticks and the needle of the dial nearer p (s 1: the speedometer, its scale from a0 over sp, rad clockwise from the top, its
// ticks st apart; f: the value's share of the scale, -1 none)
vec4 poker(vec2 p) {
    vec4 acc = vec4(0.0);
    float s = step(p.x, 960.0), a0 = mix(-2.2689, -2.9671, s), sp = mix(4.5379, 4.7997, s), st = mix(0.32413, 0.21817, s), f = mix(u_pv.y, u_pv.z, s);
    vec2 q = p - vec2(mix(1527.0, 393.0, s), 334.0), n = vec2(sin(a0 + f * sp), -cos(a0 + f * sp));
    float l = length(q), t = atan(q.x, -q.y) - a0, k = t / st, mj = step(mod(floor(k + 0.5), 2.0), 0.5), al = dot(q, n), pd = abs(q.x * n.y - q.y * n.x);
    put(acc, vec3(0.88), cov(abs(k - floor(k + 0.5)) * st * l - 0.6 - 0.4 * mj) * cov(abs(l - 198.0 + 4.0 * mj) - 4.0 - 4.0 * mj) * step(-0.001, t) * step(t, sp + 0.001));
    put(acc, mix(vec3(0.78, 0.55, 0.36), vec3(0.93, 0.1, 0.07), s), (exp(-pd / (2.0 + al * 0.06)) + cov(pd - 1.1)) * sstep(122.0, 140.0, al) * sstep(212.0, 198.0, al) * step(0.0, f));
    return acc;
}

// ID8's chevrons
vec4 id8(vec2 p) {
    float right = step(960.0, p.x);
    vec2 q = vec2(mix(p.x, 1920.0 - p.x, right), p.y);
    vec2 T = u_hg.xy, V = u_hg.zw, B = u_hb.xy, a = q - V;
    // the chevron: which edge (above or below the vertex), the distance across it (+ inside) and the place along the scale
    bool up = q.y < V.y;
    vec2 e = up ? T - V : B - V;
    float L = length(e);
    e /= L;
    float s = dot(a, e), dl = (up ? -1.0 : 1.0) * (a.x * e.y - a.y * e.x);
    float fv = u_hb.w, f = up ? fv + (1.0 - fv) * s / L : fv * (1.0 - s / L);
    float span = step(-1.0, s) * step(s, L + 1.0), arm = step(-1.0, s) * step(s, L + u_hv.x / abs(e.y));      // the scale; the edge past its ends
    float fill = right > 0.5 ? u_fl.y : u_fl.x, lit = step(0.0, fill) * step(f, fill) * step(0.0, f);
    float ds = (fill - f) * (up ? L / (1.0 - fv) : L / fv);                       // px along the edge below the value
    vec3 col = right > 0.5 ? u_c5.rgb : u_c3.rgb;
    float redz = right * step(u_fl.z, f), limz = right * step(u_fl.w, f) * step(f, u_fl.z);
    vec3 hot = mix(col, u_c1.rgb, redz);
    hot = mix(hot, vec3(1.0), u_c1.a * right * 0.6);
    vec4 acc = vec4(0.0);
    // the ticks: every value step (major) and half step, from the edge inwards
    float n = 14.0, t = f * n, dk = (t - floor(t + 0.5)) / n * (up ? L / (1.0 - fv) : L / fv);
    float maj = 1.0 - mod(floor(t + 0.5), 2.0);
    float tk = cov(abs(dk) - 1.0) * step(9.0, dl) * step(dl, 15.0 + 6.0 * maj) * span;
    // the glass wedge, its edge, the light strip and its glow, the triangle mesh
    float dW = max(max(-dl, max(T.y - u_hv.x - q.y, q.y - B.y - u_hv.x)), q.x - u_hb.z);
    float gl = cov(dW) * sstep(u_hb.z, u_hb.z - 140.0, q.x);
    put(acc, u_c4.rgb * (0.55 + 0.7 * exp(-dl / 70.0)) + col * lit * 0.35 * exp(-dl / 45.0) * exp(-max(ds, 0.0) / 260.0), gl * 0.9);
    put(acc, mix(u_c0.rgb * 0.75, hot, lit), cov(abs(dl - 1.0) - mix(0.9, 4.0, lit)) * arm);
    put(acc, u_c1.rgb, cov(abs(dl - 3.0) - 2.0) * redz * arm * (1.0 - lit) * 0.7);
    put(acc, u_c2.rgb, cov(abs(dl - 3.0) - 2.0) * limz * step(fract(f * 40.0), 0.5) * span);
    put(acc, u_c0.rgb * 0.7, tk);
    vec2 m = vec2((p.x - 960.0) * 0.8660 + p.y * 0.5, p.y) / 34.0;              // a lattice of triangles
    float mesh = max(cov((0.5 - abs(fract(m.y) - 0.5)) * 34.0 - 0.5), max(cov((0.5 - abs(fract(m.x) - 0.5)) * 34.0 - 0.5), cov((0.5 - abs(fract(m.x - m.y) - 0.5)) * 34.0 - 0.5)));
    put(acc, u_c3.rgb, mesh * u_hv.w * exp(-length((p - vec2(960.0, 300.0)) * vec2(0.8, 1.6)) / 150.0));
    // the coolant and oil bars (the left wedge, words and numbers are text layers)
    bar(acc, p, u_b0, u_bz.x, -1.0, u_bz.z);
    bar(acc, p, u_b1, u_bz.y, u_bz.w, u_bz.z);
    return acc;
}

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
    vec4 acc = vec4(0.0), k = vec4(0.0);
    if (u_hv.y > 0.0) acc = id8(p) * u_hv.y;
    if (u_pv.x > 0.0) k = poker(p) * u_pv.x;
    finish(k + acc * (1.0 - k.a), u_t.y * lamps(px));
}
