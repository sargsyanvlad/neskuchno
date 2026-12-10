// Neskuchno temperature rows, in the prototype's row style (small label, numeral, unit, a thin bar): coolant and oil. They sit
// left of BMW's gear bracket, in the colours of the two lanes of the right-hand ribbon. A temperature that is not valid is
// shown as dashes (the engine sends dash glyphs) and an empty bar.
// POKER (0.16.0): the coolant's, the oil's and the fuel's stacks of chips in this layer too (its rows are text layers there): each as tall
// as its share (12 chips at the top of its range), its chips 6 px apart from its foot at y 562, each an ellipse 28 x 9 px, the top one's
// face lighter with a ring, the sides with ivory spots and a dark seam between the chips; none without a reading.
uniform vec4 u_ta;   // coolant numeral: centre x, y, digit height px, weight px
uniform vec4 u_tb;   // oil numeral
uniform vec4 u_da;   // coolant digit glyph indices x3 (-1 none), valid
uniform vec4 u_db;   // oil digit glyph indices x3, valid
uniform vec4 u_oa;   // coolant digit x offsets x3, degree-sign x offset
uniform vec4 u_ob;   // oil digit x offsets x3, degree-sign x offset
uniform vec4 u_la;   // coolant label: x, y, px per texel, alpha
uniform vec4 u_lb;   // oil label
uniform vec4 u_ba;   // coolant bar: left x, y, width px, fill 0..1
uniform vec4 u_bb;   // oil bar
uniform vec4 u_c0;   // coolant accent (rgb), row alpha
uniform vec4 u_c1;   // oil accent (rgb), row alpha
uniform vec4 u_c2;   // numeral colour (rgb), -
uniform vec4 u_c3;   // label colour (rgb), label alpha
uniform vec4 u_wm;   // 0.8.0: the oil bar's warm mark: its place on the bar 0..1, alpha
uniform vec4 u_ps;   // POKER (0.16.0): the coolant's, the oil's and the fuel's stack, each its share 0..1 (-1: none), the stacks' alpha

void row(inout vec4 acc, vec2 p, vec4 t, vec4 dg, vec4 of, vec4 lb, vec4 br, vec3 ac, float al, vec4 spr, float unitS) {
    float a = num3(p - t.xy, dg.xyz, of.xyz, t.z / 145.0) + t.w;
    put(acc, u_c2.rgb * mix(0.45, 1.0, dg.w), cov(-a) * al);
    float l = label(p - lb.xy, spr, lb.z);
    put(acc, u_c3.rgb, cov(-l) * u_c3.a * lb.w);
    float g = label(p - t.xy - vec2(of.w, -0.2 * t.z), SP_DEGC, unitS);
    put(acc, u_c3.rgb, cov(-g) * u_c3.a * al);
    vec2 b = p - br.xy - vec2(0.5 * br.z, 0.0);
    float inb = step(abs(b.x), 0.5 * br.z);
    put(acc, u_c2.rgb, cov(abs(b.y) - 1.0) * inb * 0.12 * al);
    put(acc, ac, cov(abs(b.y) - 2.0) * inb * cov(b.x + 0.5 * br.z - br.w * br.z) * dg.w * al);
}
void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    row(acc, p, u_ta, u_da, u_oa, u_la, u_ba, u_c0.rgb, u_c0.a, SP_COOLANT, 0.5);
    row(acc, p, u_tb, u_db, u_ob, u_lb, u_bb, u_c1.rgb, u_c1.a, SP_OIL, 0.5);
    vec2 w = p - u_bb.xy - vec2(u_wm.x * u_bb.z, 0.0);                             // where the oil counts as warm: a tick across the bar
    put(acc, u_c2.rgb, cov(abs(w.x) - 0.9) * cov(abs(w.y) - 4.0) * u_wm.y * u_c1.a);
    if (u_ps.w > 0.0) {
        vec4 z = vec4(0.0);
        vec3 iv = vec3(0.984, 0.973, 0.945);
        float n = clamp(floor((p.x - 1377.5) / 105.0), 0.0, 2.0), f = n < 0.5 ? u_ps.x : n < 1.5 ? u_ps.y : u_ps.z;
        vec3 sc = n < 0.5 ? vec3(0.784, 0.063, 0.18) : n < 1.5 ? vec3(0.106, 0.106, 0.122) : vec3(0.071, 0.478, 0.267);
        vec2 s = p - vec2(1430.0 + 105.0 * n, 562.0);
        float top = -6.0 * max(ceil(f * 12.0) - 1.0, 0.0), e = 9.0 * sqrt(max(1.0 - s.x * s.x / 784.0, 0.0)), u = (s.y - top + e) / 6.0;
        float k = step(0.0, f) * step(abs(s.y - clamp(s.y, top, 0.0)), e) * step(abs(s.x), 28.0), face = step(abs(s.y - top), e);
        put(z, vec3(0.0), exp(-length(max(abs(s - vec2(2.0, top * 0.5 + 4.0)) - vec2(28.0, -top * 0.5 + 9.0), 0.0)) / 3.0) * 0.4 * step(0.0, f));
        put(z, sc * mix(0.78, 1.15, face) * mix(1.0, 0.55, cov(abs(fract(u) - 0.02) * 6.0 - 0.5) * (1.0 - face)), k);
        put(z, iv, k * (1.0 - face) * step(0.55, fract(s.x / 9.0 + 0.25)) * step(0.3, fract(u)) * step(fract(u), 0.8) * 0.75);
        put(z, iv, k * face * cov(abs(length(vec2(s.x / 28.0, (s.y - top) / 9.0)) - 0.62) * 9.0 - 0.8) * 0.65);
        acc = z * u_ps.w + acc * (1.0 - z.a * u_ps.w);
    }
    finish(acc, 1.0);
}
