// Neskuchno temperature rows, in the prototype's row style (small label, numeral, unit, a thin bar): coolant and oil. They sit
// left of BMW's gear bracket, in the colours of the two lanes of the right-hand ribbon. A temperature that is not valid is
// shown as dashes (the engine sends dash glyphs) and an empty bar.
// POKER (0.18.0, redrawn after the owner's picture; its stacks of chips from 0.16.0 to 0.17.3): its cards in this layer too, skipped while
// its alpha is 0: three over the middle (the oil, the boost, the coolant), each a dark glass card with a light edge, its gauge's icon in
// white lines and a bar of five slanted segments, red up to its share, dark after it; on the widget's other pages one wide card in their
// place (now playing, the trip); the fuel's pump and a bar of slanted segments, white up to its share of the tank, in the row under the left
// dial. Every word and number is a text layer; a gauge without a reading has an empty bar (its number a dash).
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
uniform vec4 u_wm;   // 0.8.0: the oil bar's warm mark: its place on the bar 0..1, alpha; POKER (0.18.0): its alpha, 1 its three cards (0: one wide)
uniform vec4 u_ps;   // POKER (0.18.0): the oil's, the boost's and the coolant's share of their bars, the fuel's of the tank (each -1: none)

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
// POKER: the card nearer p (j: which; w 0: one wide card) and its bar (j's share f), or the fuel's bar in the row under the left dial
vec4 poker(vec2 p) {
    vec4 z = vec4(0.0);
    float j = clamp(floor((p.x - 664.5) / 197.0), 0.0, 2.0), w = u_wm.w, fu = step(520.0, p.y);
    vec2 q = p - vec2(mix(960.0, 763.0 + 197.0 * j, w), 396.0), b = mix(q - vec2(-74.0, 35.0), p - vec2(222.0, 615.0), fu);
    float d = sdBox(q, vec2(mix(290.0, 93.0, w), 53.0), 13.0), ke = cov(abs(d) - 0.6) * 0.5, L = mix(148.0, 323.0, fu);
    float f = mix(j < 0.5 ? u_ps.x : j < 1.5 ? u_ps.y : u_ps.z, u_ps.w, fu);
    put(z, mix(vec3(0.06, 0.06, 0.068) * mix(1.3, 0.75, sstep(-53.0, 53.0, q.y)), vec3(0.5, 0.5, 0.55), ke), max(cov(d) * 0.85, ke));
    put(z, mix(vec3(0.21, 0.21, 0.23), mix(vec3(0.93, 0.1, 0.07), vec3(0.94), fu), step(b.x, f * L) * step(0.0, f)),
        step(0.0, b.x) * step(b.x, L) * cov(abs(b.y) - 3.0 - fu) * step(fract((b.x + b.y) / mix(29.6, 53.8, fu)), mix(0.87, 0.9, fu)) * max(w, fu));
    return z;
}
void main() {
    vec2 p = at(u_box.xy + v_uv * u_box.zw);
    vec4 acc = vec4(0.0);
    row(acc, p, u_ta, u_da, u_oa, u_la, u_ba, u_c0.rgb, u_c0.a, SP_COOLANT, 0.5);
    row(acc, p, u_tb, u_db, u_ob, u_lb, u_bb, u_c1.rgb, u_c1.a, SP_OIL, 0.5);
    vec2 w = p - u_bb.xy - vec2(u_wm.x * u_bb.z, 0.0);                             // where the oil counts as warm: a tick across the bar
    put(acc, u_c2.rgb, cov(abs(w.x) - 0.9) * cov(abs(w.y) - 4.0) * u_wm.y * u_c1.a);
    if (u_wm.z > 0.0) { vec4 z = poker(p) * u_wm.z; acc = z + acc * (1.0 - z.a); }
    finish(acc, 1.0);
}
