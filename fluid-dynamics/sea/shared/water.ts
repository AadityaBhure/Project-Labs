/* Draws any Surface: same mesh, same light, same foam rule, so only the motion differs. */

import type { Context, Program } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram } from './gl.ts'
import { BEAM, LENGTH, SHAPE, TRACE } from './hull.ts'
import type { Light } from './light.ts'
import { CURVE, EARTH, lightOf } from './light.ts'
import { measuredFoam, measuredSlope } from './spectrum.ts'
import type { Roll } from './breakers.ts'
import type { FoamField } from './foam.ts'
import type { Surface } from './surface.ts'

export interface View {
  eye: [number, number, number]
  yaw: number
  pitch: number
  /** How far the head is tilted, if it is, radians. */
  roll?: number
  /** Half the vertical angle of view, radians. */
  halfAngle: number
  width: number
  height: number
  viewProjection: Float32Array
}

/** How the sea should look, apart from its waves. */
export interface Look {
  wind: number
  windAngle: number
  sharp: number
  /** Foam compared with the amount measured at sea. */
  foam: number
  /** Resting place of the water below the viewer, if it differs from the viewer's own. */
  middle?: [number, number]
}

/** Share of the sea under foam. */
export const foamCover = (look: Look) => Math.min(0.45, measuredFoam(look.wind) * look.foam)

/** Where a boat is, and its turn from its own directions (right, up, back) to the world's. */
export interface Pose {
  at: [number, number, number]
  turn: Float32Array
}

/** A hull that people can be inside, where a sheet of water across it would show. */
export interface Hollow {
  /**
   * GLSL with places and directions in the hull's own: right, up, back. It defines:
   *   bool dry(vec3 spot)                   whether a place is inside the hull
   *   vec4 mirrored(vec3 spot, vec3 way)    what of it is seen from the water in a direction, and how much it hides
   *   float sunlit(vec3 spot)               share of the sun that gets past it
   *   void lamplit(vec3 spot, vec3 v, vec3 n, float rough, out vec3 fell, out vec3 shines)
   *                                         light of its lamps on the water, and what the water mirrors of them to v
   *   vec4 uLamps                           above 0 where a lamp is lit, and how bright they look
   */
  glsl: string
  pose: Pose
  bind(program: Program): void
}

/** A square of simulated ripples laid over the sea around something moving. */
export interface Patch {
  texture: WebGLTexture
  /** World position of its corner, and its side in metres. */
  x: number
  z: number
  size: number
}

const vertex = (surface: Surface) => /* glsl */ `
layout(location = 0) in vec3 aAt;   // offset from the viewer, vertex spacing
uniform mat4 uView;
uniform vec3 uEye;
uniform vec4 uPatch;
uniform vec2 uMiddle;   // resting place of the water below the viewer
uniform sampler2D uRipples;
uniform vec4 uBoat;
uniform mat3 uBoatTurn;
uniform sampler2D uRoll;
uniform vec4 uRollAt;   // corner, size, 1 if crests can break
${SHAPE}
// Read inside the triangle even where it covers part of a pixel, or the horizon gets dark specks.
out vec2 vRest;
centroid out vec3 vWorld;
flat out vec2 vSqueeze;
${surface.glsl}

void main() {
  vec2 rest = uMiddle + aAt.xy;
  vec3 p = vec3(rest.x, 0.0, rest.y) + surfacePlace(rest, aAt.z);
  if (uRollAt.w > 0.5) {
    // Breaking crests are thrown forward and carry a roll of tumbling water.
    vec2 q = (rest - uRollAt.xy) / uRollAt.z;
    vec2 rim = min(q, 1.0 - q);
    if (min(rim.x, rim.y) > 0.0) {
      vec4 roll = textureLod(uRoll, q, 0.0) * smoothstep(0.0, 0.1, min(rim.x, rim.y)) * (1.0 - smoothstep(1.2, 3.0, aAt.z));
      p += vec3(roll.y, 0.11 * roll.w, roll.z);
    }
  }
  if (uPatch.z > 0.0) {
    vec2 q = (p.xz - uPatch.xy) / uPatch.z;
    if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) {
      float ripple = textureLod(uRipples, q, 0.0).x;
      p.y += ripple;
      if (uBoat.w > 0.5 && ripple > 0.0) {
        // The boat's own ripples run on inside its outline, where in truth there is no water. Keep them below deck.
        vec3 spot = (p - uBoat.xyz) * uBoatTurn;
        float s = -spot.z / ${(LENGTH / 2).toFixed(2)};
        if (abs(s) < 0.95 && abs(spot.x) < 0.8 * ${(BEAM / 2).toFixed(2)} * hullWidth(s, 2.2)) p.y -= min(ripple, max(0.0, spot.y - hullDeck(s) + 0.15));
      }
    }
  }
  vec2 away = p.xz - uEye.xz;
  p.y -= dot(away, away) * ${CURVE};
  vRest = rest;
  vWorld = p;
  vSqueeze = surfaceSqueeze();
  gl_Position = uView * vec4(p, 1.0);
}`

const fragment = (surface: Surface, light: Light, hollow?: Hollow) => /* glsl */ `
#define PIXELS
in vec2 vRest;
centroid in vec3 vWorld;
flat in vec2 vSqueeze;
uniform vec3 uEye;
uniform float uHidden;     // slope of the ripples too small for any grid
uniform float uFoamLimit;  // standard deviations above average at which water breaks
uniform float uHeight;     // significant wave height
uniform vec4 uPatch;
uniform sampler2D uRipples;
uniform vec4 uField;       // corner, size, 1 if foam is simulated
uniform sampler2D uFoamed;
uniform sampler2D uLimits;
uniform sampler2D uRoll;
uniform vec4 uRollAt;      // corner, size, 1 if crests can break
uniform vec3 uStreaks;     // wind direction, how far foam is drawn into lines
uniform vec4 uBoat;        // place, 1 if there is a boat
uniform mat3 uBoatTurn;
out vec4 colour;
${light.glsl}
${TRACE}
${surface.glsl}${hollow ? `
uniform vec3 uHollow;
uniform mat3 uHollowTurn;
${hollow.glsl}` : ''}

/** Colour of the boat at a place on it, lit simply. */
vec3 boatColour(vec3 p) {
  vec3 paint = p.y < 0.05 ? vec3(0.34, 0.075, 0.05) : vec3(0.62, 0.6, 0.55);
  vec3 out_ = uBoatTurn * vec3(p.x, 0.0, max(0.0, abs(p.z) - 2.0) * sign(p.z));
  return paint * (SUNLIGHT * 1.9 * max(dot(normalize(out_ + vec3(0.0, 0.05, 0.0)), SUN), 0.0) + SKYLIGHT * vec3(0.25, 0.32, 0.38));
}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

/** Churned water starts as a white sheet and tears into lace as it fades. */
float lace(vec2 q, float far) {
  q += 0.35 * vec2(noise(q * 0.9), noise(q * 0.9 + 17.0));
  float l = 0.46 * (1.0 - abs(2.0 * noise(q * 1.3) - 1.0)) + 0.28 * (1.0 - abs(2.0 * noise(q * 3.1 + 5.0) - 1.0))
          + 0.16 * noise(q * 11.0) + 0.1 * noise(q * 27.0);
  return mix(l, 0.6, smoothstep(60.0, 200.0, far));
}

void main() {${hollow ? `
  vec3 aboard = (vWorld - uHollow) * uHollowTurn;
  if (dry(aboard)) discard;` : ''}
  vec2 slope, squeeze;
  float lost;
  surfaceShape(vRest, slope, lost, squeeze);
  float tumbling = 0.0;
  if (uRollAt.w > 0.5) {
    vec2 q = (vRest - uRollAt.xy) / uRollAt.z;
    vec2 rim = min(q, 1.0 - q);
    if (min(rim.x, rim.y) > 0.01) {
      vec4 roll = textureLod(uRoll, q, 0.0);
      if (roll.w > 0.02) {
        float one = 0.6 / uRollAt.z;
        vec3 ax = (textureLod(uRoll, q + vec2(one, 0.0), 0.0) - textureLod(uRoll, q - vec2(one, 0.0), 0.0)).wyz / 1.2;
        vec3 az = (textureLod(uRoll, q + vec2(0.0, one), 0.0) - textureLod(uRoll, q - vec2(0.0, one), 0.0)).wyz / 1.2;
        // Leaning forward squeezes the front of the wave steeper and stretches its back.
        vec2 way = normalize(roll.yz + 1e-5);
        float squeezed = max(0.35, 1.0 + dot(way, vec2(dot(ax.yz, way), dot(az.yz, way))));
        float down = dot(slope, way);
        slope += way * down * (1.0 / squeezed - 1.0) + 0.11 * vec2(ax.x, az.x) / squeezed;
        tumbling = smoothstep(0.1, 0.7, roll.x);
      }
    }
  }
  float churn = 0.0;
  if (uPatch.z > 0.0) {
    vec2 q = (vWorld.xz - uPatch.xy) / uPatch.z;
    if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) {
      vec4 ripple = texture(uRipples, q);
      slope += ripple.yz;
      churn = ripple.w;
    }
  }

  vec3 toEye = uEye - vWorld;
  float far = length(toEye);
  float splash = 0.0;
#ifdef VEILED
  pelted(vRest, far, slope, lost, splash);
#endif
  vec3 v = toEye / far;
  float shone = reaching(-toEye);
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  // Facets turned away from the viewer are hidden by others in front, so lean them back.
  float facing = dot(n, v);
  if (facing < 0.02) { n = normalize(n + v * (0.02 - facing)); facing = 0.02; }

  float rough = clamp(lost + uHidden, 0.0005, 0.25);
  float sigma = sqrt(rough);
  // Average mirror strength of a rough sea: Bruneton, Neyret and Holzschuch, 2010.
  float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));

  bool beside = false;
  vec3 spot = vec3(0.0);
  if (uBoat.w > 0.5) {
    spot = (vWorld - uBoat.xyz) * uBoatTurn;
    beside = abs(spot.x) < 5.0 && abs(spot.z) < 8.0;
  }

  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + sigma * 0.35;
  vec3 reflected = sky(normalize(r));
  float sunny = 1.0;
  if (beside) {
    vec3 way = normalize(r) * uBoatTurn;
    float hull = toHull(spot, way, 3.5);
    float cabin = toCabin(spot, way);
    if (hull > 0.0) reflected = mix(reflected, boatColour(spot + way * hull), 0.6);
    else if (cabin > 0.0) reflected = mix(reflected, boatColour(spot + way * cabin), 0.6);
    vec3 up = SUN * uBoatTurn;
    if (toCabin(spot, up) > 0.0 || toHull(spot, up, 4.0) > 0.0) sunny = 0.0;
  }${hollow ? `
  if (dot(aboard, aboard) < 300.0) {
    vec4 hull = mirrored(aboard, normalize(r) * uHollowTurn);
    reflected = mix(reflected, hull.rgb, hull.a);
  }
  if (dot(aboard, aboard) < 3600.0) sunny *= sunlit(aboard);` : ''}

  // Sun glitter: the share of tiny facets tilted to mirror the sun (Beckmann).
  vec3 h = normalize(v + SUN);
  float nh = max(dot(n, h), 1e-3);
  float tan2 = (1.0 - nh * nh) / (nh * nh);
  float facets = exp(-tan2 / rough) / (3.14159 * rough * nh * nh * nh * nh);
  float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  vec3 glitter = SUNLIGHT * 2.6 * fresnel * facets / (4.0 * max(facing, 0.12)) * smoothstep(-0.05, 0.1, dot(n, SUN)) * sunny * shone;

  // Light coming back out of the water, strongest through thin crests with the sun behind them.
  float crest = clamp(vWorld.y / max(uHeight, 0.3) + 0.35, 0.0, 1.4);
  float through = pow(max(dot(-v, SUN), 0.0), 3.0) * crest * pow(max(0.5 - 0.5 * dot(SUN, n), 0.0), 2.0);
  vec3 body = SKYLIGHT * vec3(0.004, 0.022, 0.034) + vec3(0.012, 0.062, 0.062) * (SUNSHINE * shone * 0.42 * max(dot(n, SUN), 0.0) * mix(0.35, 1.0, sunny) + SKYLIGHT * 0.16 * crest)
            + SUNSHINE * shone * vec3(0.03, 0.22, 0.19) * through * 1.6;
#ifdef SHADED
  // Most of the sea's own blue is sunlight that went down and came back up. Without it, clouds would leave no shadow.
  body += SUNLIGHT * 1.9 * max(SUN.y, 0.0) * vec3(0.0025, 0.0145, 0.033) * shone * mix(0.5, 1.0, sunny);
#endif

  if (beside) {
    // The part of the hull under water, seen through it.
    vec3 way = refract(-v, n, 0.75) * uBoatTurn;
    float hull = toHull(spot, way, 2.2);
    if (hull > 0.0) {
      vec3 clear = exp(-vec3(1.9, 0.75, 0.7) * hull);
      body = mix(body, boatColour(spot + way * hull) * vec3(0.55, 0.7, 0.75), clear);
    }
  }
${hollow ? `
  // Water full of bubbles sends more light back, paler and greener.
  if (churn > 0.02) body += vec3(0.045, 0.125, 0.115) * smoothstep(0.02, 0.8, churn) * (SUNSHINE * shone * 0.7 * max(dot(n, SUN), 0.0) * mix(0.35, 1.0, sunny) + SKYLIGHT * 0.45);
  vec3 lamps = vec3(0.0), shines = vec3(0.0);
  if (uLamps.x + uLamps.y + uLamps.z > 0.0 && dot(aboard, aboard) < 1444.0) {
    lamplit(aboard, v * uHollowTurn, n * uHollowTurn, rough, lamps, shines);
    body += lamps * (vec3(0.006, 0.018, 0.019) + vec3(0.06, 0.11, 0.095) * smoothstep(0.02, 0.8, churn));
  }` : ''}
#ifdef UNDEVELOPED
  const float MOST = 12.0;
#else
  const float MOST = 3.0;
#endif
  vec3 c = mix(body, reflected, mirror) + min(glitter, vec3(MOST))${hollow ? ' + shines' : ''};

  // Foam covers the measured share of the sea. At a distance it blends by its likely cover rather
  // than flickering (after Dupuy and Bruneton, 2012).
  float foam = 0.0;
  float inside = 0.0;
  if (uField.w > 0.5) {
    vec2 q = (vRest - uField.xy) / uField.z;
    vec2 rim = smoothstep(vec2(0.0), vec2(0.08), q) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - q);
    inside = rim.x * rim.y;
  }
  if (inside < 1.0) {
  float limit = uField.w > 0.5 ? texelFetch(uLimits, ivec2(0), 0).y : vSqueeze.x + uFoamLimit * sqrt(vSqueeze.y);
  float grain = noise(vRest * 1.7) * 0.6 + noise(vRest * 5.3) * 0.4 - 0.5;
  float width = sqrt(2.0 * (squeeze.y + 0.0018 * vSqueeze.y * 9.0));
  float x = (squeeze.x + grain * 0.55 * sqrt(vSqueeze.y) - limit) / width;
  foam = (0.5 + 0.5 * sign(x) * sqrt(1.0 - exp(-x * x * 1.2732))) * (1.0 - inside);
  }
  if (inside > 0.0) {
    vec2 f = texture(uFoamed, (vRest - uField.xy) / uField.z).xy;
    if (f.y > 0.06) {
      // Strong wind combs old foam into streaks.
      vec2 lines = vec2(dot(vRest, uStreaks.xy) * mix(1.0, 0.45, uStreaks.z), dot(vRest, vec2(-uStreaks.y, uStreaks.x)));
      float torn = lace(lines, far);
      // It thins as it ages: a sheet, then lace, then faint threads.
      float old = smoothstep(0.98 - 0.85 * f.y, 1.12 - 0.82 * f.y, torn) * (0.12 + 0.88 * f.y * f.y);
      foam += max(old, smoothstep(0.5, 0.9, f.x)) * inside;
    }
  }
  if (churn > 0.06) {
    vec2 q = vWorld.xz;
    foam = max(foam, smoothstep(1.02 - churn, 1.3 - churn * 0.9, lace(q, far)) * (0.35 + 0.65 * churn));
  }
  // Tumbling water is white all through, breaking up at its edges.
  if (tumbling > 0.0) foam = max(foam, smoothstep(0.25, 0.75, tumbling * 1.15 - 0.55 * (1.0 - lace(vRest * 1.6, far))) * 0.97);
  if (foam > 0.02 && far < 90.0) {
    // Lumps and hollows in thick foam, so it catches the light instead of lying flat.
    vec2 q = vRest * 2.3;
    float here = noise(q) + 0.45 * noise(q * 3.1);
    vec2 rise = vec2(noise(q + vec2(0.25, 0.0)) + 0.45 * noise((q + vec2(0.25, 0.0)) * 3.1), noise(q + vec2(0.0, 0.25)) + 0.45 * noise((q + vec2(0.0, 0.25)) * 3.1)) - here;
    vec2 lumps = rise * (0.8 + 2.4 * tumbling) * smoothstep(0.1, 0.8, foam) * (1.0 - smoothstep(40.0, 90.0, far));
    n = normalize(n + vec3(-lumps.x, 0.0, -lumps.y));
  }
  // Foam is a layer of bubbles, thicker in some places than others.
  if (foam > 0.01) foam *= 0.62 + 0.38 * mix(noise(vRest * 6.0) * 0.6 + noise(vRest * 23.0) * 0.7, 0.7, smoothstep(20.0, 80.0, far));
  foam = max(foam, splash);
  vec3 white = vec3(0.62, 0.67, 0.71) * (SKYLIGHT * 0.5 + SUNSHINE * shone * 0.85 * max(dot(n, SUN), 0.0) * mix(0.35, 1.0, sunny)${hollow ? ' + lamps' : ''});
  c = mix(c, white, foam * 0.9);${hollow ? `
#ifdef UNDEVELOPED
  // What a lamp lights keeps its colour in the dark.
  byNight = clamp(1.0 - 1.4 * dot(shines + lamps * (0.05 + 0.6 * foam), vec3(0.3, 0.55, 0.15)) / max(dot(c, vec3(0.3, 0.55, 0.15)), 1e-6), 0.0, 1.0);
#endif
#ifdef GLOWING
  c = glowing(c, vRest, vWorld, toEye, far, facing, foam, churn, crest, aboard);
#endif` : ''}

  c = mix(c, sky(vec3(-v.x, 0.0, -v.z)), 1.0 - exp(-pow(far / 9000.0, 1.4)));
#ifdef VEILED
  c = veil(c, -toEye);
#endif
  colour = vec4(finish(c), 1.0);
}`

const skyFragment = (light: Light) => /* glsl */ `
uniform vec2 uSpan;
uniform vec2 uTurn;
uniform vec2 uSize;
out vec4 colour;
${light.glsl}
void main() {
  vec2 p = (gl_FragCoord.xy / uSize * 2.0 - 1.0) * uSpan;
  float cp = cos(uTurn.y), sp = sin(uTurn.y), cy = cos(uTurn.x), sy = sin(uTurn.x);
  vec3 d = normalize(vec3(p, -1.0));
  d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
  d = vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);
  colour = vec4(finish(beyond(d)), 1.0);
}`

const SECTORS = 32

/** Rings around the viewer: close together underfoot, far apart at the horizon. */
export function buildMesh(rings: number, perSector: number) {
  const across = SECTORS * perSector
  const nearest = 0.28
  const farthest = 16_000
  // r = a (e^(bi) - 1), with the first step `nearest` wide.
  let low = 1e-4
  let high = 1
  for (let i = 0; i < 60; i++) {
    const b = (low + high) / 2
    if ((nearest * (Math.exp(b * rings) - 1)) / (Math.exp(b) - 1) > farthest) high = b
    else low = b
  }
  const b = (low + high) / 2
  const radius = (i: number) => (nearest * (Math.exp(b * i) - 1)) / (Math.exp(b) - 1)
  const points = new Float32Array((rings + 1) * (across + 1) * 3)
  let p = 0
  for (let j = 0; j <= across; j++) {
    const angle = (j / across) * 2 * Math.PI
    for (let i = 0; i <= rings; i++) {
      const r = radius(i)
      points[p++] = r * Math.sin(angle)
      points[p++] = -r * Math.cos(angle)
      points[p++] = Math.max(radius(i + 1) - r, (r * 2 * Math.PI) / across)
    }
  }
  // Grouped by direction, so only the part in view need be drawn.
  const index = new Uint32Array(rings * across * 6)
  let q = 0
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < rings; i++) {
      const a = j * (rings + 1) + i
      const c = a + rings + 1
      index.set([a, c, a + 1, a + 1, c, c + 1], q)
      q += 6
    }
  }
  return { points, index, perSector: rings * perSector * 6 }
}

/** Distances, m, between which water is checked against the view. */
const REACHES = [0, 3, 12, 40, 150, 600, 3000, 16_500]

/**
 * Which directions have water in view. Each is cut into lengths, and a length counts as hidden only if all of it,
 * with room to spare for the waves on it, lies outside one same edge of the picture.
 */
function sectorsInView({ viewProjection: m, eye, yaw, pitch, halfAngle, width, height }: View, waves: number): boolean[] {
  // No water stands higher than this above the viewer's eyes. The lower corners of the picture reach lowest.
  const steepest = Math.sin(Math.atan(0.4))
  const tall = Math.tan(halfAngle)
  if (Math.sin(pitch) - tall * Math.cos(pitch) > steepest * Math.hypot(1, tall, (tall * width) / height)) return Array(SECTORS).fill(false) as boolean[]
  const room = 3 + 2 * waves
  const half = Math.PI / SECTORS
  // Looking well down, the ground underfoot comes into view on every side. Otherwise it is only what lies ahead.
  const steep = Math.abs(pitch) + halfAngle
  const across = Math.atan((tall * width) / height) / Math.cos(Math.min(1.2, steep))
  const aside = steep > 1.1 ? SECTORS : (across + 0.1) / (2 * half) + 1
  /** Whether some water between two distances is on the inner side of an edge. */
  const inside = (sector: number, near: number, far: number, row: number, sign: number) => {
    const [a, b, c, d] = [m[3] + sign * m[row], m[7] + sign * m[4 + row], m[11] + sign * m[8 + row], m[15] + sign * m[12 + row]]
    for (const r of [near, far]) {
      // Water stays below the viewer's eyes close by, and no wave is steep enough to rise faster than this further out.
      const level = b > 0 ? Math.min(room, eye[1] + 0.35 * r) : -room - (r * r) / (2 * EARTH)
      // Waves also carry water sideways, compared with the water below the viewer.
      const spare = Math.min(room, r + 1.5) * Math.hypot(a, c)
      for (const angle of [2 * sector * half, 2 * (sector + 1) * half]) {
        // Straight lines between two directions cut the corner of a circle, so the far side is moved out a little.
        const out = r / Math.cos(half)
        if (a * (eye[0] + out * Math.sin(angle)) + b * level + c * (eye[2] - out * Math.cos(angle)) + d + spare > 0) return true
      }
    }
    return false
  }
  return Array.from({ length: SECTORS }, (_, s) => {
    const from = s + 0.5 + yaw / (2 * half)
    return Math.abs(from - SECTORS * Math.round(from / SECTORS)) < aside && REACHES.some((far, i) => {
      if (!i) return false
      const near = REACHES[i - 1]
      // The left, right, bottom and top edges, then the plane of the viewer's eyes.
      return inside(s, near, far, 0, 1) && inside(s, near, far, 0, -1) && inside(s, near, far, 1, 1) && inside(s, near, far, 1, -1) && inside(s, near, far, 0, 0)
    })
  })
}

/** How many standard deviations above average leaves this share of a bell curve. */
export function tail(share: number): number {
  const p = Math.min(0.5, Math.max(1e-7, share))
  const t = Math.sqrt(-2 * Math.log(p))
  return t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3)
}

export function createWater(context: Context, detail: 'high' | 'low') {
  const { gl } = context
  const light = lightOf(context)
  const { hollow } = context
  const mesh = detail === 'high' ? buildMesh(260, 14) : buildMesh(170, 8)
  const array = gl.createVertexArray()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, mesh.points, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  const empty = gl.createVertexArray()

  const background = createProgram(gl, FULLSCREEN, skyFragment(light))
  let program: Program | null = null
  let shown = ''
  function prepare(surface: Surface) {
    if (shown === surface.glsl) return
    program?.dispose()
    program = createProgram(gl, vertex(surface), fragment(surface, light, hollow))
    shown = surface.glsl
  }

  return {
    /** Starts what this sea needs, ahead of the first picture. */
    prepare,
    draw(surface: Surface, view: View, look: Look, patch: Patch | null, field: FoamField | null = null, boat: Pose | null = null, roll: Roll | null = null) {
      const { wind, sharp } = look
      prepare(surface)
      const p = program!
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      p.use()
      light.bind(p)
      gl.uniformMatrix4fv(p.at('uView'), false, view.viewProjection)
      gl.uniform3fv(p.at('uEye'), view.eye)
      gl.uniform2f(p.at('uMiddle'), look.middle?.[0] ?? view.eye[0], look.middle?.[1] ?? view.eye[2])
      gl.uniform4f(p.at('uBoat'), ...(boat?.at ?? [0, 0, 0] as const), boat ? 1 : 0)
      gl.uniform1i(p.at('uRoll'), 8)
      gl.uniform4f(p.at('uRollAt'), roll?.x ?? 0, roll?.z ?? 0, roll?.size ?? 1, roll ? 1 : 0)
      if (roll) bindTexture(gl, 8, roll.texture)
      if (boat) gl.uniformMatrix3fv(p.at('uBoatTurn'), false, boat.turn)
      if (hollow) {
        hollow.bind(p)
        gl.uniform3fv(p.at('uHollow'), hollow.pose.at)
        gl.uniformMatrix3fv(p.at('uHollowTurn'), false, hollow.pose.turn)
      }
      gl.uniform1f(p.at('uHidden'), Math.max(0.002, measuredSlope(wind) - surface.resolvedSlope))
      gl.uniform1f(p.at('uFoamLimit'), tail(foamCover(look)))
      gl.uniform1f(p.at('uHeight'), surface.waveHeight)
      surface.bind(p, 0, sharp)
      gl.uniform4f(p.at('uPatch'), patch?.x ?? 0, patch?.z ?? 0, patch?.size ?? 0, 0)
      gl.uniform1i(p.at('uRipples'), 5)
      if (patch) bindTexture(gl, 5, patch.texture)
      gl.uniform4f(p.at('uField'), field?.x ?? 0, field?.z ?? 0, field?.size ?? 1, field ? 1 : 0)
      gl.uniform1i(p.at('uFoamed'), 6)
      gl.uniform1i(p.at('uLimits'), 7)
      gl.uniform3f(p.at('uStreaks'), Math.cos(look.windAngle), Math.sin(look.windAngle), Math.min(1, Math.max(0, (wind - 8) / 8)))
      if (field) {
        bindTexture(gl, 6, field.texture)
        bindTexture(gl, 7, field.limits)
      }
      gl.bindVertexArray(array)

      const seen = sectorsInView(view, surface.waveHeight)
      let total = 0
      for (let from = 0; from < SECTORS; from++) {
        if (!seen[from]) continue
        let to = from + 1
        while (to < SECTORS && seen[to]) to++
        gl.drawElements(gl.TRIANGLES, (to - from) * mesh.perSector, gl.UNSIGNED_INT, from * mesh.perSector * 4)
        total += to - from
        from = to
      }
      gl.bindVertexArray(empty)
      return ((total * mesh.perSector) / 3) | 0
    },
    /** Last, so it fills only what the water left uncovered. */
    drawSky(view: View) {
      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LEQUAL)
      gl.depthRange(1, 1)
      background.use()
      light.bind(background)
      gl.bindVertexArray(empty)
      const t = Math.tan(view.halfAngle)
      gl.uniform2f(background.at('uSpan'), (t * view.width) / view.height, t)
      gl.uniform2f(background.at('uTurn'), view.yaw, view.pitch)
      gl.uniform2f(background.at('uSize'), view.width, view.height)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.depthRange(0, 1)
    },
  }
}

/** The nearest and farthest things a view can show, m. */
export const DEPTHS = { near: 0.15, far: 20_000 }

/** `closer` magnifies, like binoculars. */
export function lookFrom(eye: [number, number, number], yaw: number, pitch: number, width: number, height: number, closer = 1, roll = 0): View {
  const halfAngle = Math.atan(Math.tan(Math.min(0.62, Math.max(0.42, Math.atan((Math.tan(0.42) * height) / width)))) / closer)
  const f = 1 / Math.tan(halfAngle)
  const { near, far } = DEPTHS
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const [level, over] = [[cy, 0, -sy], [sy * sp, cp, cy * sp]]
  const [cr, sr] = [Math.cos(roll), Math.sin(roll)]
  const right = level.map((v, i) => v * cr + over[i] * sr)
  const up = over.map((v, i) => v * cr - level[i] * sr)
  const back = [sy * cp, -sp, cy * cp]
  const dot = (a: number[]) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]
  const sx = (f * height) / width
  const za = (far + near) / (near - far)
  const zb = (2 * far * near) / (near - far)
  const m = new Float32Array(16)
  for (let i = 0; i < 3; i++) {
    m[i * 4] = right[i] * sx
    m[i * 4 + 1] = up[i] * f
    m[i * 4 + 2] = back[i] * za
    m[i * 4 + 3] = -back[i]
  }
  m[12] = -dot(right) * sx
  m[13] = -dot(up) * f
  m[14] = -dot(back) * za + zb
  m[15] = dot(back)
  return { eye, yaw, pitch, roll, halfAngle, width, height, viewProjection: m }
}
