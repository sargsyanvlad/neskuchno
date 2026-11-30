// Neskuchno gear block: the engaged gear (or P / R / N), the selector letter (D / M / S), the tach's unit label, shift
// chevrons while the engine is near its (predicted) limit. All positions come from the engine's layout for the mode.
uniform vec4 u_gd;   // gear glyph index (-1 none), centre x, y, cap height px
uniform vec4 u_sl;   // selector glyph index (-1 none), x, y, cap height px
uniform vec4 u_rp;   // tach unit label: x, y, px per texel, alpha
uniform vec4 u_ch;   // chevrons: x, y, size px, alpha (0 = none)
uniform vec4 u_gw;   // gear weight px, valid 0/1, plate alpha, plate half-height px
uniform vec4 u_c0;   // gear colour (rgb), halo strength
uniform vec4 u_c1;   // accent (rgb), -
uniform vec4 u_c2;   // label colour (rgb), -
uniform vec4 u_c3;   // chevron colour (rgb), -

float chev(vec2 p, float w) {
    vec2 q = vec2(abs(p.x), p.y);
    vec2 a = vec2(0.0, -0.5 * w), b = vec2(w, 0.0);
    vec2 ba = b - a, qa = q - a;
    return length(qa - ba * clamp(dot(qa, ba) / dot(ba, ba), 0.0, 1.0)) - 0.16 * w;
}

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    float dim = mix(0.40, 1.0, u_gw.y);
    if (u_gw.z > 0.01) {                                                   // a dark glass plate behind the gear
        float dP = sdBox(p - u_gd.yz, vec2(0.5 * u_gd.w + 34.0, u_gw.w), 14.0);
        put(acc, vec3(0.03, 0.035, 0.045), cov(dP) * u_gw.z);
        put(acc, vec3(0.8, 0.85, 0.95), cov(abs(dP + 0.6) - 0.6) * 0.22 * u_gw.z);
    }
    float d = digit(p - u_gd.yz, u_gd.x, u_gd.w / 145.0) + u_gw.x;
    float hs = 14.0 * u_gd.w / 145.0;
    put(acc, u_c1.rgb, exp(min(d, 0.0) / 8.0) * sstep(-hs, -0.45 * hs, d) * u_c0.a * 0.7);
    put(acc, u_c0.rgb * dim * (1.0 - 0.10 * sstep(-0.5 * u_gd.w, 0.5 * u_gd.w, p.y - u_gd.z)) + vec3(0.14) * (1.0 - sstep(0.0, 2.4, d)), cov(-d));
    float ds = digit(p - u_sl.yz, u_sl.x, u_sl.w / 145.0) + 0.6;
    put(acc, u_c1.rgb, cov(-ds) * dim);
    float dm = label(p - u_rp.xy, SP_RPM, u_rp.z);
    put(acc, u_c2.rgb, cov(-dm) * u_rp.w);
    if (u_ch.w > 0.01) {
        float c1 = chev(p - u_ch.xy, u_ch.z);
        float c2 = chev(p - u_ch.xy - vec2(0.0, u_ch.z * 0.62), u_ch.z);
        put(acc, u_c3.rgb, max(cov(c1), cov(c2) * 0.55) * u_ch.w);
    }
    finish(acc, 1.0);
}
