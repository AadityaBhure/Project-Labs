/*
 * How much light there is anywhere on board, for things that are no longer where they were when the light was
 * worked out. The walls, floors and furniture know what light falls on them; here that is gathered into a coarse
 * grid of the air just in front of them, once, when the page opens.
 */

import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { DetailedModel } from '../../the-boat/shared/model.ts'
import { CORNER, SCALE } from '../../the-boat/shared/model.ts'

const CELL = 0.24
const LOW: Vector = [-1.92, -0.72, -7.2]
const MANY: Vector = [16, 20, 60]
const SHEET = 512
/** How much more a bright surface counts than a dim one: many dim ones are hidden, inside a cupboard or behind it. */
const SEEN = 1.5
/** Light in the open air, stored as on the sheets: the whole sky, from no side in particular, and no lamps. */
const OPEN = [0.78, 0.78, 0.78, 0.5, 0.5, 0.1, 0, 0, 0]

/**
 * The same light in a page's own shader, for things that the boat does not draw: `vec3 roomlight(vec3 n, mat3 turn, out float
 * open)`, with n in the boat's own directions. Needs the names of light.ts. It follows the-boat/shared/ship.ts.
 */
export const PROBED = /* glsl */ `
uniform vec4 uHere[3];     // as at() below writes it
uniform vec4 uLamps;       // the ship's lamps
vec3 unpacked(vec3 c) {
  float root = dot(c, vec3(0.3, 0.55, 0.15)) / 0.8;
  return c / 0.8 * root * root;
}
vec3 roomlight(vec3 n, mat3 turn, out float open) {
  float lit = 0.8 + 0.2 * n.y;
  vec3 day = unpacked(uHere[0].rgb * lit) * 1.1, ways = uHere[1].rgb, cabin = unpacked(uHere[2].rgb * lit) * 0.5;
  float deck = ways.b * ways.b * ways.b * 0.35;
  open = clamp(dot(day, vec3(0.3, 0.55, 0.15)), 0.0, 1.0);
  vec3 sunAt = SUN * turn;
  float towards = 1.0 + clamp(1.5 * dot(ways.rg * 2.0 - 1.0, vec2(sunAt.x, -sunAt.z)), -0.75, 1.2);
  vec3 daylight = day * (SKYLIGHT * vec3(0.42, 0.5, 0.6) * (0.55 + 0.45 * towards) + SUNLIGHT * vec3(0.17, 0.145, 0.115) * towards * (0.3 + 0.7 * max(SUN.y, 0.0)));
  float gain = mix(pow(open + 0.004, -0.58), 1.0, smoothstep(0.35, 0.8, open));
  vec3 lamps = (vec3(1.0, 0.75, 0.50) * cabin * 6.5 * uLamps.x + vec3(1.0, 0.84, 0.62) * deck * 4.0 * uLamps.y) * uLamps.w * 2.0;
  lamps *= 1.2 / (1.0 + 0.9 * dot(lamps, vec3(0.3, 0.55, 0.15)));
  return daylight * gain + lamps;
}`

export function createProbes(model: DetailedModel) {
  const canvas = new OffscreenCanvas(SHEET, SHEET)
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  const sheets = model.pictures.light.map((sheet) => {
    pen.drawImage(sheet, 0, 0, SHEET, SHEET)
    return pen.getImageData(0, 0, SHEET, SHEET).data
  })
  const count = MANY[0] * MANY[1] * MANY[2]
  const sum = new Float32Array(count * 9)
  const weight = new Float32Array(count)
  const [days, nights] = [new Float32Array(count), new Float32Array(count)]
  const cell = (x: number, y: number, z: number) => (x * MANY[1] + y) * MANY[2] + z

  const [places, ways, spots] = [new Int16Array(model.corners), new Int8Array(model.corners), new Uint16Array(model.corners)]
  const boat = model.parts.find((p) => p.name === 'boat')!
  for (let i = boat.first; i < boat.first + boat.count; i += 2) {
    const c = model.triangles[i] * CORNER
    const at = [0, 1, 2].map((a) => Math.floor((places[c / 2 + a] * SCALE + (ways[c + 8 + a] / 127) * 0.13 - LOW[a]) / CELL))
    if (at.some((v, a) => v < 0 || v >= MANY[a])) continue
    const k = cell(at[0], at[1], at[2])
    const from = (Math.min(SHEET - 1, Math.floor((spots[c / 2 + 9] / 65535) * SHEET)) * SHEET + Math.min(SHEET - 1, Math.floor((spots[c / 2 + 8] / 65535) * SHEET))) * 4
    const [day, night] = [0, 2].map((s) => ((0.3 * sheets[s][from] + 0.55 * sheets[s][from + 1] + 0.15 * sheets[s][from + 2]) / 255) ** SEEN)
    for (let s = 0; s < 3; s++) for (let a = 0; a < 3; a++) sum[k * 9 + s * 3 + a] += (sheets[s][from + a] / 255) * (s < 2 ? day : night)
    weight[k]++
    days[k] += day
    nights[k] += night
  }
  const light = new Float32Array(count * 9)
  let known = new Uint8Array(count)
  for (let k = 0; k < count; k++) {
    if (weight[k] < 3) continue
    known[k] = 1
    for (let a = 0; a < 9; a++) light[k * 9 + a] = sum[k * 9 + a] / Math.max(1e-6, a < 6 ? days[k] : nights[k])
  }
  // Air with nothing near it is lit like the air beside it, and high above the deck by the whole sky.
  for (let round = 0; round < 6; round++) {
    const next = known.slice()
    for (let x = 0; x < MANY[0]; x++) for (let y = 0; y < MANY[1]; y++) for (let z = 0; z < MANY[2]; z++) {
      const k = cell(x, y, z)
      if (known[k]) continue
      let n = 0
      const all = new Float32Array(9)
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const [i, j, l] = [x + dx, y + dy, z + dz]
        if (i < 0 || j < 0 || l < 0 || i >= MANY[0] || j >= MANY[1] || l >= MANY[2]) continue
        const o = cell(i, j, l)
        if (!known[o]) continue
        n++
        for (let a = 0; a < 9; a++) all[a] += light[o * 9 + a]
      }
      if (!n) continue
      next[k] = 1
      for (let a = 0; a < 9; a++) light[k * 9 + a] = all[a] / n
    }
    known = next
  }
  for (let k = 0; k < count; k++) if (!known[k]) light.set(OPEN, k * 9)

  return {
    /** Writes the light at a place into the numbers that the ship wants: three colours, the fourth of each unused. */
    at(p: Vector, out: Float32Array) {
      const f = p.map((v, a) => Math.min(MANY[a] - 1.001, Math.max(0, (v - LOW[a]) / CELL - 0.5)))
      const [x, y, z] = f.map(Math.floor)
      const [u, v, w] = [f[0] - x, f[1] - y, f[2] - z]
      const open = Math.abs(p[0]) > 1.95 || p[1] < LOW[1] || p[1] > LOW[1] + MANY[1] * CELL || Math.abs(p[2]) > 7.3
      for (let a = 0; a < 9; a++) {
        let value = 0
        if (open) value = OPEN[a]
        else for (let i = 0; i < 8; i++) value += light[cell(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2)) * 9 + a] * (i & 1 ? u : 1 - u) * (i & 2 ? v : 1 - v) * (i & 4 ? w : 1 - w)
        out[a + Math.floor(a / 3)] = value
      }
    },
  }
}
export type Probes = ReturnType<typeof createProbes>
