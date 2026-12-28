// Neskuchno's car seen from above (Dec 6 2026, the owner: one car icon in every look that shows the tyres; the info block's since
// 0.21.0, M's right wing and AMBER's dial with it; ID8 SPORT has a whole car of its own since 0.20.0), its front up. 0.10.2 (the owner, Dec 9 2026: "the TPMS widget simpler, laconic and pleasant", in every look; then, of a line
// drawing of the car: "the simplest thing", and of three: "four wheels"): only the four wheels, light pills where the car's wheels are, no
// body. Neutral, never a tyre warning. At scale 1 it is 87 x 147 px as the old car's wheels (their outer sides at x +-43.5, their middles at
// y 1.55 -+ 43.45). q: px from its middle, s: its scale, a: its alpha. tools/pack_shaders.js puts it only into a layer that calls carIcon.
void carIcon(inout vec4 acc, vec2 q, float s, float a) {
    q /= s;
    put(acc, vec3(0.78, 0.8, 0.84), cov(sdBox(vec2(abs(q.x) - 37.0, abs(q.y - 1.55) - 43.45), vec2(6.5, 15.0), 6.5) * s) * a);
}
