// Neskuchno gear block, as in the APEX prototype: the engaged gear (or P / R / N), the selector letter (D / M / S) in the
// accent, the rpm as a number with its RPM label, shift chevrons while the engine is near its (predicted) limit, and a small
// amber chip with the predicted limit when the oil temperature lowers it (COLD OIL / HOT OIL + the rpm). All positions come
// from the engine's layout for the mode.
uniform vec4 u_gd;   // gear glyph index (-1 none), centre x, y, digit height px
uniform vec4 u_gw;   // gear weight px, valid 0/1, selector alpha, x scale
uniform vec4 u_sr;   // selector letter: atlas rectangle x, y, w, h
uniform vec4 u_sp;   // selector letter: x, y, px per texel, alpha
uniform vec4 u_ch;   // chevrons: x, y, size px, alpha (0 = none)
uniform vec4 u_rg;   // rpm digit glyph indices x4 (-1 none)
uniform vec4 u_ro;   // rpm digit x offsets x4
uniform vec4 u_rp;   // rpm number: centre x, y, digit height px, alpha
uniform vec4 u_rl;   // RPM label: x, y, px per texel, alpha
uniform vec4 u_lg;   // limit chip digit glyph indices x4 (tabular)
uniform vec4 u_lp;   // limit chip: centre x, y, digit height px, alpha (0 = none)
uniform vec4 u_lr;   // limit chip reason label (COLD OIL / HOT OIL): atlas rectangle
uniform vec4 u_c0;   // gear / number ink (rgb), how far the rpm number has turned to the hot colour 0..1
uniform vec4 u_c1;   // accent (rgb), -
uniform vec4 u_c2;   // label colour (rgb), -
uniform vec4 u_c3;   // hot colour (rgb): the rpm number near the redline, the chevrons at the limit

float chev(vec2 p, float w) {
    vec2 q = vec2(abs(p.x), p.y);
    vec2 a = vec2(0.0, -0.5 * w), b = vec2(w, 0.0);
    vec2 ba = b - a, qa = q - a;
    return length(qa - ba * clamp(dot(qa, ba) / dot(ba, ba), 0.0, 1.0)) - 0.16 * w;
}
// four digits of one readout: glyph indices g, x offsets o (px from the centre), digit height h; only the glyph of the slot nearest to p is read (see num3 in font.glsl)
float num4(vec2 p, vec4 g, vec4 o, float h, float xs) {
    vec2 q = vec2(p.x / xs, p.y);
    vec4 d = abs(q.x - o / xs) + 1e4 * step(g, vec4(-0.5));
    float m = min(min(d.x, d.y), min(d.z, d.w));
    vec2 w = d.x <= m ? vec2(g.x, o.x) : (d.y <= m ? vec2(g.y, o.y) : (d.z <= m ? vec2(g.z, o.z) : vec2(g.w, o.w)));
    return digit(q - vec2(w.y / xs, 0.0), w.x, h / 145.0);
}

void main() {
    vec2 p = at(u_box.xy + v_uv * u_box.zw);
    vec4 acc = vec4(0.0);
    float dim = mix(0.40, 1.0, u_gw.y);
    vec2 q = p - u_gd.yz;
    float d = digit(vec2(q.x / u_gw.w, q.y), u_gd.x, u_gd.w / 145.0) + u_gw.x;
    put(acc, vec3(0.0), cov(-(digit(vec2(q.x / u_gw.w, q.y - 6.0 * u_gd.w / 200.0), u_gd.x, u_gd.w / 145.0) + u_gw.x)) * 0.5 * u_gw.y);
    put(acc, mix(u_c0.rgb, u_c0.rgb * 0.82, sstep(0.3, 1.0, q.y / u_gd.w + 0.5)) * dim, cov(-d));
    float ds = label(p - u_sp.xy, u_sr, u_sp.z);
    put(acc, u_c1.rgb, cov(-ds) * u_gw.z * u_sp.w);
    if (u_rp.w > 0.01) {
        float dr = num4(p - u_rp.xy, u_rg, u_ro, u_rp.z, 1.0);
        put(acc, mix(u_c0.rgb * 0.82, u_c3.rgb, u_c0.a), cov(-dr) * u_rp.w);
        float dl = label(p - u_rl.xy, SP_RPM, u_rl.z);
        put(acc, u_c2.rgb, cov(-dl) * u_rl.w);
    }
    vec3 zb = vec3(u_c1.a, u_c2.a, u_c3.a);                                // the palette's second zone colour (rides in the unused alphas)
    if (u_lp.w > 0.01) {                                                   // predicted limit chip, one line: LIMIT 4250 . COLD OIL
        float h = u_lp.z, ls = 0.42, pw = 0.76 * h;                        // ls: the label scale, nsk_model.js LBL.lim
        float dn = num4(p - u_lp.xy, u_lg, vec4(-1.5, -0.5, 0.5, 1.5) * pw, h, 1.0);
        float dk = label(p - u_lp.xy + vec2(2.0 * pw + 0.5 * SP_LIMIT.z * ls + 7.0, 0.0), SP_LIMIT, ls);
        float dc = label(p - u_lp.xy - vec2(2.0 * pw + 0.5 * u_lr.z * ls + 7.0, 0.0), u_lr, ls);
        put(acc, zb, max(max(cov(-dn - 0.22), cov(-dc)), cov(-dk)) * 0.9 * u_lp.w);
    }
    if (u_ch.w > 0.01) {
        float c1 = chev(p - u_ch.xy, u_ch.z);
        float c2 = chev(p - u_ch.xy - vec2(0.0, u_ch.z * 0.62), u_ch.z);
        put(acc, mix(zb, u_c3.rgb, step(0.9, u_ch.w)), max(cov(c1), cov(c2) * 0.55) * u_ch.w);
    }
    finish(acc, 1.0);
}
