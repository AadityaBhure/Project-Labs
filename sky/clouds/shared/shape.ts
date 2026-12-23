/* The shape of clouds and the way light goes through them, for the graphics card. Kilometres throughout. */

import { AIR } from '../../day-and-night/shared/air.ts'
import type { Way } from './kinds.ts'
import { BLOCK, MAP } from './field.ts'

export const CLOUDS = /* glsl */ `
precision highp sampler3D;
precision highp sampler2DArray;
${AIR}
uniform sampler2DArray uMap; // for low cloud, for high cloud
uniform sampler3D uBillows;
uniform vec4 uLow;     // cover, lowest underside, height, lumpiness
uniform vec2 uRise;    // how much higher the highest clouds start, and how much less they reach up from there
uniform vec4 uHigh;    // cover, height, kind; share of low clouds that are ragged
uniform vec2 uDrift;   // how far the wind has carried the clouds, shape and all
uniform vec2 uScale;   // how much finer than drawn: small clouds stand close together, tall ones far apart
uniform float uAge;    // seconds of slow change: fraying edges, clouds that swell and thin
uniform vec3 uLamp;    // towards the sun or moon
uniform vec3 uGlare;   // its strength above the air, as shown
uniform vec3 uAbove;   // light from the clear sky, evened out over it
uniform vec3 uBelow;   // light coming up from the sea

/** Light lost in a kilometre of thick cloud. */
const float THICK = 42.0;

/** Light lost on the way up through a cloud drawn flat. Very tall ones would only be black. */
#define DEEP (THICK * 0.55 * (1.0 - exp(-uLow.z)))

/** Nothing of the low cloud is above this. */
#define ROOF (uLow.y + uLow.z + max(0.0, uRise.x - uRise.y))

/** Distance along a direction from the sea to a height. */
float rising(vec3 d, float height) {
  float b = GROUND * d.y;
  return -b + sqrt(b * b + 2.0 * GROUND * height + height * height);
}
float heightAt(vec3 d, float t) { return sqrt(GROUND * GROUND + t * t + 2.0 * GROUND * t * d.y) - GROUND; }

/** How far inside a cloud a place is, seen on the map: below 0 is open sky. */
float within(float field, float cover, float soft) {
  return (field - 1.0 + cover) / soft + 1.2 * smoothstep(0.8, 1.0, cover);
}
/** How much higher than the lowest its underside is here, 0 to 1: every cloud has its own height and its own lumps. */
float uneven;
/** Height at which the cloud here starts, and how far it can reach up from there. */
float under, reachUp;
/** Whether a cloud is smooth, 0, or ragged, 1. */
float torn;
/** Where a cloud is in its own slow swelling and thinning. */
float turn;
#ifdef FLAT
/** Drawn flat, clouds lie in two sheets: those near the usual level, and those well above it. */
float lift;
int sheet = 0;
#define SHEETS (uRise.x > 0.05 ? 2 : 1)
#define LEVEL (uLow.y + (SHEETS == 2 ? (sheet == 0 ? 0.13 : 0.6) : 0.0) * uRise.x + 0.35 * uLow.z)
/** Takes clouds of the other sheet away. Both keep the seam between them, so that no gap shows. */
float mine() { return SHEETS == 1 ? 0.0 : 1.8 * (sheet == 0 ? smoothstep(0.36, 0.5, lift) : 1.0 - smoothstep(0.22, 0.36, lift)); }
#endif
float lowField(vec2 q, float lod) {
  vec4 m = textureLod(uMap, vec3((q - uDrift) * uScale.x / ${MAP}.0, 0.0), lod + log2(uScale.x));
  float l = uLow.w;
  turn = 12.6 * m.g;
  torn = smoothstep(0.15, -0.15, m.g - mix(-0.15, 1.15, uHigh.w));
  uneven = 0.6 * m.g + 0.4 * (1.0 - m.a);
  under = uLow.y + uRise.x * m.b;
  reachUp = uLow.z - uRise.y * m.b;
#ifdef FLAT
  lift = m.b;
#endif
  float c = mix(m.g, m.r, l);
  return 0.5 + (c - 0.5) / sqrt(l * l + (1.0 - l) * (1.0 - l));
}

/** The same as cloud() gives, before it is cut off at thick cloud. */
float fullness;

/** Room in which undersides rise and fall, in kilometres. Tall clouds have coarser ones. */
#define HANG min(0.34 * uLow.z, 0.2 + 0.035 * uLow.z)

/**
 * Thickness of cloud at a place, 0 to 1. Most undersides lie near the height where rising air has cooled to
 * its dew point, others well above it. All are lumpy: they hang lowest under the middle and are carved like the rest.
 */
float cloud(vec3 p, float lod, bool fine) {
  fullness = 0.0;
  if (p.y <= uLow.y || p.y >= ROOF || uLow.x < 0.01) return 0.0;
  float l = uLow.w;
  // Wind differs with height and bends them a little, so no side stands straight up.
  float bend = 4.5 * p.y / (0.4 + 0.3 * uLow.z);
  float u = within(lowField(p.xz + 0.045 * uLow.z * vec2(sin(bend), cos(1.37 * bend)), lod), uLow.x, mix(0.5, 0.36, l));
#ifdef FLAT
  float h = 0.35;
  u -= mine();
#else
  float h = (p.y - under) / reachUp;
  if (h <= 0.0 || h >= 1.0) return 0.0;
#endif
  if (u < -0.6) return 0.0;
  u += 0.08 * sin(turn + uAge * 0.0035);
  // Heaps rise highest over their middles; a sheet is nearly level.
  float top = mix(0.92, 0.2 + 0.8 * sqrt(clamp(u, 0.0, 1.0)), l);
  float f = min(u * 1.15, (top - h) * mix(3.5, 2.2, l));
  float hang = h * reachUp / HANG - 0.45 - 0.8 * uneven - 0.6 * (1.0 - clamp(1.6 * u, 0.0, 1.0));
#ifdef FLAT
  hang = 9.0; // drawn flat, clouds have no underside
#else
  f += 0.09 * smoothstep(-0.2, 0.1, u); // makes up for what the undersides lose
#endif
  f = min(f, hang * 1.1);
  // Clouds that reach the top of the weather spread out there.
  float grown = smoothstep(6.0, 9.0, uLow.z);
  if (grown > 0.0) f = max(f, grown * min(u * 1.1 + 0.15, 1.0 - abs(h - 0.84) / 0.13));
  float size = uScale.y;
  lod += log2(size);
  // The billows belong to their cloud and travel with it. They only sway a little.
  vec3 own = vec3(p.x - uDrift.x, p.y - 0.04 * sin(turn + uAge * 0.0025), p.z - uDrift.y);
  vec4 b = textureLod(uBillows, own * size / ${BLOCK}.0, lod);
  // Smooth clouds are broad mounds with gentle swellings, ragged ones are carved deeper.
  f += (mix(b.b, b.r, 0.72 + 0.28 * torn) - 0.5) * mix(0.7, 1.25, l);
  if (f <= -0.05) return 0.0;
  if (fine) {
    // The smallest ones creep outwards, so edges fray and pieces come loose.
    vec4 e = textureLod(uBillows, (own - uAge * vec3(0.00007, 0.00012, 0.00005)) * size * 5.0 / ${BLOCK}.0, lod);
    // Billows on the way up, wisps where the cloud is drying out near its base.
    float bite = mix(1.0 - e.g, e.g, smoothstep(1.6, 0.2, hang) * 0.7);
    f -= mix(0.08 + 0.5 * bite, bite, torn) * mix(0.3, 0.62, l) * (1.0 - 0.75 * smoothstep(0.3, 1.2, f));
    // Undersides are rougher still: small rags and pockets.
    f += (e.r - 0.55) * mix(0.5, 0.9, l) * mix(0.25, 1.0, torn) * smoothstep(2.2, 0.6, hang);
  } else f -= 0.1;
  fullness = max(f, 0.0);
  // The rims of smooth clouds thin out softly, like vapour.
  return clamp(f * mix(2.4, mix(2.3, 4.5, torn), l), 0.0, 1.0);
}

float lobe(float g, float c) { return 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }

/**
 * Light that finds its way through this much cloud and turns towards the eye. Drops throw light mostly
 * forwards, which makes the bright rim around the sun. Light that bounces often spreads and gets deeper.
 */
float passed(float lost, float c) {
  return mix(lobe(0.82, c), lobe(-0.18, c), 0.32) * exp(-lost)
       + 0.55 * mix(lobe(0.45, c), lobe(-0.1, c), 0.35) * exp(-0.32 * lost)
       + 0.0795775 * 0.85 / (1.0 + 0.13 * lost);
}
/** The same for thin ice cloud, where light rarely bounces twice. */
float passedThin(float lost, float c) {
  return mix(lobe(0.78, c), lobe(-0.05, c), 0.4) * exp(-lost) + 0.0795775 * 0.5 * (1.0 - exp(-lost));
}
/** Light from the sky above and the sea below that reaches inside. Lumps are open to it from below, hollows are not. */
vec3 allRound(float over, float h, float open) {
  return uAbove * mix(0.45 * open, 1.0, h) / (1.0 + 0.16 * over) + uBelow * mix(open, 0.25, h);
}

/** Sunlight at a place in the sky. High clouds see the sun after it has set below. */
vec3 lampAt(vec3 p) {
  vec3 up = vec3(p.x, p.y + GROUND, p.z);
  float r = length(up);
  return uGlare * arriving(r, dot(up / r, uLamp));
}

/** High, thin cloud: how much light it stops. */
float highCloud(vec2 q, float lod) {
  if (uHigh.x < 0.01) return 0.0;
  float kind = uHigh.z;
  vec2 at = (q - uDrift) / ${MAP}.0;
  vec4 m = textureLod(uMap, vec3(at, 1.0), lod);
  // Threads of several sizes, bent by the map so that they do not run dead straight.
  vec2 bent = at + 0.02 * vec2(m.g, m.b);
  float fine = 0.5 * textureLod(uBillows, vec3(bent.x * 2.0, 0.37, bent.y * 13.0), lod).b + 0.32 * textureLod(uBillows, vec3(bent.x * 5.0, 0.71, bent.y * 38.0), lod).b + 0.18 * textureLod(uBillows, vec3(bent.x * 13.0, 0.13, bent.y * 97.0), lod).b;
  float thread = within(m.b + 0.22 * (fine - 0.5), uHigh.x, 0.75);
  float wisps = 0.5 * pow(clamp(thread, 0.0, 1.0), 1.6) * max(0.0, 2.6 * fine - 0.65);
  float veil = (0.05 + 0.2 * m.g + 0.12 * fine) * smoothstep(-0.1, 1.0, within(m.g, uHigh.x, 0.6));
  vec4 crooked = textureLod(uBillows, vec3(at.x * 24.0, 0.3, at.y * 24.0), lod);
  float small = textureLod(uMap, vec3(vec2(at.x * 2.3, at.y * 3.4) + 0.011 * (crooked.br - 0.5), 1.0), lod).a;
  float scales = clamp(within(0.35 * m.a + 0.65 * small + 0.3 * (crooked.g - 0.5), uHigh.x, 0.55), 0.0, 1.0);
  float ripples = 1.5 * scales * smoothstep(-0.2, 0.5, within(m.g, uHigh.x + 0.1, 0.5));
  return kind < 1.0 ? mix(wisps, veil, kind) : mix(veil, ripples, kind - 1.0);
}
`

/** Light lost between a place under the clouds and the lamp. */
export const SHADE = (way: Way) => /* glsl */ `
float shadeAt(vec2 q) {
  vec3 l = normalize(vec3(uLamp.x, max(uLamp.y, 0.012), uLamp.z));
  float high = rising(l, uHigh.y);
  float lost = highCloud(q + l.xz * high, 2.0) / max(l.y, 0.15);
  if (uLow.x > 0.01) {
${way === 'flat' ? /* glsl */ `
    for (sheet = 0; sheet < SHEETS; sheet++) {
      float t = rising(l, LEVEL);
      lost += cloud(vec3(q.x + l.x * t, LEVEL, q.y + l.z * t), 1.0, false) * DEEP;
    }` : /* glsl */ `
    float from = rising(l, uLow.y), to = rising(l, ROOF);
    float part = (to - from) / 14.0;
    for (int i = 0; i < 14; i++) {
      float t = from + (float(i) + 0.5) * part;
      lost += cloud(vec3(q.x + l.x * t, heightAt(l, t), q.y + l.z * t), 1.0, false) * THICK * part;
    }`}
  }
  return exp(-min(lost, 30.0));
}`

/** Paints one direction: colour of the clouds as shown, and how much of what lies behind they hide. */
export const paint = (way: Way, steps: number, sunSteps: number) => /* glsl */ `
/** Fades distant cloud into the air in front of it, blue first. */
vec3 clearness(float t, float height) {
  float air = t * mix(1.0, 0.62, clamp(height / 8.0, 0.0, 1.0));
  float haze = min(t, t * 1.2 / max(height, 1.2));
  return exp(-(vec3(0.0084, 0.01356, 0.0272) * air + 0.0044 * haze));
}

/** How much the cloud hides, over how far away it is, and over that squared. Averaged, near cloud counts most. */
vec2 nearness;
vec4 paint(vec3 d, float chance) {
  nearness = vec2(0.0);
  float c = dot(d, uLamp);
  vec3 sum = vec3(0.0);
  float left = 1.0;
  // Light in the air in front of the clouds: less, and greyer, the more they shade it.
  vec3 haze = clearSky(d) * uMurk;
  haze = mix(vec3(dot(haze, vec3(0.2126, 0.7152, 0.0722))), haze, smoothstep(0.1, 0.8, uMurk));
  if (uLow.x > 0.01) {
    vec3 glow = vec3(0.0);
    float weight = 0.0, reach = 0.0;
${way === 'flat' ? /* glsl */ `
    // One look at each sheet, spread over the thickness the cloud would have.
    for (sheet = 0; sheet < SHEETS; sheet++) {
    if (left < 0.02) break;
    float height = LEVEL;
    float t = rising(d, height);
    vec3 p = vec3(d.x * t, height, d.z * t);
    float lod = clamp(log2(t * 0.02), 0.0, 5.0);
    float here = cloud(p, lod, true) * DEEP;
    float full = fullness;
    if (here > 0.002) {
      // Light comes in from the lamp's side through whatever cloud stands there.
      float lean = min(1.0, 0.35 / max(uLamp.y, 0.08));
      vec2 side = normalize(uLamp.xz + 1e-5) * 0.35 * uLow.z * lean;
      cloud(p + vec3(side.x, 0.0, side.y), lod, true);
      float before = 0.6 * fullness;
      cloud(p + 2.4 * vec3(side.x, 0.0, side.y), lod, false);
      before += 0.4 * fullness;
      float lost = DEEP * (0.65 * min(full, 1.6) + 0.75 * min(before, 1.6) * lean);
      float pass = exp(-here / max(d.y, 0.35));
      float hides = left * (1.0 - pass);
      glow += (lampAt(p) * passed(lost, c) + allRound(DEEP * 0.7 * full, 0.4, 1.0)) * hides;
      reach += t * hides;
      weight += hides;
      left *= pass;
    }
    }` : /* glsl */ `
    float from = rising(d, uLow.y), to = min(rising(d, ROOF), 190.0);
    float t = from;
    // Steps grow with distance; empty air is crossed in bigger ones.
    float least = max((to - from) / ${steps.toFixed(1)}, 0.03);
    float once = max(min(least, 0.09 + 0.011 * from), (to - from) / ${(steps * 1.6).toFixed(1)});
    t += once * chance;
    bool inside = false;
    // Sunlight inside a cloud changes slowly, so it is followed at every other step only.
    vec3 beam = vec3(0.0);
    float open = 1.0;
    int stale = 0;
    float part = once;
    bool outside = true;
    for (int i = 0; i < ${steps * 2}; i++) {
      if (t >= to || left < 0.04) break;
      float height = heightAt(d, t);
      vec3 p = vec3(d.x * t, height, d.z * t);
      float lod = clamp(log2(t * 0.025), 0.0, 5.0);
      if (!inside) {
        // Feel ahead for cloud; on touching it, step back and go carefully.
        if (cloud(p, lod, false) <= 0.0) { t += once * 1.9; continue; }
        inside = outside = true;
        part = once;
        t -= once * 0.95;
        continue;
      }
      float here = cloud(p, lod, true);
      if (here > 0.001) {
        if (outside) {
          // Just gone in: find where, or the light would depend on where the steps happened to fall.
          outside = false;
          float back = 0.5 * once;
          for (int j = 0; j < 3; j++) {
            float before = t - back;
            vec3 q = vec3(d.x * before, heightAt(d, before), d.z * before);
            if (cloud(q, lod, true) > 0.001) t = before;
            back *= 0.5;
          }
          // Looked at a little way in, where there is something to see.
          // By chance a bit more or less, or thin edges would show rings.
          t += 0.06 * chance;
          height = heightAt(d, t);
          p = vec3(d.x * t, height, d.z * t);
          here = max(cloud(p, lod, true), 0.02);
          stale = 0;
        }
        // Where in its own cloud this is, before the looks towards the sun ask about others.
        float h = (height - under) / reachUp;
        float over = (1.0 - h) * reachUp * THICK * 0.55 * here;
        // Thick cloud hides itself within a few metres, so steps are short there.
        part = clamp((0.6 + 1.2 * fract(chance + 0.61803399 * float(i))) / (here * THICK), 0.15 * once, once);
        if (stale-- <= 0) {
        stale = 1;
        float lost = 0.0;
        float stride = 0.07 + 0.016 * uLow.z;
        float s = -0.2 * stride;
        for (int j = 0; j < ${sunSteps}; j++) {
          vec3 q = p + uLamp * (s + stride * 0.5);
          lost += cloud(q, lod + 0.35 * float(j), j < 2) * stride;
          s += stride;
          stride *= 1.75;
        }
        cloud(p - vec3(0.0, 0.3 * HANG, 0.0), lod + 0.5, false);
        open = 1.08 - 0.4 * smoothstep(0.0, 1.1, fullness);
        beam = lampAt(p) * passed(lost * THICK, c);
        }
        vec3 source = beam + allRound(over, h, open);
        float pass = exp(-here * THICK * part);
        glow += left * source * (1.0 - pass);
        reach += t * left * (1.0 - pass);
        weight += left * (1.0 - pass);
        left *= pass;
      } else {
        outside = true;
        part = once;
        if (cloud(p, lod, false) <= 0.0) inside = false;
      }
      t += part;
    }
    if (left < 0.04) left = 0.0;`}
    if (weight > 0.0) {
      float t = reach / weight;
      nearness = (1.0 - left) * vec2(1.0 / (t * t), 1.0 / t);
      vec3 clear = clearness(t, uLow.y + 0.4 * uLow.z);
      sum = glow * clear + haze * (1.0 - left) * (1.0 - clear);
      // The furthest cloud melts into the horizon.
      float edge = smoothstep(190.0, 110.0, t);
      sum = mix(haze * (1.0 - left), sum, edge);
    }
  }
  if (left > 0.01 && uHigh.x > 0.01) {
    float t = rising(d, uHigh.y);
    vec3 p = vec3(d.x * t, uHigh.y, d.z * t);
    float lost = highCloud(p.xz, clamp(log2(t * 0.02), 0.0, 6.0)) / max(d.y, 0.3);
    if (lost > 0.001) {
      float away = acos(clamp(c, -1.0, 1.0));
      // Ice crystals bend light by 22 degrees or more: a ring around the lamp, reddish inside.
      vec3 ring = uHigh.z < 1.5 && uHigh.z > 0.5 ? vec3(1.0, 0.86, 0.72) * smoothstep(vec3(0.371, 0.377, 0.383), vec3(0.385, 0.391, 0.397), vec3(away)) * exp(-max(away - 0.385, 0.0) / 0.045) : vec3(0.0);
      vec3 source = lampAt(p) * (passedThin(0.6 * lost, c) + 0.05 * ring) + 0.8 * uAbove + 0.4 * uBelow;
      float hides = 1.0 - exp(-lost);
      vec3 clear = clearness(t, uHigh.y);
      sum += left * hides * (source * clear + haze * (1.0 - clear));
      nearness += left * hides * vec2(1.0 / (t * t), 1.0 / t);
      left *= 1.0 - hides;
    }
  }
  return vec4(sum, 1.0 - left);
}`
