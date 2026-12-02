// Neskuchno shift lights (0.4.0, the SPORT look, as an M car's cluster has them): a row of segments at the top centre that light from
// both ends towards the middle as the rpm nears the (predicted) shift point, the outer ones amber, the middle ones red, and all of them
// flash red at the limit (in M, 0.5.0, one long unlit segment: the hairline under the gear, with thick pieces at its ends). Advisory only, like the chevrons it replaces in SPORT: BMW's own limiter is untouched. In the other modes its
// alpha is 0. A small layer of its own: no texture read, no loop.
uniform vec4 u_sb;   // the row: centre x, y, width, height px
uniform vec4 u_sl;   // lit 0..1, flash 0..1, alpha, number of segments
uniform vec4 u_c0;   // the outer segments' colour (amber)
uniform vec4 u_c1;   // the middle segments' colour (red), and all of them when flashing
uniform vec4 u_c2;   // an unlit segment

void main() {
    vec2 p = u_box.xy + v_uv * u_box.zw;
    vec4 acc = vec4(0.0);
    vec2 q = p - u_sb.xy;
    float n = u_sl.w, cw = u_sb.z / n;
    float i = clamp(floor((q.x + 0.5 * u_sb.z) / cw), 0.0, n - 1.0);
    float d = sdBox(q - vec2((i + 0.5) * cw - 0.5 * u_sb.z, 0.0), vec2(0.5 * cw - 2.5, 0.5 * u_sb.w), 1.5);
    float ed = 0.5 * u_sb.z - abs(q.x);                                   // M's hairline (one segment): thick 40 px pieces at its ends, as on the M8
    if (n < 1.5) d = ed < 44.0 ? max(abs(q.y) - 2.6, max(-ed, ed + abs(q.y) * 0.8 - 40.0)) : max(d, 47.0 - ed);
    float e = min(i, n - 1.0 - i);                                        // the segment's place, counted from the nearer end
    float on = max(step(e + 0.5, u_sl.x * n * 0.5), u_sl.y);
    vec3 col = mix(mix(u_c0.rgb, u_c1.rgb, step(n * 0.3, e)), u_c1.rgb, u_sl.y);
    put(acc, u_c2.rgb, cov(d) * 0.6);
    put(acc, col, cov(d) * on);
    put(acc, col, exp(-max(d, 0.0) / 6.0) * on * 0.45 * (1.0 - cov(d)));  // a little glow round a lit segment
    finish(acc * u_sl.z, u_t.y);
}
