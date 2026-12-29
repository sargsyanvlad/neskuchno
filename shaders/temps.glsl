// Neskuchno temperature rows, in the prototype's row style (small label, numeral, unit, a thin bar): coolant and oil. They sit
// left of BMW's gear bracket, in the colours of the two lanes of the right-hand ribbon. A temperature that is not valid is
// shown as dashes (the engine sends dash glyphs) and an empty bar.
// 0.25.0: made only without text layers (as the read and gear layers): with them no look shows these rows, and POKER's cards, drawn here from
// 0.16.0 to 0.24.0, are the faces layer's.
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
    finish(acc, 1.0);
}
