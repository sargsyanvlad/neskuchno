// Neskuchno's car seen from above (Dec 6 2026, the owner: one car icon in every look that shows the tyres: M, ID8 SPORT, the info block's
// tyre card), its front up, as M's after the ID7 Sport picture: its shadow, the wheels, the dark grey body lit from the front with light
// sides, the windscreen, the roof and the rear window. Neutral, never a tyre warning. At scale 1 it is 87.5 x 172 px (the wheels' outer
// sides at x +-43.75, the body at y -86..86, the wheels' middles at y 1.55 -+ 43.45); q: px from its middle, s: its scale, a: its alpha.
// tools/pack_shaders.js puts it only into a layer that calls carIcon.
void carIcon(inout vec4 acc, vec2 q, float s, float a) {
    q /= s;
    float b = sdBox(q, vec2(32.0, 86.0), 20.0), side = abs(q.x) - 27.0;
    vec3 g = vec3(0.05, 0.06, 0.07);
    put(acc, vec3(0.0), exp(-max(b, 0.0) / 8.0) * 0.5 * sstep(16.0, 6.0, b) * a);
    put(acc, vec3(0.6, 0.62, 0.66), cov(sdBox(vec2(abs(q.x) - 37.25, abs(q.y - 1.55) - 43.45), vec2(6.5, 14.5), 3.0) * s) * a);
    put(acc, vec3(0.27, 0.28, 0.305) * mix(1.25, 0.8, (q.y + 86.0) / 172.0) + 0.25 * exp(-side * side / 8.0), cov(b * s) * a);
    put(acc, g, cov(sdBox(q - vec2(0.0, -20.0), vec2(26.0 - 0.25 * (q.y + 20.0), 11.0), 5.0) * s) * a);
    put(acc, g, cov(sdBox(q - vec2(0.0, 14.0), vec2(16.0, 17.0), 4.0) * s) * a * 0.7);
    put(acc, g, cov(sdBox(q - vec2(0.0, 60.0), vec2(23.0, 8.0), 4.0) * s) * a);
}
