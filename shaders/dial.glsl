// Neskuchno dial, 0.2.1 (the light version of the ribbon gauge). A centre line of 12 knots (a Catmull-Rom spline, two coordinates
// packed in one float each) carries a dark channel with a lit part, two stacked tapered metal plates with hairline edges, ticks
// and numerals, as in the APEX prototype. Drawn twice: the tach (rpm) on the left and the speedometer (0.3.0) on the right, both
// with a lit lane up to the needle. The engine blends the uniforms between drive modes, so the ribbon morphs. 0.3.0 dropped the
// window mask (the background has no windows any more; shared/visible.js says why).
// The position along the line, idx, runs 0..70 (one step per 100 rpm); s is the signed distance to the line, + outwards.
//
// What 0.2.1 took out, because 0.2.0's version of this shader blanked the cluster on its first run (the cost is "loop load" in
// docs/BUDGET.md): the shadow passes, the coolant / oil lane loop, the third plate, the 15-span spline refinement (every pixel
// ran a Newton search on every span) and the 8-numeral spline loop; the spline has 12 knots, not 16. Per pixel there is now one
// cheap pass over the 11 chords of the knot polygon, one refinement on the nearest chord's span (3 Gauss-Newton steps), no break,
// no texture read in a loop.
//
// Precision: the knots are packed as round(2 x) * 4096 + round(2 y), up to 2^24, so they need a true fp32 `highp` float
// (24 bit mantissa; common.glsl declares `precision highp float`, a driver without it refuses the shader and the app drops
// everything). A highp with a shorter mantissa would scramble the ribbon. Checked only in a software renderer, not on the car.
uniform vec4 u_k0;   // knots 0..3, each packed as round(2 x) * 4096 + round(2 y)
uniform vec4 u_k1;   // knots 4..7
uniform vec4 u_k2;   // knots 8..11
uniform vec4 u_cA;   // colour A (rgb), channel half width px
uniform vec4 u_cB;   // colour B (rgb), lit fraction of the channel
uniform vec4 u_cC;   // colour C = red zone (rgb), gap between segments 0..1
uniform vec4 u_cI;   // ink (rgb), segment slant px
uniform vec4 u_cP;   // plate (rgb), unlit segment alpha
uniform vec4 u_s0;   // channel alpha, tick alpha, tick length px, numeral alpha
uniform vec4 u_s1;   // numeral cap height px, numeral offset px (+ outwards), plate band, plate taper
uniform vec4 u_s2;   // plate outer pad factor, corner sharpness 0..1, normal side (+1 / -1), no lane (1: no lit lane, no needle)
uniform vec4 u_s3;   // the design: halo (soft shadow round the outer plate) 0..0.5, glow round the lit part 0..0.6, plates 2 / 3, hairline brightness
uniform vec4 u_d0;   // lit tip idx, -, red zone start idx, -
uniform vec4 u_d1;   // predicted limit idx, shift flash 0..1, colour A to B idx, colour B to C idx
vec2 q[14];
vec2 hm(vec2 a, vec2 b, vec2 m, vec2 n, float t) {
    float t2 = t * t, t3 = t2 * t;
    return a * (2.0 * t3 - 3.0 * t2 + 1.0) + m * (t3 - 2.0 * t2 + t) + b * (3.0 * t2 - 2.0 * t3) + n * (t3 - t2);
}
vec2 dh(vec2 a, vec2 b, vec2 m, vec2 n, float t) {
    float t2 = t * t;
    return a * (6.0 * t2 - 6.0 * t) + m * (3.0 * t2 - 4.0 * t + 1.0) + b * (6.0 * t - 6.0 * t2) + n * (3.0 * t2 - 2.0 * t);
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 h0 = floor(u_k0 / 4096.0), h1 = floor(u_k1 / 4096.0), h2 = floor(u_k2 / 4096.0);
    vec4 l0 = u_k0 - h0 * 4096.0, l1 = u_k1 - h1 * 4096.0, l2 = u_k2 - h2 * 4096.0;
    q[1] = vec2(h0.x, l0.x) * 0.5; q[2] = vec2(h0.y, l0.y) * 0.5; q[3] = vec2(h0.z, l0.z) * 0.5; q[4] = vec2(h0.w, l0.w) * 0.5;
    q[5] = vec2(h1.x, l1.x) * 0.5; q[6] = vec2(h1.y, l1.y) * 0.5; q[7] = vec2(h1.z, l1.z) * 0.5; q[8] = vec2(h1.w, l1.w) * 0.5;
    q[9] = vec2(h2.x, l2.x) * 0.5; q[10] = vec2(h2.y, l2.y) * 0.5; q[11] = vec2(h2.z, l2.z) * 0.5; q[12] = vec2(h2.w, l2.w) * 0.5;
    q[0] = 2.0 * q[1] - q[2];
    q[13] = 2.0 * q[12] - q[11];
    float hw = u_cA.a, band = u_s1.z, sharp = u_s2.y, tl = u_s0.z;
    float reach = hw + max(88.0 * band * u_s2.x + 68.0 * u_s3.x, 64.0) + 50.0 * u_s3.y + 6.0;   // plates, halo, glow, ticks, numerals end within this
    float best = 1e4, jb = 0.0;
    vec2 sa = q[1], sb = q[2], sm = q[0], sn = q[3];
    for (int i = 0; i < 11; i++) {                                       // nearest chord of the knot polygon; keeps that span's four knots
        vec2 a = q[i + 1], ab = q[i + 2] - a;
        float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1.0), 0.0, 1.0);
        float d = length(p - a - ab * t);
        if (d < best) { best = d; jb = float(i); sa = a; sb = a + ab; sm = q[i]; sn = q[i + 3]; }
    }
    if (best > reach) { gl_FragColor = vec4(0.0); return; }
    // the true curve on that one span (the two end spans run a little beyond the knots, for the end caps): Gauss-Newton on the distance,
    // started from the chord's foot point; P and D are those of the last but one step (the step after them is below 0.001 of a span)
    vec2 ab = sb - sa;
    vec2 m = mix((sb - sm) * 0.5, ab, sharp), n = mix((sn - sa) * 0.5, ab, sharp);
    float ex = 0.3 * (1.0 - sharp);                                      // a smooth span may run past its knots a little, so that the choice of span leaves no step
    float lo = jb < 0.5 ? -0.6 : -ex, hi = jb > 9.5 ? 1.6 : 1.0 + ex;
    float t = clamp(dot(p - sa, ab) / max(dot(ab, ab), 1.0), lo, hi);
    vec2 P = sa, D = ab;
    for (int k = 0; k < 3; k++) {
        P = hm(sa, sb, m, n, t); D = dh(sa, sb, m, n, t);
        t = clamp(t - dot(P - p, D) / max(dot(D, D), 1.0), lo, hi);
    }
    float dl = max(length(D), 0.001);
    vec2 T = D / dl, w = p - P;
    float spd = max(dl * 0.1571429, 0.5);                                // px per idx step (70 / 11 idx per span)
    float ix = (jb + t) * 6.3636364;
    vec2 N = u_s2.z * vec2(T.y, -T.x);
    float kap = dot((6.0 - 12.0 * t) * ab + (6.0 * t - 4.0) * m + (6.0 * t - 2.0) * n, N) / max(dot(D, D), 1.0);   // curvature, + where the line bends away from N
    float s = dot(w, N) < 0.0 ? -length(w) : length(w);
    float gv = abs(dot(p, vec2(1920.0, 720.0)) / 2102400.0 - 1.0);       // 1 at the panel's top-left / bottom-right corners, 0 along the other diagonal
    float eg = (0.1 + 0.5 * gv) * u_s3.w;                                // brightness of the hairlines: a streak of light along the panel diagonal
    float dcap = max(-ix * spd, (ix - 70.0) * spd);
    vec4 acc = vec4(0.0);
    if (band > 0.02) {                                                   // two plates, widest first
        vec3 plate = u_cP.rgb * 0.62, plateHi = u_cP.rgb;
        float e9 = clamp(min(ix, 70.0 - ix) / 9.0, 0.0, 1.0);
        float tp = 1.0 - u_s1.w * (1.0 - e9 * e9 * (3.0 - 2.0 * e9) * 0.82);
        float np = u_s3.z;                                                   // 2 plates (88 / 46 px out) or 3 (88 / 60 / 32)
        for (int k = 0; k < 3; k++) {
            float kf = float(k), on = step(kf + 0.5, np);
            float ho = (hw + (88.0 - (70.0 - 14.0 * np) * kf) * band * u_s2.x) * tp, hi2 = (hw + (26.0 - 9.0 * kf) * band) * tp;
            float d = max(max(s - ho, -s - hi2), dcap);
            if (k == 0) put(acc, vec3(0.0), u_s3.x * exp(-max(d, 0.0) / 14.0) * (1.0 - cov(d)) * sstep(16.0, 4.0, dcap));   // the halo: a soft shadow round the plates, gone past the ends
            put(acc, mix(plate, plateHi, gv), cov(d) * (0.5 + (0.66 - 0.12 * np) * kf) * on);
            put(acc, vec3(1.0), cov(abs(d) - 0.6) * eg * 0.55 * on);
        }
    }
    float chan = u_s0.x;
    float dC = max(abs(s) - hw, dcap);
    float inR = cov(dcap);
    if (chan > 0.01) put(acc, vec3(0.0196, 0.0235, 0.0275) * (1.0 + 2.9 * (1.0 - gv)), cov(dC) * chan);
    // segments: quads between idx steps, a gap between them, the outer edge sheared by `slant` px along the line
    float gap = u_cC.a;
    float jx = ix - u_cI.a * clamp((s + hw) / (2.0 * hw), 0.0, 1.0) / spd;
    float seg = cov((abs(fract(jx) - 0.5) - (0.5 - gap * 0.5)) * spd - 2.0 * step(gap, 0.04));
    vec3 inkc = u_cI.rgb;
    put(acc, inkc, cov(dC) * seg * u_cP.a * step(0.0, 70.0 - jx) * step(0.0, jx));
    if (u_s2.w < 0.5) {                                                  // the lit lane (rpm on the left, speed on the right)
        float tip = u_d0.x, red = u_d0.z, pr = u_d1.x;
        vec3 amber = vec3(1.0, 0.72, 0.18);
        float lw = abs(s) - hw * u_cB.a;
        float lane = cov(max(lw, dcap)) * seg;
        vec3 col = jx < u_d1.z ? u_cA.rgb : (jx < u_d1.w ? u_cB.rgb : u_cC.rgb);
        col = mix(col, amber, step(pr, jx) * step(jx, red) * 0.8);
        float on = clamp((tip - jx) * spd * 0.034, 0.0, 1.0) * step(0.0, jx);        // fades in over the last 30 px: a soft end (0.6.0)
        bool lim = pr < red - 0.5;
        float strip = red < 69.9 ? step(lim ? pr : red, jx) * 0.5 : 0.0;   // the unlit part of the lane beyond the predicted limit / the ceiling
        col = mix(lim ? amber : u_cC.rgb, mix(col, vec3(1.0), step(tip - 10.0, jx) * u_d1.y * 0.9), on);
        put(acc, col, exp(-max(lw, 0.0) / 10.0) * on * u_s3.y);           // the glow round the lit part (under the lane, drawn next)
        put(acc, col, lane * max(on, strip));
    }
    put(acc, vec3(1.0), cov(abs(s - hw) - 0.7) * eg * clamp(band, 0.0, 1.0) * inR);   // hairline on the channel's outer edge
    // ticks inside the channel: every 2 steps, longer and wider at every 10
    if (u_s0.y > 0.02) {
        float maj = cov(abs(fract(ix * 0.1 + 0.5) - 0.5) * 10.0 * spd - 1.1);
        float tk = tl * mix(0.42, 1.0, maj), inn = -s - hw - 4.0;       // inn: px inwards of the tick start
        put(acc, inkc, cov(abs(fract(ix * 0.5 + 0.5) - 0.5) * 2.0 * spd - 0.6 - 0.5 * maj) * cov(abs(inn - 0.5 * tk) - 0.5 * tk) * mix(0.55, 1.0, maj) * u_s0.y * inR);
    }
    if (u_s0.w > 0.02) {                                                 // the nearest numeral 0..7 (at idx 10 k), upright, one glyph per pixel
        float k = clamp(floor(ix * 0.1 + 0.5), 0.0, 7.0), ds = (k * 10.0 - ix) * spd, ph = ds * kap;
        // the pixel's offset from the numeral's centre: the circle of the local curvature through the pixel's foot point, the numeral's foot point
        // being ds px along it (so the glyph keeps its size on the inner side of a tight bend)
        vec2 v = (s - u_s1.y * cos(ph) - 0.5 * kap * ds * ds) * N - (ds * (1.0 - ph * ph / 6.0) - u_s1.y * sin(ph)) * T;
        put(acc, inkc, cov(-digit(v, k, u_s1.x / 145.0)) * u_s0.w);         // u_s0.w: the numerals' alpha, times the design's numInk
    }
    if (tl > 1.0 && u_s2.w < 0.5) {                                      // the needle across the channel at the lit tip
        float mL = tl * 0.7;
        put(acc, u_cB.rgb, cov(max(abs((ix - u_d0.x) * spd) - 0.8 - 0.05 * mL, max(-hw - 0.35 * mL - s, s - hw - mL))) * step(0.0, u_d0.x - 0.01));
    }
    finish(acc, clamp(u_t.y * 1.7 - clamp(ix, 0.0, 70.0) / 100.0, 0.0, 1.0));
}
