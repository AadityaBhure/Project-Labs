/*
 * The spectral sea in WebGL2. Every frame, each of about 130,000 waves is moved to its exact place
 * in time, and a Fourier transform adds them all up at once.
 */

import { createFft } from './fft.ts'
import type { Context } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram, createTexture } from './gl.ts'
import type { Band, SeaState } from './spectrum.ts'
import { bands, createSpectrum, initialAmplitudes, moments } from './spectrum.ts'
import type { Surface } from './surface.ts'
import { createCpuSea } from './cpu-sea.ts'

const move = (count: number) => /* glsl */ `
uniform sampler2D uStart;
uniform int uN;
uniform float uTime;
uniform float uSizes[${count}];
layout(location = 0) out vec4 one;
layout(location = 1) out vec4 two;

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  int grid = here.x / uN;
  ivec2 n = ivec2(here.x - grid * uN, here.y);
  vec4 start = texelFetch(uStart, here, 0);
  vec2 k = vec2(n - uN * ivec2(greaterThanEqual(n, ivec2(uN / 2)))) * 6.28318530718 / uSizes[grid];
  float len = max(length(k), 1e-6);
  float turn = sqrt(9.81 * len + 7.4e-5 * len * len * len) * uTime;
  float c = cos(turn);
  float s = sin(turn);
  // h = h0(k) e^(-iwt) + conj(h0(-k)) e^(iwt)
  vec2 h = vec2(start.x * c + start.y * s + start.z * c - start.w * s,
                start.y * c - start.x * s + start.w * c + start.z * s);
  vec2 ih = vec2(-h.y, h.x);
  vec2 u = k / len;
  // Each pair of real fields shares one complex transform: first + i second.
  vec2 sideX = ih * u.x;
  vec2 sideZ = ih * u.y;
  one = vec4(sideX.x - sideZ.y, sideX.y + sideZ.x, h);
  vec2 slopeX = ih * k.x;
  vec2 slopeZ = ih * k.y;
  vec2 squeezeX = -h * k.x * u.x;
  vec2 squeezeZ = -h * k.y * u.y;
  two = vec4(slopeX.x - slopeZ.y, slopeX.y + slopeZ.x, squeezeX.x - squeezeZ.y, squeezeX.y + squeezeZ.x);
}`

const GATHER = /* glsl */ `
uniform sampler2D uOne;
uniform sampler2D uTwo;
uniform sampler2DArray uFoamBefore;
uniform int uN;
uniform int uGrid;
uniform float uFade;
layout(location = 0) out vec4 place;   // sideways x, height, sideways z, slope squared
layout(location = 1) out vec4 change;  // slope x, slope z, squeeze x, squeeze z
layout(location = 2) out vec4 foam;    // recent squeeze and its square

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uOne, here + ivec2(uGrid * uN, 0), 0);
  vec4 b = texelFetch(uTwo, here + ivec2(uGrid * uN, 0), 0);
  place = vec4(a.x, a.z, a.y, dot(b.xy, b.xy));
  change = b;
  // Water squeezed together at a crest breaks; the foam it leaves fades over a few seconds.
  float now = max(-(b.z + b.w), texelFetch(uFoamBefore, ivec3(here, uGrid), 0).x * uFade);
  foam = vec4(now, now * now, 0.0, 1.0);
}`

/** How the water shader reads this sea. */
const glsl = (count: number) => /* glsl */ `
uniform sampler2DArray uPlace;
uniform sampler2DArray uChange;
uniform sampler2DArray uFoam;
uniform float uSizes[${count}];
uniform float uGridN;
uniform float uSharp;

vec3 surfacePlace(vec2 p, float spacing) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${count}; i++) {
    float lod = log2(max(1.0, spacing * uGridN / uSizes[i]));
    vec3 d = textureLod(uPlace, vec3(p / uSizes[i] + 0.5 / uGridN, float(i)), lod).xyz;
    sum += vec3(d.x * uSharp, d.y, d.z * uSharp);
  }
  return sum;
}

void surfaceShape(vec2 p, out vec2 slope, out float lost, out vec2 squeeze) {
  vec4 total = vec4(0.0);
  lost = 0.0;
  squeeze = vec2(0.0);
  for (int i = 0; i < ${count}; i++) {
    vec3 at = vec3(p / uSizes[i] + 0.5 / uGridN, float(i));
    vec4 c = texture(uChange, at);
    total += c;
    // Waves smaller than a pixel blur away; what is lost comes back as roughness.
    lost += max(0.0, texture(uPlace, at).w - dot(c.xy, c.xy));
    vec2 f = texture(uFoam, at).xy;
    squeeze += vec2(f.x, max(0.0, f.y - f.x * f.x));
  }
  slope = total.xy / max(vec2(0.25), 1.0 + uSharp * total.zw);
}

/** Average and variance of the squeeze over the whole sea. */
vec2 surfaceSqueeze() {
  vec2 all = vec2(0.0);
  for (int i = 0; i < ${count}; i++) {
    vec2 f = textureLod(uFoam, vec3(0.5, 0.5, float(i)), 20.0).xy;
    all += vec2(f.x, max(0.0, f.y - f.x * f.x));
  }
  return all;
}`

export interface OceanOptions {
  resolution: number
  largestRadix?: number
  sizes?: number[]
}

export interface Ocean extends Surface {
  /** Heights of one band, for checking against the processor. */
  read(band: number): Float32Array
  bands: Band[]
}

export function createOcean(context: Context, state: SeaState, options: OceanOptions): Ocean {
  const { gl, precise, anisotropy } = context
  const N = options.resolution
  const bandList = bands(N, options.sizes)
  const count = bandList.length
  const working = precise ? gl.RGBA32F : gl.RGBA16F
  const levels = Math.log2(N) + 1

  const fft = createFft(context, N, count, 2, working, options.largestRadix)
  const mover = createProgram(gl, FULLSCREEN, move(count))
  const gatherer = createProgram(gl, FULLSCREEN, GATHER)

  let start: WebGLTexture | null = null
  let sea = { slope: 0, height: 0 }
  let cpu: ReturnType<typeof createCpuSea>
  function setState(next: SeaState) {
    const spectrum = createSpectrum(next)
    const amplitudes = bandList.map((band, i) => initialAmplitudes(spectrum, band, i, N))
    const atlas = new Float32Array(N * count * N * 4)
    amplitudes.forEach((a, g) => {
      for (let row = 0; row < N; row++) atlas.set(a.subarray(row * N * 4, (row + 1) * N * 4), (row * N * count + g * N) * 4)
    })
    if (start) gl.deleteTexture(start)
    start = createTexture(gl, N * count, N, gl.RGBA32F, atlas)
    sea = moments(spectrum, 0.002, bandList[count - 1].to)
    cpu = createCpuSea(amplitudes, bandList, N)
  }
  setState(state)

  const layers = (format: number) => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, N, N, count)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    if (anisotropy) gl.texParameterf(gl.TEXTURE_2D_ARRAY, anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy.most)
    return texture
  }
  const place = layers(gl.RGBA16F)
  const change = layers(gl.RGBA16F)
  const foam = [layers(gl.RG16F), layers(gl.RG16F)]
  const frames = foam.map((f) =>
    bandList.map((_, layer) => {
      const frame = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      ;[place, change, f].forEach((t, i) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, t, 0, layer))
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2])
      return frame
    }),
  )
  let newest = 0
  const sizes = bandList.map((b) => b.size)

  return {
    glsl: glsl(count),
    bands: bandList,
    get resolvedSlope() {
      return sea.slope
    },
    get waveHeight() {
      return sea.height
    },
    setState,
    height: (x, z, t) => cpu.height(x, z, t),
    /** Bytes: working grids, results with their smaller copies, starting amplitudes. */
    memory: N * N * count * ((precise ? 16 : 8) * 4 + (8 + 8 + 4 + 4) * (4 / 3) + 16),
    detail: `${N} x ${N} x ${count}, ${fft.passes + 2} passes`,
    step(t, dt) {
      cpu.prepare(t)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fft.targets[0].frame)
      gl.viewport(0, 0, N * count, N)
      mover.use()
      bindTexture(gl, 0, start!)
      gl.uniform1i(mover.at('uStart'), 0)
      gl.uniform1i(mover.at('uN'), N)
      gl.uniform1f(mover.at('uTime'), t)
      gl.uniform1fv(mover.at('uSizes'), sizes)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const result = fft.run('inverse')

      const before = foam[newest]
      newest = 1 - newest
      gatherer.use()
      gl.viewport(0, 0, N, N)
      result.textures.forEach((tex, i) => bindTexture(gl, i, tex))
      bindTexture(gl, 2, before, gl.TEXTURE_2D_ARRAY)
      gl.uniform1i(gatherer.at('uOne'), 0)
      gl.uniform1i(gatherer.at('uTwo'), 1)
      gl.uniform1i(gatherer.at('uFoamBefore'), 2)
      gl.uniform1i(gatherer.at('uN'), N)
      gl.uniform1f(gatherer.at('uFade'), Math.exp(-dt / 5))
      for (let i = 0; i < count; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, frames[newest][i])
        gl.uniform1i(gatherer.at('uGrid'), i)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      for (const t of [place, change, foam[newest]]) {
        bindTexture(gl, 0, t, gl.TEXTURE_2D_ARRAY)
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
      }
    },
    bind(program, unit, sharp) {
      ;[place, change, foam[newest]].forEach((t, i) => bindTexture(gl, unit + i, t, gl.TEXTURE_2D_ARRAY))
      gl.uniform1i(program.at('uPlace'), unit)
      gl.uniform1i(program.at('uChange'), unit + 1)
      gl.uniform1i(program.at('uFoam'), unit + 2)
      gl.uniform1fv(program.at('uSizes'), sizes)
      gl.uniform1f(program.at('uGridN'), N)
      gl.uniform1f(program.at('uSharp'), sharp)
    },
    read(band) {
      const out = new Float32Array(N * N * 4)
      gl.bindFramebuffer(gl.FRAMEBUFFER, frames[newest][band])
      gl.readBuffer(gl.COLOR_ATTACHMENT0)
      gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, out)
      return out
    },
    dispose() {
      fft.dispose()
      mover.dispose()
      gatherer.dispose()
      gl.deleteTexture(start)
      ;[place, change, ...foam].forEach((t) => gl.deleteTexture(t))
      frames.flat().forEach((f) => gl.deleteFramebuffer(f))
    },
  }
}
