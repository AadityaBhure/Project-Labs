/*
 * Where clouds are and what they are carved from. Both ways of drawing clouds read the same two
 * tables, so they show the same sky:
 *
 * - a map of regions, 256 km square: where clouds crowd together and where the sky stays empty.
 * - a map, 64 km square, made here: separate cells, even patches, wisps and ripples, and how high each
 *   cloud starts. All but the last are evened out
 *   so that any height above it covers exactly that share of the map, and "40% cover" means 40%.
 * - a block of billows, made on the graphics card: swelling shapes to carve the clouds from.
 */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'

/** Side of the map, and of the block of billows, in kilometres. The second fits the first a whole number of times. */
export const MAP = 64
export const BLOCK = 8
/** Side of the map of regions. Small clouds shrink the other map, and its repeats would show; these are too far apart. */
export const REGIONS = 256
const N = 512
const DEEP = 128

const random = (x: number, y: number, seed: number) => {
  let n = (Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801 | 0) ^ Math.imul(seed, 2798796415 | 0)) >>> 0
  n = Math.imul(n ^ (n >>> 15), 2246822519 | 0) >>> 0
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296
}
const wrap = (v: number, by: number) => ((v % by) + by) % by

/** Smooth random hills that repeat every `wide` by `high` cells. */
function hills(x: number, y: number, wide: number, high: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const [fx, fy] = [x - i, y - j]
  const [u, v] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)]
  const [i0, i1, j0, j1] = [wrap(i, wide), wrap(i + 1, wide), wrap(j, high), wrap(j + 1, high)]
  const low = random(i0, j0, seed) * (1 - u) + random(i1, j0, seed) * u
  const top = random(i0, j1, seed) * (1 - u) + random(i1, j1, seed) * u
  return low * (1 - v) + top * v
}
function rough(x: number, y: number, wide: number, high: number, octaves: number, seed: number): number {
  let [sum, size, total] = [0, 1, 0]
  for (let o = 0; o < octaves; o++) {
    sum += size * hills(x * wide, y * high, wide, high, seed + o)
    total += size
    size *= 0.5
    wide *= 2
    high *= 2
  }
  return sum / total
}
/** Nearness to the closest of many scattered points: 1 on top of one. Domed, it has round tops instead of pointed ones. */
function cells(x: number, y: number, count: number, seed: number, domed = false): number {
  const [i, j] = [Math.floor(x * count), Math.floor(y * count)]
  let nearest = 9
  for (let b = j - 1; b <= j + 1; b++) {
    for (let a = i - 1; a <= i + 1; a++) {
      const [m, n] = [wrap(a, count), wrap(b, count)]
      const dx = a + random(m, n, seed) - x * count
      const dy = b + random(m, n, seed + 1) - y * count
      nearest = Math.min(nearest, dx * dx + dy * dy)
    }
  }
  return Math.max(0, 1 - (domed ? nearest : Math.sqrt(nearest)))
}

/**
 * How far above the usual level a cloud starts, 0 to 1. Of the cloud measured over the sea at Barbados, two
 * thirds had its underside near one level and a third had it well above that. Much the same all over a cell. Also gives how far neighbours differ on a seam.
 */
function lifts(x: number, y: number, count: number, seed: number): [lift: number, seam: number] {
  const [i, j] = [Math.floor(x * count), Math.floor(y * count)]
  let [sum, squares, total] = [0, 0, 0]
  for (let b = j - 2; b <= j + 2; b++) {
    for (let a = i - 2; a <= i + 2; a++) {
      const [m, n] = [wrap(a, count), wrap(b, count)]
      const dx = a + random(m, n, seed) - x * count
      const dy = b + random(m, n, seed + 1) - y * count
      const chance = random(m, n, seed + 2)
      const weight = Math.exp(-14 * (dx * dx + dy * dy)) + 1e-30
      const lift = chance < 0.65 ? (0.3 * chance) / 0.65 : 0.3 + (0.7 * (chance - 0.65)) / 0.35
      sum += weight * lift
      squares += weight * lift * lift
      total += weight
    }
  }
  const lift = sum / total
  return [lift, Math.sqrt(Math.max(0, squares / total - lift * lift))]
}

/** Replaces each value by the share of values below it. */
function even(data: Float32Array, channel: number) {
  const BINS = 4096
  let [low, high] = [Infinity, -Infinity]
  for (let i = channel; i < data.length; i += 4) {
    low = Math.min(low, data[i])
    high = Math.max(high, data[i])
  }
  const counts = new Float64Array(BINS + 2)
  const scale = BINS / (high - low || 1)
  for (let i = channel; i < data.length; i += 4) counts[1 + Math.min(BINS - 1, ((data[i] - low) * scale) | 0)]++
  for (let b = 1; b < counts.length; b++) counts[b] += counts[b - 1]
  const all = data.length / 4
  for (let i = channel; i < data.length; i += 4) {
    const at = Math.min(BINS - 1e-3, (data[i] - low) * scale)
    const b = at | 0
    data[i] = (counts[b] + (counts[b + 1] - counts[b]) * (at - b)) / all
  }
}

export function createField({ gl }: Context) {
  const data = new Float32Array(N * N * 4)
  const heights = new Float32Array(N * N)
  for (let y = 0, o = 0; y < N; y++) {
    for (let x = 0; x < N; x++, o += 4) {
      const [u, v] = [(x + 0.5) / N, (y + 0.5) / N]
      // Heaps gather in groups, with open water between the groups.
      const groups = rough(u, v, 5, 5, 3, 11)
      const [lift, seam] = lifts(u, v, 17, 3)
      heights[o / 4] = lift
      // Clouds at different heights part where they meet, or slopes would join them.
      data[o] = -1.6 * seam + 0.62 * cells(u, v, 17, 3, true) + 0.25 * cells(u, v, 37, 5, true) + 1.15 * groups + 0.25 * rough(u, v, 40, 40, 2, 21)
      data[o + 1] = rough(u, v, 6, 6, 5, 31) + 0.16 * cells(u, v, 41, 7)
      // Threads: noise pulled out along one direction, bent by slower noise.
      const [bu, bv] = [0.09 * rough(u, v, 3, 3, 2, 41), 0.13 * rough(u, v, 4, 4, 3, 45)]
      data[o + 2] = 0.55 * rough(u + bu, v + bv, 3, 30, 4, 51) + 0.75 * rough(u, v, 6, 6, 3, 61)
      data[o + 3] = 0.8 * cells(u, v, 56, 71) + 1.1 * rough(u, v, 7, 7, 3, 81)
    }
  }
  for (let c = 0; c < 4; c++) even(data, c)

  // Over the open sea clouds gather in patches and bands tens of kilometres across, with clear sky between them.
  const crowds = new Float32Array(N * N * 4)
  for (let y = 0, o = 0; y < N; y++) {
    for (let x = 0; x < N; x++, o += 4) {
      const [u, v] = [(x + 0.5) / N, (y + 0.5) / N]
      const [a, b] = [u + 0.05 * rough(u, v, 7, 7, 2, 101), v + 0.05 * rough(u, v, 7, 7, 2, 105)]
      // Bands: the crests between slow hills, bent.
      const band = 1 - Math.abs(2 * rough(a, b, 6, 6, 2, 111) - 1) * 2.2
      crowds[o] = 0.62 * rough(a, b, 8, 8, 4, 121) + 0.2 * band + 0.1 * rough(u, v, 40, 40, 2, 131)
    }
  }
  even(crowds, 0)

  // Gaps between the heaps with plenty of them around, to start a sky from.
  const GRID = 32
  const step = N / GRID
  const places: { at: [number, number]; score: number }[] = []
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const mean = (reach: number) => {
        let sum = 0
        for (let b = -reach; b <= reach; b++) {
          for (let a = -reach; a <= reach; a++) sum += data[4 * (wrap(j + b, GRID) * step * N + wrap(i + a, GRID) * step)]
        }
        return sum / (2 * reach + 1) ** 2
      }
      const score = mean(1) + 3 * Math.max(0, 0.6 - mean(5))
      places.push({ at: [(i * step) / N, (j * step) / N], score })
    }
  }
  const gaps: [number, number][] = []
  for (const { at } of places.sort((a, b) => a.score - b.score)) {
    const apart = (a: number, b: number) => Math.min(wrap(a - b, 1), wrap(b - a, 1))
    if (gaps.length < 8 && gaps.every((g) => Math.hypot(apart(g[0], at[0]), apart(g[1], at[1])) > 0.15)) gaps.push(at)
  }

  // Low cloud has its heights where high cloud has its wisps, so each needs only one look. High cloud has no use for heaps, so the regions go there.
  const map = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, map)
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 8, gl.RGBA16F, N, N, 2)
  const heaps = data.filter((_, i) => i % 4 === 0)
  for (let i = 0; i < heights.length; i++) data[4 * i] = crowds[4 * i]
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 1, N, N, 1, gl.RGBA, gl.FLOAT, data)
  for (let i = 0; i < heights.length; i++) [data[4 * i], data[4 * i + 2]] = [heaps[i], heights[i]]
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, N, N, 1, gl.RGBA, gl.FLOAT, data)
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR)

  const billows = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_3D, billows)
  gl.texStorage3D(gl.TEXTURE_3D, 6, gl.RGBA8, DEEP, DEEP, DEEP)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  const carve = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform float uSlice;
out vec4 colour;
vec3 random(ivec3 p, int many) {
  uvec3 q = uvec3((p % many + many) % many);
  uint n = q.x * 1597334677u ^ q.y * 3812015801u ^ q.z * 2798796415u ^ uint(many) * 1103515245u;
  uvec3 r = uvec3(n, n * 16807u + 7u, n * 48271u + 13u);
  r = (r ^ (r >> 15u)) * 2246822519u;
  return vec3((r ^ (r >> 13u)) >> 8u) / 16777216.0;
}
float hills(vec3 p, int many) {
  vec3 at = p * float(many);
  ivec3 i = ivec3(floor(at));
  vec3 f = fract(at);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float sum = 0.0;
  for (int k = 0; k < 8; k++) {
    ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2);
    vec3 way = random(i + c, many) * 2.0 - 1.0;
    vec3 w = mix(1.0 - f, f, vec3(c));
    sum += w.x * w.y * w.z * dot(way, fract(at) - vec3(c));
  }
  return sum;
}
float bubbles(vec3 p, int many) {
  vec3 at = p * float(many);
  ivec3 i = ivec3(floor(at));
  float nearest = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 c = i + ivec3(x, y, z);
    vec3 off = vec3(c) + random(c, many) - at;
    nearest = min(nearest, dot(off, off));
  }
  return max(0.0, 1.0 - sqrt(nearest));
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uSlice + 0.5) / ${DEEP}.0;
  float soft = 0.5 + 0.75 * (hills(p, 4) + 0.5 * hills(p, 8) + 0.25 * hills(p, 16) + 0.12 * hills(p, 32));
  float round = 0.6 * bubbles(p, 5) + 0.28 * bubbles(p, 11) + 0.12 * bubbles(p, 23);
  float fine = 0.55 * bubbles(p, 7) + 0.3 * bubbles(p, 15) + 0.15 * bubbles(p, 31);
  colour = vec4(clamp((0.42 * soft + 0.82 * round - 0.33) / 0.54, 0.0, 1.0), clamp((fine * 1.35 - 0.3) / 0.7, 0.0, 1.0), clamp(soft, 0.0, 1.0), 1.0);
}`)
  const frame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
  gl.viewport(0, 0, DEEP, DEEP)
  gl.disable(gl.DEPTH_TEST)
  gl.disable(gl.BLEND)
  carve.use()
  for (let z = 0; z < DEEP; z++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, billows, 0, z)
    gl.uniform1f(carve.at('uSlice'), z)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.deleteFramebuffer(frame)
  carve.dispose()
  gl.bindTexture(gl.TEXTURE_3D, billows)
  gl.generateMipmap(gl.TEXTURE_3D)
  /** How crowded a place on the map of regions is, 0 to 1. */
  const crowded = (u: number, v: number) => crowds[4 * (wrap(Math.floor(v * N), N) * N + wrap(Math.floor(u * N), N))]
  return { map, billows, gaps, crowded }
}
