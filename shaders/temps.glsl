// Neskuchno temperature readouts next to the coolant / oil arcs: two numerals (up to three digits each), their labels
// and the degree sign. A temperature that is not valid is shown as dashes (the engine sends dash glyphs).
uniform vec4 u_ta;   // coolant numeral: x, y, cap height px, weight px
uniform vec4 u_tb;   // oil numeral
uniform vec4 u_da;   // coolant digit glyph indices x3 (-1 none), valid
uniform vec4 u_db;   // oil digit glyph indices x3, valid
uniform vec4 u_oa;   // coolant digit x offsets x3, degree-sign x offset
uniform vec4 u_ob;   // oil digit x offsets x3, degree-sign x offset
uniform vec4 u_c0;   // coolant accent (rgb), alpha
uniform vec4 u_c1;   // oil accent (rgb), -
uniform vec4 u_c2;   // numeral colour (rgb), label alpha
uniform vec4 u_c3;   // label colour (rgb), -

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    float sa = u_ta.z / 145.0, sb = u_tb.z / 145.0;
    float a = num3(p - u_ta.xy, u_da.xyz, u_oa.xyz, sa) + u_ta.w;
    float b = num3(p - u_tb.xy, u_db.xyz, u_ob.xyz, sb) + u_tb.w;
    put(acc, u_c2.rgb * mix(0.45, 1.0, u_da.w), cov(-a) * u_c0.a);
    put(acc, u_c2.rgb * mix(0.45, 1.0, u_db.w), cov(-b) * u_c0.a);
    float la = label(p - u_ta.xy - vec2(0.0, -0.5 * u_ta.z - 24.0), SP_COOLANT, 0.62);
    float lb = label(p - u_tb.xy - vec2(0.0, -0.5 * u_tb.z - 24.0), SP_OIL, 0.62);
    put(acc, u_c0.rgb, cov(-la) * u_c2.a);
    put(acc, u_c1.rgb, cov(-lb) * u_c2.a);
    float ga = label(p - u_ta.xy - vec2(u_oa.w, -0.18 * u_ta.z), SP_DEGC, 0.78);
    float gb = label(p - u_tb.xy - vec2(u_ob.w, -0.18 * u_tb.z), SP_DEGC, 0.78);
    put(acc, u_c3.rgb, max(cov(-ga), cov(-gb)) * u_c2.a);
    finish(acc, 1.0);
}
