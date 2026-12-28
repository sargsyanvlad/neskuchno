// Neskuchno ID8 SPORT, the rev bar (Dec 6 2026, after the owner's picture "ID8 Sport"; 0.20.0 with its details; in Neskuchno's own drawing): a tall
//   bar leaning right. From its left: a thin dark line, the outer line glowing with hot stretches along it, a dark red band, the inner line, the
//   dark hatching of fine wavy lines that fades to the right up to a thin line, a black strip with a tick at each thousand, the bright red stripe
//   with its glow (the numerals right of it are text layers). Lit red from the foot up to the rpm: fine lines over a red that deepens towards the
//   foot, warmer past the (predicted) limit, paler near the shift point and white in the shift flash, the stripe beside it dimmed; a white cursor
//   with a black outline at the rpm, across the stripe; an orange line inside the foot, a glowing line under it, one over the top that fades to
//   the left.
//   Right of it a hairline, bluish and brightest in its middle, and under it (0.14.0) the power's and the torque's bars (their numbers are text
//   layers): each from the widget's leaning edge (262 px right of the bar's outer line) to the hairline's right end, in segments that lean as
//   the rest, lit white to its share; without a value the dim track only. The gauges, until 0.20.0 here, are the isgauge layer's.
// Small and without a loop or a texture read; every other look gives it a 1 px rectangle.
uniform vec4 u_ra;   // the layer's alpha, the rpm (fraction of the scale, -1: none), the (predicted) limit (fraction), the shift cue 0..1
uniform vec4 u_rb;   // the bar's outer line: its x at the foot, the foot's y, the top's y; the lean (px right per px up)
uniform vec4 u_rc;   // the scale: its 0's y, its top's y, its steps (thousands); the hairline's y
uniform vec4 u_rh;   // the hairline's left and right x, -
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_pw;   // 0.14.0: the power's and the torque's shares (0..1, -1: none), their bars' middle y

void main() {
    vec2 px = u_box.xy + v_uv * u_box.zw, p = at(px);
    vec4 acc = vec4(0.0);
    vec3 R = u_c1.rgb, hot = vec3(1.0, 0.52, 0.32);
    float k = u_rb.w, nk = inversesqrt(1.0 + k * k);
    // u is px right of the bar's outer line, s the scale's fraction at this height, v px over the foot
    float v = u_rb.y - p.y, u = p.x - u_rb.x - v * k, H = u_rc.x - u_rc.y, s = (u_rc.x - p.y) / H, rpm = u_ra.y;
    float inY = step(u_rb.z, p.y) * step(p.y, u_rb.y), lit = step(0.0, rpm) * step(s, rpm);
    // the lines left of the hatching; the outer one's hot stretches (hl), the strongest in its middle
    float hl = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(v * 0.0135 - 1.6), 2.0);
    put(acc, R * 0.55, cov(abs(u + 13.0) * nk - 0.6) * inY * 0.55);
    put(acc, R, exp(-abs(u) * nk / 7.0) * 0.5 * inY);
    put(acc, R * 0.36 * sstep(20.0, 2.0, u), step(0.0, u) * step(u, 25.0) * inY);
    put(acc, mix(R + vec3(0.0, 0.14, 0.1), hot, hl), cov(abs(u) * nk - 1.4) * inY);
    put(acc, R * 0.85, (cov(abs(u - 22.6) * nk - 0.7) + cov(abs(u - 117.5) * nk - 0.5) * 0.5) * inY * (1.0 - lit));
    // the hatching: fine lines, a little askew and wavy, fading to the right
    float w = sin(p.y * 1.24 + u * 0.14 + 1.6 * sin(u * 0.09 + p.y * 0.031));
    put(acc, R * (0.13 + 0.2 * w * w * w), step(25.0, u) * step(u, 117.0) * inY * mix(1.0, 0.5, sstep(40.0, 117.0, u)) * (1.0 - lit));
    // the black strip, reddish towards the stripe, its ticks
    put(acc, R * 0.14 * sstep(118.0, 166.0, u) * sstep(118.0, 166.0, u), step(118.0, u) * step(u, 166.0) * inY);
    float ts = s * u_rc.z, dk = abs(ts - floor(ts + 0.5)) * H / u_rc.z, ti = step(-0.02, s) * step(s, 1.02) * (1.0 - lit);
    put(acc, R + vec3(0.0, 0.2, 0.18), cov(dk - 1.5) * step(128.0, u) * step(u, 156.0) * ti);
    // the stripe, dimmed beside the lit part, a faint mark on it at each thousand
    float ds = abs(u - 173.5) * nk;
    put(acc, R, (cov(ds - 6.0) * mix(1.0, 0.5, lit) + exp(-ds / 9.0) * 0.4) * inY);
    put(acc, R + vec3(0.0, 0.3, 0.27), cov(dk - 0.8) * cov(ds - 6.0) * ti * 0.55);
    // the lit part: g 0 at the foot .. 1 at the cursor (over at most 150 px)
    float g = clamp(v / clamp(v + (rpm - s) * H, 20.0, 150.0), 0.0, 1.0), ln = pow(0.5 + 0.5 * sin(p.y * 0.97), 3.0);
    vec3 fc = R * (0.46 + 0.54 * sqrt(g)) * (1.0 + 0.34 * ln * (1.05 - g)) + step(u_ra.z, s) * vec3(0.0, 0.25, 0.2);
    put(acc, mix(fc, vec3(1.0), u_ra.w * u_ra.w * u_ra.w * 0.6), cov(max(14.0 - u, u - 161.0) * nk) * inY * lit);
    put(acc, mix(R, hot, 0.75), cov(abs(v - 4.0) - 0.9) * step(3.0, u) * sstep(163.0, 120.0, u) * lit * (0.55 + 0.45 * hl));
    // the cursor
    float cu = max(abs(s - rpm) * H - 4.4, max(11.0 - u, u - 181.0) * nk), on = step(0.0, rpm);
    put(acc, vec3(0.0), cov(cu - 2.2) * on);
    put(acc, u_c0.rgb * (1.0 - 0.75 * cov(abs(u - 163.5) - 1.0)), cov(cu) * on);
    // the foot's line, the one under it and the one over the top, their middles hot
    float yf = abs(v + 14.0), yt = abs(v - u_rb.y + u_rb.z - 3.5), xr = p.x - u_rb.x - (u_rb.y - u_rb.z) * k - 181.0;
    put(acc, R * 0.6, cov(abs(v) - 0.8) * step(0.0, u) * step(u, 181.0));
    float fa = sstep(-10.0, 40.0, u) * sstep(190.0, 130.0, u), ta = sstep(-390.0, -190.0, xr) * step(xr, 0.0);
    put(acc, R, exp(-yf / 4.0) * 0.55 * fa + exp(-yt / 4.0) * 0.55 * ta);
    put(acc, mix(R, hot, fa * fa), cov(yf - 1.2) * fa);
    put(acc, mix(R, hot, exp(-abs(xr + 215.0) / 70.0)), cov(yt - 1.2) * ta);
    // the hairline
    float hx = abs(p.x - 0.5 * (u_rh.x + u_rh.y)) / (0.5 * (u_rh.y - u_rh.x)), hy = abs(p.y - u_rc.w);
    put(acc, vec3(0.62, 0.74, 0.9), (cov(hy - 0.7) * 0.85 + exp(-hy / 3.0) * 0.12) * (1.0 - hx * hx) * step(hx, 1.0));
    // the bars: b the lower one (the torque's), w px right of the widget's edge, lit to the share of its length; er: px left of the hairline's right end
    float b = step((u_pw.z + u_pw.w) * 0.5, p.y), wu = u - 262.0, er = u_rh.y - p.x;
    put(acc, u_c0.rgb * max(0.13, step(wu, mix(u_pw.x, u_pw.y, b) * (er + wu))), cov(abs(p.y - mix(u_pw.z, u_pw.w, b)) - 3.0) * step(0.0, wu * er) * step(2.5, mod(wu, 11.0)));
    finish(acc * u_ra.x, u_t.y * lamps(px));
}
