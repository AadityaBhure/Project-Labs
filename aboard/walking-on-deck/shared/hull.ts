/*
 * The shape of the hull, for the forces on it and for keeping the sea out of it. The same numbers are in
 * blender/boat.py, which makes the hull that is drawn.
 */

export const LENGTH = 14
export const BEAM = 3.4

/** Along the hull, `s` runs from -1 (stern) to 1 (bow). Heights are above the resting waterline. */
const narrows = (s: number, how: number) => (s > -0.2 ? 1 - ((s + 0.2) / 1.2) ** how : 1 - 0.18 * ((-0.2 - s) / 0.8) ** 2)
export const deckAt = (s: number) => 1.15 + 0.45 * Math.max(0, s) ** 2 + 0.08 * Math.min(0, s) ** 2
export const keelAt = (s: number) => -0.95 + 0.5 * Math.max(0, (s - 0.35) / 0.65) ** 2 + 0.35 * Math.max(0, (-s - 0.4) / 0.6) ** 2
/** Half width of the hull at a height, as `shipHalf` below. */
export function halfAt(s: number, y: number): number {
  const k = keelAt(s)
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  if (y < k) return 0
  const w = narrows(s, 2.2)
  if (y > 0.22) return (BEAM / 2) * mix(w, 1.04 * narrows(s, 3.6), Math.min(1, (y - 0.22) / (deckAt(s) - 0.22)))
  const at = y < 0.75 * k ? mix(0.06, 0.55, (y - k) / (-0.25 * k))
    : y < 0.35 * k ? mix(0.55, 0.86, (y - 0.75 * k) / (-0.4 * k))
    : y < 0.05 ? mix(0.86, 0.97, (y - 0.35 * k) / (0.05 - 0.35 * k))
    : mix(0.97, 1, Math.min(1, (y - 0.05) / 0.17))
  return (BEAM / 2) * at * w
}

/** `weightAt` is how high her weight sits. Set so that she rolls about once in four seconds, as such yachts do. */
export const HULL = { length: LENGTH, beam: BEAM, weightAt: 0.1 }

/** For the water: places are right, up and back in the boat's own directions. */
export const SHAPE = /* glsl */ `
float shipDeck(float s) { return 1.15 + 0.45 * max(0.0, s) * max(0.0, s) + 0.08 * min(0.0, s) * min(0.0, s); }
float shipKeel(float s) {
  float a = max(0.0, (s - 0.35) / 0.65), b = max(0.0, (-s - 0.4) / 0.6);
  return -0.95 + 0.5 * a * a + 0.35 * b * b;
}
/** Half width of the hull at a height; above the deck, that of the deck. */
float shipHalf(float s, float y) {
  float k = shipKeel(s);
  float w = hullWidth(s, 2.2);
  float at = y < 0.75 * k ? mix(0.06, 0.55, (y - k) / (-0.25 * k))
           : y < 0.35 * k ? mix(0.55, 0.86, (y - 0.75 * k) / (-0.4 * k))
           : y < 0.05 ? mix(0.86, 0.97, (y - 0.35 * k) / (0.05 - 0.35 * k))
           : mix(0.97, 1.0, clamp((y - 0.05) / 0.17, 0.0, 1.0));
  at *= w;
  if (y > 0.22) at = mix(w, 1.04 * hullWidth(s, 3.6), min(1.0, (y - 0.22) / (shipDeck(s) - 0.22)));
  return at * ${(BEAM / 2).toFixed(2)};
}
bool dry(vec3 p) {
  float s = -p.z / ${(LENGTH / 2).toFixed(1)};
  return abs(s) < 0.996 && p.y < 3.0 && p.y > shipKeel(s) && abs(p.x) < shipHalf(s, p.y) - 0.03;
}
`
/** What the water mirrors of her: a colour, and how much of it. */
export const MIRRORED = /* glsl */ `
vec4 mirrored(vec3 spot, vec3 way) {
  if (abs(spot.x) > 6.0 || abs(spot.z) > 11.0) return vec4(0.0);
  float most = 6.0;
  float t = 0.0;
  for (int i = 1; i <= 12; i++) {
    t = most * float(i) / 12.0;
    vec3 p = spot + way * t;
    float s = -p.z / ${(LENGTH / 2).toFixed(1)};
    bool hull = abs(s) < 1.0 && p.y < shipDeck(s) && abs(p.x) < shipHalf(s, p.y);
    bool house = abs(p.x) < 1.1 && p.y < 2.7 && p.z > -2.4 && p.z < 1.6;
    bool trunk = abs(p.x) < 0.95 && p.y < 1.8 && p.z > 1.5 && p.z < 5.4;
    if (hull || house || trunk) {
      vec3 paint = !hull ? vec3(0.33, 0.115, 0.04) : p.y < 0.05 ? vec3(0.2, 0.045, 0.035) : p.y < 0.22 ? vec3(0.03, 0.07, 0.2) : vec3(0.72, 0.67, 0.55);
      vec3 out_ = normalize(uHollowTurn * vec3(p.x, 0.0, max(0.0, abs(p.z) - 5.0) * sign(p.z)) + 1e-4);
      vec3 c = paint * (SUNLIGHT * 1.9 * max(dot(out_, SUN), 0.0) + SKYLIGHT * vec3(0.25, 0.32, 0.38));
      return vec4(c, 0.85);
    }
  }
  return vec4(0.0);
}
`
export const HOLLOW = `${SHAPE}${MIRRORED}`
