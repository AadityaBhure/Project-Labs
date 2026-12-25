/* Two things that go between the boat and the water: sunlight thrown up onto her, and her own mirror image. */

import { BEAM, LENGTH, SHAPE } from '../../../aboard/walking-on-deck/shared/hull.ts'
import { SHAPE as WIDTHS } from '../../../fluid-dynamics/sea/shared/hull.ts'

/**
 * Sunlight that waves mirror up onto the hull and through the windows onto the ceiling. A place gets it if the way
 * down to the water, towards where the sun would be if the sea were a mirror, is free. Waves gather that light into
 * moving lines, sharpest close to the water.
 */
export const DANCING = /* glsl */ `
${WIDTHS}
${SHAPE}
uniform vec4 uDance;       // time, height of the boat, how much, where the finished side begins
float ridge(vec3 p) { return 1.0 - abs(2.0 * grain3(p) - 1.0); }
vec3 dancing(vec3 spot, vec3 n, mat3 turn, float open) {
  if (uDance.z <= 0.0 || gl_FragCoord.x < uDance.w || SUN.y < 0.015) return vec3(0.0);
  vec3 to = vec3(SUN.x, -SUN.y, SUN.z);
  vec3 way = to * turn;
  float face = dot(n, way);
  if (face <= 0.0) return vec3(0.0);
  float free = 1.0;
  bool housed = abs(spot.x) < 1.09 && spot.z > -2.42 && spot.z < 1.62 && spot.y > 0.4 && spot.y < 2.68;
  // Below deck only the outside of the hull gets any.
  float along = clamp(-spot.z / ${(LENGTH / 2).toFixed(1)}, -1.0, 1.0);
  float under = spot.y - shipDeck(along);
  if (!housed && (under < 0.0 ? abs(spot.x) < shipHalf(along, spot.y) - 0.09 || n.x * spot.x < -0.02 : abs(spot.x) < 0.9 && spot.y < 1.74 && n.x * spot.x < 0.0)) return vec3(0.0);
  if (housed) {
    // Out through a window: at the sides, or ahead.
    float side = (sign(way.x) * 1.09 - spot.x) / (abs(way.x) < 1e-4 ? 1e-4 : way.x);
    float front = way.z < 0.0 ? (-2.42 - spot.z) / way.z : 1e3;
    vec3 out_ = spot + way * min(side, front);
    vec2 pane = side < front ? vec2(out_.z + 0.33, 1.68) : vec2(out_.x, 0.95);
    free = smoothstep(1.56, 1.66, out_.y) * (1.0 - smoothstep(2.3, 2.4, out_.y)) * (1.0 - smoothstep(pane.y - 0.05, pane.y + 0.05, abs(pane.x)));
  }
  if (housed || under > 0.02) {
    // Then clear of the deck's edge.
    float rail = abs(way.x) < 1e-4 ? 1e3 : (sign(way.x) * ${(BEAM / 2).toFixed(2)} - spot.x) / way.x;
    float high = spot.y + way.y * rail;
    free *= rail > 12.0 ? 0.0 : smoothstep(1.28, 1.45, high);
  }
  // Ribs inside are close to the hull, but hardly any daylight reaches them.
  else free = smoothstep(0.16, 0.3, open);
  if (free <= 0.0) return vec3(0.0);
  vec3 world = turn * spot;
  float drop = max(world.y + uDance.y, 0.02) / SUN.y;
  // Across the light, so that the lines are as wide on the hull as they are tall.
  vec3 side = normalize(vec3(to.z, 0.0, -to.x));
  vec3 met = world + to * drop;
  vec2 q = vec2(dot(met, side), dot(world, cross(side, to)) * 1.5) + 0.35 * met.xz;
  // Further from the water they are wider and softer.
  q /= 1.0 + 0.16 * drop;
  // What a rough sea sends back of a sun this high.
  float back = 0.02 + 0.98 * pow(1.0 - SUN.y, 5.0) * 0.62;
  vec2 warp = vec2(grain3(vec3(q * 1.1, uDance.x * 0.35)), grain3(vec3(q * 1.1 + 31.0, uDance.x * 0.35))) - 0.5;
  q += warp * 1.3;
  float a = ridge(vec3(q * 1.7, uDance.x * 0.7)), b = ridge(vec3(q * 3.1 + 7.0, uDance.x));
  float lines = pow(a, 7.0) * 2.2 + pow(b, 6.0) * 1.3 + pow(a * b, 3.0) * 2.4;
  float sharp = exp(-drop * 0.03);
  return SUNLIGHT * 1.55 * back * face * free * uDance.z * mix(0.6, 0.12 + lines, sharp) * reaching(vec3(0.0));
}
`

/** Her mirror image, found by stepping along each ray as far as is free. Its edge is as soft as the water is rough. */
export const SOFT_MIRROR = /* glsl */ `
uniform float uSoft;       // where the finished side begins
float off(vec3 p, vec3 low, vec3 high) {
  vec3 d = abs(p - 0.5 * (low + high)) - 0.5 * (high - low);
  return length(max(d, vec3(0.0))) + min(max(d.x, max(d.y, d.z)), 0.0);
}
float offHull(vec3 p) {
  float s = clamp(-p.z / ${(LENGTH / 2).toFixed(1)}, -1.0, 1.0);
  float aside = abs(p.x) - shipHalf(s, clamp(p.y, shipKeel(s) + 0.02, shipDeck(s)));
  return max(max(aside * 0.85, p.y - shipDeck(s) - 0.12), abs(p.z) - ${(LENGTH / 2).toFixed(1)});
}
vec4 mirrored(vec3 spot, vec3 way) {
  if (abs(spot.x) > 15.0 || abs(spot.z) > 20.0 || way.y < 0.01) return vec4(0.0);
  bool soft = gl_FragCoord.x >= uSoft;
  float t = 0.05;
  // How much of the hull, and of the wood above it, and how far away.
  vec2 white = vec2(0.0), wood = vec2(0.0);
  int what = 1;
  for (int i = 0; i < 18 && t < 22.0; i++) {
    vec3 p = spot + way * t;
    float hull = offHull(p);
    float house = off(p, vec3(-1.1, 1.0, -2.45), vec3(1.1, 2.72, 1.62));
    float trunk = off(p, vec3(-0.95, 1.0, 1.5), vec3(0.95, 1.8, 5.4));
    float mast = max(length(p.xz - vec2(0.0, 2.15)) - 0.07, p.y - 7.4);
    float above = min(min(house, trunk), mast), d = min(hull, above);
    // A cone, not a line: rough water mirrors a little of what the line only just misses.
    float wide = 0.04 + 0.1 * t;
    vec2 got = soft ? 1.0 - smoothstep(vec2(-0.6 * wide), vec2(wide), vec2(hull, above)) : step(vec2(hull, above), vec2(0.02));
    if (got.x > white.x) white = vec2(got.x, t);
    if (got.y > wood.x) { wood = vec2(got.y, t); what = above == house ? 1 : 2; }
    if (max(got.x, got.y) > 0.99) break;
    t += max(d * 0.9, 0.10 + 0.02 * t);
  }
  if (white.x + wood.x <= 0.0) return vec4(0.0);
  vec3 p = spot + way * white.y;
  float blur = soft ? 0.05 + 0.07 * white.y : 0.02;
  vec3 paint = mix(mix(vec3(0.2, 0.045, 0.035), vec3(0.03, 0.07, 0.24), smoothstep(-blur, blur, p.y - 0.05)), vec3(0.76, 0.70, 0.57), smoothstep(-blur, blur, p.y - 0.22));
  paint = mix(paint, vec3(0.36, 0.14, 0.05), smoothstep(-blur, blur, p.y - shipDeck(clamp(-p.z / ${(LENGTH / 2).toFixed(1)}, -1.0, 1.0)) + 0.04));
  vec3 q = spot + way * wood.y;
  // Glass in the wheelhouse.
  float glass = what == 1 ? smoothstep(1.5, 1.7, q.y) * (1.0 - smoothstep(2.25, 2.45, q.y)) * 0.7 : 0.0;
  vec3 out_ = normalize(uHollowTurn * vec3(spot.x, 0.0, max(0.0, abs(p.z) - 5.0) * sign(p.z)) + 1e-4);
  vec3 lit = SUNLIGHT * 1.9 * max(dot(out_, SUN), 0.0) + SKYLIGHT * vec3(0.30, 0.37, 0.43);
  vec3 c = mix(mix(vec3(0.33, 0.125, 0.045) * lit, SKYLIGHT * vec3(0.12, 0.15, 0.18), glass), paint * lit, white.x / max(white.x + wood.x * (1.0 - white.x), 1e-4));
  return vec4(c, (1.0 - (1.0 - white.x) * (1.0 - wood.x)) * 0.94);
}
`
