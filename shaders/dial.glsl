// Neskuchno dial: one metal band that follows a parametric curve, with up to two recessed tracks in it, the lit part of
// each, a hatched red zone, tick marks and numerals. Drawn twice (tach = left dial, aux = coolant / oil) with different
// uniforms; the engine blends the uniforms between drive modes, so the shape morphs.
uniform vec4 u_g0;   // cx, cy, rx, ry
uniform vec4 u_g1;   // n (superellipse exponent), a0 (rad, clockwise from 12), sweep (rad, < 0 counter-clockwise), band half-width px
uniform vec4 u_g2;   // skew, wave amplitude px, wave frequency, segment count (0 = continuous)
uniform vec4 u_k0;   // track 1: offset from the curve (px, + outwards), half-width px (0 = none), fill 0..1, valid 0/1
uniform vec4 u_k1;   // track 2: the same
uniform vec4 u_c0;   // accent (rgb), glow strength
uniform vec4 u_c1;   // hot / red-zone colour (rgb)
uniform vec4 u_c2;   // band tint (rgb), brushed finish amount
uniform vec4 u_c3;   // unlit groove (rgb), tick brightness
uniform vec4 u_c4;   // accent of track 2 (rgb)
uniform vec4 u_m;    // predicted limit t, red zone start t (track 1), shift cue 0..1, redline tint 0..1
uniform vec4 u_z;    // red zone start t of track 2, -, -, -
uniform vec4 u_n;    // numerals: count K (0 = none), cap height px, radial offset px, weight px

// radius of the curve at angle a; u = the angle travelled along the sweep (0..|sweep|): the wave runs along the sweep, so it
// has no seam at 6 o'clock
float rad(float a, float u) {
    float n = u_g1.x;
    float r = pow(pow(abs(sin(a)) / u_g0.z + 0.00001, n) + pow(abs(cos(a)) / u_g0.w + 0.00001, n), -1.0 / n);
    return r + u_g2.y * sin(u * u_g2.z);
}

// t: 0..1 along the sweep (> 1: in the gap), s: signed distance to the curve in px (+ outside), dir: outward direction
void curve(vec2 p, out float t, out float tc, out float s, out vec2 dir) {
    vec2 q = p - u_g0.xy;
    q.x += u_g2.x * q.y;
    float a = atan(q.x, -q.y);
    float sw = u_g1.z;
    float da = (a - u_g1.y) * sign(sw);
    da -= TAU * floor(da / TAU);
    float sa = abs(sw);
    t = da / sa;
    tc = t;
    float ac = a;
    float uc = da;
    if (t > 1.0) {
        bool e1 = da - sa < 0.5 * (TAU - sa);
        ac = e1 ? u_g1.y + sw : u_g1.y;
        tc = e1 ? 1.0 : 0.0;
        uc = e1 ? sa : 0.0;
    }
    float r = rad(ac, uc);
    float k = (rad(ac + 0.02, uc + 0.02) - r) / (0.02 * r);
    float d = length(q - r * vec2(sin(ac), -cos(ac))) / sqrt(1.0 + k * k);
    s = (length(q) > r || t > 1.0) ? d : -d;
    dir = q / max(length(q), 0.001);
}

// one track: groove, glow, lit part, red zone, head flare. k = (offset, half-width, fill, valid)
void track(inout vec4 acc, float t, float s, vec2 dir, float L, vec4 k, float zr, float pr, vec3 accent, float flash) {
    float so = s - k.x;
    float dT = abs(so) - k.y;
    float inR = step(t, 1.0);
    float on = cov((t - k.z) * L) * k.w;                                  // 1 behind the head
    float seg = 1.0;
    if (u_g2.w > 0.5) seg = cov(abs(fract(t * u_g2.w) - 0.5) * L / u_g2.w - (0.5 * L / u_g2.w - 1.5));
    put(acc, accent, exp(-max(dT, 0.0) / 11.0) * on * u_c0.a * inR * 0.36 * (1.0 + flash));
    float gA = cov(dT) * inR * seg;
    if (gA > 0.0) {
        float eg = -dT;
        vec3 g = u_c3.rgb * (1.0 - 0.5 * (1.0 - sstep(0.0, 4.0, eg)) * step(0.0, dot(dir * sign(so), vec2(-0.55, -0.83))));
        float zone = step(zr, t);
        float zp = step(pr, t) * (1.0 - zone);
        float hatch = step(0.5, fract((t * L + so) / 8.0));
        g = mix(g, vec3(1.0, 0.70, 0.16) * (0.16 + 0.24 * hatch), zp * 0.9);
        g = mix(g, u_c1.rgb * (0.20 + 0.30 * hatch), zone * 0.9);
        vec3 lit = mix(accent * 0.5, accent * 1.12, sstep(0.0, 1.0, t / max(k.z, 0.02)));
        lit = mix(lit, vec3(1.0, 0.72, 0.18), zp * 0.85);
        lit = mix(lit, u_c1.rgb * 1.1, max(zone, u_m.w * sstep(0.30, 1.0, t)));
        lit += vec3(0.55) * (1.0 - sstep(0.0, 34.0, (k.z - t) * L)) * k.w;
        g = mix(g, lit * (1.0 - 0.18 * sstep(0.0, 3.0, eg)), on);
        put(acc, g, gA);
        float hd = cov(abs((t - k.z) * L) - 1.3 - 1.2 * flash) * cov(abs(so) - k.y - 7.0) * k.w * step(0.003, k.z) * inR;
        put(acc, vec3(1.0, 0.97, 0.92), hd);
    }
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    float t, tc, s; vec2 dir;
    curve(p, t, tc, s, dir);
    float L = abs(u_g1.z) * 0.5 * (u_g0.z + u_g0.w);
    float bh = u_g1.w;
    float shown = clamp(u_t.y * 1.7 - min(t, 1.0) * 0.7, 0.0, 1.0);
    vec4 acc = vec4(0.0);
    vec2 ld = vec2(-0.55, -0.83);
    float dB = abs(s) - bh;
    float mi = min(u_k0.x - u_k0.y, u_k1.y > 0.5 ? u_k1.x - u_k1.y : 999.0) - 6.0;    // the metal's inner edge
    if (bh > 0.5 && dB < 1.0) {
        vec3 c;
        float ring = fract(sin(floor(s * 1.3 + 31.0) * 78.233) * 43758.5453);
        if (s > mi || t > 1.0) {                                                        // the metal rim around the track
            float eo = bh - s;
            float ei = t > 1.0 ? 999.0 : s - mi;
            float e = min(eo, ei);
            float sg = eo < ei ? 1.0 : -1.0;
            c = u_c2.rgb * (0.70 + 0.34 * sstep(0.0, 0.5 * (bh - mi), e) + 0.18 * dot(dir, ld));
            c *= 1.0 + u_c2.a * (ring - 0.5);
            float nl = dot(dir * sg, ld);
            c += vec3(0.85, 0.9, 1.0) * max(nl, 0.0) * (1.0 - sstep(0.0, 4.5, e)) * 0.60;
            c *= 1.0 - 0.55 * max(-nl, 0.0) * (1.0 - sstep(0.0, 4.5, e));
            c += vec3(0.8) * (1.0 - sstep(0.0, 1.1, e)) * (0.16 + 0.42 * max(nl, 0.0));
        } else {                                                                        // the dark glass face inside it
            float ef = mi - s;
            c = u_c3.rgb * 1.9 + vec3(0.006, 0.008, 0.012);
            c *= 1.0 - 0.6 * (1.0 - sstep(0.0, 9.0, ef)) * (0.5 + 0.5 * dot(-dir, ld));
            c += vec3(0.7, 0.78, 0.9) * (1.0 - sstep(0.0, 1.0, bh + s)) * 0.10;
        }
        put(acc, c, cov(dB));
    }
    track(acc, t, s, dir, L, u_k0, u_m.y, u_m.x, u_c0.rgb, u_m.z);
    if (u_k1.y > 0.5) track(acc, t, s, dir, L, u_k1, u_z.x, 2.0, u_c4.rgb, 0.0);
    float so = s - u_k0.x;
    float inn = -so - u_k0.y;                                             // px inwards of the track-1 groove
    float inR = step(t, 1.0);
    if (u_n.x > 0.5) {
        float kk = tc * u_n.x;
        float um = abs(fract(kk + 0.5) - 0.5) * L / u_n.x;
        float un = abs(fract(kk * 2.0 + 0.5) - 0.5) * L / (u_n.x * 2.0);
        float lit = step(t, u_k0.z) * u_k0.w;
        vec3 tcol = mix(vec3(0.72, 0.76, 0.82), u_c0.rgb, lit * 0.8);
        tcol = mix(tcol, u_c1.rgb, step(u_m.y, t));
        float tk = max(cov(abs(um) - 1.1) * cov(abs(inn - 9.0) - 6.0), cov(abs(un) - 0.7) * cov(abs(inn - 7.0) - 3.0));
        put(acc, tcol, tk * inR * u_c3.a);
        float k = clamp(floor(kk + 0.5), 0.0, u_n.x);
        float ak = u_g1.y + k / u_n.x * u_g1.z;
        vec2 uu = vec2(sin(ak), -cos(ak));
        vec2 P = uu * (rad(ak, abs(u_g1.z) * k / u_n.x) + u_k0.x + u_n.z);
        float sd = digit(p - u_g0.xy - vec2(P.x - u_g2.x * P.y, P.y), k, u_n.y / 145.0);
        float nl2 = step(k / u_n.x, u_k0.z + 0.001) * u_k0.w;
        vec3 nc = mix(vec3(0.60, 0.64, 0.70), vec3(0.97, 0.98, 1.0), nl2);
        nc = mix(nc, u_c1.rgb * 1.2, step(u_m.y - 0.001, k / u_n.x));
        put(acc, nc, cov(-(sd + u_n.w)) * u_c3.a);
    }
    if (u_m.x < u_m.y - 0.004) {                                          // the predicted limit: an amber strip + notch
        float inB = step(u_m.x, t) * step(t, u_m.y);
        float strip = cov(abs(so - u_k0.y - 5.0) - 1.6) * inB;
        float notch = cov(abs((t - u_m.x) * L) - 1.0) * cov(abs(so - 3.0) - u_k0.y - 6.0);
        put(acc, vec3(1.0, 0.72, 0.18), max(strip * 0.95, notch) * inR);
    }
    finish(acc, shown);
}
