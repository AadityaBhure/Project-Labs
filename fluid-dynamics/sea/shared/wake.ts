/*
 * Waves made by things in the water, on a square that travels with them.
 *
 * 'real'   Each wave length moves at its own true speed, as in deep water. Solved exactly in the
 *          Fourier domain, so it is stable at any time step (after Tessendorf's eWave, 2014).
 * 'simple' The ordinary wave equation: every wave moves at one speed. Far cheaper, but it cannot
 *          make a true ship's wake.
 *
 * A hull presses the water down by its draught; the wake follows from that alone.
 */

import { createFft } from './fft.ts'
import type { Context, Target } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram, createTarget } from './gl.ts'
import type { Patch } from './water.ts'

export interface Hull {
  x: number
  z: number
  /** Unit vector the bow points along. */
  dx: number
  dz: number
  length: number
  beam: number
  draught: number
  speed: number
  /** How hard the bow is hitting the water, 0 to 1. */
  slam: number
}

export type WakeKind = 'real' | 'simple'

const SOURCES = /* glsl */ `
uniform sampler2D uState;
uniform ivec2 uShift;
uniform vec4 uSquare;   // corner x, corner z, cell size, cells
uniform vec4 uHull;     // x, z, bow direction
uniform vec4 uShape;    // half length, half beam, draught, time step
uniform vec4 uTap;      // x, z, radius, height

vec4 before(ivec2 cell) {
  ivec2 at = cell + uShift;
  return any(lessThan(at, ivec2(0))) || any(greaterThanEqual(at, ivec2(int(uSquare.w)))) ? vec4(0.0) : texelFetch(uState, at, 0);
}
vec2 worldAt(ivec2 cell) { return uSquare.xy + (vec2(cell) + 0.5) * uSquare.z; }
/** Depth the hull presses the water down here. */
float pressed(vec2 p) {
  vec2 d = p - uHull.xy;
  float along = dot(d, uHull.zw) / uShape.x;
  float across = dot(d, vec2(-uHull.w, uHull.z)) / uShape.y;
  // Fine at the bow, square at the stern.
  float width = along > 0.0 ? 1.0 - 0.85 * along * along : 1.0;
  float ends = 1.0 - smoothstep(0.75, 1.1, abs(along));
  return uShape.z * ends * (1.0 - smoothstep(0.55, 1.15, abs(across) / max(width, 0.15)));
}
float tapped(vec2 p) {
  float r = dot(p - uTap.xy, p - uTap.xy) / (uTap.z * uTap.z);
  return uTap.w * (1.0 - r) * exp(-r);  // adds no water overall
}
/** Waves reaching the edge fade out instead of coming back in on the other side. */
float edge(ivec2 cell) {
  vec2 d = min(vec2(cell), uSquare.w - 1.0 - vec2(cell)) / (uSquare.w * 0.1);
  float e = 1.0 - clamp(min(d.x, d.y), 0.0, 1.0);
  return 1.0 - 0.12 * e * e;
}`

const PUSH = /* glsl */ `${SOURCES}
out vec4 state;  // height, potential
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec2 p = worldAt(cell);
  vec2 s = before(cell).xy;
  s.x += tapped(p);
  s.y -= uShape.w * 9.81 * pressed(p);
  state = vec4(s * edge(cell), 0.0, 0.0);
}`

const TURN = /* glsl */ `
uniform sampler2D uWaves;
uniform float uSize;
uniform float uDt;
out vec4 result;
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  int N = textureSize(uWaves, 0).x;
  vec2 f = texelFetch(uWaves, here, 0).xy;
  vec2 g = texelFetch(uWaves, (N - here) % N, 0).xy;
  ivec2 n = here - N * ivec2(greaterThanEqual(here, ivec2(N / 2)));
  vec2 k = vec2(n) * 6.28318530718 / uSize;
  float len = length(k);
  if (len < 1e-6 || n.x == -N / 2 || n.y == -N / 2) { result = vec4(0.0); return; }
  // Height and potential travelled as one complex number; separate them again.
  vec2 h = 0.5 * vec2(f.x + g.x, f.y - g.y);
  vec2 p = 0.5 * vec2(f.y + g.y, g.x - f.x);
  float w = sqrt(9.81 * len + 7.4e-5 * len * len * len);
  float c = cos(w * uDt);
  float s = sin(w * uDt);
  float calm = exp(-(0.004 * len * len + 0.02) * uDt) / float(N * N);
  vec2 h2 = (h * c + p * (len / w) * s) * calm;
  vec2 p2 = (p * c - h * (w / len) * s) * calm;
  result = vec4(h2.x - p2.y, h2.y + p2.x, -k.x * h2.y - k.y * h2.x, k.x * h2.x - k.y * h2.y);
}`

const SIMPLE = /* glsl */ `${SOURCES}
uniform float uSpeed;
out vec4 state;  // height, rate of rise
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec2 p = worldAt(cell);
  vec4 s = before(cell);
  float around = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1))[i];
    around += before(cell + o).x + pressed(p + vec2(o) * uSquare.z);
  }
  float rise = s.y + uShape.w * uSpeed * uSpeed * (around - 4.0 * (s.x + pressed(p))) / (uSquare.z * uSquare.z);
  rise *= 1.0 - 0.15 * uShape.w;
  state = vec4(vec2(s.x + rise * uShape.w + tapped(p), rise) * edge(cell), 0.0, 0.0);
}`

const SHOW = (kind: WakeKind) => /* glsl */ `${SOURCES}
uniform sampler2D uBefore;
uniform vec2 uChurn;  // speed 0 to 1, slam 0 to 1
out vec4 shown;       // height, slope x, slope z, foam
float old(ivec2 c) {
  ivec2 at = c + uShift;
  return any(lessThan(at, ivec2(0))) || any(greaterThanEqual(at, ivec2(int(uSquare.w)))) ? 0.0 : texelFetch(uBefore, at, 0).w;
}
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, cell, 0);
  ${kind === 'real'
    ? 'vec2 slope = s.zw;'
    : `ivec2 most = ivec2(int(uSquare.w) - 1);
  vec2 slope = vec2(texelFetch(uState, min(cell + ivec2(1, 0), most), 0).x - texelFetch(uState, max(cell - ivec2(1, 0), ivec2(0)), 0).x,
                    texelFetch(uState, min(cell + ivec2(0, 1), most), 0).x - texelFetch(uState, max(cell - ivec2(0, 1), ivec2(0)), 0).x) / (2.0 * uSquare.z);`}
  float dt = uShape.w;
  // Foam spreads a little as it fades.
  float near = 0.25 * (old(cell + ivec2(1, 0)) + old(cell - ivec2(1, 0)) + old(cell + ivec2(0, 1)) + old(cell - ivec2(0, 1)));
  float foam = mix(old(cell), near, min(0.5, dt * 1.2)) * exp(-dt / 7.0);
  vec2 d = worldAt(cell) - uHull.xy;
  float along = dot(d, uHull.zw) / uShape.x;
  float across = abs(dot(d, vec2(-uHull.w, uHull.z))) / uShape.y;
  float stern = smoothstep(-1.5, -1.05, along) * (1.0 - smoothstep(-0.95, -0.7, along)) * (1.0 - smoothstep(0.35, 0.85, across));
  float bow = smoothstep(0.35, 0.7, along) * (1.0 - smoothstep(1.0, 1.25, along)) * (1.0 - smoothstep(0.7, 1.5, across));
  foam = max(foam, max(stern * uChurn.x * 0.95, bow * uChurn.y));
  // Water steeper than it can stand breaks.
  foam = max(foam, smoothstep(0.5, 0.9, length(slope)) * 0.75);
  shown = vec4(s.x, slope, foam);
}`

export interface Wake {
  /** Moves the square to follow the hull and advances the waves by dt. */
  step(dt: number, hull: Hull | null, centre: [number, number]): Patch
  tap(x: number, z: number, radius?: number, height?: number): void
  clear(): void
  read(): Float32Array
  memory: number
  passes: number
  dispose(): void
}

export function createWake(context: Context, kind: WakeKind, N: number, size: number): Wake {
  const { gl, precise } = context
  const cell = size / N
  const working = precise ? gl.RGBA32F : gl.RGBA16F
  const real = kind === 'real'
  const fft = real ? createFft(context, N, 1, 1, working) : null
  const pair: [Target, Target] = fft?.targets ?? [createTarget(gl, N, N, working), createTarget(gl, N, N, working)]
  const first = createProgram(gl, FULLSCREEN, real ? PUSH : SIMPLE)
  const turn = real ? createProgram(gl, FULLSCREEN, TURN) : null
  const show = createProgram(gl, FULLSCREEN, SHOW(kind))
  const shown = [createTarget(gl, N, N, gl.RGBA16F), createTarget(gl, N, N, gl.RGBA16F)]
  shown.forEach((t) => {
    // Rebuilt with smaller copies, so a distant wake does not shimmer.
    gl.deleteTexture(t.textures[0])
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(N) + 1, gl.RGBA16F, N, N)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    t.textures[0] = texture
  })
  let latest = 0
  let state = 1
  let origin: [number, number] | null = null
  const taps: [number, number, number, number][] = []

  function draw(target: Target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
    gl.viewport(0, 0, N, N)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  return {
    memory: N * N * ((precise ? 16 : 8) * 2 + 16 * (4 / 3)),
    passes: real ? fft!.passes * 2 + 3 : 2,
    tap: (x, z, radius = 0.9, height = 0.5) => void taps.push([x, z, radius, height]),
    clear() {
      origin = null
    },
    step(dt, hull, centre) {
      const corner: [number, number] = [Math.round((centre[0] - size / 2) / cell), Math.round((centre[1] - size / 2) / cell)]
      const shift = origin ? [corner[0] - origin[0], corner[1] - origin[1]] : [N * 2, 0]
      origin = corner
      const tap = taps.shift() ?? [0, 0, 1, 0]
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      const common = (p: typeof first) => {
        p.use()
        gl.uniform1i(p.at('uState'), 0)
        gl.uniform2i(p.at('uShift'), shift[0], shift[1])
        gl.uniform4f(p.at('uSquare'), corner[0] * cell, corner[1] * cell, cell, N)
        gl.uniform4f(p.at('uHull'), hull?.x ?? 0, hull?.z ?? 0, hull?.dx ?? 1, hull?.dz ?? 0)
        gl.uniform4f(p.at('uShape'), (hull?.length ?? 2) / 2, (hull?.beam ?? 1) / 2, hull?.draught ?? 0, dt)
        gl.uniform4f(p.at('uTap'), ...(tap as [number, number, number, number]))
      }

      common(first)
      gl.uniform1f(first.at('uSpeed'), 4)
      bindTexture(gl, 0, pair[state].textures[0])
      draw(pair[1 - state])
      state = 1 - state
      if (fft && turn) {
        fft.run('forward', state as 0 | 1)
        turn.use()
        bindTexture(gl, 0, pair[state].textures[0])
        gl.uniform1i(turn.at('uWaves'), 0)
        gl.uniform1f(turn.at('uSize'), size)
        gl.uniform1f(turn.at('uDt'), dt)
        draw(pair[1 - state])
        state = 1 - state
        fft.run('inverse', state as 0 | 1)
      }

      common(show)
      gl.uniform2f(show.at('uChurn'), hull ? Math.min(1, hull.speed / 6) : 0, hull?.slam ?? 0)
      gl.uniform1i(show.at('uBefore'), 1)
      bindTexture(gl, 0, pair[state].textures[0])
      bindTexture(gl, 1, shown[latest].textures[0])
      latest = 1 - latest
      draw(shown[latest])
      bindTexture(gl, 0, shown[latest].textures[0])
      gl.generateMipmap(gl.TEXTURE_2D)
      return { texture: shown[latest].textures[0], x: corner[0] * cell, z: corner[1] * cell, size }
    },
    read() {
      const out = new Float32Array(N * N * 4)
      gl.bindFramebuffer(gl.FRAMEBUFFER, shown[latest].frame)
      gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, out)
      return out
    },
    dispose() {
      if (fft) fft.dispose()
      else pair.forEach((t) => t.dispose())
      shown.forEach((t) => t.dispose())
      ;[first, turn, show].forEach((p) => p?.dispose())
    },
  }
}
