// Neskuchno dial: a "ribbon" gauge. A centre line of 16 knots (a Catmull-Rom spline, two coordinates packed in one float
// each) carries a dark channel with a lit part, three stacked tapered metal plates around it, tick marks and numerals,
// as in the APEX prototype. Drawn twice: tach (rpm) on the left and coolant / oil lanes on the right. The engine blends
// the uniforms between drive modes, so the ribbon morphs. Nothing is painted inside the factory zones (window mask).
// The position along the line, idx, runs 0..70 (one step per 100 rpm); s is the signed distance to the line, + outwards.
uniform vec4 u_k0;   // knots 0..3, each packed as round(2 x) * 4096 + round(2 y)
uniform vec4 u_k1;   // knots 4..7
uniform vec4 u_k2;   // knots 8..11
uniform vec4 u_k3;   // knots 12..15
uniform vec4 u_cA;   // colour A (rgb), channel half width px
uniform vec4 u_cB;   // colour B (rgb), lit fraction of the channel
uniform vec4 u_cC;   // colour C = red zone (rgb), gap between segments 0..1
uniform vec4 u_cI;   // ink (rgb), segment slant px
uniform vec4 u_cP;   // plate (rgb), unlit segment alpha
uniform vec4 u_s0;   // channel alpha, tick alpha, tick length px, numeral alpha
uniform vec4 u_s1;   // numeral cap height px, numeral offset px (+ outwards), plate band, plate taper
uniform vec4 u_s2;   // plate outer pad factor, corner sharpness 0..1, normal side (+1 / -1), lanes (0 tach, 1 coolant + oil)
uniform vec4 u_d0;   // lit tip idx (lane 1), lit tip idx (lane 2), red zone start idx (lane 1), (lane 2)
uniform vec4 u_d1;   // predicted limit idx, shift flash 0..1, colour A to B idx, colour B to C idx
vec2 q[18];
vec2 unpk(float v) { float x = floor(v / 4096.0); return vec2(x, v - x * 4096.0) * 0.5; }
vec2 hm(vec2 a, vec2 b, vec2 m, vec2 n, float t) {
    float t2 = t * t, t3 = t2 * t;
    return a * (2.0 * t3 - 3.0 * t2 + 1.0) + m * (t3 - 2.0 * t2 + t) + b * (3.0 * t2 - 2.0 * t3) + n * (t3 - t2);
}
vec2 dh(vec2 a, vec2 b, vec2 m, vec2 n, float t) {
    float t2 = t * t;
    return a * (6.0 * t2 - 6.0 * t) + m * (3.0 * t2 - 4.0 * t + 1.0) + b * (6.0 * t - 6.0 * t2) + n * (3.0 * t2 - 2.0 * t);
}
vec2 ddh(vec2 a, vec2 b, vec2 m, vec2 n, float t) {
    return a * (12.0 * t - 6.0) + m * (6.0 * t - 4.0) + b * (6.0 - 12.0 * t) + n * (6.0 * t - 2.0);
}
// factory windows (zones plus 6 px)
float windows(vec2 p) {
    return min(min(sdBox(p - vec2(960.0, 56.0), vec2(236.0, 78.0), 20.0), sdBox(p - vec2(1534.0, 358.0), vec2(134.0, 102.0), 18.0)),
               sdBox(p - vec2(1845.0, 217.5), vec2(81.0, 53.5), 14.0));
}
float edgeA(float g) { return g < 0.5 ? mix(0.62, 0.1, g * 2.0) : mix(0.1, 0.5, g * 2.0 - 1.0); }

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    q[1] = unpk(u_k0.x); q[2] = unpk(u_k0.y); q[3] = unpk(u_k0.z); q[4] = unpk(u_k0.w);
    q[5] = unpk(u_k1.x); q[6] = unpk(u_k1.y); q[7] = unpk(u_k1.z); q[8] = unpk(u_k1.w);
    q[9] = unpk(u_k2.x); q[10] = unpk(u_k2.y); q[11] = unpk(u_k2.z); q[12] = unpk(u_k2.w);
    q[13] = unpk(u_k3.x); q[14] = unpk(u_k3.y); q[15] = unpk(u_k3.z); q[16] = unpk(u_k3.w);
    q[0] = 2.0 * q[1] - q[2];
    q[17] = 2.0 * q[16] - q[15];
    float hw = u_cA.a, band = u_s1.z, sharp = u_s2.y;
    float best = 1e4, jb = 0.0, tb = 0.0;
    for (int i = 0; i < 15; i++) {                                       // nearest chord of the knot polygon
        vec2 a = q[i + 1], ab = q[i + 2] - a;
        float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1.0), i == 0 ? -0.6 : 0.0, i == 14 ? 1.6 : 1.0);
        float d = length(p - a - ab * t);
        if (d < best) { best = d; jb = float(i); tb = t; }
    }
    if (best > hw + 88.0 * band * u_s2.x + 50.0) { gl_FragColor = vec4(0.0); return; }
    float dm = 1e4, ix = 0.0, spd = 1.0;
    vec2 bP = p, T = vec2(1.0, 0.0);
    for (int i = 0; i < 15; i++) {                                       // refine on the true curve: this span and a neighbour
        float dj = float(i) - jb;
        if (abs(dj) < 0.5 || (dj < -0.5 && dj > -1.5 && tb < 0.3) || (dj > 0.5 && dj < 1.5 && tb > 0.7)) {
            vec2 a = q[i + 1], b = q[i + 2], ab = b - a;
            vec2 m = mix((b - q[i]) * 0.5, ab, sharp), n = mix((q[i + 3] - a) * 0.5, ab, sharp);
            float lo = i == 0 ? -0.6 : 0.0, hi = i == 14 ? 1.6 : 1.0;
            float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1.0), lo, hi);
            for (int k = 0; k < 3; k++) {
                vec2 D = dh(a, b, m, n, t);
                float den = max(dot(D, D) + dot(hm(a, b, m, n, t) - p, ddh(a, b, m, n, t)), 0.3 * dot(D, D));
                t = clamp(t - dot(hm(a, b, m, n, t) - p, D) / max(den, 1.0), lo, hi);
            }
            vec2 P = hm(a, b, m, n, t), D = dh(a, b, m, n, t);
            float d = length(p - P);
            if (d < dm) { dm = d; bP = P; ix = (float(i) + t) * 4.6666667; T = D / max(length(D), 0.001); spd = max(length(D) * 0.2142857, 0.5); }
        }
    }
    vec2 N = u_s2.z * vec2(T.y, -T.x);
    float s = (dot(p - bP, N) < 0.0 ? -1.0 : 1.0) * dm;
    float gt = dot(p, vec2(1920.0, 720.0)) / 4204800.0;
    float dcap = max(-ix * spd, (ix - 70.0) * spd);
    vec4 acc = vec4(0.0);
    vec3 plate = u_cP.rgb * 0.62, plateHi = u_cP.rgb;
    float e9 = clamp(min(ix, 70.0 - ix) / 9.0, 0.0, 1.0);
    float tp = 1.0 - u_s1.w * (1.0 - e9 * e9 * (3.0 - 2.0 * e9) * 0.82);
    if (band > 0.02) {
        for (int k = 0; k < 3; k++) {
            float kf = float(k);
            float ho = (hw + (88.0 - 30.0 * kf) * band * u_s2.x) * tp, hi = (hw + (26.0 - 8.5 * kf) * band) * tp;
            float d = max(max(s - ho, -s - hi), dcap);
            if (k < 2) put(acc, vec3(0.0), 0.6 * (1.0 - sstep(-24.0, 24.0, d - 14.0 * ((s - ho > -s - hi) ? 1.0 : -1.0) * N.y)));
            put(acc, mix(plate, plateHi, abs(2.0 * gt - 1.0)), cov(d) * (0.5 + 0.225 * kf));
            put(acc, vec3(1.0), cov(abs(d) - 0.6) * edgeA(gt) * 0.55);
        }
    }
    float chan = u_s0.x;
    float dC = max(abs(s) - hw, dcap);
    float inR = cov(dcap);
    if (chan > 0.01) {
        put(acc, vec3(0.0), 0.5 * chan * (1.0 - sstep(-12.0, 14.0, dC - 10.0 * (s < 0.0 ? -1.0 : 1.0) * N.y)));
        put(acc, mix(vec3(0.0196, 0.0235, 0.0275), vec3(0.078, 0.09, 0.106), 1.0 - abs(2.0 * gt - 1.0)), cov(dC) * chan);
    }
    // segments: quads between idx steps, a gap between them, the outer edge sheared by `slant` px along the line
    float gap = u_cC.a, slant = u_cI.a;
    float sh = slant * clamp((s + hw) / (2.0 * hw), 0.0, 1.0);
    float jx = ix - sh / spd;
    float fr = fract(jx);
    float seg = cov((abs(fr - 0.5) - (0.5 - gap * 0.5)) * spd - 2.0 * (1.0 - sstep(0.0, 0.08, gap)));
    float lh = hw * u_cB.a;
    vec3 inkc = u_cI.rgb;
    float inCh = cov(dC);
    put(acc, inkc, inCh * seg * u_cP.a * step(0.0, 70.0 - jx) * step(0.0, jx));
    vec3 amber = vec3(1.0, 0.72, 0.18);
    float flash = u_d1.y;
    for (int l = 0; l < 2; l++) {
        float two = u_s2.w;
        if (l == 1 && two < 0.5) break;
        float lhh = two > 0.5 ? max(0.9, lh * 0.5) : lh;
        float lcc = two > 0.5 ? (l == 0 ? 1.0 : -1.0) * lhh : 0.0;
        float tip = l == 0 ? u_d0.x : u_d0.y, red = l == 0 ? u_d0.z : u_d0.w;
        float dl = max(abs(s - lcc) - lhh, dcap);
        float lane = cov(dl) * seg;
        vec3 col = two > 0.5 ? (l == 0 ? u_cA.rgb : u_cB.rgb) : (jx < u_d1.z ? u_cA.rgb : (jx < u_d1.w ? u_cB.rgb : u_cC.rgb));
        if (two > 0.5) col = mix(col, u_cC.rgb, step(red, jx));
        if (two < 0.5) col = mix(col, amber, step(u_d1.x, jx) * step(jx, red) * 0.8);
        float on = cov((jx - tip) * spd) * step(0.0, jx);
        if (red < 69.9) put(acc, two > 0.5 ? u_cC.rgb : (u_d1.x < red - 0.5 ? amber : u_cC.rgb), lane * step(two > 0.5 ? red : (u_d1.x < red - 0.5 ? u_d1.x : red), jx) * (1.0 - on) * (two > 0.5 ? 0.25 : 0.5));
        put(acc, col, lane * on);
        if (l == 0 && flash > 0.01) put(acc, vec3(1.0), lane * on * step(tip - 10.0, jx) * flash * 0.9);
    }
    if (u_s0.x > 0.01 || band > 0.02) {
        float ed = clamp(band, 0.0, 1.0);
        put(acc, vec3(1.0), cov(abs(s - hw) - 0.7) * edgeA(gt) * ed * inR);
        put(acc, vec3(0.0), cov(abs(s + hw) - 0.7) * 0.68 * ed * inR);
    }
    // ticks inside the channel: every 2 steps, longer at 5, longest at 10
    float tl = u_s0.z;
    if (u_s0.y > 0.02) {
        float inn = -s - hw - 4.0;                                       // px inwards of the tick start
        float dMaj = abs(fract(ix / 10.0 + 0.5) - 0.5) * 10.0 * spd;
        float dMid = abs(fract((ix - 5.0) / 10.0 + 0.5) - 0.5) * 10.0 * spd;
        float dMin = abs(fract(ix / 2.0 + 0.5) - 0.5) * 2.0 * spd;
        float tk = max(cov(dMaj - 1.1) * cov(abs(inn - 0.5 * tl) - 0.5 * tl),
                       max(cov(dMid - 0.6) * cov(abs(inn - 0.35 * tl) - 0.35 * tl), cov(dMin - 0.6) * cov(abs(inn - 0.21 * tl) - 0.21 * tl) * 0.55 / max(u_s0.y, 0.55)));
        put(acc, inkc, tk * u_s0.y * cov(max(-ix * spd, (ix - 70.0) * spd) - 0.5));
    }
    if (u_s0.w > 0.02) {                                                  // numerals 0..7 at idx 10 k, upright, inside the channel
        for (int k = 0; k < 8; k++) {
            if (abs(float(k) * 10.0 - ix) < 7.0) {
                vec2 a = q[2 * k + 1], b = q[2 * k + 2], ab = b - a;
                vec2 m = mix((b - q[2 * k]) * 0.5, ab, sharp), n = mix((q[2 * k + 3] - a) * 0.5, ab, sharp);
                float t = float(k) / 7.0;
                vec2 P = hm(a, b, m, n, t), D = dh(a, b, m, n, t);
                vec2 C = P + u_s2.z * vec2(D.y, -D.x) / max(length(D), 0.001) * u_s1.y;
                float dd = digit(p - C, float(k), u_s1.x / 145.0);
                put(acc, inkc * 0.7, cov(-dd) * u_s0.w);
            }
        }
    }
    float mL = tl * 0.7;
    if (mL > 0.5) {                                                       // the needle across the channel at the lit tip
        float du = (ix - u_d0.x) * spd, w2 = 1.0 + 0.1 * mL;
        float a0 = -(hw + mL * 0.35), a1 = hw + mL;
        float ww = mix(w2, w2 * 0.5, clamp((s - a0) / (a1 - a0), 0.0, 1.0));
        put(acc, inkc, cov(max(abs(du) - ww * 0.5, max(a0 - s, s - a1))) * step(0.0, u_d0.x - 0.01) * (u_s2.w < 0.5 ? 1.0 : 0.0));
    }
    acc.a *= sstep(0.0, 4.0, windows(p));
    finish(acc, clamp(u_t.y * 1.7 - clamp(ix, 0.0, 70.0) / 100.0, 0.0, 1.0));
}
