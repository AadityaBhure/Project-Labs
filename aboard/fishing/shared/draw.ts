/*
 * How the rod, the line, the float and the fish look, and what they do to the water. Everything is placed from the
 * viewer's eye, so that it stands as still far out at sea as it does at the start.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import { DEPTHS } from '../../../fluid-dynamics/sea/shared/water.ts'
import { PROBED } from '../../switches-and-objects/shared/probes.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import { SHADE, SHADOW } from '../../walking-on-deck/shared/ship.ts'
import type { Fish } from './fish.ts'
import { KINDS } from './fish.ts'
import type { Shape } from './shapes.ts'
import { drum, fillet, fish, float, holder, NUMBERS, REEL, rod, STUFF } from './shapes.ts'
import type { Tackle } from './tackle.ts'
import { LONG, POINTS } from './tackle.ts'

const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vector): Vector => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
/** Points drawn for each piece of line, and numbers for each ring or drop. */
const FINER = 3
const FLOATS = 12
const MANY = 160
const [RING, DROP] = [0, 1]

/** Where the rod is: the end of its grip, which way it points, and which way its rings hang. All in the world. */
export interface Held {
  butt: Vector
  way: Vector
  down: Vector
}

/** A fish that was kept, or one half of it in a pan. All in the world. */
export interface Also {
  fish: Fish
  whole: boolean
  at: Vector
  /** To its side, up, and from nose to tail. */
  axes: [Vector, Vector, Vector]
  long: number
  /** How far each side is fried: the flesh and the skin. 1 is golden, 2 is burnt. */
  done: [number, number]
  /** The light where it is, from probes.ts, and the ship's lamps. */
  here: Float32Array
  lamps: Float32Array
}

type Hollow = NonNullable<Context['hollow']>
type Light = ReturnType<typeof lightOf>

/** Light on small things in the open air, for this page's own shaders and for others that lay things beside them. */
export const outdoors = (light: Light) => /* glsl */ `
${light.glsl}
/** What is seen from here in a direction: the sky, or the sea below it. */
vec3 allAround(vec3 d, float rough) {
  vec3 up = sky(normalize(vec3(d.x, max(abs(d.y), 0.03 + 0.25 * rough), d.z)));
  float bare = 1.0 - abs(d.y);
  vec3 sea = up * (0.05 + 0.6 * bare * bare * bare * bare) + SKYLIGHT * vec3(0.012, 0.045, 0.06);
  return mix(sea, up, smoothstep(-0.01 - 0.5 * rough, 0.01 + 0.5 * rough, d.y));
}
vec3 skylit(vec3 n) {
  return SKYLIGHT * vec3(0.42, 0.5, 0.6) * mix(0.4, 1.05, 0.5 + 0.5 * n.y) + SUNLIGHT * vec3(0.17, 0.145, 0.115) * (1.0 + 0.6 * dot(n, SUN)) * (0.3 + 0.7 * max(SUN.y, 0.0));
}
uniform vec4 uLit;   // the lamp on deck, seen from the eye, and how bright it looks
vec3 lamplit(vec3 way) {
  vec3 off = way - uLit.xyz;
  return vec3(1.0, 0.84, 0.62) * uLit.w * 1.5 / (1.0 + 0.16 * dot(off, off));
}
float dice(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float mottled(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(dice(i), dice(i + e.yxx), f.x), mix(dice(i + e.xyx), dice(i + e.yyx), f.x), f.y),
             mix(mix(dice(i + e.xxy), dice(i + e.yxy), f.x), mix(dice(i + e.xyy), dice(i + 1.0), f.x), f.y), f.z);
}
vec3 airy(vec3 c, vec3 way) {
#ifdef VEILED
  c = veil(c, way);
#endif
  return finish(c);
}`

export function createDrawing(context: Context) {
  const { gl } = context
  let programs: { solid: Program; line: Program; water: Program } | null = null
  const things: { array: WebGLVertexArrayObject; count: number }[] = []

  function start() {
    if (programs) return programs
    const light = lightOf(context)
    const common = outdoors(light)
    const solid = createProgram(gl, /* glsl */ `
layout(location = 0) in vec3 aPlace;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aMade;    // place on its picture, and what it is made of
uniform mat4 uView;
uniform vec3 uAt;          // from the eye
uniform mat3 uAxes;
uniform vec4 uBent;        // how far the tip of a rod is bent away, and how long the rod is, or 0
uniform vec4 uSwims;       // how far along its stroke a fish is, how far it swings, how large it is, and 1 for a fish
uniform float uPixel;      // how wide a pixel is at a metre
uniform float uSea;        // height of the water here, from the eye
out vec3 vWay, vNormal, vPlace;
out vec2 vMade;
out float vUnder;
out float vThick;       // less than 1 for a line thinner than a pixel
flat out int vStuff;
void main() {
  vec3 p = aPlace, n = aNormal;
  if (uSwims.w > 0.5) {
    // A wave runs down the body, and grows towards the tail.
    float grows = uSwims.y * (0.1 + 0.9 * p.z * p.z), turn = uSwims.x - 4.6 * p.z;
    p.x += grows * sin(turn);
    n.z -= n.x * (uSwims.y * 1.8 * p.z * sin(turn) - 4.6 * grows * cos(turn));
  }
  vStuff = int(aMade.z + 0.5);
  vMade = aMade.xy;
  vPlace = aPlace;
  p *= uSwims.z;
  vec3 at = uAt + uAxes * p;
  vNormal = normalize(uAxes * n);
  if (uBent.w > 0.0) {
    float t = clamp(p.z / uBent.w, 0.0, 1.0);
    at += uBent.xyz * (t * t * (1.5 - 0.5 * t)) - uAxes[2] * (0.512 * dot(uBent.xyz, uBent.xyz) / uBent.w * t * t * t);
    vNormal = normalize(vNormal - uAxes[2] * dot(vNormal, uBent.xyz) * (3.0 * t - 1.5 * t * t) / uBent.w);
  }
  vec4 seen = uView * vec4(at, 1.0);
  // Thinner than a pixel, a rod would break up into dots.
  if (uBent.w > 0.0) {
    float thin = 0.0062 - 0.0052 * pow(clamp(p.z / uBent.w, 0.0, 1.0), 0.8);
    float wider = max(0.0, 0.6 * uPixel * seen.w - thin);
    if (vStuff == ${STUFF.cane} || vStuff == ${STUFF.silk}) seen = uView * vec4(at + vNormal * wider, 1.0);
  }
  vThick = 1.0;
  if (vStuff == ${STUFF.line}) {
    float wanted = max(0.0004, 0.5 * uPixel * seen.w);
    vThick = max(0.4, 0.0004 / wanted);
    seen = uView * vec4(at + vNormal * (wanted - 0.0004), 1.0);
  }
  vUnder = 0.0;
  if (at.y < uSea && uSea < 0.0) {
    // Under water it is seen through the surface, which the depth buffer already holds.
    vec3 top = at * (uSea / at.y);
    vUnder = length(at - top);
    vec4 there = uView * vec4(top * 0.982, 1.0);
    seen.z = there.z / there.w * seen.w;
  }
  vWay = at;
  gl_Position = seen;
}`, /* glsl */ `
in vec3 vWay, vNormal, vPlace;
in vec2 vMade;
in float vUnder;
in float vThick;
flat in int vStuff;
uniform vec3 uEyeAt;       // the eye on the boat, whose shadow falls on what is held
uniform mat3 uOnBoat;
uniform float uTold;       // 1 while someone looks at it
uniform vec2 uDone;        // how far a fillet is fried: its flesh and its skin
uniform int uKind;
uniform float uSeed;
out vec4 colour;
${common}
${SHADE}
${SHADOW}
${PROBED}
struct Look { vec3 paint; float metal, rough, varnish, glows; };

/** The skin of a fish: u from nose to tail, h from belly to back. */
Look skinned(float u, float h, float facing) {
  vec3 back, flank = vec3(0.56, 0.6, 0.62), belly = vec3(0.74, 0.75, 0.73);
  float edge = 0.25, gill = 0.23;
  float wavy = 0.05 * (mottled(vec3(u * 14.0, h * 2.0, uSeed * 40.0)) - 0.5);
  h += wavy;
  if (uKind == 0) { back = vec3(0.03, 0.11, 0.15); edge = 0.34; gill = 0.25; }
  else if (uKind == 1) { back = vec3(0.012, 0.05, 0.17); edge = 0.2; gill = 0.2; }
  else if (uKind == 2) { back = vec3(0.055, 0.075, 0.095); flank = vec3(0.085, 0.105, 0.125); belly = vec3(0.12, 0.14, 0.155); gill = 0.25; }
  else if (uKind == 3) { back = vec3(0.022, 0.085, 0.13); flank = vec3(0.6, 0.62, 0.56); edge = 0.42; gill = 0.2; }
  else if (uKind == 4) { back = vec3(0.012, 0.022, 0.07); edge = 0.28 - 0.35 * (u - 0.3); gill = 0.24; }
  else { back = vec3(0.0, 0.13, 0.15); flank = vec3(0.66, 0.5, 0.035); belly = vec3(0.78, 0.7, 0.32); edge = 0.42 + 0.2 * u; gill = 0.17; }
  vec3 c = mix(belly, flank, smoothstep(-0.95, -0.25, h));
  c = mix(c, back, smoothstep(edge - 0.2, edge + 0.22, h));
  if (uKind == 0) c = mix(c, vec3(0.72, 0.5, 0.05), 0.75 * exp(-pow((h - 0.26) / 0.085, 2.0)) * smoothstep(0.12, 0.3, u));
  if (uKind == 2) {
    // White freckles on dark, close together.
    vec2 q = vec2(u * 30.0, h * 9.0 * (0.4 + 0.6 * sin(3.1 * u))), i = floor(q);
    vec2 at = vec2(dice(vec3(i, uSeed)), dice(vec3(i, uSeed + 3.0))) * 0.6 + 0.2;
    c = mix(c, vec3(0.42, 0.47, 0.5), 0.8 * smoothstep(0.24, 0.14, length(q - i - at)) * step(0.3, dice(vec3(i, 9.0))));
  }
  if (uKind == 3) {
    c = mix(c, vec3(0.7, 0.55, 0.06), 0.85 * exp(-pow((h - 0.27) / 0.1, 2.0)));
    c = mix(c, vec3(0.05, 0.42, 0.72), 0.95 * (exp(-pow((h - 0.45) / 0.055, 2.0)) + exp(-pow((h - 0.07) / 0.055, 2.0))) * smoothstep(0.04, 0.16, u));
  }
  if (uKind == 4) for (float k = 0.0; k < 4.0; k++) {
    float y = -0.78 + 0.235 * k + 0.05 * sin(u * 6.0 + k);
    c = mix(c, vec3(0.03, 0.035, 0.07), 0.85 * exp(-pow((h - y) / 0.045, 2.0)) * smoothstep(gill, gill + 0.09, u) * smoothstep(0.93, 0.8, u));
  }
  if (uKind == 5) {
    vec2 q = vec2(u * 34.0, h * 8.0), i = floor(q);
    vec2 at = vec2(dice(vec3(i, uSeed)), dice(vec3(i, uSeed + 5.0))) * 0.7 + 0.15;
    c = mix(c, vec3(0.0, 0.2, 0.42), 0.85 * smoothstep(0.23, 0.12, length(q - i - at)) * step(0.45, dice(vec3(i, 2.0))));
    c = mix(c, vec3(0.02, 0.32, 0.3), 0.55 * smoothstep(0.62, 0.05, abs(h - 0.35)) * mottled(vec3(u * 9.0, h * 3.0, uSeed * 9.0)));
  }
  // Thin layers in the skin shift their colour with the angle.
  vec3 turns = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.33, 0.67) + 0.9 * facing + 0.35 * h + 0.6 * u));
  c *= mix(vec3(1.0), 0.72 + 0.56 * turns, uKind == 2 ? 0.2 : 0.3);
  // Scales, as long as they are wider than a pixel.
  vec2 s = vec2(u * 95.0 + h * 11.0, u * 95.0 - h * 11.0);
  float fine = smoothstep(0.7, 0.2, max(fwidth(s.x), fwidth(s.y)));
  vec2 cell = abs(fract(s) - 0.5);
  float scales = smoothstep(0.5, 0.32, max(cell.x, cell.y));
  c *= 1.0 - 0.3 * fine * (1.0 - scales) * smoothstep(gill, gill + 0.03, u);
  // The gill cover, and the mouth.
  float arc = u - gill + 0.055 * h * h;
  c *= 1.0 - 0.62 * exp(-pow(arc / 0.0055, 2.0)) * smoothstep(0.92, 0.6, abs(h));
  c *= 1.0 + 0.22 * smoothstep(0.05, 0.0, -arc) * step(arc, 0.0);
  float lips = h + 0.28 + 2.2 * u;
  c *= 1.0 - 0.7 * exp(-pow(lips / 0.13, 2.0)) * smoothstep(0.075, 0.05, u);
  float silver = uKind == 2 ? 0.08 : 0.42 * smoothstep(0.9, 0.0, h);
  return Look(c, silver, mix(0.34, 0.25, scales * fine), 0.9, 0.0);
}
Look finned(float v, float w, float facing) {
  // Rays that fan out, with thin skin between them.
  vec3 c = uKind == 0 ? vec3(0.34, 0.36, 0.3) : uKind == 1 ? vec3(0.09, 0.15, 0.26) : uKind == 2 ? vec3(0.06, 0.075, 0.09) : uKind == 3 ? vec3(0.36, 0.33, 0.08) : uKind == 4 ? vec3(0.09, 0.1, 0.15) : mix(vec3(0.0, 0.16, 0.36), vec3(0.35, 0.36, 0.05), smoothstep(-0.02, 0.02, vPlace.z - 0.93) * 0.8);
  if (uKind == 5 && (vPlace.y < -0.02 || abs(vPlace.x) > 0.03) && vPlace.z < 0.9) c = vec3(0.5, 0.42, 0.08);
  float s = w * 24.0;
  float fine = smoothstep(0.9, 0.25, fwidth(s));
  float rays = smoothstep(0.5, 0.2, abs(fract(s) - 0.5));
  c *= mix(1.0, 0.7 + 0.5 * rays, fine);
  return Look(c * (1.0 + 0.15 * facing), 0.0, 0.42, 0.6, 0.35);
}
/** Fried in butter: first it sets, then it turns golden here and there, then brown, and in the end black. */
vec3 browned(vec3 raw, vec3 set, float done, vec3 p) {
  vec3 c = mix(raw, set, smoothstep(0.05, 0.6, done));
  float where = 0.55 * mottled(p * 70.0) + 0.3 * mottled(p * 190.0) + 0.15;
  c = mix(c, vec3(0.62, 0.31, 0.075), 0.9 * smoothstep(0.35, 1.05, done * (0.55 + 0.75 * where)));
  c = mix(c, vec3(0.2, 0.075, 0.018), smoothstep(0.95, 1.6, done * (0.5 + 0.8 * where)));
  return mix(c, vec3(0.012), smoothstep(1.55, 2.0, done));
}
Look thing() {
  vec3 p = vPlace;
  if (vStuff == ${STUFF.flesh}) {
    // Muscle lies in layers that point towards the head.
    float layers = vMade.y * 11.0 + 2.2 * abs(vMade.x - 0.5) * 2.0 + 0.5 * mottled(p * 30.0);
    float line = smoothstep(0.86, 0.98, fract(layers)), seam = exp(-pow((vMade.x - 0.5) / 0.018, 2.0));
    vec3 raw = uKind == 4 ? vec3(0.42, 0.055, 0.05) : uKind == 5 || uKind == 2 ? vec3(0.66, 0.47, 0.4) : vec3(0.6, 0.38, 0.33);
    raw = mix(raw, vec3(0.7, 0.56, 0.5), 0.45 * line + 0.3 * seam);
    vec3 c = browned(raw, (uKind == 4 ? vec3(0.6, 0.45, 0.36) : vec3(0.78, 0.71, 0.58)) * (1.0 - 0.16 * line), uDone.x, p + uSeed);
    return Look(c * (0.9 + 0.2 * mottled(p * 60.0)), 0.0, 0.42, 0.8, 0.12 * (1.0 - min(1.0, uDone.x)));
  }
  if (vStuff == ${STUFF.hide}) {
    vec3 c = mix(vec3(0.5, 0.52, 0.52), vec3(0.05, 0.08, 0.1), smoothstep(0.3, 0.8, vMade.x + 0.12 * (mottled(p * 50.0) - 0.5)));
    return Look(browned(c, c * vec3(0.8, 0.7, 0.55), uDone.y * 0.92, p + uSeed), 0.0, 0.4, 0.9, 0.0);
  }
  if (vStuff == ${STUFF.cane}) {
    // Honey-coloured, with long fibres and a darker knot now and then on each strip.
    float strip = floor(vMade.x * 6.0);
    float fibres = mottled(vec3(vMade.x * 260.0, p.z * 9.0, strip)) * 0.6 + mottled(vec3(vMade.x * 90.0, p.z * 3.0, strip + 7.0)) * 0.4;
    float knot = exp(-pow((fract(p.z * 1.9 + strip * 0.37) - 0.5) / 0.012, 2.0));
    return Look(vec3(0.5, 0.245, 0.07) * (0.72 + 0.5 * fibres) * (1.0 - 0.45 * knot), 0.0, 0.5, 1.0, 0.0);
  }
  if (vStuff == ${STUFF.silk}) return Look(vec3(0.21, 0.016, 0.02), 0.0, 0.5, 0.8, 0.0);
  if (vStuff == ${STUFF.cork}) {
    float pits = smoothstep(0.7, 0.86, mottled(p * vec3(800.0, 800.0, 560.0)));
    float rings = smoothstep(0.42, 0.5, abs(fract(p.z / 0.0127) - 0.5));
    return Look(vec3(0.5, 0.31, 0.165) * (0.8 + 0.35 * mottled(p * 160.0)) * (1.0 - 0.5 * pits) * (1.0 - 0.25 * rings), 0.0, 0.92, 0.0, 0.0);
  }
  if (vStuff == ${STUFF.brass}) return Look(vec3(0.8, 0.55, 0.22) * (0.8 + 0.25 * mottled(p * 90.0)), 1.0, 0.27 + 0.12 * mottled(p * 210.0), 0.0, 0.0);
  if (vStuff == ${STUFF.walnut}) {
    float lines = mottled(vec3(p.y * 60.0, p.z * 420.0, p.x * 60.0)) * 0.6 + mottled(vec3(p.y * 24.0, p.z * 120.0, 3.0)) * 0.4;
    return Look(vec3(0.15, 0.06, 0.022) * (0.55 + 0.9 * lines), 0.0, 0.5, 1.0, 0.0);
  }
  if (vStuff == ${STUFF.line} || vStuff == ${STUFF.spool}) return Look(vec3(0.42, 0.44, 0.36) * (vStuff == ${STUFF.spool} ? 0.75 + 0.35 * mottled(vec3(p.x * 2600.0, 1.0, 1.0)) : 1.0), 0.0, 0.4, 0.3, 0.0);
  if (vStuff == ${STUFF.red}) return Look(vec3(0.92, 0.085, 0.022), 0.0, 0.5, 1.0, 0.3);
  if (vStuff == ${STUFF.white}) return Look(vec3(0.78, 0.76, 0.7), 0.0, 0.5, 1.0, 0.0);
  if (vStuff == ${STUFF.green}) return Look(vec3(0.02, 0.085, 0.05), 0.0, 0.5, 1.0, 0.0);
  if (vStuff == ${STUFF.eye}) {
    float r = vMade.x;
    vec3 iris = uKind == 5 || uKind == 0 ? vec3(0.62, 0.45, 0.16) : vec3(0.6, 0.6, 0.55);
    return Look(mix(vec3(0.004), iris * (0.75 + 0.4 * mottled(vec3(r * 9.0, vPlace.yz * 900.0))), smoothstep(0.46, 0.54, r)) * (1.0 - 0.6 * smoothstep(0.85, 1.0, r)), 0.0, 0.3, 1.0, 0.0);
  }
  return Look(vec3(0.5), 0.0, 0.5, 0.0, 0.0);
}
void main() {
  vec3 v = -normalize(vWay), n = normalize(vNormal);
  float facing = dot(n, v);
  if (facing < 0.0) { n = -n; facing = -facing; }
  Look l;
  if (vStuff == ${STUFF.skin}) l = skinned(vMade.x, vMade.y, facing);
  else if (vStuff == ${STUFF.fin}) l = finned(vMade.x, vMade.y, facing);
  else l = thing();
  vec3 dx = dFdx(n), dy = dFdy(n);
  float blur = min(0.18, 0.5 * (dot(dx, dx) + dot(dy, dy)));
  float rough = sqrt(min(1.0, l.rough * l.rough + blur));
  vec3 beam = SUNLIGHT * 1.55 * unshaded(shadeAt(vWay * uOnBoat + uEyeAt, uOnBoat)) * reaching(vWay);
  vec3 near = skylit(n) + lamplit(vWay);
  float open = 1.0;
  if (uHere[0].w > 0.5) near = roomlight(n * uOnBoat, uOnBoat, open);
  float sun = dot(n, SUN);
  vec3 c = l.paint * (1.0 - l.metal) * (near + beam * max(sun, 0.0));
  // Light that comes through thin skin, and paint that turns blue light into red.
  c += l.paint * l.glows * (skylit(-n) * open + beam * max(-sun, 0.0)) * 0.8;
  vec3 base = mix(vec3(0.04), l.paint, l.metal);
  vec3 r = reflect(-v, n);
  vec3 seen = mix(near * vec3(0.5, 0.42, 0.36), allAround(r, rough) + lamplit(vWay) * 0.35, smoothstep(0.12, 0.5, open));
  // Metal in the hand has the wooden deck below it, not the sea.
  if (l.metal > 0.9) seen = mix(seen, (skylit(vec3(0.0, 1.0, 0.0)) + 0.5 * SUNLIGHT * max(SUN.y, 0.0)) * vec3(0.6, 0.45, 0.33) + lamplit(vWay) * 0.3, 0.8 * smoothstep(0.25, -0.25, r.y));
  vec4 s = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float e = min(s.x * s.x, exp2(-9.28 * facing)) * s.x + s.y;
  vec2 back = vec2(-1.04, 1.04) * e + s.zw;
  c += seen * (base * back.x + back.y) * (1.0 - l.varnish * 0.6);
  // Varnish, and the wet skin of a fish, mirror sharply over what lies below.
  float over = l.varnish * (0.04 + 0.7 * pow(1.0 - max(facing, 0.08), 5.0));
  c = c * (1.0 - over) + mix(near * vec3(0.5, 0.42, 0.36), allAround(r, 0.05 + sqrt(blur)), smoothstep(0.12, 0.5, open)) * over;
  vec3 h = normalize(v + SUN);
  float nh = max(dot(n, h), 0.0), nl = max(sun, 0.0), bend = pow(1.0 - max(dot(h, v), 0.0), 5.0);
  for (int k = 0; k < 2; k++) {
    float a = k == 0 ? max(rough * rough, 0.006) : max(0.012, blur);
    float d = nh * nh * (a * a - 1.0) + 1.0;
    float shine = min(40.0, a * a / (d * d) * 0.25 / max(0.1, max(nl, facing)));
    c += beam * nl * shine * (k == 0 ? base + (1.0 - base) * bend : vec3(l.varnish * (0.04 + 0.96 * bend)));
  }
  c += uTold * (0.6 * c + 0.004);
  float cover = vThick;
  if (vStuff == ${STUFF.fin}) cover = mix(0.92, 0.62, smoothstep(0.2, 1.0, vMade.x)) * (uKind == 1 ? 0.85 : 1.0);
  if (vUnder > 0.0) {
    // Water takes the red out first, and its surface mirrors the sky over what is below.
    float mirror = 0.02 + 0.98 * pow(1.0 - max(v.y, 0.0), 5.0);
    c = c * exp(-vUnder * vec3(0.5, 0.13, 0.09)) + SKYLIGHT * vec3(0.004, 0.03, 0.04) * min(1.0, vUnder);
    cover *= 0.9 * exp(-vUnder * 0.5) * (1.0 - mirror);
  }
  if (cover < 0.01) discard;
  colour = vec4(airy(c, vWay), cover);
}`)
    const line = createProgram(gl, /* glsl */ `
layout(location = 0) in vec3 aFrom;
layout(location = 1) in vec3 aTo;
uniform mat4 uView;
uniform vec3 uLens;    // height over width, zoom, half the height in pixels
out vec3 vWay;
flat out vec3 vAlong;
out vec2 vThin;        // across, and how much of a pixel it covers
void main() {
  vec3 p = (gl_VertexID >> 1) == 0 ? aFrom : aTo;
  vec4 a = uView * vec4(aFrom, 1.0), b = uView * vec4(aTo, 1.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vWay = p; vAlong = normalize(aTo - aFrom + 1e-6); vThin = vec2(0.0);
  if (a.w < 0.16 || b.w < 0.16) return;
  vec2 way = (b.xy / b.w - a.xy / a.w) * vec2(1.0 / uLens.x, 1.0);
  way = length(way) > 1e-6 ? normalize(way) : vec2(1.0, 0.0);
  vec4 at = (gl_VertexID >> 1) == 0 ? a : b;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float drawn = max(0.0004, 0.85 * at.w / (uLens.y * uLens.z));
  at.xy += vec2(-way.y, way.x) * side * drawn * uLens.y * vec2(uLens.x, 1.0);
  // It lies on the water, not in it.
  at.z -= 0.0004 * at.w * smoothstep(1.0, 6.0, at.w);
  gl_Position = at;
  vThin = vec2(side, clamp(1.6 * 0.0004 / drawn, 0.36, 0.95));
}`, /* glsl */ `
in vec3 vWay;
flat in vec3 vAlong;
in vec2 vThin;
out vec4 colour;
${common}
void main() {
  vec3 v = -normalize(vWay), h = normalize(v + SUN);
  float glint = pow(1.0 - abs(dot(vAlong, h)), 60.0);
  vec3 c = vec3(0.62, 0.64, 0.58) * (skylit(vec3(0.0, 1.0, 0.0)) + lamplit(vWay)) + SUNLIGHT * reaching(vWay) * (0.25 + 2.2 * glint);
  colour = vec4(airy(c, vWay), vThin.y * (1.0 - vThin.x * vThin.x));
}`)
    const water = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aPlace;   // from the eye, and how large
layout(location = 1) in vec4 aSpeed;   // how fast, and which kind
layout(location = 2) in vec4 aMore;    // age as a share of its life, how strong, seed
uniform mat4 uView;
uniform vec3 uLens;
out vec2 vAt;
out vec3 vWay;
flat out vec4 vKind;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vKind = vec4(aSpeed.w, aMore.xyz);
  if (aSpeed.w < 0.5) {
    vWay = aPlace.xyz + vec3(vAt.x, 0.0, vAt.y) * aPlace.w;
    gl_Position = uView * vec4(vWay, 1.0);
    // Waves would hide parts of a flat ring, so it is taken a little nearer.
    vec4 near = uView * vec4(vWay * 0.972, 1.0);
    if (gl_Position.w > 0.3 && near.w > 0.2) gl_Position.z = near.z / near.w * gl_Position.w;
    return;
  }
  vWay = aPlace.xyz;
  vec4 a = uView * vec4(vWay, 1.0), b = uView * vec4(vWay - aSpeed.xyz * 0.016, 1.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (a.w < 0.16 || b.w < 0.16) return;
  vec2 way = (a.xy / a.w - b.xy / b.w) * vec2(1.0 / uLens.x, 1.0);
  way = length(way) > 1e-5 ? normalize(way) : vec2(0.0, 1.0);
  float drawn = max(aPlace.w, 0.8 * a.w / (uLens.y * uLens.z));
  vec4 at = mix(b, a, vAt.y * 0.5 + 0.5);
  at.xy += (vec2(-way.y, way.x) * vAt.x + way * vAt.y) * drawn * uLens.y * vec2(uLens.x, 1.0);
  gl_Position = at;
  vKind.z = min(1.0, 1.6 * aPlace.w / drawn);
}`, /* glsl */ `
in vec2 vAt;
in vec3 vWay;
flat in vec4 vKind;
out vec4 colour;
${common}
void main() {
  vec3 way = normalize(vWay);
  float cover;
  vec3 c;
  if (vKind.x < 0.5) {
    float r = length(vAt);
    float age = vKind.y;
    // Rings run outwards and flatten; the first are the highest.
    float there = smoothstep(1.0, 0.8, r) * smoothstep(0.1 + 0.55 * age, 0.35 + 0.55 * age, r);
    cover = there * pow(1.0 - age, 1.4) * vKind.z;
    if (cover < 0.01) discard;
    float slope = 0.42 * cos(r * 24.0 - 9.0 * age) * there * (1.0 - age);
    vec2 to = vAt / max(r, 1e-3) * slope;
    vec3 n = normalize(vec3(to.x, 1.0, to.y));
    vec3 d = reflect(way, n);
    float mirror = 0.02 + 0.98 * pow(1.0 - max(dot(-way, n), 0.0), 5.0);
    c = sky(normalize(vec3(d.x, abs(d.y) + 0.02, d.z))) * mirror + SKYLIGHT * vec3(0.012, 0.045, 0.06) * (1.0 - mirror) * (1.0 + 2.5 * slope);
    cover *= 0.75;
  } else {
    cover = (1.0 - vAt.x * vAt.x) * smoothstep(1.0, 0.4, abs(vAt.y)) * 0.8 * vKind.z;
    c = vec3(0.72, 0.78, 0.82) * (0.6 * SKYLIGHT + 0.5 * SUNSHINE * reaching(vWay) * (1.0 + 1.6 * pow(max(dot(way, SUN), 0.0), 6.0))) + lamplit(vWay);
  }
  colour = vec4(airy(c, vWay), cover);
}`)
    programs = { solid, line, water }
    return programs
  }

  function load({ corners, triangles }: Shape) {
    const array = gl.createVertexArray()
    gl.bindVertexArray(array)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW)
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, NUMBERS * 4, i * 12)
    }
    gl.bindVertexArray(null)
    return { array, count: triangles.length }
  }
  for (const shape of [rod(), drum(), holder(), float(), ...KINDS.map(fish), fillet()]) things.push(load(shape))
  const [ROD, DRUM, STAND, FLOAT, FISH, FILLET] = [0, 1, 2, 3, 4, 4 + KINDS.length]

  // Pieces of line and marks on the water, a few numbers each.
  const pieces = new Float32Array(((POINTS - 1) * FINER + 1) * 3)
  const marks = new Float32Array(MANY * FLOATS)
  const [thread, threads] = [gl.createBuffer(), gl.createVertexArray()]
  gl.bindVertexArray(threads)
  gl.bindBuffer(gl.ARRAY_BUFFER, thread)
  gl.bufferData(gl.ARRAY_BUFFER, pieces.byteLength, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 12, i * 12)
    gl.vertexAttribDivisor(i, 1)
  }
  const [mark, marked] = [gl.createBuffer(), gl.createVertexArray()]
  gl.bindVertexArray(marked)
  gl.bindBuffer(gl.ARRAY_BUFFER, mark)
  gl.bufferData(gl.ARRAY_BUFFER, marks.byteLength, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.bindVertexArray(null)

  let alive: { kind: number; at: Vector; v: Vector; size: number; grows: number; age: number; life: number; strong: number }[] = []
  const matrix = new Float32Array(16)
  const axes = new Float32Array(9)

  return {
    prepare: () => void start(),
    /** Rings on the water, and drops thrown up, from something that hit it: 0 to 1 and more. */
    splash(at: Vector, hard: number, drops = true) {
      const few = hard < 0.2 ? 1 : 3
      for (let i = 0; i < few; i++) alive.push({ kind: RING, at: [...at], v: [0, 0, 0], size: 0.04 + 0.05 * hard, grows: (0.3 + 0.5 * hard) * (1 - 0.25 * i), age: -0.22 * i, life: 1.3 + 1.5 * Math.min(1, hard), strong: Math.min(1, 0.35 + 0.8 * hard) })
      if (drops) {
        for (let i = 0; i < 9 + 34 * hard; i++) {
          const [a, out] = [Math.random() * 6.283, Math.random()]
          const up = (1 + 2 * Math.random()) * (0.45 + 0.75 * Math.min(1.4, hard))
          alive.push({ kind: DROP, at: [at[0] + Math.cos(a) * 0.05, at[1] + 0.02, at[2] + Math.sin(a) * 0.05], v: [Math.cos(a) * out * up * 0.55, up, Math.sin(a) * out * up * 0.55], size: 0.0016 + 0.0045 * Math.random() ** 2 * (0.5 + hard), grows: 0, age: 0, life: 1.2, strong: 1 })
        }
      }
      if (alive.length > MANY) alive.splice(0, alive.length - MANY)
    },
    step(dt: number, water: (x: number, z: number) => number) {
      for (const one of alive) {
        one.age += dt
        if (one.kind === RING) {
          if (one.age > 0) one.size += one.grows * dt
          one.at[1] = water(one.at[0], one.at[2])
        } else {
          one.v[1] -= 9.81 * dt
          one.at = one.at.map((c, i) => c + one.v[i] * dt) as Vector
        }
      }
      alive = alive.filter((o) => o.age < o.life && (o.kind === RING || o.v[1] > -0.5 || o.age < 0.05 || o.at[1] > water(o.at[0], o.at[2])))
    },
    draw(view: View, hollow: Hollow, tackle: Tackle, held: Held, { lamp, sea, told, also = [] }: { lamp: number; sea(x: number, z: number): number; told: boolean; also?: Also[] }) {
      const { pose } = hollow
      const { solid, line, water } = start()
      const light = lightOf(context)
      const { eye } = view
      const from = (p: Vector): Vector => [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]]
      const board = (v: Vector): Vector => {
        const m = pose.turn
        return [0, 1, 2].map((r) => m[r] * v[0] + m[r + 3] * v[1] + m[r + 6] * v[2]) as Vector
      }
      // The same view with the eye in the middle of the world.
      matrix.set(view.viewProjection)
      matrix[12] = matrix[13] = matrix[15] = 0
      matrix[14] = (2 * DEPTHS.far * DEPTHS.near) / (DEPTHS.near - DEPTHS.far)
      const lens = [view.height / view.width, 1 / Math.tan(view.halfAngle), view.height / 2] as const
      const pixel = (2 * Math.tan(view.halfAngle)) / view.height
      const lit = from(board([0, 2.5, 1.9]).map((v, i) => v + pose.at[i]) as Vector)
      const begin = (p: Program) => {
        p.use()
        light.bind(p)
        gl.uniformMatrix4fv(p.at('uView'), false, matrix)
        gl.uniform4f(p.at('uLit'), ...lit, lamp)
        gl.uniform3f(p.at('uLens'), ...lens)
      }
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.CULL_FACE)
      gl.depthMask(true)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

      begin(solid)
      const put = (thing: number, at: Vector, x: Vector, y: Vector, z: Vector, size = 1, level = 1) => {
        axes.set([...x, ...y, ...z])
        gl.uniform3f(solid.at('uAt'), ...at)
        gl.uniformMatrix3fv(solid.at('uAxes'), false, axes)
        gl.uniform4f(solid.at('uSwims'), 0, 0, size, 0)
        gl.uniform1f(solid.at('uSea'), level)
        gl.bindVertexArray(things[thing].array)
      }
      const show = (thing: number) => gl.drawElements(gl.TRIANGLES, things[thing].count, gl.UNSIGNED_SHORT, 0)
      gl.uniform1f(solid.at('uPixel'), pixel)
      hollow.bind(solid)
      gl.uniformMatrix3fv(solid.at('uOnBoat'), false, pose.turn)
      const d = from(pose.at)
      gl.uniform3fv(solid.at('uEyeAt'), [0, 3, 6].map((c) => -(pose.turn[c] * d[0] + pose.turn[c + 1] * d[1] + pose.turn[c + 2] * d[2])))
      gl.uniform1f(solid.at('uTold'), 0)
      gl.uniform1i(solid.at('uKind'), 0)
      gl.uniform1f(solid.at('uSeed'), 0)
      gl.uniform4f(solid.at('uBent'), 0, 0, 0, 0)
      gl.uniform4fv(solid.at('uHere[0]'), new Float32Array(12))

      put(STAND, from(pose.at), board([1, 0, 0]), board([0, 1, 0]), board([0, 0, 1]))
      show(STAND)
      gl.uniform1f(solid.at('uTold'), told ? 1 : 0)
      {
        const z = held.way
        const y = held.down.map((c) => -c) as Vector
        const x = unit(cross(y, z))
        const up = cross(z, x)
        const butt = from(held.butt)
        put(ROD, butt, x, up, z)
        gl.uniform4f(solid.at('uBent'), ...tackle.bent, LONG)
        show(ROD)
        gl.uniform4f(solid.at('uBent'), 0, 0, 0, 0)
        const [c, s] = [Math.cos(tackle.reel.turn), Math.sin(tackle.reel.turn)]
        put(DRUM, butt.map((v, i) => v + z[i] * REEL.at - up[i] * REEL.below) as Vector, x, up.map((v, i) => v * c + z[i] * s) as Vector, z.map((v, i) => v * c - up[i] * s) as Vector)
        show(DRUM)
      }
      gl.uniform1f(solid.at('uTold'), 0)

      {
        const f = tackle.float
        const at = from(f.at)
        const x = unit(cross(f.up, [0.3, 0.1, 1]))
        // Eyes find a red float much farther off than a screen can show it.
        const size = Math.min(3.5, Math.max(1, (16 * pixel * Math.hypot(...at)) / 0.13))
        put(FLOAT, at, x, f.up, unit(cross(x, f.up)), size, tackle.doing === 'out' || tackle.doing === 'hooked' ? sea(f.at[0], f.at[2]) - eye[1] : 1)
        show(FLOAT)
      }

      const swim = (one: Fish, at: Vector, way: Vector, side: Vector, beat: number, swing: number) => {
        const z = way.map((c) => -c) as Vector
        const x = unit(cross(cross(z, side), z))
        put(FISH + one.kind, from(at), x, cross(z, x), z, one.long, sea(at[0], at[2]) - eye[1])
        gl.uniform1i(solid.at('uKind'), one.kind)
        gl.uniform1f(solid.at('uSeed'), one.seed)
        gl.uniform4f(solid.at('uSwims'), beat, swing, one.long, 1)
        show(FISH + one.kind)
      }
      const f = tackle.fish
      if (f) {
        if (tackle.doing === 'landed') {
          // It hangs by its mouth and turns slowly, one flank to whoever looks.
          const to = unit([eye[0] - tackle.end[0], 0, eye[2] - tackle.end[2]])
          const a = 0.25 + 0.6 * Math.sin(tackle.since * 0.8)
          swim(f, tackle.end, f.way, [to[0] * Math.cos(a) - to[2] * Math.sin(a), 0, to[0] * Math.sin(a) + to[2] * Math.cos(a)], f.beat, 0.055 + 0.05 * Math.max(0, Math.sin(tackle.since * 1.7 + f.seed * 6) - 0.7))
        } else swim(f, tackle.end, f.way, cross(f.way, [0, 1, 0]), f.beat, 0.075)
      }
      for (const one of tackle.freed) if (one.age < 3) swim(one.fish, one.at, one.way, cross(one.way, [0.02, 1, 0]), one.beat, 0.08)
      for (const one of also) {
        const thing = one.whole ? FISH + one.fish.kind : FILLET
        put(thing, from(one.at), ...one.axes, one.long)
        gl.uniform1i(solid.at('uKind'), one.fish.kind)
        gl.uniform1f(solid.at('uSeed'), one.fish.seed)
        gl.uniform2f(solid.at('uDone'), ...one.done)
        one.here[3] = 1
        gl.uniform4fv(solid.at('uHere[0]'), one.here)
        gl.uniform4fv(solid.at('uLamps'), one.lamps)
        show(thing)
      }
      gl.depthMask(false)

      {
        // Smooth between the points it is worked out for.
        const { nodes } = tackle
        let n = 0
        for (let i = 0; i < POINTS - 1; i++) {
          const [a, b, c, d] = [nodes[Math.max(0, i - 1)], nodes[i], nodes[i + 1], nodes[Math.min(POINTS - 1, i + 2)]]
          for (let k = 0; k < FINER; k++) {
            const t = k / FINER
            for (let j = 0; j < 3; j++) pieces[n++] = b[j] - eye[j] + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j])))
          }
        }
        for (let j = 0; j < 3; j++) pieces[n++] = nodes[POINTS - 1][j] - eye[j]
        gl.bindBuffer(gl.ARRAY_BUFFER, thread)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pieces)
        begin(line)
        gl.bindVertexArray(threads)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (POINTS - 1) * FINER)
      }
      const now = alive.filter((o) => o.age >= 0)
      if (now.length) {
        now.forEach((o, i) => marks.set([...from(o.at), o.size, ...o.v, o.kind, o.age / o.life, o.strong, 0, 0], i * FLOATS))
        gl.bindBuffer(gl.ARRAY_BUFFER, mark)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, marks, 0, now.length * FLOATS)
        begin(water)
        gl.bindVertexArray(marked)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, now.length)
      }
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
export type Drawing = ReturnType<typeof createDrawing>
