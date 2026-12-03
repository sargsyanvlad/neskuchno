// Neskuchno M sides (0.6.0): the M look's two rev counters as an M car's cluster draws them (F92 M8, measured on a photo of one), and
// the two side screens behind them. One layer for both sides: the right half is the mirror image of the left (x -> 1920 - x).
//   rev counter: a "boomerang", a glass band narrow at its ends and wide at its bend, between two hyperbola-branch edges
//     (x = a + b d + c (sqrt(d^2 + r^2) - r), d = y - e); outside it a white rim, divided at every 1000 rpm by a horizontal tick
//     with a pointed end (longer at the even thousands and the ends); up to the rpm a grey fill as on the M8, but shaded like brushed
//     titanium (light at the band's outer side, a dark core, a sheen at the inner edge, darker towards 0, a vignette along the edges,
//     the bar's shadow under it); at the rpm a red bar with a hot top edge, and a red dotted glow fading above it; the red end from the
//     ceiling, amber dashes from a lower predicted limit (cold oil) up to it.
//     The rpm runs evenly along the rim's length (the model fits f(y) on the rim's own terms: u_kf). The numerals are text layers.
//   side screens: a dark plate with a rounded top-outer corner, its top edge rising towards the middle, the inner side following the
//     rim; on the left one the coolant and oil bars (white fill with a slanted end, grey track, red end), whose words and numbers
//     are text layers. The right one carries the info block (text layers).
// Small and without a loop or a texture read, as cluster-render's author advises; every other look gives it a 1 px rectangle.
uniform vec4 u_kr;   // the rim's curve: a, b, c, r
uniform vec4 u_kb;   // the band's outer edge
uniform vec4 u_ki;   // the band's inner edge
uniform vec4 u_ke;   // e of the rim, the outer edge and the inner edge; the bottom end's y (0 rpm)
uniform vec4 u_kf;   // the rpm fraction f = k0 + k1 y + k2 q + k3 d / q, the rim's d = y - e and q = sqrt(d^2 + r^2) (fitted to its length)
uniform vec4 u_ky;   // the top end's y, the number of 1000 rpm steps, the rev counters' alpha, the screens' alpha
uniform vec4 u_st;   // the rpm fraction (-1: no rpm), the red end's start, the predicted limit, the shift flash 0..1
uniform vec4 u_sc;   // the screen: x of its top-outer corner, y there, its top edge's slope (dy / dx), its bottom y
uniform vec4 u_b0;   // the coolant bar: left x, y, width, fill 0..1 (-1: no data)
uniform vec4 u_b1;   // the oil bar
uniform vec4 u_bz;   // the coolant bar's red start, the oil bar's (fractions), the bars' alpha, the oil bar's warm mark (0.8.0; -1: none)
uniform vec4 u_c0;   // ink (rgb), -
uniform vec4 u_c1;   // red (rgb), -
uniform vec4 u_c2;   // amber (rgb), -
uniform vec4 u_c3;   // glass (rgb), -
uniform vec4 u_c4;   // screen (rgb), -

// an edge at y: its x, and the cosine of its slant (px across the edge per px along x)
vec2 edge(vec4 k, float d) {
    float q = sqrt(d * d + k.w * k.w), s = k.y + k.z * d / q;
    return vec2(k.x + k.y * d + k.z * (q - k.w), inversesqrt(1.0 + s * s));
}
// the left screen's bar nearest to p (one of the two, so the code is inlined once): track, fill with a slanted end, red end, a red start mark
void bar(inout vec4 acc, vec2 p, float a) {
    bool one = abs(p.y - u_b0.y) < abs(p.y - u_b1.y);
    vec4 b = one ? u_b0 : u_b1;
    vec2 q = p - b.xy;
    float inb = step(0.0, q.x) * step(q.x, b.z), fx = max(b.w, 0.0) * b.z, on = step(0.0, b.w) * a, sl = q.x + 0.6 * q.y;   // slanted ends lean forwards
    // the track, and on the oil bar its warm mark (0.8.0: a tick at u_bz.w, under the fill; -1 puts it off the screen)
    put(acc, vec3(0.5), max(cov(abs(q.y) - 1.0) * inb, step(abs(q.x - u_bz.w * b.z), 1.0) * step(abs(q.y + 1.5), 4.5) * (one ? 0.0 : 1.0)) * 0.8 * a);
    put(acc, u_c0.rgb * mix(0.55, 1.0, clamp(q.x / max(fx, 1.0), 0.0, 1.0)), cov(abs(q.y) - 3.0) * cov(sl - fx) * step(0.0, q.x) * on);
    put(acc, u_c0.rgb * 0.8, cov(abs(q.y) - 3.0) * cov(abs(sl - fx - 5.0) - 1.2) * step(fx + 6.0, b.z) * on);
    put(acc, u_c1.rgb, cov(abs(q.y) - 2.5) * step((one ? u_bz.x : u_bz.y) * b.z, sl) * cov(q.x - b.z) * a);
    q += 4.0;
    put(acc, u_c1.rgb, cov(max(abs(q.x - q.y) * 0.707 - 1.3, abs(q.x + q.y) * 0.707 - 5.0)) * a);
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    float right = step(960.0, p.x);
    float x = mix(p.x, 1920.0 - p.x, right), y = p.y;
    vec2 R = edge(u_kr, y - u_ke.x), B = edge(u_kb, y - u_ke.y), I = edge(u_ki, y - u_ke.z);
    if (x > I.x + 3.0) { gl_FragColor = vec4(0.0); return; }                       // the middle: nothing of this layer
    vec4 acc = vec4(0.0);
    // the side screen
    float dT = (u_sc.y + u_sc.z * (x - u_sc.x) - y) * inversesqrt(1.0 + u_sc.z * u_sc.z);
    float dO = (u_sc.x + 0.06 * (y - u_sc.y) - x) * 0.998;
    vec2 c = vec2(dT, dO) + 30.0;
    float dS = length(max(c, 0.0)) + min(max(c.x, c.y), 0.0) - 30.0;
    c = vec2(dS, y - u_sc.w) + 18.0;
    dS = max(length(max(c, 0.0)) + min(max(c.x, c.y), 0.0) - 18.0, (x - R.x + 12.0) * R.y);
    put(acc, u_c4.rgb * mix(1.15, 0.8, clamp((y - u_sc.y) / 420.0, 0.0, 1.0)), u_ky.w * cov(dS) * 0.95);
    put(acc, vec3(1.0), cov(abs(dS + 1.0) - 0.6) * u_ky.w * 0.1 * clamp((u_sc.w - 60.0 - y) / 200.0, 0.0, 1.0));
    bar(acc, vec2(x, y), u_bz.z * (1.0 - right));
    // the rev counter
    float yT = u_ky.x, yB = u_ke.w, n = u_ky.y, ga = u_ky.z;
    float dr = y - u_ke.x, qr = sqrt(dr * dr + u_kr.w * u_kr.w), t = dr / qr;
    float f = u_kf.x + u_kf.y * y + u_kf.z * qr + u_kf.w * t;
    float fy = -(u_kf.y + u_kf.z * t + u_kf.w * u_kr.w * u_kr.w / (qr * qr * qr));  // f per px upwards
    float dE = max(y - yB, yT - y);
    vec4 g = vec4(0.0);
    float dB = max(max((B.x - x) * B.y, (x - I.x) * I.y), dE);
    float s = clamp((x - B.x) / max(I.x - B.x, 1.0), 0.0, 1.0);                   // across the band: 0 outer, 1 inner
    put(g, u_c3.rgb * (0.13 + 0.34 * exp(-s * 9.0) + 0.26 * s * s * s * s), cov(dB) * 0.9);
    put(g, u_c3.rgb, cov(abs((x - B.x) * B.y) - 0.6) * cov(dE) * 0.6);               // the band's outer hairline
    put(g, mix(u_c3.rgb, vec3(1.0), 0.8), cov(abs((I.x - x) * I.y - 1.1) - 1.0) * cov(dE) * 0.95);  // its bright inner edge
    float fn = u_st.x, dn = (f - fn) / fy;                                           // px above the rpm
    vec2 dg = fract(p * 0.25) - 0.5;
    float dots = 0.78 + 0.22 * cov((length(dg) - 0.28) * 4.0);
    float on = step(0.0, fn) * cov(dB);
    vec3 red = mix(u_c1.rgb, vec3(1.0), u_st.w * 0.7);
    float s3 = s * s * s;
    float sh = (s - 0.3) / 0.11;                                                     // a polished streak along the band
    vec3 ti = u_c3.rgb * (0.4 + 0.5 * exp(-s * 6.0) + 0.5 * s3 * s3 + 0.32 * exp(-sh * sh)) * mix(0.5, 1.08, exp(dn / 150.0)) * mix(0.62, 1.0, sstep(0.0, 0.16, min(s, 1.0 - s)));
    put(g, ti * dots, on * cov(dn) * 0.95);                                          // the titanium fill up to the rpm
    put(g, vec3(0.0), on * cov(dn) * exp(dn / 7.0) * 0.6);                           // the bar's shadow on it
    put(g, mix(red * 0.72, mix(red, vec3(1.0), 0.4), sstep(1.0, 9.0, dn)), on * cov(-dn) * cov(dn - 9.0));   // the red bar, its top edge hot
    put(g, red * dots, on * step(9.0, dn) * exp((9.0 - dn) / 50.0) * 0.9);          // and its glow above
    float lane = cov(dB) * step(s, 0.3);
    put(g, u_c1.rgb, lane * step(u_st.y, f) * 0.95);                                 // the red end
    put(g, u_c2.rgb, lane * step(u_st.z, f) * step(f, u_st.y) * step(fract((f - u_st.z) * 28.0), 0.45));   // amber dashes below it (cold oil)
    // the rim and its ticks
    float k = floor(f * n + 0.5), dk = (f - k / n) / fy;
    float L = (k < 0.5 || k > n - 0.5) ? 28.0 : (mod(k, 2.0) < 0.5 ? 34.0 : 19.0);
    float dR = max(max(abs(x - R.x) * R.y - 1.9, dE - 1.0), 2.0 - abs(dk + 4.6));   // cut just under every tick: the rim's divisions
    float dK = max(abs(dk) - 2.0 * clamp((R.x + L - x) / 11.0, 0.0, 1.0), max(R.x - 1.9 - x, x - R.x - L));
    put(g, u_c0.rgb, max(cov(dR), cov(dK) * step(-0.5, k) * step(k, n + 0.5)));
    put(acc, g.rgb, g.a * ga);
    finish(acc, u_t.y);
}
