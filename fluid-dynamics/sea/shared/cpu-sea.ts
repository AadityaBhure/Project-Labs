/*
 * The same sea on the processor, for anything that must know where the water is: floating a boat,
 * hiding a lighthouse. It uses the same starting amplitudes as the graphics card but keeps only
 * waves long enough to matter, so it stays small, exact in time, and never waits for the card.
 */

import type { Waves } from './waves.ts'
import { mixAt } from './waves.ts'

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

/** One band's long waves, eight amplitudes each: four before the latest change, four after. */
interface Layer {
  size: number
  count: number
  index: Uint32Array
  ux: Float32Array
  uz: Float32Array
  /** Sideways over upward movement, before and after the latest change. */
  stretch: Float32Array
  /** Wave speeds, before and after. */
  omega: Float64Array
  amplitudes: Float32Array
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
  /** The resting place of the water now at (x, z). */
  rest(x: number, z: number, t: number): [number, number]
  /** Does a little of the coming work. Call once a frame and no query ever has to wait. */
  prepare(t: number): void
  modes: number
}

const N = 128

export function createCpuSea(waves: Waves, shortest = 6, rate = 8): CpuSea {
  const limit = (2 * Math.PI) / shortest
  const { resolution } = waves
  const layers: Layer[] = []
  waves.bands.forEach((band, b) => {
    if (band.from > limit) return
    layers.push({
      size: band.size, count: 0, offset: b / 2, moments: [], omega: new Float64Array(0),
      index: new Uint32Array(0), ux: new Float32Array(0), uz: new Float32Array(0), stretch: new Float32Array(0), amplitudes: new Float32Array(0),
    })
  })
  let seen = -1

  /** Copies the waves long enough to matter, whenever the sea has changed. */
  function collect() {
    seen = waves.version
    layers.forEach((layer, b) => {
      const band = waves.bands[b]
      const dk = (2 * Math.PI) / band.size
      // Stay within half the small grid's range, so blending between its points is accurate.
      const reach = Math.min(N / 2 - 1, Math.floor(limit / dk), Math.floor(band.to / dk) + 1)
      const most = (2 * reach + 1) ** 2
      if (layer.index.length !== most) {
        layer.index = new Uint32Array(most)
        layer.ux = new Float32Array(most)
        layer.uz = new Float32Array(most)
        layer.stretch = new Float32Array(most * 2)
        layer.omega = new Float64Array(most * 2)
        layer.amplitudes = new Float32Array(most * 8)
      }
      let c = 0
      for (let m = -reach; m <= reach; m++) {
        for (let n = -reach; n <= reach; n++) {
          const k = Math.hypot(n, m) * dk
          if (k === 0 || k > limit) continue
          const from = (((m + resolution) % resolution) * resolution + ((n + resolution) % resolution)) * 4
          let any = 0
          for (let i = 0; i < 4; i++) {
            const p = (layer.amplitudes[c * 8 + i] = waves.from[b][from + i])
            const q = (layer.amplitudes[c * 8 + 4 + i] = waves.to[b][from + i])
            any += Math.abs(p) + Math.abs(q)
          }
          if (any < 1e-7) continue
          layer.stretch[c * 2] = waves.previous.stretch(k)
          layer.stretch[c * 2 + 1] = waves.spectrum.stretch(k)
          layer.index[c] = ((m + N) % N) * N + ((n + N) % N)
          layer.ux[c] = (n * dk) / k
          layer.uz[c] = (m * dk) / k
          layer.omega[c * 2] = waves.previous.omega(k)
          layer.omega[c * 2 + 1] = waves.spectrum.omega(k)
          c++
        }
      }
      layer.count = c
      // Moments worked out ahead of time no longer hold after the change.
      layer.moments = layer.moments.filter((moment) => moment.t <= waves.start)
    })
  }
  collect()

  const re = new Float32Array(N * N)
  const im = new Float32Array(N * N)

  /** Two transforms make one moment; each half can run on a different frame. */
  function advance(layer: Layer, moment: Moment) {
    const first = moment.done === 0
    const f = mixAt(waves, moment.t)
    const time = moment.t - waves.base
    const { amplitudes: a, omega, ux, uz, index, stretch } = layer
    re.fill(0)
    im.fill(0)
    for (let i = 0, o = 0; i < layer.count; i++, o += 8) {
      // h = h0(k) e^(-iωt) + conj(h0(-k)) e^(iωt), for the sea before and the sea after
      let hr = 0
      let hi = 0
      for (let side = f < 1 ? 0 : 1; side < (f > 0 ? 2 : 1); side++) {
        const share = side ? f : 1 - f
        const c = Math.cos(omega[i * 2 + side] * time) * share
        const s = Math.sin(omega[i * 2 + side] * time) * share
        const p = o + side * 4
        hr += a[p] * c + a[p + 1] * s + a[p + 2] * c - a[p + 3] * s
        hi += a[p + 1] * c - a[p] * s + a[p + 3] * c + a[p + 2] * s
      }
      const wide = stretch[i * 2] + (stretch[i * 2 + 1] - stretch[i * 2]) * f
      if (first) {
        // Two real fields share one transform: height + i (sideways x), where sideways = i k̂ h.
        const u = 1 - ux[i] * wide
        re[index[i]] = hr * u
        im[index[i]] = hi * u
      } else {
        re[index[i]] = -uz[i] * wide * hi
        im[index[i]] = uz[i] * wide * hr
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
    if (seen !== waves.version) collect()
    out[0] = out[1] = out[2] = 0
    for (const layer of layers) {
      const turn = t * rate + layer.offset
      const before = Math.floor(turn)
      sample(frame(layer, before), layer.size, x, z, 1 - turn + before)
      if (turn - before > 1e-6) sample(frame(layer, before + 1), layer.size, x, z, turn - before)
    }
  }

  return {
    modes: layers.reduce((sum, l) => sum + l.count, 0),
    prepare(t) {
      if (seen !== waves.version) collect()
      for (const layer of layers) {
        const moment = find(layer, Math.floor(t * rate + layer.offset) + 2)
        if (moment.done < 2) return advance(layer, moment)
      }
    },
    rest(x, z, t) {
      let x0 = x
      let z0 = z
      for (let i = 0; i < 4; i++) {
        displacement(x0, z0, t)
        x0 = x - out[1]
        z0 = z - out[2]
      }
      return [x0, z0]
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
