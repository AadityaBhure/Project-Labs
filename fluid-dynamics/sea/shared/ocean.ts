/*
 * The spectral sea in WebGL2. Every frame, each of about 130,000 waves is moved to its exact place
 * in time, and a Fourier transform adds them all up at once.
 */

import { createFft } from './fft.ts'
import type { Context } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram, createTexture } from './gl.ts'
import type { Band, SeaState } from './spectrum.ts'
import { bands, DEEP, moments } from './spectrum.ts'
import type { Surface } from './surface.ts'
import { createCpuSea } from './cpu-sea.ts'
import type { Gathering } from './waves.ts'
import { createWaves, mixAt } from './waves.ts'

const move = (count: number) => /* glsl */ `
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float uMix;
uniform vec4 uWorld;  // gravity and depth (0 for deep) before the latest change, then after
uniform int uN;
uniform float uTime;
uniform float uSizes[${count}];
layout(location = 0) out vec4 one;
layout(location = 1) out vec4 two;

float feel(float k, float depth) {
  return depth > 0.0 ? max(tanh(min(k * depth, 10.0)), 0.05) : 1.0;
}

// h = h0(k) e^(-iwt) + conj(h0(-k)) e^(iwt)
vec2 waveAt(vec4 start, float k, float gravity, float bottom) {
  float turn = sqrt((gravity * k + 7.4e-5 * k * k * k) * bottom) * uTime;
  float c = cos(turn);
  float s = sin(turn);
  return vec2(start.x * c + start.y * s + start.z * c - start.w * s,
              start.y * c - start.x * s + start.w * c + start.z * s);
}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  int grid = here.x / uN;
  ivec2 n = ivec2(here.x - grid * uN, here.y);
  vec2 k = vec2(n - uN * ivec2(greaterThanEqual(n, ivec2(uN / 2)))) * 6.28318530718 / uSizes[grid];
  float len = max(length(k), 1e-6);
  // Near the bottom, orbits flatten: waves slow down and water moves further sideways than up.
  vec2 bottom = vec2(feel(len, uWorld.y), feel(len, uWorld.w));
  vec2 h = mix(waveAt(texelFetch(uFrom, here, 0), len, uWorld.x, bottom.x), waveAt(texelFetch(uTo, here, 0), len, uWorld.z, bottom.y), uMix);
  vec2 ih = vec2(-h.y, h.x);
  vec2 u = k / len * mix(1.0 / bottom.x, 1.0 / bottom.y, uMix);
  // Each pair of real fields shares one complex transform: first + i second.
  vec2 sideX = ih * u.x;
  vec2 sideZ = ih * u.y;
  vec2 shear = -h * k.x * u.y;
  one = vec4(sideX.x - sideZ.y, sideX.y + sideZ.x, h.x - shear.y, h.y + shear.x);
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
layout(location = 0) out vec4 place;   // sideways x, height, sideways z
layout(location = 1) out vec4 change;  // slope x, slope z, squeeze x, squeeze z
layout(location = 2) out vec4 foam;    // recent squeeze, its square, shear, slope squared

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uOne, here + ivec2(uGrid * uN, 0), 0);
  vec4 b = texelFetch(uTwo, here + ivec2(uGrid * uN, 0), 0);
  place = vec4(a.x, a.z, a.y, 0.0);
  change = b;
  // Water squeezed together at a crest breaks; the foam it leaves fades over a few seconds.
  float now = max(-(b.z + b.w), texelFetch(uFoamBefore, ivec3(here, uGrid), 0).x * uFade);
  foam = vec4(now, now * now, a.w, dot(b.xy, b.xy));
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
  float shear = 0.0;
  squeeze = vec2(0.0);
  for (int i = 0; i < ${count}; i++) {
    vec3 at = vec3(p / uSizes[i] + 0.5 / uGridN, float(i));
    vec4 c = texture(uChange, at);
    total += c;
    // Every read counts here: this runs for each pixel of water.
    vec4 f = texture(uFoam, at);
    // Waves smaller than a pixel blur away; what is lost comes back as roughness.
    lost += max(0.0, f.w - dot(c.xy, c.xy));
    shear += f.z;
    squeeze += vec2(f.x, max(0.0, f.y - f.x * f.x));
  }
  // The surface is stretched and squeezed sideways, so its true slope needs the whole deformation.
  vec2 s = 1.0 + uSharp * total.zw;
  shear *= uSharp;
  float area = max(s.x * s.y - shear * shear, 0.15);
  slope = vec2(total.x * s.y - total.y * shear, total.y * s.x - total.x * shear) / area;
  slope *= min(1.0, 1.6 / max(length(slope), 1e-4));
}

/** Sideways stretch along x, along z, and shear. */
vec3 surfaceBend(vec2 p, float cell) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${count}; i++) {
    vec3 at = vec3(p / uSizes[i] + 0.5 / uGridN, float(i));
    float lod = log2(max(1.0, cell * uGridN / uSizes[i]));
    sum += vec3(textureLod(uChange, at, lod).zw, textureLod(uFoam, at, lod).z);
  }
  return sum * uSharp;
}

float surfaceHeld(vec2 p, float cell) {
  float sum = 0.0;
  for (int i = 0; i < ${count}; i++) sum += textureLod(uFoam, vec3(p / uSizes[i] + 0.5 / uGridN, float(i)), log2(max(1.0, cell * uGridN / uSizes[i]))).x;
  return sum;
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

  const waves = createWaves(state, bandList, N)
  const cpu = createCpuSea(waves)
  let current = state
  let gathering: Gathering | null = null
  let starts: WebGLTexture[] = []
  let shown = -1
  let [seaWas, sea] = [{ slope: 0, height: 0 }, { slope: 0, height: 0 }]
  let now = 0
  function upload() {
    if (!starts.length) starts = [0, 1].map(() => createTexture(gl, N * count, N, gl.RGBA32F))
    ;[waves.from, waves.to].forEach((arrays, which) => {
      gl.bindTexture(gl.TEXTURE_2D, starts[which])
      arrays.forEach((a, band) => gl.texSubImage2D(gl.TEXTURE_2D, 0, band * N, 0, N, N, gl.RGBA, gl.FLOAT, a))
    })
    shown = waves.version
    seaWas = moments(waves.previous, 0.002, bandList[count - 1].to)
    sea = moments(waves.spectrum, 0.002, bandList[count - 1].to)
  }
  upload()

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
  const foam = [layers(gl.RGBA16F), layers(gl.RGBA16F)]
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
  let softened = false
  const sizes = bandList.map((b) => b.size)

  return {
    glsl: glsl(count),
    bands: bandList,
    get resolvedSlope() {
      // Waves keep their places while they grow, so it is their heights that change evenly, not their energy.
      const f = mixAt(waves, now)
      return (Math.sqrt(seaWas.slope) * (1 - f) + Math.sqrt(sea.slope) * f) ** 2
    },
    get waveHeight() {
      const f = mixAt(waves, now)
      return seaWas.height * (1 - f) + sea.height * f
    },
    foams: true,
    setState(next, seconds = 0.7) {
      current = next
      waves.change(next, now, seconds, gathering)
    },
    hurry: (seconds) => waves.hurry(now, seconds),
    soften() {
      if (softened || !anisotropy) return
      softened = true
      for (const t of [change, ...foam]) {
        bindTexture(gl, 0, t, gl.TEXTURE_2D_ARRAY)
        gl.texParameterf(gl.TEXTURE_2D_ARRAY, anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, anisotropy.most))
      }
    },
    send(x, z, t, height) {
      gathering = { x, z, t, height }
      waves.change(current, now, 2.5, gathering)
    },
    height: (x, z, t) => cpu.height(x, z, t),
    rest: (x, z, t) => cpu.rest(x, z, t),
    /** Bytes: working grids, results with their smaller copies, starting amplitudes. */
    memory: N * N * count * ((precise ? 16 : 8) * 4 + (8 + 8 + 8 + 8) * (4 / 3) + 32),
    detail: `${N} x ${N} x ${count}, ${fft.passes + 2} passes`,
    step(t, dt) {
      now = t
      if (gathering && t > gathering.t + 25) {
        gathering = null
        waves.change(current, now, 4)
      }
      waves.tidy(t)
      if (shown !== waves.version) upload()
      cpu.prepare(t)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fft.targets[0].frame)
      gl.viewport(0, 0, N * count, N)
      mover.use()
      starts.forEach((s, i) => bindTexture(gl, i, s))
      gl.uniform1i(mover.at('uFrom'), 0)
      gl.uniform1i(mover.at('uTo'), 1)
      gl.uniform1f(mover.at('uMix'), mixAt(waves, t))
      const world = ({ gravity, depth }: SeaState): [number, number] => [gravity, depth >= DEEP ? 0 : depth]
      gl.uniform4f(mover.at('uWorld'), ...world(waves.previous.state), ...world(waves.spectrum.state))
      gl.uniform1i(mover.at('uN'), N)
      gl.uniform1f(mover.at('uTime'), t - waves.base)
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
      starts.forEach((s) => gl.deleteTexture(s))
      ;[place, change, ...foam].forEach((t) => gl.deleteTexture(t))
      frames.flat().forEach((f) => gl.deleteFramebuffer(f))
    },
  }
}
