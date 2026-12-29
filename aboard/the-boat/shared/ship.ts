/*
 * Draws the detailed boat. The daylight and lamplight that reach each place were worked out in Blender, with
 * every bounce from wall to wall; the page colours them by the sky of the moment. The sun moves, so its light and
 * shadows are found anew in each frame. What varnish, brass and chrome mirror is a small picture of the
 * surroundings, taken from where the viewer is and renewed one side at a time.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { Hollow, Pose, View } from '../../../fluid-dynamics/sea/shared/water.ts'
import { deckAt, halfAt, LAMPLIT, LENGTH, MIRRORED, SHAPE } from '../../walking-on-deck/shared/hull.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Motion } from '../../walking-on-deck/shared/ship.ts'
import { createShade, placedAt, SHADE, SHADOW } from '../../walking-on-deck/shared/ship.ts'
import type { Cell, DetailedModel, Part } from './model.ts'
import { CORNER, LAYERS, SCALE } from './model.ts'

/**
 * Texture units that a sky with clouds and weather leaves free, which has 4 and all from 9 up. The first is also free while the
 * sea is drawn; the others belong to the sea, but not while the boat is. Unit 0 is for `wet`.
 */
const [UNIT, SCREEN, SCALED, RELIEF, LIGHT, ROOM, COLOUR] = [3, 1, 2, 5, 6, 7, 8]

/** The rooms, and where the picture of each is taken from. Outside it is taken from the viewer's eye. */
export const ROOMS: { low: Vector; high: Vector; middle: Vector }[] = [
  { low: [-1.06, 0.45, -2.42], high: [1.06, 2.7, 1.6], middle: [0.1, 1.75, -0.3] },
  { low: [-1.5, -0.65, -6.0], high: [1.5, 1.4, -2.42], middle: [0.05, 0.55, -3.7] },
  { low: [-1.5, -0.35, 1.6], high: [1.5, 1.78, 5.4], middle: [0, 1.0, 2.75] },
]
/** Sides of the picture of the surroundings: right, up and ahead of each. */
const SIDES: [Vector, Vector, Vector][] = [
  [[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]],
]
const [NEAR, FAR] = [0.03, 40]

/** Needs uPart and uFlap, which `every` sets. */
export const PLACE = /* glsl */ `
layout(location = 0) in vec3 aAt;
uniform mat4 uPart;
uniform vec2 uFlap;   // time, how hard it flies
vec3 placed() {
  vec3 at = aAt * ${(32767 * SCALE).toFixed(6)};
  if (uFlap.y > 0.0) at.x += sin(at.z * 9.0 - uFlap.x * 9.0) * 0.09 * min(1.0, at.z * 3.0) * uFlap.y;
  return (uPart * vec4(at, 1.0)).xyz;
}`

/** The open air as a mirror shows it: sky, and below the horizon the sea. */
const AROUND = /* glsl */ `
uniform mat3 uTurn;
vec3 around(vec3 way, float rough) {
  vec3 d = uTurn * way;
  vec3 up = sky(normalize(vec3(d.x, max(abs(d.y), 0.03 + 0.25 * rough), d.z)));
  float bare = 1.0 - abs(d.y);
  vec3 sea = up * (0.05 + 0.6 * bare * bare * bare * bare) + SKYLIGHT * vec3(0.012, 0.045, 0.06);
  return mix(sea, up, smoothstep(-0.01 - 0.5 * rough, 0.01 + 0.5 * rough, d.y));
}`

/** More light than the boat finds by itself. */
/** A picture that changes, instead of the printed one. */
export interface Live {
  canvas: HTMLCanvasElement
  /** Set by whoever draws it; the ship then takes it over and clears this. */
  changed: boolean
  /** How bright it shines, 0 to 1. */
  shines: number
}
export interface Extra {
  /** Defines vec3 dancing(vec3 spot, vec3 n, mat3 turn, float open), light that comes up off the water to a place on board. */
  glsl: string
  /** Another way to mirror her in the water, instead of MIRRORED. */
  mirrored: string
  bind(program: Program): void
  /** What the phone and the dial of the radio show. */
  live?: { screen: Live; dial: Live }
  /** A television. */
  tv?: {
    /** Defines `vec3 telly(vec3 spot, vec3 n)`, the light it throws on a place on board. */
    glsl: string
    bind(program: Program): void
    /** Draws its picture, given the way from the boat to the page's picture, and the viewer's eye on board. */
    draw(view: Float32Array, eye: Vector): void
  }
  /** Rain on her. May use texture unit 0. */
  wet?: {
    /**
     * Defines `void wetted(vec3 spot, vec3 smoothed, float layer, float far, inout vec3 n, inout vec3 paint, inout float rough,
     * inout float varnish, inout vec3 shine, inout float splash)`, which makes a surface wet, and `vec4 beaded(vec3 spot, vec3 n,
     * vec3 v, bool outside)`, drops on a window: their colour times how much they hide, and how much that is.
     */
    glsl: string
    bind(program: Program): void
  }
}
/** Where they are on the sheet of prints (blender/boat.py and house.py): left, top, width, height. */
const PRINTED = { screen: [960, 256, 64, 137], dial: [527, 463, 290, 70] }

export function createDetailedShip(context: Context, model: DetailedModel, detail: 'high' | 'low', extra?: Extra) {
  const { gl } = context
  const light = lightOf(context)
  const array = gl.createVertexArray()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, model.corners, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.triangles, gl.STATIC_DRAW)
  for (const [i, size, type, normal, at] of [
    [0, 3, gl.SHORT, true, 0], [1, 1, gl.UNSIGNED_BYTE, false, 6], [2, 3, gl.BYTE, true, 8], [3, 2, gl.SHORT, false, 12], [4, 2, gl.UNSIGNED_SHORT, true, 16], [5, 1, gl.UNSIGNED_BYTE, false, 7],
  ] as const) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, type, normal, CORNER, at)
  }
  gl.bindVertexArray(null)

  // ---------------------------------------------------------------- pictures

  function sheets(pictures: ImageBitmap[], format: number, smaller: boolean): WebGLTexture {
    const [w, h] = [pictures[0].width, pictures[0].height]
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, smaller ? Math.log2(w) + 1 : 3, format, w, h, pictures.length)
    pictures.forEach((p, i) => {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, p)
      p.close()
    })
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    if (smaller && context.anisotropy) {
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, context.anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(detail === 'high' ? 8 : 4, context.anisotropy.most))
    }
    if (!smaller) for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, w, gl.CLAMP_TO_EDGE)
    return texture
  }
  gl.activeTexture(gl.TEXTURE0 + COLOUR)
  const pictures: [number, WebGLTexture][] = [
    [COLOUR, sheets(model.pictures.colour, gl.SRGB8_ALPHA8, true)],
    [RELIEF, sheets(model.pictures.relief, gl.RGBA8, true)],
    [LIGHT, sheets(model.pictures.light, gl.RGBA8, false)],
  ]

  // ---------------------------------------------------------------- pictures that change

  const lively = extra?.live ? ([['screen', SCREEN], ['dial', SCALED]] as const).map(([name, at]) => {
    const live = extra.live![name]
    const { width, height } = live.canvas
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + at)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.SRGB8_ALPHA8, width, height)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
    if (context.anisotropy) gl.texParameterf(gl.TEXTURE_2D, context.anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, context.anisotropy.most))
    return { live, at, texture }
  }) : []
  function refresh() {
    for (const { live, at, texture } of lively) {
      bindTexture(gl, at, texture)
      if (!live.changed) continue
      live.changed = false
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, live.canvas)
      gl.generateMipmap(gl.TEXTURE_2D)
    }
  }

  // ---------------------------------------------------------------- how it is lit

  const kind = (name: string) => model.materials.findIndex((m) => m.name === name)
  const count = model.materials.length
  const shadeProgram = createProgram(gl, /* glsl */ `
${light.glsl.replaceAll('gl_FragCoord.xy', 'vec2(0.0)')}
${PLACE}
${SHADE}
uniform mat3 uTurn;
void main() { gl_Position = vec4(shadeAt(placed(), uTurn) * 2.0 - 1.0, 1.0); }`, 'void main() {}')

  const vertex = /* glsl */ `
layout(location = 1) in float aKind;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in vec2 aMade;
layout(location = 4) in vec2 aLight;
layout(location = 5) in float aThin;
${PLACE}
uniform mat4 uView;        // from the boat to the picture
uniform float uPixel;      // how wide a pixel is at a metre, or 0 to leave wires as thin as they are
uniform vec4 uStuff[${2 * count}];
flat out vec4 vTint;       // and which picture
flat out vec4 vFeel;       // metal, rough, varnish, relief
flat out int vLamp;        // which lamps light it from within
out vec2 vMade;
out vec2 vLight;
// Read inside the triangle even where it covers part of a pixel, or edges get bright specks.
centroid out vec3 vSpot;   // where it is on the boat
centroid out vec3 vNormal;
void main() {
  vec3 at = placed();
  vNormal = mat3(uPart) * aNormal;
  // Wires thinner than a pixel would break up into dots.
  float wider = aThin > 0.0 ? max(0.0, 0.55 * uPixel * (uView * vec4(at, 1.0)).w - aThin * 1e-4) : 0.0;
  at += normalize(vNormal) * wider;
  int k = int(aKind + 0.5);
  vTint = uStuff[2 * k];
  vFeel = uStuff[2 * k + 1];
  // Nor can so few pixels show what they mirror.
  if (wider > 0.0) vFeel = vec4(0.0, 2.5, 0.0, 0.0);
  vLamp = k == ${kind('lamp-cabin')} ? 1 : k == ${kind('lamp-deck')} ? 2 : k == ${kind('lamp-port')} || k == ${kind('lamp-starboard')} || k == ${kind('lamp-white')} ? 3 : k == ${kind('screen')} ? 4 : k == ${kind('dial-radio')} ? 5 : 0;
  vMade = vec2(aMade.x, -aMade.y) / 4096.0;
  vLight = aLight;
  vSpot = at;
  gl_Position = uView * vec4(at, 1.0);
}`
  const inputs = /* glsl */ `
flat in vec4 vTint;
flat in vec4 vFeel;
flat in int vLamp;
in vec2 vMade;
in vec2 vLight;
centroid in vec3 vSpot;
centroid in vec3 vNormal;
uniform vec3 uEye;         // on the boat
uniform vec4 uLamps;       // cabin, deck, masthead and side lights, how bright a lamp looks
uniform float uGlow;
uniform vec3 uOpened;        // how far the viewer's eyes have opened in the wheelhouse, forward and aft
out vec4 colour;
${extra?.wet ? '#define CROWDED\n' : ''}${light.glsl}
${AROUND}
${SHADE}
${SHADOW}`

  /** `plain` is for the small picture of the surroundings: no relief, and nothing in it mirrors anything. */
  const surface = (plain: boolean) => createProgram(gl, vertex, /* glsl */ `
${inputs}
precision highp samplerCube;
uniform sampler2DArray uColour;
uniform sampler2DArray uRelief;
uniform sampler2DArray uLight;
uniform samplerCube uRoom;
uniform vec3 uLow, uHigh, uMiddle;
uniform vec4 uHere[3];     // for things that were moved: the light where they are now, and how much of it to use
${extra?.live && !plain ? `uniform sampler2D uScreen, uDial;
uniform vec2 uShines;
/** The place on a picture of its own, from the place on the sheet. */
vec2 onto(vec4 where) { return (vec2(vMade.x, 1.0 + vMade.y) * 1024.0 - where.xy) / where.zw; }` : ''}
uniform vec2 uSeen;        // how much of the picture of the surroundings is ready, and 1 if it is of a room
const float PI = 3.14159265;

float ggx(float nh, float a) {
  float d = nh * nh * (a * a - 1.0) + 1.0;
  return a * a / (PI * d * d);
}
float hidden(float nl, float nv, float a) {
  return 0.5 / (nl * sqrt(nv * nv * (1.0 - a * a) + a * a) + nv * sqrt(nl * nl * (1.0 - a * a) + a * a) + 1e-4);
}
/** Stored as the cube root of the brightness, times the colour. */
vec3 unpacked(vec3 c) {
  float root = dot(c, vec3(0.3, 0.55, 0.15)) / 0.8;
  return c / 0.8 * root * root;
}
${extra && !plain ? extra.glsl : ''}
${extra?.wet && !plain ? extra.wet.glsl : ''}
${extra?.tv && !plain ? extra.tv.glsl : ''}
float opened() {
  if (vSpot.y > 2.75 || abs(vSpot.x) > 1.75) return 1.0;
  if (vSpot.z < -2.42) return vSpot.y < 1.62 ? uOpened.y : 1.0;
  if (vSpot.z > 1.6) return vSpot.z < 6.05 && vSpot.y < 1.85 ? uOpened.z : 1.0;
  return abs(vSpot.x) < 1.08 ? uOpened.x : 1.0;
}
void main() {
  vec3 v = normalize(uEye - vSpot);
  vec3 smoothed = normalize(vNormal);
  vec3 n = smoothed;
  vec4 picture = texture(uColour, vec3(vMade, vTint.w));
  vec3 paint = picture.rgb * vTint.rgb;${extra?.live && !plain ? `
  vec3 shines = vec3(0.0);
  vec2 s1 = onto(vec4(${PRINTED.screen.map((v) => v.toFixed(1)).join(', ')})), s2 = onto(vec4(${PRINTED.dial.map((v) => v.toFixed(1)).join(', ')}));
  vec3 one = textureGrad(uScreen, s1, dFdx(s1), dFdy(s1)).rgb, two = textureGrad(uDial, s2, dFdx(s2), dFdy(s2)).rgb;
  if (vLamp == 4) {
    paint = vec3(0.012);
    shines = one * uShines.x;
  } else if (vLamp == 5) {
    paint = two;
    shines = two * vec3(1.0, 0.74, 0.42) * uShines.y;
  }` : ''}
  float metal = vFeel.x;
  float rough = vFeel.y * 0.4;
${plain ? '' : `
  if (vTint.w < ${LAYERS.length - 1 - 0.5}) {
    vec3 relief = texture(uRelief, vec3(vMade, vTint.w)).rgb;
    rough = vFeel.y * relief.b;
    vec2 lean = (relief.rg * 2.0 - 1.0) * vFeel.w;
    // Which way the picture lies on the surface.
    vec3 px = dFdx(vSpot), py = dFdy(vSpot);
    vec2 mx = dFdx(vMade), my = dFdy(vMade);
    vec3 ay = cross(py, n), ax = cross(n, px);
    vec3 t = ay * mx.x + ax * my.x, b = -(ay * mx.y + ax * my.y);
    float most = max(dot(t, t), dot(b, b));
    if (most > 0.0) n = normalize(n + (t * lean.x + b * lean.y) / sqrt(most));
  }`}
  float varnish = vFeel.z;
  vec3 shine = normalize(mix(smoothed, n, 0.35));${extra?.wet && !plain ? `
  float splash = 0.0;
  wetted(vSpot, smoothed, vTint.w, length(uEye - vSpot), n, paint, rough, varnish, shine, splash);` : ''}
  // Edges too fine to draw as a curve are drawn as a softer mirror, or they would glitter.
  vec3 dx = dFdx(smoothed), dy = dFdy(smoothed);
  float blur = min(0.18, 0.5 * (dot(dx, dx) + dot(dy, dy)));
  rough = sqrt(min(1.0, rough * rough + blur));

  vec3 day = texture(uLight, vec3(vLight, 0.0)).rgb;
  vec3 ways = texture(uLight, vec3(vLight, 1.0)).rgb;
  vec3 cabin = texture(uLight, vec3(vLight, 2.0)).rgb;
  if (uHere[0].w > 0.0) {
    float lit = 0.86 + 0.14 * smoothed.y;
    day = mix(day, uHere[0].rgb * lit, uHere[0].w);
    ways = mix(ways, uHere[1].rgb, uHere[0].w);
    cabin = mix(cabin, uHere[2].rgb * lit, uHere[0].w);
  }
  day = unpacked(day) * 1.1;
  cabin = unpacked(cabin) * 0.5;
  float deck = ways.b * ways.b * ways.b * 0.35;
  float open = clamp(dot(day, vec3(0.3, 0.55, 0.15)), 0.0, 1.0);

  // Ribs and beams lie so close to the thin hull and deck that their shadow could miss them, and a line of sunlight would leak in.
  // Dim places below look for it a little further into the room.
  float dimly = vSpot.y < 1.9 && (vSpot.z < -2.42 || vSpot.z > 1.6) ? 1.0 - smoothstep(0.16, 0.3, open) : 0.0;
  vec3 inboard = dimly * vec3(abs(vSpot.x) > 0.3 ? 0.09 * sign(vSpot.x) : 0.0, 0.07 * smoothstep(0.85, 1.0, vSpot.y), 0.0);
  vec3 sunAt = SUN * uTurn;
  float facing = dot(n, sunAt);
  float sun = 0.0;
  if (dot(smoothed, sunAt) > 0.0 && facing > 0.0) sun = unshaded(shadeAt(vSpot + smoothed * 0.02 - inboard, uTurn) - vec3(0.0, 0.0, 0.0010)) * reaching(uTurn * (vSpot - uEye)) * smoothstep(0.0, 0.14, dot(smoothed, sunAt));
  // More of the daylight comes from the sun's side of the sky, above all when it is low.
  vec2 side = ways.rg * 2.0 - 1.0;
  float towards = 1.0 + clamp(1.5 * dot(side, vec2(sunAt.x, -sunAt.z)), -0.75, 1.2);
  vec3 daylight = day * (SKYLIGHT * vec3(0.42, 0.5, 0.6) * (0.55 + 0.45 * towards) + SUNLIGHT * vec3(0.17, 0.145, 0.115) * towards * (0.3 + 0.7 * max(SUN.y, 0.0)));
  // Eyes open up indoors, so dim corners are shown brighter than they would be beside the open sea.
  float gain = pow(open + 0.004, -0.58);
  gain = mix(gain * mix(opened(), 1.0, smoothstep(0.1, 0.4, open)), 1.0, smoothstep(0.35, 0.8, open));
  vec3 lamps = (vec3(1.0, 0.75, 0.50) * cabin * 6.5 * uLamps.x + vec3(1.0, 0.84, 0.62) * deck * 4.0 * uLamps.y) * uLamps.w * 2.0;
  // And they close a little under bright lamps.
  lamps *= 1.2 / (1.0 + 0.9 * dot(lamps, vec3(0.3, 0.55, 0.15)));${extra?.tv && !plain ? '\n  lamps += telly(vSpot, n) * uLamps.w;' : ''}
  vec3 soft = daylight * gain + lamps;
  vec3 beam = SUNLIGHT * 1.55 * sun;${extra && !plain ? '\n  soft += dancing(vSpot, normalize(mix(smoothed, n, 0.3)), uTurn, open) * min(gain, 1.5);' : ''}
  vec3 c = paint * (1.0 - metal) * (soft + beam * max(facing, 0.0));

  float nv = max(dot(n, v), 0.02);
  vec3 base = mix(vec3(0.04), paint, metal);
${plain ? `
  c += base * metal * soft * 1.4;` : `
  // What it mirrors.
  // Scratches in metal blur what it mirrors; bending each ray by them would only make a coarse picture flicker.
  vec3 r = reflect(-v, normalize(mix(n, smoothed, 0.8 * metal)));
  vec3 rv = reflect(-v, shine);
  bool inside = all(greaterThan(vSpot, uLow - 0.08)) && all(lessThan(vSpot, uHigh + 0.08));
  float whole = clamp(open * 1.25, 0.0, 1.0);
  vec3 seen, coat;
  // Paint has less varnish on it than wood, and mirrors lamps as a soft patch: sharp, its grain would break them into sparks.
  float glossy = (uSeen.y > 0.5 && inside ? mix(0.5, 0.17, smoothstep(0.3, 0.9, varnish)) : 0.05) + sqrt(blur);
  if (uSeen.y > 0.5 && inside) {
    vec3 one = (uHigh - vSpot) / r, two = (uLow - vSpot) / r;
    vec3 far = max(one, two);
    seen = textureLod(uRoom, vSpot + r * min(far.x, min(far.y, far.z)) - uMiddle, max(rough, 0.2) * 5.5).rgb;
    one = (uHigh - vSpot) / rv; two = (uLow - vSpot) / rv;
    far = max(one, two);
    coat = textureLod(uRoom, vSpot + rv * min(far.x, min(far.y, far.z)) - uMiddle, glossy * 5.5).rgb;
    vec3 dull = soft * 0.45;
    seen = mix(dull, seen, uSeen.x);
    coat = mix(dull, coat, uSeen.x);
  } else {
    // Rooms seen from outside, or the deck from indoors: open air as far as the place is open to it.
    vec3 dull = soft * vec3(0.5, 0.42, 0.36);
    float free = smoothstep(0.12, 0.5, open);
    seen = mix(dull, around(r, rough), free);
    coat = mix(dull, around(rv, glossy), free);
    if (uSeen.y < 0.5) {
      seen = mix(seen, textureLod(uRoom, r, max(rough, 0.12) * 5.5).rgb, uSeen.x * free);
      coat = mix(coat, textureLod(uRoom, rv, glossy * 5.5).rgb, uSeen.x * free);
    }
    float hide = clamp(pow(nv + whole, exp2(-12.0 * rough - 1.0)) - 1.0 + whole, 0.0, 1.0);
    seen *= mix(1.0, hide, 0.7);
    coat *= mix(1.0, whole, 0.6);
  }
  float a = max(rough * rough, 0.004);
  // How much of it a surface this rough sends back, straight on and at a glance (Karis, 2014).
  vec4 s = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float e = min(s.x * s.x, exp2(-9.28 * nv)) * s.x + s.y;
  vec2 back = vec2(-1.04, 1.04) * e + s.zw;
  float over = varnish * (0.04 + 0.96 * pow(1.0 - max(dot(shine, v), 0.0), 5.0));
  c += seen * (base * back.x + back.y) * (1.0 - varnish);
  c = c * (1.0 - over) + coat * over;
  if (sun > 0.0) {
    vec3 h = normalize(v + sunAt);
    float nl = max(facing, 0.0), hv = max(dot(h, v), 0.0);
    float bend = pow(1.0 - hv, 5.0);
    c += beam * PI * nl * min(60.0, ggx(max(dot(n, h), 0.0), a) * hidden(nl, nv, a)) * (base + (1.0 - base) * bend) * (1.0 - varnish);
    float g = max(glossy * glossy, 0.006);
    float sl = max(dot(shine, sunAt), 0.0);
    c += beam * PI * sl * min(60.0, ggx(max(dot(shine, h), 0.0), g) * hidden(sl, max(dot(shine, v), 0.02), g)) * varnish * (0.04 + 0.96 * bend);
  }`}
${extra?.wet && !plain ? '  c = mix(c, (soft * 0.8 + beam * 0.4) * vec3(0.93, 0.99, 1.04), splash);\n' : ''}  if (vLamp == 1) c = mix(c, vTint.rgb * vec3(1.0, 0.84, 0.62) * uLamps.x * 2.2, 0.85 * uLamps.x);
  else if (vLamp == 2) c = mix(c, vTint.rgb * uLamps.y * 2.4, 0.85 * uLamps.y);
  else if (vLamp == 3) c += vTint.rgb * uLamps.z * 1.8;${extra?.live && !plain ? '\n  c += shines;' : ''}
  c += uGlow * (0.6 * c + 0.004);
#ifdef VEILED
  // Rain and fog between the viewer and her, but not inside the same cabin.
  if (uSeen.y < 0.5 || any(lessThan(vSpot, uLow - 0.15)) || any(greaterThan(vSpot, uHigh + 0.15))) c = veil(c, uTurn * (vSpot - uEye));
#endif
#ifdef UNDEVELOPED
  byNight = vLamp > 0 ? 0.0 : clamp(1.0 - 1.4 * dot(lamps, vec3(0.3, 0.55, 0.15)) / max(dot(soft + beam, vec3(0.3, 0.55, 0.15)), 1e-5), 0.0, 1.0);
#endif
  colour = vec4(${plain ? 'c' : 'finish(c)'}, 1.0);
}`)
  const solid = surface(false)
  const small = surface(true)

  const glass = createProgram(gl, vertex, /* glsl */ `
${inputs}
${extra?.wet ? extra.wet.glsl : ''}
void main() {
  vec3 v = normalize(uEye - vSpot);
  vec3 n = normalize(vNormal);
  // Only the side towards open air mirrors the sky.
  bool outside = dot(n, v) > 0.0;
  if (!outside) n = -n;
  vec3 r = reflect(-v, n);
  float mirror = 0.08 + 0.92 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  if (!outside) mirror *= 0.22;
  vec3 c = around(r, 0.02);
  c += SUNLIGHT * 20.0 * smoothstep(0.9993, 0.9999, dot(r, SUN * uTurn)) * unshaded(shadeAt(vSpot + n * 0.03, uTurn));
  // Thick old glass is a little green, and never quite clean.
  float film = 0.02;
  colour = vec4(finish(c) * mirror + finish(SKYLIGHT * vec3(0.3, 0.36, 0.36)) * film, mirror + film * 1.5);${extra?.wet ? `
  vec4 drops = beaded(vSpot, outside ? n : -n, v, outside);
  colour = colour * (1.0 - drops.a) + drops;` : ''}
}`)
  const air = createProgram(gl, FULLSCREEN.replace('void main() {', `out vec2 vAt;
void main() {
  vAt = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);`), /* glsl */ `
in vec2 vAt;
uniform mat3 uSide;
out vec4 colour;
${light.glsl}
${AROUND}
void main() { colour = vec4(around(normalize(uSide * vec3(vAt, 1.0)), 0.0), 1.0); }`)

  // ---------------------------------------------------------------- the sun's view, and the picture of the surroundings

  const size = detail === 'high' ? 2048 : 1024
  const { shade, frame } = createShade(gl, size)
  const CUBE = detail === 'high' ? 128 : 64
  const [room, spare] = [0, 1].map(() => {
    const cube = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube)
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(CUBE) + 1, gl.RGBA16F, CUBE, CUBE)
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return cube
  })
  const cubes = [room, spare]
  const cubeFrame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, cubeFrame)
  const depth = gl.createRenderbuffer()
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, CUBE, CUBE)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  // ---------------------------------------------------------------- parts and what is in sight

  const stuff = new Float32Array(model.materials.flatMap((m) => [...m.tint, m.layer, m.metal, m.rough, m.varnish, m.relief]))
  const isGlass = (name: string) => name.includes('glass')
  const solids = model.parts.filter((p) => !isGlass(p.name))
  const panes = model.parts.filter((p) => isGlass(p.name))
  const matrices = new Map(model.parts.map((p) => [p.name, new Float32Array(16)]))
  const pose: Pose = { at: [0, 0, 0], turn: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]) }
  const lamps = new Float32Array([0, 0, 0, 0])
  const hidden = new Set<string>()
  /** Three times four numbers for each part that is no longer where its light was worked out (see uHere). */
  const elsewhere = new Map<string, Float32Array>()
  const nowhere = new Float32Array(12)
  let flap: [number, number] = [0, 1]
  const opened = new Float32Array([1, 1, 1])
  /** The viewer's eye on the boat. */
  let eye: Vector = [0, 3, 0]

  function move(name: string, motion: Motion = {}) {
    placedAt(matrices.get(name)!, model.parts.find((p) => p.name === name)!.at, motion)
  }
  for (const part of model.parts) move(part.name)

  const times = (a: Float32Array, b: Float32Array, out: Float32Array) => {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[4 * c + r] = a[r] * b[4 * c] + a[4 + r] * b[4 * c + 1] + a[8 + r] * b[4 * c + 2] + a[12 + r] * b[4 * c + 3]
    return out
  }
  const boatToWorld = new Float32Array(16)
  const seenFrom = new Float32Array(16)
  const partView = new Float32Array(16)
  /** Whether any of a box could be in the picture. */
  function inSight(m: Float32Array, { low, high }: Cell): boolean {
    let all = 63
    for (let i = 0; i < 8; i++) {
      const [x, y, z] = [i & 1 ? high[0] : low[0], i & 2 ? high[1] : low[1], i & 4 ? high[2] : low[2]]
      const [cx, cy, cz, cw] = [0, 1, 2, 3].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r])
      all &= (cx < -cw ? 1 : 0) | (cx > cw ? 2 : 0) | (cy < -cw ? 4 : 0) | (cy > cw ? 8 : 0) | (cz < -cw ? 16 : 0) | (cz > cw ? 32 : 0)
      if (!all) return true
    }
    return false
  }
  /** Which room a place is in. Beside the bow, in the water, is in none. */
  const outside = ([x, y, z]: Vector) => y < deckAt(-z / (LENGTH / 2)) && Math.abs(x) > halfAt(-z / (LENGTH / 2), Math.max(-0.2, y)) + 0.05
  const whereIs = (p: Vector) => outside(p) ? -1 : ROOMS.findIndex(({ low, high }) => p.every((v, a) => v > low[a] && v < high[a]))

  /** The blocks from near to far: what the near ones hide is then never coloured. */
  function nearest(cells: Cell[], from: Vector): Cell[] {
    const far = (c: Cell) => from.reduce((sum, v, a) => sum + Math.max(c.low[a] - v, 0, v - c.high[a]) ** 2, 0)
    return cells.map((c) => [far(c), c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c)
  }

  let drawn = 0
  function draw(p: Program, parts: Part[], glowing: string | null, sight: Float32Array | null, skip: (c: Cell) => boolean = () => false, near?: Vector) {
    gl.bindVertexArray(array)
    for (const part of parts) {
      if (hidden.has(part.name)) continue
      const placed = matrices.get(part.name)!
      if (sight && part.name !== 'boat' && !part.cells.some((c) => inSight(times(sight, placed, partView), c))) continue
      gl.uniformMatrix4fv(p.at('uPart'), false, placed)
      gl.uniform2f(p.at('uFlap'), flap[0], part.name === 'part-flag' ? flap[1] : 0)
      gl.uniform1f(p.at('uGlow'), part.name === glowing ? 1 : 0)
      gl.uniform4fv(p.at('uHere'), elsewhere.get(part.name) ?? nowhere)
      if (part.name !== 'boat') {
        gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_INT, part.first * 4)
        drawn += part.count / 3
        continue
      }
      // Neighbours are drawn together.
      let [first, long] = [0, 0]
      const flush = () => {
        if (long) gl.drawElements(gl.TRIANGLES, long, gl.UNSIGNED_INT, first * 4)
        drawn += long / 3
        long = 0
      }
      for (const cell of near ? nearest(part.cells, near) : part.cells) {
        if (skip(cell) || (sight && !inSight(sight, cell))) continue
        if (first + long !== cell.first) {
          flush()
          first = cell.first
        }
        long += cell.count
      }
      flush()
    }
    gl.bindVertexArray(null)
  }
  function begin(p: Program, view: Float32Array, from: Vector) {
    p.use()
    light.bind(p)
    bindTexture(gl, UNIT, shade)
    gl.uniform1i(p.at('uShade'), UNIT)
    gl.uniformMatrix4fv(p.at('uView'), false, view)
    gl.uniform3fv(p.at('uEye'), from)
    gl.uniformMatrix3fv(p.at('uTurn'), false, pose.turn)
    gl.uniform4fv(p.at('uLamps'), lamps)
    gl.uniform3fv(p.at('uOpened'), opened)
    gl.uniform4fv(p.at('uStuff'), stuff)
    gl.uniform1f(p.at('uPixel'), 0)
  }
  function pictured(p: Program) {
    for (const [unit, texture] of pictures) bindTexture(gl, unit, texture, gl.TEXTURE_2D_ARRAY)
    gl.uniform1i(p.at('uColour'), COLOUR)
    gl.uniform1i(p.at('uRelief'), RELIEF)
    gl.uniform1i(p.at('uLight'), LIGHT)
  }

  // Two pictures of the surroundings: one is shown while the other is being taken, one side in each frame.
  let taking = { room: -2, at: [0, 0, 0] as Vector, side: 0 }
  let shown = { room: -2, at: [0, 0, 0] as Vector }
  let ready = 0
  /** Frames between sides. */
  let pause = detail === 'high' ? 1 : 3
  let waited = 0
  const sideView = new Float32Array(16)
  function look() {
    const here = whereIs(eye)
    if (shown.room !== here) ready = 0
    // A new room is needed soon; otherwise only light and sea have changed.
    const hurry = shown.room !== here
    if (!hurry && ++waited < pause) return
    waited = 0
    if (taking.side === 0 || taking.room !== here) taking = { room: here, at: here < 0 ? [...eye] as Vector : ROOMS[here].middle, side: 0 }
    gl.bindFramebuffer(gl.FRAMEBUFFER, cubeFrame)
    gl.viewport(0, 0, CUBE, CUBE)
    gl.disable(gl.BLEND)
    for (let i = hurry ? 2 : 1; i > 0 && taking.side < 6; i--) {
      const [right, up, ahead] = SIDES[taking.side]
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + taking.side, cubes[1], 0)
      gl.disable(gl.DEPTH_TEST)
      air.use()
      light.bind(air)
      gl.uniformMatrix3fv(air.at('uTurn'), false, pose.turn)
      gl.uniformMatrix3fv(air.at('uSide'), false, [...right, ...up, ...ahead])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.enable(gl.DEPTH_TEST)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      const [k, l] = [(FAR + NEAR) / (FAR - NEAR), (-2 * FAR * NEAR) / (FAR - NEAR)]
      const off = (d: Vector) => -(d[0] * taking.at[0] + d[1] * taking.at[1] + d[2] * taking.at[2])
      for (let a = 0; a < 3; a++) sideView.set([right[a], up[a], ahead[a] * k, ahead[a]], 4 * a)
      sideView.set([off(right), off(up), off(ahead) * k + l, off(ahead)], 12)
      begin(small, sideView, taking.at)
      pictured(small)
      draw(small, solids, null, sideView, (c) => c.small || (here < 0 && c.where < 1), taking.at)
      taking.side++
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    if (taking.side === 6) {
      cubes.reverse()
      bindTexture(gl, ROOM, cubes[0], gl.TEXTURE_CUBE_MAP)
      gl.generateMipmap(gl.TEXTURE_CUBE_MAP)
      shown = { room: taking.room, at: taking.at }
      taking.side = 0
    }
  }

  const hollow: Hollow = {
    glsl: `${SHAPE}${extra?.mirrored ?? MIRRORED}${LAMPLIT}${SHADE}${SHADOW}
float sunlit(vec3 spot) { return unshaded(shadeAt(spot, uHollowTurn)); }`,
    pose,
    bind(p) {
      bindTexture(gl, UNIT, shade)
      gl.uniform1i(p.at('uShade'), UNIT)
      gl.uniform4fv(p.at('uLamps'), lamps)
      extra?.bind(p)
    },
  }
  function placeView(view: View) {
    const t = pose.turn
    boatToWorld.set([t[0], t[1], t[2], 0, t[3], t[4], t[5], 0, t[6], t[7], t[8], 0, ...pose.at, 1])
    return times(view.viewProjection, boatToWorld, seenFrom)
  }
  const onBoard = (p: Vector): Vector => {
    const d = p.map((v, i) => v - pose.at[i])
    return [0, 3, 6].map((c) => pose.turn[c] * d[0] + pose.turn[c + 1] * d[1] + pose.turn[c + 2] * d[2]) as Vector
  }

  return {
    pose, move, hollow, lamps, hidden, matrices, elsewhere,
    set flap(to: [number, number]) {
      flap = to
    },
    get drawn() {
      return Math.round(drawn)
    },
    paint(name: string, colour: Vector) {
      stuff.set(colour.map((c) => c / 0.86), kind(name) * 8)
    },
    /** Draws all that keeps rain off, for a program made with PLACE that is in use. */
    every(p: Program) {
      draw(p, [...solids, ...panes], null, null, (c) => c.small || c.where === 0)
    },
    /** The boat as the sun sees it, and then what is around the viewer. */
    castShadow(from?: Vector) {
      if (from) eye = from
      // Eyes need a moment to get used to a darker room.
      const room = whereIs(eye)
      const aim = room === 0 ? [1.9, 1.9, 1.9] : room > 0 ? [1.9, 4.4, 4.4] : [1, 1, 1]
      aim.forEach((to, i) => (opened[i] += (to - opened[i]) * 0.06))
      drawn = 0
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.viewport(0, 0, size, size)
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1.5, 2)
      shadeProgram.use()
      light.bind(shadeProgram)
      gl.uniformMatrix3fv(shadeProgram.at('uTurn'), false, pose.turn)
      // Nothing below deck shades anything on it.
      const below = whereIs(eye) > 0
      draw(shadeProgram, solids, null, null, (c) => c.small || (c.where === 0 && !below))
      gl.disable(gl.POLYGON_OFFSET_FILL)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      look()
    },
    draw(view: View, glowing: string | null) {
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.enable(gl.CULL_FACE)
      const from = onBoard(view.eye)
      const here = whereIs(from)
      const m = placeView(view)
      begin(solid, m, from)
      pictured(solid)
      extra?.bind(solid)
      extra?.wet?.bind(solid)
      extra?.tv?.bind(solid)
      if (extra?.live) {
        refresh()
        gl.uniform1i(solid.at('uScreen'), SCREEN)
        gl.uniform1i(solid.at('uDial'), SCALED)
        gl.uniform2f(solid.at('uShines'), extra.live.screen.shines, extra.live.dial.shines)
      }
      gl.uniform1f(solid.at('uPixel'), (2 * Math.tan(view.halfAngle)) / view.height)
      bindTexture(gl, ROOM, cubes[0], gl.TEXTURE_CUBE_MAP)
      gl.uniform1i(solid.at('uRoom'), ROOM)
      const { low, high, middle } = ROOMS[Math.max(0, shown.room)]
      gl.uniform3fv(solid.at('uLow'), low)
      gl.uniform3fv(solid.at('uHigh'), high)
      gl.uniform3fv(solid.at('uMiddle'), middle)
      if (shown.room === here) ready = Math.min(1, ready + 0.1)
      gl.uniform2f(solid.at('uSeen'), ready, shown.room >= 0 ? 1 : 0)
      draw(solid, solids, glowing, m, undefined, from)
      gl.disable(gl.CULL_FACE)
      extra?.tv?.draw(m, from)
    },
    /** After the sea and the sky, which show through. */
    drawGlass(view: View) {
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      begin(glass, placeView(view), onBoard(view.eye))
      extra?.wet?.bind(glass)
      draw(glass, panes, null, null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
    /** Less to do for weak graphics. False when nothing is left to give up. */
    lighten(): boolean {
      if (pause >= 8) return false
      pause = 8
      return true
    },
  }
}
