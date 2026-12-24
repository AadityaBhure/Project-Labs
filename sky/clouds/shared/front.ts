/*
 * The clouds in view, drawn from where they really are in every frame.
 *
 * Each frame walks through the clouds for one pixel in every small block, a different one each time. The
 * others come from the frame before, moved by how far the wind carried that very cloud. Whatever does not
 * agree with the fresh pixels around it is dropped, so nothing trails or shows double.
 */

import type { Gl, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN, startProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Detail, Way } from './kinds.ts'
import type { Splitter } from './packed.ts'
import { HAND } from './packed.ts'
import { CLOUDS, paint } from './shape.ts'

/** Taller screens than this are filled from a picture of this height. */
const TALLEST = 1440
/** Frames in which one sky turns into another. */
const TURNING = 36

/** Finds a direction on the screen. */
export const AIM = /* glsl */ `
uniform mat3 uAim;      // right, up and ahead
uniform vec2 uAimSpan;
vec2 onScreen(vec3 d, mat3 aim, vec2 span) {
  vec3 s = d * aim;
  return s.z > 0.0 ? s.xy / (s.z * span) * 0.5 + 0.5 : vec2(-1.0);
}
`

/**
 * The lowest looks at the sky. The ground is round, so from a deck the sea ends a little below eye level, and
 * from 60 metres up a quarter of a degree below it. Binoculars show that.
 */
export const LOWEST_LOOK = -0.006

interface Aim {
  turn: Float32Array
  span: [number, number]
}

function aimOf({ yaw, pitch, halfAngle, width, height }: View): Aim {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  const tall = Math.tan(halfAngle)
  return { turn: new Float32Array([cy, 0, -sy, sy * sp, cp, cy * sp, -sy * cp, sp, -cy * cp]), span: [(tall * width) / height, tall] }
}

export interface Moving {
  view: View
  /** Kilometres the wind carried the clouds since the last frame. */
  moved: [number, number]
  /** How bright white cloud is about now. */
  glow: number
  /** How fast clouds are turning into others, from 0 to 1. What was drawn before is then worth less. */
  changing?: number
  /** Sets what the painter needs to know about clouds and light. */
  bind(program: Program): void
}

export function createFront(gl: Gl, clear: string, splitter: Splitter, first = '') {
  let painter: Program | null = null
  /** The next painter, while it is being made. */
  let coming: { start: ReturnType<typeof startProgram>; detail: Detail } | null = null
  let every: number = 2
  let share = 1
  let size = [0, 0]
  let few = [0, 0]
  let made: { textures: WebGLTexture[]; frames: WebGLFramebuffer[]; handed: ReturnType<Splitter['target']> } | null = null
  /** Which of the two pictures is on show. */
  let shown = 0
  let count = 0
  /** Which pixels of each block are still to be drawn in this round. */
  let order: number[] = []
  let turning = 0
  let fresh = true
  /** The picture of another size that was on show until now. */
  let old: WebGLTexture | null = null
  let aim: Aim | null = null
  let glow = 1

  const blend = createProgram(gl, FULLSCREEN, /* glsl */ `
${AIM}
uniform mat3 uAimWas;
uniform vec2 uAimSpanWas;
uniform sampler2D uFresh;
uniform sampler2D uFreshFar;
uniform sampler2D uWas;
uniform vec4 uMoved;   // kilometres carried, how much brighter now, share of the new sky while one turns into another
uniform vec2 uSize;
uniform float uChanging;
uniform ivec4 uTurnOf; // which pixel of each block is fresh, pixels along a block, whether there is a frame before
uniform sampler2D uWasFar;
layout(location = 0) out vec4 colour;
layout(location = 1) out vec2 apart; // how much is hidden, over how far away that is squared, and over how far away

/** Looks up the frame before without the blur that builds up from doing so again and again. */
vec4 before(vec2 at) {
  vec2 size = vec2(textureSize(uWas, 0));
  vec2 p = at * size, middle = floor(p - 0.5) + 0.5, f = p - middle;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, near = (middle - 1.0) / size, far = (middle + 2.0) / size, mid = (middle + w2 / w12) / size;
  vec4 sum = textureLod(uWas, vec2(mid.x, near.y), 0.0) * w12.x * w0.y + textureLod(uWas, vec2(near.x, mid.y), 0.0) * w0.x * w12.y
    + textureLod(uWas, mid, 0.0) * w12.x * w12.y + textureLod(uWas, vec2(far.x, mid.y), 0.0) * w3.x * w12.y + textureLod(uWas, vec2(mid.x, far.y), 0.0) * w12.x * w3.y;
  return max(sum / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.0);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), few = textureSize(uFresh, 0);
  vec2 at = vec2(p - uTurnOf.xy) / float(uTurnOf.z);
  ivec2 cell = ivec2(floor(at + 0.5));
  vec4 smoothed = textureLod(uFresh, (at + 0.5) / vec2(few), 0.0);
  vec2 smoothedFar = textureLod(uFreshFar, (at + 0.5) / vec2(few), 0.0).rg;
  apart = smoothedFar;
  if (uTurnOf.w == 0) { colour = smoothed; return; }

  vec4 least = vec4(1e9), most = vec4(0.0), own = vec4(0.0);
  vec2 far = vec2(0.0), here = vec2(0.0), ownFar = vec2(0.0), leastFar = vec2(1e9), mostFar = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(cell + ivec2(x, y), ivec2(0), few - 1);
    vec4 c = texelFetch(uFresh, q, 0);
    if (x == 0 && y == 0) own = c;
    least = min(least, c);
    most = max(most, c);
    vec2 f = texelFetch(uFreshFar, q, 0).rg;
    if (x == 0 && y == 0) ownFar = f;
    leastFar = min(leastFar, f);
    mostFar = max(mostFar, f);
    vec2 away = vec2(x, y) + vec2(cell) - at;
    here += exp(-2.0 * dot(away, away)) * f;
    if (f.g > 0.0 && f.r * far.g >= far.r * f.g) far = f;
  }
  // Where one cloud stands in front of another, the nearest around decides, so that its edge moves with it.
  // Elsewhere it is the distance right here: a side seen at a slant is not equally far all over.
  if (far.r * here.g < 1.25 * here.r * far.g) far = here;
  vec3 d = normalize(uAim * vec3(((vec2(p) + 0.5) / uSize * 2.0 - 1.0) * uAimSpan, 1.0));
  bool turns = uMoved.w < 1.0;
  if (far.r > 0.0 && !turns) d = d * far.g / far.r - vec3(uMoved.x, 0.0, uMoved.y);
  vec2 from = onScreen(d, uAimWas, uAimSpanWas);
  if (from != clamp(from, vec2(0.0), vec2(1.0))) { colour = smoothed; return; }
  vec4 was = before(from) * vec4(vec3(uMoved.z), 1.0);
  if (turns) { colour = mix(was, smoothed, uMoved.w); return; }
  // One look is grainy, so what came before may differ from the looks around it by a little more than they do.
  vec4 room = 0.15 * (most - least);
  vec4 kept = clamp(was, max(least - room, 0.0), most + room);
  vec4 off = abs(was - kept) / (most + 0.05);
  kept = mix(kept, smoothed, smoothstep(0.1, 0.5, max(max(off.r, off.g), max(off.b, off.a))));
  kept = mix(kept, smoothed, 0.25 * uChanging);
  bool now = p == cell * uTurnOf.z + uTurnOf.xy;
  colour = now ? mix(kept, own, 0.1) : kept;
  vec2 farWas = clamp(textureLod(uWasFar, from, 0.0).rg, leastFar, mostFar);
  apart = now ? mix(farWas, ownFar, 0.25) : farWas;
}`)

  function clearAway() {
    // The last picture is still needed, to go on from.
    if (made && !fresh) old = made.textures[shown]
    made?.textures.forEach((t) => t !== old && gl.deleteTexture(t))
    made?.frames.forEach((f) => gl.deleteFramebuffer(f))
    gl.deleteTexture(made?.handed.texture ?? null)
    gl.deleteFramebuffer(made?.handed.frame ?? null)
    made = null
  }
  function prepare(w: number, h: number) {
    clearAway()
    size = [w, h]
    few = [Math.ceil(w / every), Math.ceil(h / every)]
    const sheets: [number[], number][] = [[size, gl.RGBA16F], [size, gl.RGBA16F], [few, gl.RGBA16F], [few, gl.RG16F], [size, gl.RG16F], [size, gl.RG16F]]
    const textures = sheets.map(([[wide, high], format]) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, wide, high)
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
      return t
    })
    const frames = [[0, 4], [1, 5], [2, 3]].map((sheet) => {
      const f = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      sheet.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, textures[t], 0))
      gl.drawBuffers(sheet.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
      return f
    })
    made = { textures, frames, handed: splitter.target(few[0], few[1]) }
  }

  return {
    /** Null until the first frame has been drawn. */
    get picture() {
      return made && !fresh ? (old ?? made.textures[shown]) : null
    },
    get size() {
      return size
    },
    /** How far away the clouds in the picture are, for every pixel of it. */
    get far() {
      return made!.textures[4 + shown]
    },
    /** Starts on another way of painting. It is used from the first `step` after `ready`. */
    rebuild(way: Way, detail: Detail) {
      const start = startProgram(gl, FULLSCREEN, /* glsl */ `
uniform float uMurk;   // light in the air under the clouds
uniform vec4 uBlock;   // which pixel of each block, where in that pixel, pixels along a block, frames so far
uniform vec2 uWhole;
${HAND}
${AIM}
${clear}
${way === 'flat' ? '#define FLAT' : ''}
${first}
${CLOUDS}
${paint(way, detail.steps, detail.sunSteps)}
void main() {
  vec2 at = floor(gl_FragCoord.xy) * uBlock.z + uBlock.xy;
  vec3 d = normalize(uAim * vec3((at / uWhole * 2.0 - 1.0) * uAimSpan, 1.0));
  if (d.y < -0.02) { hand(vec4(0.0), vec2(0.0)); return; }
  d.y = max(d.y, ${LOWEST_LOOK});
  // Every pixel starts by plain chance and then moves on evenly. A tidy pattern would show as stripes.
  uvec3 q = uvec3(gl_FragCoord.xy, 7u);
  uint n = q.x * 1597334677u ^ q.y * 3812015801u ^ q.z * 2798796415u;
  n = (n ^ (n >> 15u)) * 2246822519u;
  n = (n ^ (n >> 13u)) * 3266489917u;
  vec4 colour = min(paint(normalize(d), fract(float((n ^ (n >> 16u)) >> 8u) / 16777216.0 + uBlock.w * 0.61803399)), vec4(60000.0));
  // Roots, so that blending bright and dark looks even. Of the cloud's own colour, weighted by how much it
  // hides: the root of the two together would darken every edge.
  colour.rgb = sqrt(colour.rgb * colour.a);
  hand(colour, nearness);
}`)
      coming?.start.drop()
      coming = { start, detail }
    },
    get settled() {
      return !coming
    },
    get ready() {
      return !coming || coming.start.ready()
    },
    /** Changes over to it. */
    take() {
      if (!coming) return
      const { start, detail } = coming
      painter?.dispose()
      painter = start.finish()
      if (every !== detail.every || share !== detail.share) size = [0, 0]
      every = detail.every
      order = []
      share = detail.share
      coming = null
    },
    /** From now on the sky is another one: let the old turn into it. */
    turn() {
      if (!fresh) turning = TURNING
    },
    step({ view, moved, glow: bright, changing = 0, bind }: Moving) {
      const part = Math.min(share, TALLEST / view.height)
      const [w, h] = [view.width, view.height].map((v) => Math.max(8, Math.round(v * part)))
      if (!made || size[0] !== w || size[1] !== h) prepare(w, h)
      const next = aimOf(view)
      const last = aim ?? next
      aim = next
      count++
      // In another order every round: with a fixed one, a drifting cloud can keep pace with it, and then
      // some of its pixels would never be drawn anew.
      if (!order.length) for (let i = 0; i < every ** 2; i++) order.splice(Math.floor(Math.random() * (i + 1)), 0, i)
      const k = order.pop()!
      const [x, y] = [k % every, Math.floor(k / every)]
      const { textures, frames, handed } = made!
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, handed.frame)
      gl.viewport(0, 0, few[0], few[1])
      painter!.use()
      bind(painter!)
      gl.uniformMatrix3fv(painter!.at('uAim'), false, next.turn)
      gl.uniform2fv(painter!.at('uAimSpan'), next.span)
      // Another spot inside the pixel every time round, which smooths edges.
      const times = Math.floor(count / every ** 2)
      gl.uniform4f(painter!.at('uBlock'), x + ((times * 0.7548777) % 1), y + ((times * 0.5698403) % 1), every, count % 1024)
      gl.uniform2f(painter!.at('uWhole'), w, h)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, frames[2])
      splitter.split(handed.texture)

      const to = 1 - shown
      gl.bindFramebuffer(gl.FRAMEBUFFER, frames[to])
      gl.viewport(0, 0, w, h)
      blend.use()
      ;[['uFresh', textures[2]], ['uFreshFar', textures[3]], ['uWas', old ?? textures[shown]], ['uWasFar', textures[4 + shown]]].forEach(([name, t], i) => {
        bindTexture(gl, 10 + i, t as WebGLTexture)
        gl.uniform1i(blend.at(name as string), 10 + i)
      })
      gl.uniformMatrix3fv(blend.at('uAim'), false, next.turn)
      gl.uniform2fv(blend.at('uAimSpan'), next.span)
      gl.uniformMatrix3fv(blend.at('uAimWas'), false, last.turn)
      gl.uniform2fv(blend.at('uAimSpanWas'), last.span)
      gl.uniform4f(blend.at('uMoved'), moved[0], moved[1], Math.sqrt(Math.min(3, bright / glow)), turning > 0 ? 1 / turning : 1)
      gl.uniform2f(blend.at('uSize'), w, h)
      gl.uniform1f(blend.at('uChanging'), changing)
      gl.uniform4i(blend.at('uTurnOf'), x, y, every, fresh ? 0 : 1)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.deleteTexture(old)
      old = null
      glow = bright
      if (turning > 0) turning--
      shown = to
      fresh = false
    },
    /** For programs that show the picture. */
    aim(p: Program) {
      if (!aim) return
      gl.uniformMatrix3fv(p.at('uAim'), false, aim.turn)
      gl.uniform2fv(p.at('uAimSpan'), aim.span)
    },
  }
}
