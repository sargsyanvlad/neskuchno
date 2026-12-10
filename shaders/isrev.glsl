// Neskuchno ID8 SPORT, the rev bar and the gauges (Dec 6 2026, after the owner's picture "ID8 Sport", in Neskuchno's own drawing):
//   the rev bar: a tall bar leaning right, its outer line (with a glow) and an inner one on the left; lit red from the foot up to the rpm in
//     fine lines, warmer past the (predicted) limit, paler near the shift point and white in the shift flash, a white line at the rpm across the stripe; above it dark red in wavy lines that fade to
//     the right; a red stripe on its right with a tick at each thousand left of it (the numerals are text layers); a red line along its foot
//     and one under it, a red line over its top that fades to the left;
//   a hairline on the right; the coolant and fuel gauges: two slanted bars in segments, lit from the foot (their numbers are text layers),
//   in whole segments, the coolant's red past its hot end; without a value an empty dim track in a dim outline; a thermometer in waves and a
//   fuel pump beside them.
//   0.14.0: the power's and the torque's bars where the widget was (their numbers are text layers): each from the widget's leaning edge (262 px
//   right of the bar's outer line) to the hairline's right end, in segments that lean as the rest, lit white to its share; without a value
//   the dim track only.
// Small and without a loop or a texture read; every other look gives it a 1 px rectangle.
uniform vec4 u_ra;   // the layer's alpha, the rpm (fraction of the scale, -1: none), the (predicted) limit (fraction), the shift cue 0..1
uniform vec4 u_rb;   // the bar's outer line: its x at the foot, the foot's y, the top's y; the lean (px right per px up)
uniform vec4 u_rc;   // the scale: its 0's y, its top's y, its steps (thousands); the hairline's y
uniform vec4 u_g0;   // the coolant gauge: its left edge's x at its foot, the foot's y, the top's y, its fill (fraction, whole sevenths, -1: none)
uniform vec4 u_g1;   // the fuel gauge, likewise
uniform vec4 u_gz;   // the coolant's hot end (fraction, a segment's edge), the gauges' width, the hairline's left and right x
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_pw;   // 0.14.0: the power's and the torque's shares (0..1, -1: none), their bars' middle y

float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

// a gauge: its outline (its right edge bright; dim without a value), its segments (lit to its fill, whole segments (the model's), red past hot
// (a segment's edge); without a value the empty dim track, never a mark that would read as a level); returns p from its icon's middle
// (46 px left of it, 50 over the foot), x0.8
vec2 gauge(inout vec4 acc, vec2 p, vec4 g, float k, float hot) {
    float h = g.y - g.z, t = (g.y - p.y) / h, w = u_gz.y, u = p.x - g.x - (g.y - p.y) * k;
    float d = max(abs(u - w * 0.5) - w * 0.5, abs(t - 0.5) * h - h * 0.5), lit = step(t, g.w);
    put(acc, u_c0.rgb * (0.5 + 0.5 * step(w * 0.5, u)) * (0.4 + 0.6 * step(-0.5, g.w)), cov(abs(d) - 0.7));
    vec3 c = mix(vec3(0.12), u_c0.rgb * (0.55 + 0.45 * u / w), lit);
    put(acc, mix(c, u_c1.rgb, step(hot, t) * lit), cov(d + 3.0) * step(2.5, fract(t * 7.0) * h / 7.0));
    return (p - vec2(g.x + 50.0 * k - 46.0, g.y - 50.0)) * 0.8;
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    vec3 R = u_c1.rgb, ink = u_c0.rgb;
    float k = u_rb.w, nk = inversesqrt(1.0 + k * k);
    // the rev bar: u is px right of its outer line, s the scale's fraction at this height
    float u = p.x - u_rb.x - (u_rb.y - p.y) * k, H = u_rc.x - u_rc.y, s = (u_rc.x - p.y) / H, rpm = u_ra.y;
    float inY = step(u_rb.z, p.y) * step(p.y, u_rb.y), lit = step(0.0, rpm) * step(s, rpm), fx = step(24.0, u) * step(u, 156.0) * inY;
    put(acc, R, exp(-abs(u) * nk / 7.0) * 0.45 * inY);
    put(acc, R + vec3(0.0, 0.23, 0.17), cov(abs(u) * nk - 1.1) * inY);
    put(acc, R * 0.8, cov(abs(u - 22.0) * nk - 0.6) * inY);
    put(acc, R * (0.17 + 0.13 * sin(p.y * 1.5 + 2.0 * sin(u * 0.12))), fx * sstep(150.0, 100.0, u) * (1.0 - lit));
    put(acc, mix(R * (0.9 + 0.1 * sin(p.y * 1.7)) + step(u_ra.z, s) * vec3(0.0, 0.25, 0.2), vec3(1.0), u_ra.w * u_ra.w * u_ra.w * 0.6), fx * lit);
    put(acc, R, (cov(abs(u - 173.5) * nk - 6.0) + exp(-abs(u - 173.5) * nk / 8.0) * 0.35) * inY);
    float ts = s * u_rc.z, dk = abs(ts - floor(ts + 0.5)) * H / u_rc.z;
    put(acc, R, cov(dk - 1.4) * step(134.0, u) * step(u, 158.0) * step(-0.02, s) * step(s, 1.02) * (1.0 - lit));
    put(acc, ink, cov(abs(s - rpm) * H - 3.5) * step(20.0, u) * step(u, 181.0) * step(0.0, rpm) * inY);
    put(acc, R, cov(abs(p.y - u_rb.y) - 1.2) * step(0.0, u) * step(u, 160.0));
    float yf = abs(p.y - u_rb.y - 14.0), yt = abs(p.y - u_rb.z + 3.5), xr = u_rb.x + (u_rb.y - u_rb.z) * k + 175.0;
    put(acc, R, (cov(yf - 1.0) + exp(-yf / 3.0) * 0.5) * sstep(-8.0, 36.0, u) * sstep(190.0, 140.0, u));
    put(acc, R, (cov(yt - 1.0) + exp(-yt / 3.0) * 0.5) * sstep(xr - 370.0, xr - 150.0, p.x) * step(p.x, xr));
    // the hairline
    // and under it (0.14.0) the power's and the torque's bars: b the lower one (the torque's), w px right of the widget's edge, lit to the share
    // of its length (the hairline's colour over y u_rc.w + 9)
    float b = step((u_pw.z + u_pw.w) * 0.5, p.y), w = u - 262.0, e = u_gz.w - p.x;       // (e: px left of the hairline's right end)
    put(acc, ink * mix(max(0.13, step(w, mix(u_pw.x, u_pw.y, b) * (e + w))), 0.4, step(p.y, u_rc.w + 9.0)),
        cov(abs(p.y - u_rc.w) - 0.6) * sstep(u_gz.z, u_gz.z + 40.0, p.x) * sstep(0.0, 40.0, e)
        + cov(abs(p.y - mix(u_pw.z, u_pw.w, b)) - 3.0) * step(0.0, w * e) * step(2.5, mod(w, 11.0)));
    // the gauges and their icons: a thermometer (stem, bulb) over two waves; a fuel pump (body, window, hose)
    vec2 v = gauge(acc, p, u_g0, k, u_gz.x), f = gauge(acc, p, u_g1, k, 2.0);
    float wy = v.y - 1.5 * sin(v.x * 0.7);
    put(acc, ink, cov(min(sdBox(v + vec2(0.0, 5.0), vec2(2.2, 9.5), 2.2), length(v - vec2(0.0, 6.0)) - 4.2))
        + cov(min(abs(wy - 13.0), abs(wy - 17.5)) - 0.8) * step(abs(v.x), 15.0));
    put(acc, ink, cov(sdBox(f + vec2(3.0, 0.0), vec2(7.0, 11.0), 1.5)) + cov(min(min(seg(f, vec2(4.0, -7.0), vec2(9.0, -4.0)), max(abs(f.x - 9.0), abs(f.y - 1.5) - 5.5)),
        seg(f, vec2(9.0, 7.0), vec2(6.5, 9.5))) - 1.0));
    put(acc, vec3(0.0), cov(sdBox(f + vec2(3.0, 5.0), vec2(4.5, 3.5), 1.0)));
    acc *= u_ra.x;
    finish(acc, u_t.y);
}
