/*
 * Draws the boat: its paint, planks and varnish, daylight that comes in only where there is an opening,
 * and the lamps on board.
 *
 * How much open sky and lamplight each corner gets was worked out in Blender. The sun moves, so its shadows
 * are found anew in every frame, by looking at the boat from the sun.
 */

import type { Context, Gl } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { Hollow, Pose, View } from '../../../fluid-dynamics/sea/shared/water.ts'
import { LAMPLIT, HOLLOW } from './hull.ts'
import type { Model, Vector } from './model.ts'
import { CORNER, SCALE } from './model.ts'

/** Free in the sea's own programs; the sky uses 9. */
export const UNIT = 10

/** How a part has moved from where it was made. */
export interface Motion {
  shift?: Vector
  /** Turned around this axis through its origin, by so many radians. */
  axis?: Vector
  angle?: number
}

/** Boat to the sun's picture of it, 0 to 1. */
export const SHADE = /* glsl */ `
vec3 shadeAt(vec3 p, mat3 turn) {
  vec3 s = SUN * turn;
  vec3 a = normalize(cross(s, abs(s.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0)));
  vec3 q = p - vec3(0.0, 2.4, 0.3);
  return vec3(dot(q, a), dot(q, cross(a, s)), -dot(q, s)) / 17.4 + 0.5;
}`
export const SHADOW = /* glsl */ `
precision highp sampler2DShadow;
uniform sampler2DShadow uShade;
float unshaded(vec3 at) {
  if (any(lessThan(at.xy, vec2(0.0))) || any(greaterThan(at.xy, vec2(1.0)))) return 1.0;
  at.z = clamp(at.z, 0.0, 0.9999);
  // Weights that change smoothly from point to point, over five by five of them (after Ignacio Castaño). With fewer, light that
  // grazes a wall draws the points as teeth along each shadow, and they crawl as the boat rolls.
  float size = float(textureSize(uShade, 0).x);
  vec2 p = at.xy * size + 0.5, b = floor(p), f = p - b;
  b = (b - 0.5) / size;
  vec2 w0 = 4.0 - 3.0 * f, w2 = 1.0 + 3.0 * f;
  vec2 o0 = ((3.0 - 2.0 * f) / w0 - 2.0) / size, o1 = ((3.0 + f) / 7.0) / size, o2 = (f / w2 + 2.0) / size;
  #define SEE(X, Y) texture(uShade, vec3(b + vec2(X, Y), at.z))
  return (w0.y * (w0.x * SEE(o0.x, o0.y) + 7.0 * SEE(o1.x, o0.y) + w2.x * SEE(o2.x, o0.y))
        + 7.0 * (w0.x * SEE(o0.x, o1.y) + 7.0 * SEE(o1.x, o1.y) + w2.x * SEE(o2.x, o1.y))
        + w2.y * (w0.x * SEE(o0.x, o2.y) + 7.0 * SEE(o1.x, o2.y) + w2.x * SEE(o2.x, o2.y))) / 144.0;
}`

const PLACE = /* glsl */ `
layout(location = 0) in vec3 aAt;
uniform mat4 uPart;
uniform vec3 uOrigin;
uniform vec2 uFlap;   // time, how hard it flies
vec3 placed() {
  vec3 at = aAt * ${(32767 * SCALE).toFixed(6)};
  if (uFlap.y > 0.0) at.x += sin(at.z * 9.0 - uFlap.x * 9.0) * 0.09 * min(1.0, at.z * 3.0) * uFlap.y;
  return (uPart * vec4(at, 1.0)).xyz;
}`

/** A picture of how far things are from the sun, to find shadows with. */
export function createShade(gl: Gl, size: number) {
  const shade = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, shade)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
  const frame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shade, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return { shade, frame }
}

/** A part's place and turn as a matrix. */
export function placedAt(m: Float32Array, at: Vector, { shift = [0, 0, 0], axis = [0, 1, 0], angle = 0 }: Motion): void {
  const [x, y, z] = axis
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const k = 1 - c
  m.set([
    c + x * x * k, y * x * k + z * s, z * x * k - y * s, 0,
    x * y * k - z * s, c + y * y * k, z * y * k + x * s, 0,
    x * z * k + y * s, y * z * k - x * s, c + z * z * k, 0,
    at[0] + shift[0], at[1] + shift[1], at[2] + shift[2], 1,
  ])
}

export function createShip(context: Context, model: Model, detail: 'high' | 'low') {
  const { gl } = context
  const light = lightOf(context)
  const array = gl.createVertexArray()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, model.corners, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.triangles, gl.STATIC_DRAW)
  for (const [i, size, type, normal, at] of [
    [0, 3, gl.SHORT, true, 0], [1, 1, gl.UNSIGNED_BYTE, false, 6], [2, 1, gl.UNSIGNED_BYTE, true, 7], [3, 3, gl.BYTE, true, 8], [4, 2, gl.UNSIGNED_BYTE, true, 11],
  ] as const) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, type, normal, CORNER, at)
  }
  gl.bindVertexArray(null)

  const kind = (name: string) => model.materials.findIndex((m) => m.name === name)
  const shadeProgram = createProgram(gl, /* glsl */ `
${light.glsl.replaceAll('gl_FragCoord.xy', 'vec2(0.0)')}
${PLACE}
${SHADE}
uniform mat3 uTurn;
void main() { gl_Position = vec4(shadeAt(placed(), uTurn) * 2.0 - 1.0, 1.0); }`, 'void main() {}')

  const vertex = /* glsl */ `
layout(location = 1) in float aKind;
layout(location = 2) in float aSky;
layout(location = 3) in vec3 aNormal;
layout(location = 4) in vec2 aLamps;
${PLACE}
uniform mat4 uView;
uniform mat3 uTurn;
uniform vec3 uAt;
flat out int vKind;
out float vSky;
out vec2 vLamps;
out vec3 vWorld;
out vec3 vSpot;    // where it is on the boat
out vec3 vMade;    // where it was made, so that the grain of a door moves with it
out vec3 vFacing;
out vec3 vNormal;
void main() {
  vec3 at = placed();
  vKind = int(aKind + 0.5);
  vSky = aSky;
  vLamps = aLamps * 1.5;
  vSpot = at;
  vMade = aAt * ${(32767 * SCALE).toFixed(6)} + uOrigin;
  vFacing = aNormal;
  vNormal = uTurn * (mat3(uPart) * aNormal);
  vWorld = uTurn * at + uAt;
  gl_Position = uView * vec4(vWorld, 1.0);
}`
  const inputs = /* glsl */ `
flat in int vKind;
in float vSky;
in vec2 vLamps;
in vec3 vWorld;
in vec3 vSpot;
in vec3 vMade;
in vec3 vFacing;
in vec3 vNormal;
uniform vec3 uEye;
uniform mat3 uTurn;
uniform vec4 uLamps;   // cabin, deck, masthead and side lights, how bright a lamp looks
uniform float uGlow;
out vec4 colour;
${light.glsl}
${SHADE}
${SHADOW}`

  const solid = createProgram(gl, vertex, /* glsl */ `
${inputs}
uniform vec3 uPaint[${model.materials.length}];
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
/** Grain along a board, fading out before it is finer than the picture can show. */
float grain(vec2 along, float fine) {
  vec2 q = along * vec2(fine, 1.6);
  float seen = 1.0 - smoothstep(0.35, 1.2, fwidth(q.x));
  return ((noise(q + 3.0 * noise(along * vec2(5.0, 0.7))) - 0.5) * 0.65 + (noise(q * vec2(2.7, 1.4)) - 0.5) * 0.35) * seen;
}
/** Boards of this width with a seam between them. */
vec3 boards(vec3 paint, vec2 along, float wide, float seam, vec3 dark, float fine) {
  float x = along.x / wide;
  float one = fwidth(x);
  float id = floor(x);
  float edge = min(fract(x), 1.0 - fract(x));
  float line = (1.0 - smoothstep(seam, seam + max(one, 0.02), edge)) * (1.0 - smoothstep(0.25, 0.7, one));
  paint *= 1.0 + (hash(vec2(id, 3.0)) - 0.5) * 0.22 * (1.0 - smoothstep(0.3, 1.0, one));
  paint *= 1.0 + grain(along + vec2(0.0, hash(vec2(id, 9.0)) * 20.0), fine) * 0.4;
  return mix(paint, dark, line);
}
void main() {
  vec3 v = normalize(uEye - vWorld);
  vec3 n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  vec3 paint = uPaint[vKind];
  vec3 f = abs(vFacing);
  float polish = 0.05;   // how much of a mirror it is
  float tight = 40.0;
  vec3 glow = vec3(0.0);
  if (vKind == ${kind('teak')} && f.y > 0.7) paint = boards(paint, vMade.xz, 0.06, 0.04, vec3(0.075, 0.07, 0.065), 260.0);
  else if (vKind == ${kind('sole')} && f.y > 0.7) { paint = boards(paint, vMade.xz, 0.12, 0.012, paint * 0.35, 150.0); polish = 0.09; }
  else if (vKind == ${kind('mahogany')} || vKind == ${kind('teak')} || vKind == ${kind('sole')}) {
    vec2 along = f.y > 0.6 ? vMade.xz : f.x > 0.6 ? vMade.yz : vMade.yx;
    paint *= 1.0 + grain(along, 90.0) * 0.75;
    polish = 0.1;
    tight = 140.0;
  } else if (vKind == ${kind('steel')} || vKind == ${kind('brass')}) { polish = 0.45; tight = 160.0; }
  else if (vKind == ${kind('cushion')} || vKind == ${kind('grey')} || vKind == ${kind('paper')}) polish = 0.0;
  else if (vKind == ${kind('lamp-cabin')}) glow = paint * uLamps.x * 1.6;
  else if (vKind == ${kind('lamp-deck')}) glow = paint * uLamps.y * 1.8;
  else if (vKind >= ${kind('lamp-port')} && vKind <= ${kind('lamp-white')}) glow = paint * uLamps.z * 1.6;
  if (vKind >= ${kind('lamp-cabin')}) paint = mix(paint, vec3(0.75), 0.5);

  float open = vSky;
  float facing = dot(n, SUN);
  float sun = 0.0;
  if (facing > 0.0) sun = facing * unshaded(shadeAt(vSpot + (n * uTurn) * 0.02, uTurn) - vec3(0.0, 0.0, 0.0012));
  sun *= reaching(vWorld - uEye);
  // Daylight from the part of the sky each place can see, and what walls and sea pass on.
  vec3 day = SKYLIGHT * mix(vec3(0.13, 0.17, 0.18), vec3(0.42, 0.5, 0.6), 0.5 + 0.5 * n.y);
  // Eyes open up indoors, so rooms are shown brighter than they would be beside the open sea.
  day = day * (0.4 + 0.6 * open) + SUNLIGHT * vec3(0.12, 0.1, 0.08) * (0.5 + 0.5 * max(SUN.y, 0.0)) * (1.0 - 0.6 * open);
  vec3 lamps = vec3(1.0, 0.68, 0.38) * vLamps.x * uLamps.x + vec3(1.0, 0.84, 0.62) * vLamps.y * uLamps.y;
  // Lamplight that has been round the room.
  lamps += vec3(1.0, 0.62, 0.34) * 0.09 * uLamps.x * (1.0 - smoothstep(0.1, 0.3, open));
  vec3 c = paint * (SUNLIGHT * 1.9 * sun + day + lamps * uLamps.w * 2.0);
  vec3 r = reflect(-v, n);
  float mirror = polish + (0.6 - 0.5 * polish) * pow(1.0 - max(dot(n, v), 0.0), 5.0) * step(0.001, polish);
  vec3 seen = sky(normalize(vec3(r.x, abs(r.y) + 0.02, r.z)));
  if (vKind == ${kind('steel')} || vKind == ${kind('brass')}) {
    seen *= paint * 1.5;
    c *= 0.6;
  }
  c += seen * mirror * open * open;
  c += SUNLIGHT * 1.9 * sun * polish * 2.0 * pow(max(dot(n, normalize(v + SUN)), 0.0), tight);
  c += glow + uGlow * (0.35 * c + 0.03);
  colour = vec4(finish(c), 1.0);
}`)

  const glass = createProgram(gl, vertex, /* glsl */ `
${inputs}
void main() {
  vec3 v = normalize(uEye - vWorld);
  vec3 n = normalize(vNormal);
  // Only the side towards open air mirrors the sky.
  bool outside = dot(n, v) > 0.0;
  if (!outside) n = -n;
  vec3 r = reflect(-v, n);
  float mirror = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  if (!outside) mirror *= 0.25;
  vec3 c = sky(normalize(vec3(r.x, abs(r.y), r.z)));
  c += SUNLIGHT * 20.0 * smoothstep(0.9995, 0.9999, dot(r, SUN)) * unshaded(shadeAt(vSpot + (n * uTurn) * 0.03, uTurn));
  colour = vec4(finish(c) * mirror, mirror);
}`)

  const size = detail === 'high' ? 2048 : 1024
  const { shade, frame } = createShade(gl, size)

  const paints = new Float32Array(model.materials.flatMap((m) => m.colour))
  const isGlass = (name: string) => name.includes('glass')
  const solids = model.parts.filter((p) => !isGlass(p.name))
  const panes = model.parts.filter((p) => isGlass(p.name))
  const matrices = new Map(model.parts.map((p) => [p.name, new Float32Array(16)]))
  const pose: Pose = { at: [0, 0, 0], turn: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]) }
  /** Cabin, deck, side lights, brightness. */
  const lamps = new Float32Array([0, 0, 0, 0])
  const hidden = new Set<string>()
  let flap: [number, number] = [0, 1]

  /** Places a part; without a motion it goes back to where it was made. */
  function move(name: string, motion: Motion = {}) {
    placedAt(matrices.get(name)!, model.parts.find((p) => p.name === name)!.at, motion)
  }
  for (const part of model.parts) move(part.name)

  function draw(p: ReturnType<typeof createProgram>, parts: Model['parts'], glowing: string | null) {
    gl.bindVertexArray(array)
    for (const part of parts) {
      if (hidden.has(part.name)) continue
      gl.uniformMatrix4fv(p.at('uPart'), false, matrices.get(part.name)!)
      gl.uniform3fv(p.at('uOrigin'), part.at)
      gl.uniform2f(p.at('uFlap'), flap[0], part.name === 'part-flag' ? flap[1] : 0)
      gl.uniform1f(p.at('uGlow'), part.name === glowing ? 1 : 0)
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, part.first * 2)
    }
    gl.bindVertexArray(null)
  }
  function begin(p: ReturnType<typeof createProgram>, view: View) {
    p.use()
    light.bind(p)
    bindTexture(gl, UNIT, shade)
    gl.uniform1i(p.at('uShade'), UNIT)
    gl.uniformMatrix4fv(p.at('uView'), false, view.viewProjection)
    gl.uniform3fv(p.at('uEye'), view.eye)
    gl.uniform3fv(p.at('uAt'), pose.at)
    gl.uniformMatrix3fv(p.at('uTurn'), false, pose.turn)
    gl.uniform4fv(p.at('uLamps'), lamps)
  }

  const hollow: Hollow = {
    glsl: `${HOLLOW}${LAMPLIT}${SHADE}${SHADOW}
float sunlit(vec3 spot) { return unshaded(shadeAt(spot, uHollowTurn)); }`,
    pose,
    bind(p) {
      bindTexture(gl, UNIT, shade)
      gl.uniform1i(p.at('uShade'), UNIT)
      gl.uniform4fv(p.at('uLamps'), lamps)
    },
  }

  return {
    pose, move, hollow, lamps, hidden, matrices,
    set flap(to: [number, number]) {
      flap = to
    },
    paint(name: string, colour: Vector) {
      paints.set(colour, kind(name) * 3)
    },
    /** The boat as the sun sees it. Before anything that needs shadows is drawn. */
    castShadow() {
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
      draw(shadeProgram, solids, null)
      gl.disable(gl.POLYGON_OFFSET_FILL)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    },
    draw(view: View, glowing: string | null) {
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      begin(solid, view)
      gl.uniform3fv(solid.at('uPaint'), paints)
      draw(solid, solids, glowing)
    },
    /** After the sea and the sky, which show through. */
    drawGlass(view: View) {
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      begin(glass, view)
      draw(glass, panes, null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}

export type Ship = ReturnType<typeof createShip>
