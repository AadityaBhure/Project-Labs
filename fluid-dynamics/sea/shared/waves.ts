/*
 * The living set of waves behind a spectral sea. Changing the wind, the depth or the gravity never
 * restarts the sea: every wave keeps its place and grows, shrinks or changes speed from there.
 */

import type { Band, SeaState, Spectrum } from './spectrum.ts'
import { createSpectrum, initialAmplitudes } from './spectrum.ts'

/** A big wave that gathers out of the sea at one place and time. */
export interface Gathering {
  x: number
  z: number
  t: number
  /** Height of its crest, m. */
  height: number
}

export interface Waves {
  bands: Band[]
  resolution: number
  spectrum: Spectrum
  /** The sea before the latest change. */
  previous: Spectrum
  /** Amplitudes before and after the latest change, per band: h0(k) and conj(h0(-k)). */
  from: Float32Array[]
  to: Float32Array[]
  /** When the amplitudes were last blended, and for how long. */
  start: number
  length: number
  /** Amplitudes count time from here, to keep numbers small on the graphics card. */
  base: number
  /** Raised whenever the arrays change. */
  version: number
  /** Blends to a new sea. While one blend runs, only the newest request waits its turn. */
  change(state: SeaState, now: number, seconds: number, gathering?: Gathering | null): void
  /** Finishes the present blend within this many seconds, going on from where it is. */
  hurry(now: number, seconds: number): void
  /** Call once a frame: starts a waiting change, and moves the time origin forward now and then. */
  tidy(now: number): void
}

export const mixAt = (w: Pick<Waves, 'start' | 'length'>, t: number) => {
  const f = w.length > 0 ? Math.min(1, Math.max(0, (t - w.start) / w.length)) : 1
  return f * f * (3 - 2 * f)
}

/** Changes begin this much later, after the moments the processor has already worked out. */
const LEAD = 0.26

const signed = (n: number, N: number) => (n < N / 2 ? n : n - N)

export function createWaves(state: SeaState, bands: Band[], N: number): Waves {
  const spectrum = createSpectrum(state)
  const first = bands.map((band, i) => initialAmplitudes(spectrum, band, i, N))
  const omegas = bands.map(() => new Float64Array(N * N))
  /** Extra phase each wave has gathered from changes of speed. */
  const phases = bands.map(() => new Float64Array(N * N))

  function writeOmegas(s: Spectrum) {
    bands.forEach((band, b) => {
      const dk = (2 * Math.PI) / band.size
      for (let i = 0; i < N * N; i++) {
        const k = Math.hypot(signed(i % N, N), signed(Math.floor(i / N), N)) * dk
        omegas[b][i] = k > 0 ? s.omega(k) : 0
      }
    })
  }
  writeOmegas(spectrum)

  /** Turns each wave by an angle: h0(k) one way and conj(h0(-k)) the other. */
  function turn(arrays: Float32Array[], angle: (band: number, i: number) => number) {
    arrays.forEach((a, b) => {
      for (let i = 0; i < N * N; i++) {
        const o = i * 4
        if (a[o] === 0 && a[o + 1] === 0 && a[o + 2] === 0 && a[o + 3] === 0) continue
        const c = Math.cos(angle(b, i))
        const s = Math.sin(angle(b, i))
        const [p, q, r, v] = [a[o], a[o + 1], a[o + 2], a[o + 3]]
        a[o] = p * c - q * s
        a[o + 1] = p * s + q * c
        a[o + 2] = r * c + v * s
        a[o + 3] = v * c - r * s
      }
    })
  }

  /**
   * The most likely shape of a very high wave in this sea ("NewWave", Tromans and others, 1991):
   * every wave present, each in proportion to its energy, all cresting together once.
   */
  function gather(arrays: Float32Array[], s: Spectrum, g: Gathering, base: number) {
    const parts: { b: number; i: number; size: number; back: number; k: [number, number] }[] = []
    let total = 0
    bands.forEach((band, b) => {
      if (band.to < 0.02 || band.size < 60) return
      const dk = (2 * Math.PI) / band.size
      for (let i = 0; i < N * N; i++) {
        const kx = signed(i % N, N) * dk
        const kz = signed(Math.floor(i / N), N) * dk
        const k = Math.hypot(kx, kz)
        if (k < band.from || k >= band.to || k === 0) continue
        const size = s.density(kx, kz) * dk * dk
        const back = s.density(-kx, -kz) * dk * dk
        total += size
        if (size + back > 1e-12) parts.push({ b, i, size, back, k: [kx, kz] })
      }
    })
    // Short waves break long before such a crest forms, so only the main waves take part.
    const usual = parts.reduce((sum, p) => sum + p.size * Math.hypot(...p.k), 0) / total
    const main = (p: (typeof parts)[number]) => 1 / (1 + (Math.hypot(...p.k) / (2.2 * usual)) ** 6)
    total = parts.reduce((sum, p) => sum + p.size * main(p), 0)
    for (const p of parts) {
      const a = arrays[p.b]
      const time = omegas[p.b][p.i] * (g.t - base)
      const place = p.k[0] * g.x + p.k[1] * g.z
      const scale = (g.height / total / 2) * main(p)
      a[p.i * 4] += p.size * scale * Math.cos(time - place)
      a[p.i * 4 + 1] += p.size * scale * Math.sin(time - place)
      a[p.i * 4 + 2] += p.back * scale * Math.cos(time + place)
      a[p.i * 4 + 3] -= p.back * scale * Math.sin(time + place)
    }
  }

  let waiting: [SeaState, number, Gathering | null] | null = null

  const waves: Waves = {
    bands, resolution: N, spectrum, previous: spectrum, from: first, to: first, start: 0, length: 0, base: 0, version: 0,
    change(next, now, seconds, gathering = null) {
      if (mixAt(waves, now) < 1) {
        waiting = [next, seconds, gathering]
        return
      }
      waiting = null
      const from = waves.to
      const was = waves.spectrum.state
      waves.previous = waves.spectrum
      waves.spectrum = createSpectrum(next)
      if (next.depth !== was.depth || next.gravity !== was.gravity) {
        // The old waves keep their speeds and the new ones have theirs. Both are in step halfway through.
        const before = omegas.map((o) => o.slice())
        writeOmegas(waves.spectrum)
        const middle = now + LEAD + seconds / 2 - waves.base
        const gained = (b: number, i: number) => ((omegas[b][i] - before[b][i]) * middle) % (2 * Math.PI)
        phases.forEach((p, b) => p.forEach((_, i) => (p[i] += gained(b, i))))
      }
      const to = bands.map((band, i) => initialAmplitudes(waves.spectrum, band, i, N))
      turn(to, (b, i) => phases[b][i])
      if (gathering) gather(to, waves.spectrum, gathering, waves.base)
      Object.assign(waves, { from, to, start: now + LEAD, length: seconds, version: waves.version + 1 })
    },
    hurry(now, seconds) {
      const f = Math.min(1, Math.max(0, (now - waves.start) / Math.max(1e-6, waves.length)))
      if (f >= 1 || (1 - f) * waves.length <= seconds) return
      waves.length = seconds / (1 - f)
      waves.start = now - f * waves.length
    },
    tidy(now) {
      if (mixAt(waves, now) < 1) return
      if (waiting) return waves.change(waiting[0], now, waiting[1], waiting[2])
      if (now - waves.base < 600) return
      const passed = now - waves.base
      const by = (b: number, i: number) => -((omegas[b][i] * passed) % (2 * Math.PI))
      turn(waves.to, by)
      phases.forEach((p, b) => p.forEach((_, i) => (p[i] += by(b, i))))
      Object.assign(waves, { from: waves.to, previous: waves.spectrum, length: 0, base: now, version: waves.version + 1 })
    },
  }
  return waves
}
