// Neskuchno speed readout, as in the APEX prototype: the big numeral (up to three digits from the glyph atlas in fixed
// slots, ink fading to a dimmer ink at the bottom, a hard shadow), the shelf with the speed bar and KM/H, the tray with the
// wordmark and the drive-mode name (just under the top cowl), and "NO DATA" while the speed is not valid. The numeral is the
// car's speed, rounded to a whole km/h, nothing else: no smoothing, no offset.
uniform vec4 u_ls;   // numeral: centre x, y, digit height px, weight px
uniform vec4 u_sd;   // digit glyph indices x3 (-1 none), valid 0/1
uniform vec4 u_so;   // digit x offsets x3 (px from the centre), x scale
uniform vec4 u_rb;   // shelf: centre x, top y, scale, fill 0..1
uniform vec4 u_ul;   // unit label KM/H: x, y, px per texel, alpha
uniform vec4 u_ml;   // drive-mode label: atlas rectangle x, y, w, h
uniform vec4 u_mp;   // drive-mode label: x, y, px per texel, alpha
uniform vec4 u_tw;   // wordmark: x, y, px per texel, alpha
uniform vec4 u_c0;   // ink (rgb), shadow alpha
uniform vec4 u_c1;   // dimmer ink (rgb), shelf alpha
uniform vec4 u_c2;   // accent (rgb), -
uniform vec4 u_c3;   // label colour (rgb), label alpha
uniform vec4 u_c4;   // plate colour (rgb), glow round the numeral 0..1 (the design)
uniform float u_nv;  // the numeral's and its unit's alpha (0.6.0: 0 in M, where the M font's text layers draw them)

// signed distance of the numeral in px, + inside, with the weight and the width of the look
float numeral(vec2 q) {
    return num3(vec2(q.x / u_so.w, q.y), u_sd.xyz, u_so.xyz / u_so.w, u_ls.z / 145.0) + u_ls.w;
}
void main() {
    vec2 p = at(u_box.xy + v_uv * u_box.zw);
    vec4 acc = vec4(0.0);
    float sc = u_rb.z;
    vec2 q = p - u_ls.xy;
    float dim = mix(0.42, 1.0, u_sd.w);
    float d = numeral(q);
    put(acc, vec3(0.0), cov(-numeral(q - vec2(0.0, 10.0 * sc))) * u_c0.a * u_sd.w * u_nv);
    float gl = sstep(-10.0 * u_ls.z / 145.0, 0.0, d);                   // the neon design's glow: 0 well inside the field's range (it saturates there)
    put(acc, u_c2.rgb, gl * gl * u_c4.a * 0.6 * (1.0 - cov(-d)) * u_sd.w * u_nv);
    put(acc, mix(u_c0.rgb, u_c1.rgb, sstep(0.3, 1.0, q.y / u_ls.z + 0.5) * 0.7) * dim, cov(-d) * u_nv);
    // the shelf the road disappears under
    vec2 sp = p - u_rb.xy;
    float yy = clamp(sp.y / (30.0 * sc), 0.0, 1.0);
    float dS = max(abs(sp.x) - (246.0 - 18.0 * yy) * sc, max(-sp.y, sp.y - 30.0 * sc));
    if (dS < 1.0 && u_c1.a > 0.01) {
        float tx = (sp.x / sc + 228.0) / 456.0;
        float inb = step(abs(sp.x), 228.0 * sc);
        put(acc, mix(u_c4.rgb, u_c4.rgb * 0.62, yy), cov(dS) * u_c1.a);
        put(acc, vec3(1.0), cov(abs(sp.y) - 0.7 * sc) * 0.4 * (0.7 - 0.55 * abs(2.0 * tx - 1.0)) * u_c1.a * step(abs(sp.x), 246.0 * sc));
        put(acc, vec3(0.0), cov(abs(sp.y - 30.0 * sc) - 0.75 * sc) * 0.6 * u_c1.a * inb);
        put(acc, u_c0.rgb, cov(abs(sp.y - 6.0 * sc) - sc) * inb * 0.12 * u_c1.a);
        put(acc, u_c2.rgb, cov(abs(sp.y - 6.0 * sc) - 2.0 * sc) * inb * cov((tx - u_rb.w) * 456.0 * sc) * u_sd.w);
    }
    float dl = label(p - u_ul.xy, SP_KMH, u_ul.z);
    put(acc, u_c3.rgb, cov(-dl) * u_ul.w * u_c3.a * u_sd.w * u_nv);
    float dn = label(p - u_ul.xy, SP_NODATA, u_ul.z * 1.5);
    put(acc, vec3(1.0, 0.72, 0.18), cov(-dn) * u_ul.w * (1.0 - u_sd.w));
    float dm = label(p - u_mp.xy, u_ml, u_mp.z);
    put(acc, u_c2.rgb, cov(-dm) * u_mp.w);
    float dw = label(p - u_tw.xy, SP_NSK, u_tw.z);
    put(acc, u_c3.rgb, cov(-dw) * u_tw.w * u_c3.a);
    put(acc, u_c2.rgb, cov(abs(p.y - u_mp.y - 16.0) - 1.0) * cov(abs(p.x - u_mp.x) - 26.0) * 0.8 * u_mp.w);
    finish(acc, 1.0);
}
