/*
 * Rain close by, drop by drop. Every drop falls through a box of air around the viewer and comes in again
 * at the top, so where it is now follows from the time alone and nothing is simulated.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'

/** A downpour: with this much rain, in mm an hour, every drop there is gets drawn. */
const MOST = 30

/** Something to stand under. */
export interface Shelter {
  /** Defines `bool sheltered(vec3 at)`, for a place in the world. */
  glsl: string
  bind(program: Program): void
  /** Puts back what `bind` changed. */
  free(): void
}

export function createDrops(context: Context, count: number, shelter?: Shelter) {
  const { gl } = context
  let program: Program | null = null
  const empty = gl.createVertexArray()
  /** How far the wind has carried the air, in metres. */
  const carried = [0, 0]
  function start(): Program {
    const light = lightOf(context)
    return (program ??= createProgram(gl, /* glsl */ `
uniform mat4 uView;
uniform vec3 uEye;
uniform vec4 uLens;    // height over width, zoom, half the height in pixels, how hard it rains
uniform vec4 uAir;     // how far the wind has carried the air, and the wind
uniform float uTime;
out vec2 vAt;
out vec4 vKind;        // strength, way from the viewer
${shelter?.glsl ?? ''}
float chance(uint n) {
  n = (n ^ (n >> 15u)) * 2246822519u;
  n = (n ^ (n >> 13u)) * 3266489917u;
  return float((n ^ (n >> 16u)) >> 8u) / 16777216.0;
}
void main() {
  uint n = uint(gl_InstanceID) * 2654435761u;
  // Half of them close by, the others in a much larger box.
  vec3 box = (gl_InstanceID & 1) == 0 ? vec3(13.0, 9.0, 13.0) : vec3(44.0, 22.0, 44.0);
  float size = mix(0.5, 1.1 + 1.9 * uLens.w, pow(chance(n + 3u), 2.0));   // millimetres
  // Speeds measured by Gunn and Kinzer, in the short form of Atlas and others.
  float falls = max(9.65 - 10.3 * exp(-0.6 * size), 0.8);
  vec3 moved = vec3(uAir.x, -falls * uTime, uAir.y);
  vec3 seed = vec3(chance(n), chance(n + 1u), chance(n + 2u));
  vec3 inside = fract(seed + (moved - uEye) / box) - 0.5;
  vec3 p = uEye + inside * box;
  vec3 speed = vec3(uAir.z, -falls, uAir.w);
  vec4 a = uView * vec4(p, 1.0), b = uView * vec4(p - speed * 0.036, 1.0);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vAt = corner;
  vKind = vec4(0.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (a.w < 0.7 || b.w < 0.7) return;${shelter ? '\n  if (sheltered(p)) return;' : ''}
  vec2 way = (a.xy / a.w - b.xy / b.w) * vec2(1.0 / uLens.x, 1.0);
  way = length(way) > 1e-5 ? normalize(way) : vec2(0.0, 1.0);
  vec4 at = mix(b, a, corner.y * 0.5 + 0.5);
  float wide = size * 0.0016;
  // Never thinner than a pixel; fade instead.
  float drawn = max(wide, 0.75 * at.w / (uLens.y * uLens.z));
  at.xy += vec2(-way.y, way.x) * corner.x * drawn * uLens.y * vec2(uLens.x, 1.0);
  gl_Position = at;
  vec3 rim = 1.0 - smoothstep(0.36, 0.5, abs(inside));
  vKind = vec4(rim.x * rim.y * rim.z * smoothstep(0.7, 2.2, a.w) * min(1.0, 1.6 * wide / drawn), p - uEye);
}`, /* glsl */ `
in vec2 vAt;
in vec4 vKind;
out vec4 colour;
${light.glsl}
void main() {
  // A drop is a tiny lens: it shows the sky from all round, and the sun when that is behind it.
  float ahead = max(dot(normalize(vKind.yzw), SUN), 0.0);
  vec3 c = SKYLIGHT * vec3(0.40, 0.46, 0.52) + SUNLIGHT * sunny() * (0.12 + 0.9 * pow(ahead, 8.0));
  float cover = vKind.x * (1.0 - vAt.x * vAt.x) * smoothstep(1.0, 0.4, abs(vAt.y));
  colour = vec4(finish(veil(c, vKind.yzw)), 0.52 * cover);
}`))
  }

  return {
    /** Starts making the shaders now, so that the page does not wait for them later. The light must be known. */
    prepare: () => void start(),
    draw(view: View, t: number, dt: number, rain: number, wind: [number, number]) {
      carried[0] += wind[0] * dt
      carried[1] += wind[1] * dt
      if (rain < 0.03) return
      const light = lightOf(context)
      const program = start()
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      program.use()
      light.bind(program)
      shelter?.bind(program)
      const hard = Math.min(1, rain / MOST)
      gl.uniformMatrix4fv(program.at('uView'), false, view.viewProjection)
      gl.uniform3fv(program.at('uEye'), view.eye)
      gl.uniform4f(program.at('uLens'), view.height / view.width, 1 / Math.tan(view.halfAngle), view.height / 2, hard)
      gl.uniform4f(program.at('uAir'), carried[0], carried[1], wind[0], wind[1])
      gl.uniform1f(program.at('uTime'), t % 2000)
      gl.bindVertexArray(empty)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(count * hard ** 0.6))
      shelter?.free()
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
