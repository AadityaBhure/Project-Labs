/*
 * The shape of the boat's hull, once for everything that needs it: the drawn mesh, the forces, the
 * water it pushes aside, and the light passing around it.
 */

export const LENGTH = 7.5
export const BEAM = 2.6
export const DRAUGHT = 0.55
/** How much shallower the keel is at the very front. */
const FOREFOOT = 0.18
/** Cross-sections along the hull at which its depth in the water is worked out, stern first. */
export const STATIONS = 9

const narrows = (s: number, how: number) => (BEAM / 2) * (s > -0.2 ? 1 - ((s + 0.2) / 1.2) ** how : 1 - 0.18 * ((-0.2 - s) / 0.8) ** 2)
/** Half width at the waterline and at the deck, and the heights, at s from -1 (stern) to 1 (bow). The bow is sharp below and flares out above. */
export const half = (s: number) => narrows(s, 2.2)
export const deckHalf = (s: number) => narrows(s, 3.6) * 1.04
export const deck = (s: number) => 0.62 + 0.42 * Math.max(0, s) ** 2
export const keel = (s: number) => -DRAUGHT + FOREFOOT * Math.max(0, (s - 0.45) / 0.55) ** 2

/** Half width at a height above the resting waterline, following the same corners as the drawn hull. */
export function halfAt(s: number, up: number) {
  const k = keel(s)
  const w = half(s)
  const corners = [[k, 0], [k * 0.8 + 0.05, 0.62 * w], [0.05, 0.93 * w], [0.22, w], [deck(s), deckHalf(s)]]
  if (up <= k) return 0
  for (let i = 1; i < corners.length; i++) {
    const [[y0, w0], [y1, w1]] = [corners[i - 1], corners[i]]
    if (up < y1) return w0 + ((w1 - w0) * (up - y0)) / (y1 - y0)
  }
  return deckHalf(s)
}

const n = (x: number) => x.toFixed(4)

export const WIDTH = /* glsl */ `
/** Half width of the hull as a share of its widest, from -1 (stern) to 1 (bow). A smaller power is sharper. */
float hullWidth(float s, float power) {
  float ahead = max(s + 0.2, 0.0) / 1.2;
  float behind = max(-0.2 - s, 0.0) / 0.8;
  return s > -0.2 ? 1.0 - pow(ahead, power) : 1.0 - 0.18 * behind * behind;
}`

export const SHAPE = /* glsl */ `
${WIDTH}
float hullDeck(float s) { float b = max(0.0, s); return 0.62 + 0.42 * b * b; }`

/** Follows straight lines through or off the boat. Places are in the boat's own directions: right, up, back. */
export const TRACE = /* glsl */ `
${SHAPE}
float hullKeel(float s) { float b = max(0.0, (s - 0.45) / 0.55); return ${n(-DRAUGHT)} + ${n(FOREFOOT)} * b * b; }
bool inHull(vec3 p) {
  float s = -p.z / ${n(LENGTH / 2)};
  if (abs(s) > 1.0) return false;
  float k = hullKeel(s);
  float top = hullDeck(s);
  if (p.y < k || p.y > top) return false;
  float turn = k * 0.8 + 0.05;
  float w = p.y < turn ? mix(0.0, 0.62, (p.y - k) / max(turn - k, 0.001))
          : p.y < 0.05 ? mix(0.62, 0.93, (p.y - turn) / max(0.05 - turn, 0.001))
          : p.y < 0.22 ? mix(0.93, 1.0, (p.y - 0.05) / 0.17)
          : 1.0;
  w *= hullWidth(s, 2.2);
  if (p.y > 0.22) w = mix(w, 1.04 * hullWidth(s, 3.6), (p.y - 0.22) / (top - 0.22));
  return abs(p.x) < w * ${n(BEAM / 2)};
}
/** How far along the line the hull is, or -1. */
float toHull(vec3 from, vec3 way, float most) {
  float step_ = most / 14.0;
  for (int i = 1; i <= 14; i++) {
    float t = step_ * float(i);
    if (inHull(from + way * t)) {
      float a = t - step_;
      for (int j = 0; j < 4; j++) { float m = 0.5 * (a + t); if (inHull(from + way * m)) t = m; else a = m; }
      return t;
    }
  }
  return -1.0;
}
/** The same for the cabin, a plain box. */
float toCabin(vec3 from, vec3 way) {
  vec3 inv = 1.0 / (way + vec3(1e-5));
  vec3 a = (vec3(-0.8, 0.6, -0.95) - from) * inv;
  vec3 b = (vec3(0.8, 2.25, 1.35) - from) * inv;
  vec3 near = min(a, b);
  vec3 far = max(a, b);
  float enter = max(near.x, max(near.y, near.z));
  return enter > 0.0 && enter < min(far.x, min(far.y, far.z)) ? enter : -1.0;
}`
