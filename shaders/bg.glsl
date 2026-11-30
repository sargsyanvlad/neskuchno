// Neskuchno background, as in the APEX prototype: a graphite-blue floor that darkens towards the edges, the faint accent
// glow behind the speed numeral, a vignette, two thin vertical rim lights at the panel edges and a brushed-metal grain.
// The three factory windows are cut out (alpha 0 = BMW's own cluster shows through: the top cowl, the gear bracket, the
// eDrive box). The layer stops at y = 652: the bottom telltale strip is never painted.
uniform sampler2D u_grain;
uniform vec4 u_c0;   // floor colour in the middle (rgb), grain amount
uniform vec4 u_c1;   // floor colour at the edge (rgb), vignette strength
uniform vec4 u_c2;   // accent (rgb), glow strength
uniform vec4 u_c3;   // ambient (rgb), rim light strength
uniform vec4 u_w;    // start-up scan: x px, strength, grain visibility, -

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    vec2 d = p - vec2(960.0, 330.0);
    vec3 c = mix(u_c0.rgb, u_c1.rgb, clamp(length(d) / 1150.0, 0.0, 1.0));
    c = mix(c, u_c2.rgb, u_c2.a * clamp(1.0 - length(d / vec2(520.0, 330.0)), 0.0, 1.0));
    c *= 1.0 - u_c1.a * clamp((length(p - vec2(960.0, 360.0)) / 1100.0 - 0.55) / 0.45, 0.0, 1.0);
    float g = texture2D(u_grain, fract(p / 256.0)).r - 0.5;
    c += (c + 0.02) * g * u_w.z * 0.9;
    float ry = clamp(1.0 - abs(p.y - 360.0) / 210.0, 0.0, 1.0);
    c += u_c3.rgb * u_c3.a * ry * (cov(abs(p.x - 5.5) - 1.5) + cov(abs(p.x - 1914.5) - 1.5));
    float sc = (p.x - u_w.x) / 46.0;
    c += u_c2.rgb * u_w.y * exp(-sc * sc) * 1.6;
    put(acc, c, 1.0);
    // the three windows are the factory zones (x730-1190 y<=128, x1406-1662 y262-454, x1770-1920 y170-265) plus 6 px all round
    float dW = min(min(sdBox(p - vec2(960.0, 56.0), vec2(236.0, 78.0), 20.0),
                       sdBox(p - vec2(1534.0, 358.0), vec2(134.0, 102.0), 18.0)),
                   sdBox(p - vec2(1845.0, 217.5), vec2(81.0, 53.5), 14.0));
    acc.a *= clamp(dW + 0.5, 0.0, 1.0);
    finish(acc, sstep(0.0, 0.3, u_t.y));
}
