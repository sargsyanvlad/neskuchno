// Neskuchno background: a graphite floor with a vignette, the faint glow behind the speed numeral, and the factory
// windows cut out (alpha 0 = BMW's own cluster shows through: the top cowl, the gear bracket, the eDrive box).
// The layer stops at y = 652: the bottom telltale strip is never painted.
uniform sampler2D u_grain;
uniform vec4 u_c0;   // floor colour at the top (rgb), vignette strength
uniform vec4 u_c1;   // floor colour at the bottom (rgb), grain amount
uniform vec4 u_c2;   // glow colour (rgb), glow strength
uniform vec4 u_h;    // glow centre x, y, radius px, hairline brightness (the bottom lip and the window frames)
uniform vec4 u_w;    // start-up scan: x px, strength, -, -

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    vec3 c = mix(u_c0.rgb, u_c1.rgb, p.y / 720.0);
    vec2 vc = (p - vec2(960.0, 330.0)) / vec2(1150.0, 520.0);
    c *= 1.0 - u_c0.a * dot(vc, vc);
    c *= 1.0 + u_c1.a * (texture2D(u_grain, fract(p / 256.0)).r - 0.5);
    vec2 hv = (p - u_h.xy) / vec2(u_h.z, u_h.z * 0.62);
    c += u_c2.rgb * u_c2.a * exp(-dot(hv, hv) * 1.8);
    float sc = (p.x - u_w.x) / 46.0;
    c += u_c2.rgb * u_w.y * exp(-sc * sc) * 1.6;
    put(acc, c, 1.0);
    float lip = cov(abs(p.y - 649.5) - 0.8) * (1.0 - 0.7 * abs(p.x - 960.0) / 960.0);
    put(acc, vec3(0.75, 0.8, 0.9), lip * u_h.w * 0.55);
    // the three windows are the factory zones (x730-1190 y<=128, x1406-1662 y262-454, x1770-1920 y170-265) plus 6 px all round,
    // so the whole rectangle of each zone is clear even at the rounded corners
    float dW = min(min(sdBox(p - vec2(960.0, 56.0), vec2(236.0, 78.0), 20.0),
                       sdBox(p - vec2(1534.0, 358.0), vec2(134.0, 102.0), 18.0)),
                   sdBox(p - vec2(1845.0, 217.5), vec2(81.0, 53.5), 14.0));
    put(acc, vec3(0.7, 0.75, 0.84), cov(abs(dW - 1.2) - 0.7) * u_h.w * 0.5);
    acc.a *= clamp(dW + 0.5, 0.0, 1.0);
    finish(acc, sstep(0.0, 0.3, u_t.y));
}
