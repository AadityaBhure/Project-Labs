/*
 * The same sea on the processor, for anything that must know where the water is: floating a boat,
 * hiding a lighthouse. It uses the same starting amplitudes as the graphics card but keeps only
 * waves long enough to matter, so it stays small, exact in time, and never waits for the card.
 */

import type { Band } from './spectrum.ts'
import { frequency } from './spectrum.ts'

/** In-place inverse FFT of an N x N complex grid, unscaled. */
export function inverseFft2(re: Float32Array, im: Float32Array, N: number): void {
  const bits = Math.log2(N)
  const cos = new Float32Array(N / 2)
  const sin = new Float32Array(N / 2)
  for (let i = 0; i < N / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / N)
    sin[i] = Math.sin((2 * Math.PI * i) / N)
  }
  const reversed = new Uint16Array(N)
  for (let i = 0; i < N; i++) for (let b = 0; b < bits; b++) if (i & (1 << b)) reversed[i] |= 1 << (bits - 1 - b)

  for (const [stride, line] of [[1, N], [N, 1]]) {
    for (let l = 0; l < N; l++) {
      const base = l * line
      for (let i = 0; i < N; i++) {
        const j = reversed[i]
        if (j <= i) continue
        const a = base + i * stride
        const b = base + j * stride
        const r = re[a]
        re[a] = re[b]
        re[b] = r
        const q = im[a]
        im[a] = im[b]
        im[b] = q
      }
      for (let size = 2; size <= N; size *= 2) {
        const half = size / 2
        const jump = N / size
        for (let start = 0; start < N; start += size) {
          for (let i = 0; i < half; i++) {
            const a = base + (start + i) * stride
            const b = a + half * stride
            const c = cos[i * jump]
            const s = sin[i * jump]
            const tr = re[b] * c - im[b] * s
            const ti = re[b] * s + im[b] * c
            re[b] = re[a] - tr
            im[b] = im[a] - ti
            re[a] += tr
            im[a] += ti
          }
        }
      }
    }
  }
}

interface Layer {
  size: number
  modes: { index: number; kx: number; kz: number; k: number; omega: number; a: number; b: number; c: number; d: number }[]
  offset: number
  moments: Moment[]
}

/** The sea at one instant: height, sideways x, sideways z. Queries blend between two of these. */
interface Moment {
  turn: number
  t: number
  done: number
  field: Float32Array
}

export interface CpuSea {
  /** Water height at world (x, z), allowing for the sideways movement of the surface. */
  height(x: number, z: number, t: number): number
  /** Does a little of the coming work. Call once a frame and no query ever has to wait. */
  prepare(t: number): void
  modes: number
}

const N = 128

export function createCpuSea(amplitudes: Float32Array[], bandList: Band[], resolution: number, shortest = 6, rate = 8): CpuSea {
  const limit = (2 * Math.PI) / shortest
  const layers: Layer[] = []
  bandList.forEach((band, b) => {
    const dk = (2 * Math.PI) / band.size
    const modes: Layer['modes'] = []
    // Stay within half the small grid's range, so blending between its points is accurate.
    const reach = Math.min(N / 2 - 1, Math.floor(limit / dk), Math.floor(band.to / dk) + 1)
    if (band.from > limit) return
    for (let m = -reach; m <= reach; m++) {
      for (let n = -reach; n <= reach; n++) {
        const from = (((m + resolution) % resolution) * resolution + ((n + resolution) % resolution)) * 4
        const [a, bb, c, d] = amplitudes[b].subarray(from, from + 4)
        const k = Math.hypot(n, m) * dk
        if ((a === 0 && bb === 0 && c === 0 && d === 0) || k > limit) continue
        modes.push({ index: ((m + N) % N) * N + ((n + N) % N), kx: n * dk, kz: m * dk, k, omega: frequency(k), a, b: bb, c, d })
      }
    }
    if (modes.length) layers.push({ size: band.size, modes, offset: 0, moments: [] })
  })

  layers.forEach((layer, i) => (layer.offset = i / layers.length))

  const re = new Float32Array(N * N)
  const im = new Float32Array(N * N)

  /** Two transforms make one moment; each half can run on a different frame. */
  function advance(layer: Layer, moment: Moment) {
    const first = moment.done === 0
    re.fill(0)
    im.fill(0)
    for (const w of layer.modes) {
      const c = Math.cos(w.omega * moment.t)
      const s = Math.sin(w.omega * moment.t)
      // h = h0(k) e^(-iωt) + conj(h0(-k)) e^(iωt)
      const hr = w.a * c + w.b * s + w.c * c - w.d * s
      const hi = w.b * c - w.a * s + w.d * c + w.c * s
      if (first) {
        // Two real fields share one transform: height + i (sideways x), where sideways = i k̂ h.
        const u = 1 - w.kx / w.k
        re[w.index] = hr * u
        im[w.index] = hi * u
      } else {
        const u = w.kz / w.k
        re[w.index] = -u * hi
        im[w.index] = u * hr
      }
    }
    inverseFft2(re, im, N)
    const { field } = moment
    for (let i = 0; i < N * N; i++) {
      if (first) {
        field[i * 3] = re[i]
        field[i * 3 + 1] = im[i]
      } else field[i * 3 + 2] = re[i]
    }
    moment.done++
  }

  function find(layer: Layer, turn: number): Moment {
    let moment = layer.moments.find((m) => m.turn === turn)
    if (!moment) {
      // Reuse the oldest storage rather than making new.
      const spare = layer.moments.length >= 4 ? layer.moments.shift() : undefined
      moment = { turn, t: (turn - layer.offset) / rate, done: 0, field: spare?.field ?? new Float32Array(N * N * 3) }
      layer.moments.push(moment)
    }
    return moment
  }

  function frame(layer: Layer, turn: number) {
    const moment = find(layer, turn)
    while (moment.done < 2) advance(layer, moment)
    return moment.field
  }

  const weights = (f: number) => [
    ((-0.5 * f + 1) * f - 0.5) * f,
    (1.5 * f - 2.5) * f * f + 1,
    ((-1.5 * f + 2) * f + 0.5) * f,
    (0.5 * f - 0.5) * f * f,
  ]
  const out = [0, 0, 0]

  /** Adds this field's three values at (x, z), blending 4 x 4 grid points. */
  function sample(field: Float32Array, size: number, x: number, z: number, scale: number) {
    const u = (x / size) * N
    const v = (z / size) * N
    const i = Math.floor(u)
    const j = Math.floor(v)
    const wu = weights(u - i)
    const wv = weights(v - j)
    for (let q = 0; q < 4; q++) {
      const row = ((j + q - 1) & (N - 1)) * N
      for (let p = 0; p < 4; p++) {
        const at = (row + ((i + p - 1) & (N - 1))) * 3
        const w = wu[p] * wv[q] * scale
        out[0] += field[at] * w
        out[1] += field[at + 1] * w
        out[2] += field[at + 2] * w
      }
    }
  }

  function displacement(x: number, z: number, t: number) {
    out[0] = out[1] = out[2] = 0
    for (const layer of layers) {
      const turn = t * rate + layer.offset
      const before = Math.floor(turn)
      sample(frame(layer, before), layer.size, x, z, 1 - turn + before)
      if (turn - before > 1e-6) sample(frame(layer, before + 1), layer.size, x, z, turn - before)
    }
  }

  return {
    modes: layers.reduce((sum, l) => sum + l.modes.length, 0),
    prepare(t) {
      for (const layer of layers) {
        const moment = find(layer, Math.floor(t * rate + layer.offset) + 2)
        if (moment.done < 2) return advance(layer, moment)
      }
    },
    height(x, z, t) {
      let x0 = x
      let z0 = z
      // The surface also moves sideways: find the resting point that has moved to (x, z).
      for (let i = 0; i < 4; i++) {
        displacement(x0, z0, t)
        x0 = x - out[1]
        z0 = z - out[2]
      }
      displacement(x0, z0, t)
      return out[0]
    },
  }
}
