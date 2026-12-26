/*
 * Whitecaps with a life of their own, on a square of sea around the viewer. Water breaks where the
 * waves squeeze it too hard. It is bright for a moment, then leaves a patch that rides the waves,
 * drifts downwind and thins out.
 *
 * How hard is too hard is not guessed: the simulation keeps adjusting that limit until foam covers
 * the share of the sea measured on real oceans at this wind.
 */

import type { Context, Target } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram, createTarget } from './gl.ts'
import type { Program } from './gl.ts'
import type { Surface } from './surface.ts'

export interface FoamField {
  texture: WebGLTexture
  /** One pixel holding the breaking limits in use. */
  limits: WebGLTexture
  x: number
  z: number
  size: number
}

export interface FoamSettings {
  /** Share of the sea that should be covered. */
  cover: number
  /** Seconds for a patch to fade. */
  life: number
  /** Drift of the surface water, m/s. */
  drift: [number, number]
  sharp: number
}

/**
 * Most crests pass without breaking. Those that break are mainly the tallest of a group, so lower
 * water has to be squeezed much harder before it does.
 */
export const TALL = /* glsl */ `
float spared(float height, float waves) { return 0.12 * (1.0 - smoothstep(0.1, 0.45, height / max(waves, 0.05))); }`

const STEP = (surface: Surface) => /* glsl */ `
${surface.glsl}
uniform sampler2D uBefore;
uniform sampler2D uLimits;
uniform ivec2 uShift;
uniform vec4 uAt;    // corner x, corner z, cell, cells
uniform vec3 uTime;  // step, life, 1 at the very start
uniform float uWaves; // height of the sea
${TALL}
out vec4 foam;       // breaking now, foam left behind, far-off rule, cover as drawn
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec2 p = uAt.xy + (vec2(cell) + 0.5) * uAt.z;
  // Looked at over a metre, because ripples do not whiten.
  vec3 bend = surfaceBend(p, 1.0);
  // The most squeezed direction: 1 is flat water, 0 is water folding over itself.
  float least = 1.0 + 0.5 * (bend.x + bend.y) - sqrt(0.25 * (bend.x - bend.y) * (bend.x - bend.y) + bend.z * bend.z);
  vec4 limits = texelFetch(uLimits, ivec2(0), 0);
  float breaking = 1.0 - smoothstep(limits.x - 0.1, limits.x, least + spared(surfacePlace(p, 1.0).y, uWaves));
  ivec2 at = cell + uShift;
  vec2 old = vec2(0.0);
  if (uTime.z < 0.5 && all(greaterThanEqual(at, ivec2(1))) && all(lessThan(at, ivec2(int(uAt.w) - 1)))) {
    old = texelFetch(uBefore, at, 0).xy;
    float near = 0.25 * (texelFetch(uBefore, at + ivec2(1, 0), 0).y + texelFetch(uBefore, at - ivec2(1, 0), 0).y
                       + texelFetch(uBefore, at + ivec2(0, 1), 0).y + texelFetch(uBefore, at - ivec2(0, 1), 0).y);
    old.y = mix(old.y, near, min(0.4, uTime.x * 0.5));
  }
  float now = max(breaking, old.x * exp(-uTime.x / 0.6));
  float left = max(now, old.y * exp(-uTime.x / uTime.y));
  float held = surfaceHeld(p, uAt.z);
  foam = vec4(now, left, smoothstep(limits.y - 0.05, limits.y + 0.05, held),
              // Share of the water where the torn pattern in water.ts can be seen at this strength.
              smoothstep(0.22, 0.85, left));
}`

const BALANCE = /* glsl */ `
uniform sampler2D uField;
uniform sampler2D uLimits;
uniform vec3 uAim;  // cover wanted, step, 1 at the very start
uniform vec3 uGuess;  // first limits; 1 to settle quickly again
out vec4 limits;
void main() {
  vec4 was = texelFetch(uLimits, ivec2(0), 0);
  if (uAim.z > 0.5) { limits = vec4(uGuess.xy, 0.0, 1.0); return; }
  vec4 mean = textureLod(uField, vec2(0.5), 20.0);
  vec2 off = clamp(log(uAim.x / max(mean.wz, 1e-6)), -2.0, 2.0);
  // Settles quickly at first, then slowly, so single waves do not sway it.
  float rate = min(uAim.y, 0.1) * mix(0.012, 0.12, exp(-was.z / 6.0));
  if (uGuess.z > 0.5) was.z = 0.0;
  limits = vec4(clamp(was.x + off.x * rate, 0.02, 1.2), clamp(was.y - off.y * rate * 2.0, -0.5, 4.0), was.z + uAim.y, 1.0);
}`

export function createFoam(context: Context, N: number, cell: number) {
  const { gl } = context
  const size = N * cell
  const fields = [0, 1].map(() => {
    const target = createTarget(gl, 1, 1, gl.RGBA16F)
    gl.deleteTexture(target.textures[0])
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(N) + 1, gl.RGBA16F, N, N)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    if (context.anisotropy) gl.texParameterf(gl.TEXTURE_2D, context.anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT, context.anisotropy.most)
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    target.textures[0] = texture
    return target
  })
  const limits: Target[] = [0, 1].map(() => createTarget(gl, 1, 1, context.precise ? gl.RGBA32F : gl.RGBA16F))
  const balance = createProgram(gl, FULLSCREEN, BALANCE)
  let step: Program | null = null
  let built = ''
  let latest = 0
  let origin: [number, number] | null = null
  let settling = 0
  // The whole square drifts with the water, so foam never has to be moved between cells.
  const drifted = [0, 0]
  function prepare(surface: Surface) {
    if (built === surface.glsl) return
    step?.dispose()
    step = createProgram(gl, FULLSCREEN, STEP(surface))
    built = surface.glsl
  }

  return {
    prepare,
    memory: N * N * 8 * 2 * (4 / 3),
    /** After a change of sea, the limits may move quickly again. */
    unsettle() {
      settling = 1
    },
    step(surface: Surface, dt: number, eye: [number, number], s: FoamSettings): FoamField {
      prepare(surface)
      drifted[0] += s.drift[0] * dt
      drifted[1] += s.drift[1] * dt
      const corner: [number, number] = [Math.round((eye[0] - drifted[0] - size / 2) / cell), Math.round((eye[1] - drifted[1] - size / 2) / cell)]
      const fresh = origin === null
      const shift = origin ? [corner[0] - origin[0], corner[1] - origin[1]] : [0, 0]
      origin = corner
      const x = corner[0] * cell + drifted[0]
      const z = corner[1] * cell + drifted[1]
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)

      const draw = (target: Target, across: number) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
        gl.viewport(0, 0, across, across)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      balance.use()
      gl.uniform1i(balance.at('uField'), 0)
      gl.uniform1i(balance.at('uLimits'), 1)
      gl.uniform3f(balance.at('uAim'), Math.max(1e-6, s.cover), dt, fresh ? 1 : 0)
      const spread = Math.sqrt(surface.resolvedSlope)
      gl.uniform3f(balance.at('uGuess'), Math.max(0.1, 1 - 2.6 * spread * s.sharp), 3 * spread, settling)
      settling = 0
      bindTexture(gl, 0, fields[latest].textures[0])
      bindTexture(gl, 1, limits[latest].textures[0])
      draw(limits[1 - latest], 1)

      step!.use()
      surface.bind(step!, 0, s.sharp)
      gl.uniform1i(step!.at('uBefore'), 3)
      gl.uniform1i(step!.at('uLimits'), 4)
      gl.uniform2i(step!.at('uShift'), shift[0], shift[1])
      gl.uniform4f(step!.at('uAt'), x, z, cell, N)
      gl.uniform1f(step!.at('uWaves'), surface.waveHeight)
      gl.uniform3f(step!.at('uTime'), dt, s.life, fresh ? 1 : 0)
      bindTexture(gl, 3, fields[latest].textures[0])
      bindTexture(gl, 4, limits[1 - latest].textures[0])
      latest = 1 - latest
      draw(fields[latest], N)
      bindTexture(gl, 0, fields[latest].textures[0])
      gl.generateMipmap(gl.TEXTURE_2D)
      return { texture: fields[latest].textures[0], limits: limits[latest].textures[0], x, z, size }
    },
    read() {
      const out = new Float32Array(N * N * 4)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fields[latest].frame)
      gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, out)
      return out
    },
    dispose() {
      ;[...fields, ...limits].forEach((t) => t.dispose())
      balance.dispose()
      step?.dispose()
    },
  }
}
