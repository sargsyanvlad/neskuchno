// Neskuchno WHITE RING's scales (0.9.0; redrawn Dec 5 2026 after the owner's detailed picture), in Neskuchno's own drawing, over the
// rings layer's black faces, bezels and the rev counter's white band:
//   the speedometer: a tick every 2 km/h (longer every 20), a red mark at the speed, a green one outside it at the cruise control's set speed;
//   the rev counter: a thin circle round the band with a tick every 1000 rpm (a short one every 500), the band's outer edge amber before the
//     ceiling and red from it, the x1000 r/min plate under the gear;
//   fuel: an arc from E (bottom right) up to F with its ticks, red near E, a red pointer, a fuel pump;
//   temperatures: the coolant's arc over the top (red near H), the oil's round the bottom (blue while cold, red hot), a red pointer on each,
//     a thermometer in waves;
//   boost: an arc from -2 to 2 bar, ticks at the ends and at -1, 0, 1, red past 1 bar, dashes outside it lit up to the value, a red pointer, - and +
//     at the ends, the turbo, a hairline under the value, five dots.
// A pixel belongs to the dial in front (the rev counter, then the speedometer and boost, then fuel and temperatures), as in rings.glsl.
// The numerals, letters and readings are text layers. Small and without a loop or a texture read; a 1 px rectangle in the other looks.
// Each colour's coverage is summed and put once (white, then the dial's own colour: the speedometer's green, the rev counter's amber, the
// temperatures' blue, then red), and the helpers are plain clamps: that keeps the inlined shader small.
uniform vec4 u_wa;   // fuel: x, y of its middle, radius, the level 0..1 (-1: none; -2: another page of the dial, 0.9.4: no scale, no pump)
uniform vec4 u_wb;   // the speedometer: x, y, radius, the speed 0..1 (-1: none)
uniform vec4 u_wc;   // the rev counter: x, y, radius, the cruise control's set speed 0..1 on the speedometer (-1: none)
uniform vec4 u_wd;   // boost: x, y, radius, the boost 0..1 of -2..2 bar (-1: none)
uniform vec4 u_we;   // temperatures: x, y, radius, the layer's alpha
uniform vec4 u_wf;   // the coolant 0..1, the oil 0..1 (-1: none), where the coolant's red starts, where the oil's red starts
uniform vec4 u_wg;   // the rev counter's amber start, its red start (fractions of its scale), its thousands, where the oil's blue ends
uniform vec4 u_c0;   // white (rgb), -
uniform vec4 u_c1;   // red
uniform vec4 u_c2;   // amber
uniform vec4 u_c3;   // green
uniform vec4 u_c4;   // blue

// the pixel's distance from the dial's middle, the dial's radius (px), the fraction of the scale here and the scale's angle (radians)
float r, R, f, sp;
// a ring round radius m (a fraction of R), h (likewise) either side
float bd(float m, float h) { return clamp(0.5 + h * R - abs(r - m * R), 0.0, 1.0); }
// the nearest of n steps' ticks along the scale, w its half width in px
float tk(float n, float w) { return clamp(0.5 + w - abs(fract(f * n + 0.5) - 0.5) / n * sp * r, 0.0, 1.0); }
// a mark at fraction v of the scale (none below 0), w its half width in px
float mk(float v, float w) { return clamp(0.5 + w - abs(f - v) * sp * r, 0.0, 1.0) * step(0.0, v); }
// a box's distance (half size b; square corners) and a capsule's (along x, a its straight half, h its radius)
float bx(vec2 p, vec2 b) { p = abs(p) - b; return max(p.x, p.y); }
float cp(vec2 p, float a, float h) { return length(vec2(max(abs(p.x) - a, 0.0), p.y)) - h; }

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    // the dial in front here: fuel or temperatures (the nearer), then the speedometer and boost, then the rev counter (6 px past its rim: its shadow)
    vec4 D = u_wa;
    float id = 0.0, e = length(p - u_wa.xy) - u_wa.z, x;
    x = length(p - u_we.xy) - u_we.z; if (x < e) { e = x; D = u_we; id = 4.0; }
    x = length(p - u_wb.xy) - u_wb.z; if (x < max(e, 6.0)) { e = x; D = u_wb; id = 1.0; }
    x = length(p - u_wd.xy) - u_wd.z; if (x < max(e, 6.0)) { e = x; D = u_wd; id = 3.0; }
    if (length(p - u_wc.xy) - u_wc.z < max(e, 6.0)) { D = u_wc; id = 2.0; }
    vec2 q = p - D.xy, u = q / D.z;
    R = D.z; r = length(q);
    float a = atan(q.x, -q.y), w = 0.0, rd = 0.0, o = 0.0, z;
    vec3 C = u_c3.rgb;                  // the dial's own colour, coverage o
    // 133 degrees either side of the top (the speedometer, boost); the others set their own
    sp = 4.6426; f = a / sp + 0.5;
    float on = step(-0.003, f) * step(f, 1.003);
    if (id == 1.0) {
        // the speedometer, 0..260 km/h
        float mj = step(mod(floor(f * 130.0 + 0.5) + 0.5, 10.0), 1.0);
        w = tk(130.0, mix(1.1, 1.8, mj)) * bd(mix(0.805, 0.7825, mj), mix(0.015, 0.0375, mj)) * on;
        rd = mk(D.w, 4.2) * bd(0.805, 0.06);
        o = mk(u_wc.w, 4.2) * bd(0.91, 0.05);
    } else if (id == 2.0) {
        // the rev counter, 135 degrees either side: the thin circle, its ticks, the amber and red ends on the band's outer edge, the plate
        sp = 4.7124; f = a / sp + 0.5; on = step(0.0, f) * step(f, 1.0);
        w = bd(0.803, 0.003) + max(tk(u_wg.z, 1.6) * bd(0.84, 0.04), tk(u_wg.z * 2.0, 1.0) * bd(0.82, 0.02)) * on;
        z = bd(0.726, 0.036) * step(u_wg.x, f) * on;
        o = z * step(f, u_wg.y); C = u_c2.rgb;
        rd = z * step(u_wg.y, f);
        w += cov(abs(cp(u - vec2(0.0, 0.31), 0.231, 0.049) * R) - 0.75);
    } else if (id == 0.0) {
        // fuel: E at 149 degrees, F at 27 (anticlockwise), a major tick every quarter, a minor every sixteenth
        z = step(-1.5, D.w);
        sp = 2.1293; f = (2.6005 - a) / sp; on = step(-0.004, f) * step(f, 1.004) * z;
        w = (bd(0.781, 0.006) + max(tk(4.0, 1.1) * bd(0.7825, 0.0475), tk(16.0, 0.6) * bd(0.765, 0.015))) * on;
        rd = bd(0.7685, 0.0185) * step(f, 0.1) * on + mk(D.w, 2.4) * bd(0.78, 0.06);
        // the fuel pump: its body (outline), the window, the hose
        vec2 v = u - vec2(-0.08, -0.39);
        w += (cov(abs(bx(v, vec2(0.045, 0.07)) * R) - 0.9) + cov(bx(v + vec2(0.0, 0.028), vec2(0.026, 0.017)) * R)
            + cov(abs(cp((v - vec2(0.072, -0.005)).yx, 0.038, 0.012) * R) - 0.8) * step(0.045, v.x)) * z;
    } else if (id == 4.0) {
        // temperatures: the coolant over the top (-70..70 degrees), the oil round the bottom (from the left, 110 degrees from the top, to the right)
        float top = step(q.y, 0.0);
        sp = 2.4435; f = mix((1.2217 - atan(-q.x, q.y)) / sp, a / sp + 0.5, top); on = step(-0.004, f) * step(f, 1.004);
        w = (bd(0.7935, 0.0065) + tk(5.0, 1.1) * bd(0.78, 0.04)) * on;
        z = bd(0.7935, 0.0185) * on;
        rd = z * step(mix(u_wf.w, u_wf.z, top), f) + mk(mix(u_wf.y, u_wf.x, top), 2.2) * bd(0.775, 0.085);
        o = z * step(f, u_wg.w) * (1.0 - top); C = u_c4.rgb;
        // the thermometer (its stem, bulb and three ticks) over two waves
        vec2 v = u + vec2(0.455, 0.03);
        float wy = v.y - 0.012 * sin(v.x * 70.0);
        w += cov(min(cp((v + vec2(0.0, 0.07)).yx, 0.056, 0.015), length(v) - 0.038) * R)
            + cov(bx(vec2(v.x - 0.034, mod(v.y + 0.125, 0.034) - 0.017), vec2(0.013, 0.004)) * R + (step(-0.03, v.y) + step(v.y, -0.125)) * 9.0)
            + cov((min(abs(wy - 0.08), abs(wy - 0.12)) - 0.006) * R) * step(abs(v.x), 0.13);
    } else {
        // boost, -2..2 bar
        w = (bd(0.801, 0.006) + tk(4.0, 1.5) * bd(0.8025, 0.0425) + tk(100.0, 0.8) * bd(0.83, 0.018) * step(f, D.w)) * on;
        rd = bd(0.825, 0.01) * step(0.75, f) * on + mk(D.w, 2.6) * bd(0.82, 0.06);
        // - and + at the ends, the turbo (two rings and its outlet), the hairline under the value, five dots (the first filled, the rest rings)
        vec2 m = vec2(abs(u.x) - 0.475, u.y - 0.46), v = u - vec2(-0.13, -0.28), dq = u - vec2(0.0, 0.83);
        float k = clamp(floor(dq.x / 0.107 + 2.5), 0.0, 4.0), dd = length(dq - vec2((k - 2.0) * 0.107, 0.0)) * R, s = step(0.5, k);
        w += cov(bx(m, vec2(0.03, 0.005)) * R) + cov(bx(m, vec2(0.005, 0.03)) * R) * step(0.0, q.x)
            + cov(abs(length(v) - 0.042) * R - 0.9) + cov(abs(length(v) - 0.016) * R - 0.8) + cov(bx(v - vec2(0.026, -0.036), vec2(0.022, 0.009)) * R)
            + cov(bx(u - vec2(0.0, 0.21), vec2(0.075, 0.0035)) * R) * 0.6
            + mix(cov(dd - R * 0.026), cov(abs(dd - R * 0.023) - 0.7) * 0.6, s);
    }
    vec4 acc = vec4(0.0);
    put(acc, u_c0.rgb, w);
    put(acc, C, o);
    put(acc, u_c1.rgb, rd);
    acc *= u_we.w;
    finish(acc, u_t.y);
}
