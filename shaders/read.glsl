// Neskuchno speed readout: the big numeral (up to three digits from the glyph atlas, positions chosen by the engine),
// KM/H, the shelf with the speed bar, and "NO DATA" while the speed is not valid. The numeral is the car's speed,
// rounded to a whole km/h, nothing else: no smoothing, no offset.
uniform vec4 u_ls;   // numeral: centre x, y, digit height px, weight px
uniform vec4 u_sd;   // digit glyph indices x3 (-1 none), valid 0/1
uniform vec4 u_so;   // digit x offsets x3 (px from the centre), -
uniform vec4 u_rb;   // shelf: centre x, y, half width, fill 0..1
uniform vec4 u_ul;   // unit label: x, y, px per texel, alpha
uniform vec4 u_ml;   // drive-mode label: atlas rectangle x, y, w, h
uniform vec4 u_mp;   // drive-mode label: x, y, px per texel, alpha
uniform vec4 u_c0;   // numeral colour at the top (rgb), halo strength
uniform vec4 u_c1;   // numeral colour at the bottom (rgb), -
uniform vec4 u_c2;   // accent (rgb), shelf alpha
uniform vec4 u_c3;   // label colour (rgb), -

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    vec2 q = p - u_ls.xy;
    float d = num3(q, u_sd.xyz, u_so.xyz, u_ls.z / 145.0) + u_ls.w;
    float dim = mix(0.42, 1.0, u_sd.w);
    float hs = 14.0 * u_ls.z / 145.0;
    put(acc, u_c2.rgb * 0.8, exp(min(d, 0.0) / 8.0) * sstep(-hs, -0.45 * hs, d) * u_c0.a);
    vec3 face = mix(u_c0.rgb, u_c1.rgb, sstep(-0.5 * u_ls.z, 0.5 * u_ls.z, q.y));
    face += vec3(0.16) * (1.0 - sstep(0.0, 2.6, d));
    put(acc, face * dim, cov(-d));
    vec2 sp = p - u_rb.xy;
    float dS = sdBox(sp, vec2(u_rb.z, 6.0), 3.0);
    if (dS < 1.0 && u_c2.a > 0.01) {
        float tx = (sp.x + u_rb.z) / (2.0 * u_rb.z);
        vec3 sc = vec3(0.07, 0.08, 0.10) * (1.0 + 0.5 * sstep(-6.0, 6.0, -sp.y));
        float fl = cov((tx - u_rb.w) * 2.0 * u_rb.z) * cov(abs(sp.y + 0.5) - 2.2) * u_sd.w;
        sc = mix(sc, mix(u_c2.rgb * 0.6, u_c2.rgb * 1.15, tx), fl);
        sc += vec3(0.5) * cov(abs(sp.y + 5.0) - 0.6) * 0.5;
        sc += vec3(0.7) * cov(abs((tx - u_rb.w) * 2.0 * u_rb.z) - 1.0) * fl;
        put(acc, sc, cov(dS) * u_c2.a);
    }
    float dl = label(p - u_ul.xy, SP_KMH, u_ul.z);
    put(acc, u_c3.rgb, cov(-dl) * u_ul.w);
    float dn = label(p - u_ul.xy - vec2(0.0, 46.0), SP_NODATA, u_ul.z * 1.2);
    put(acc, vec3(1.0, 0.72, 0.18), cov(-dn) * (1.0 - u_sd.w) * u_ul.w);
    float dm = label(p - u_mp.xy, u_ml, u_mp.z);
    put(acc, u_c3.rgb, cov(-dm) * u_mp.w);
    finish(acc, 1.0);
}
