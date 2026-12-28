/* What is heard of a rod: the reel, a small bell, the line in the air and a float on the water. Nothing is sharp. */

import type { Skies, Stand } from '../../../sound/sounds-on-board/shared/ears.ts'
import { breath, ring } from '../../../sound/sounds-on-board/shared/struck.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'

/** How loud each is, next to the sea and the engines in ears.ts. */
export const LOUD = { reel: 0.3, bell: 0.16, air: 0.3, water: 0.5 }

/** A wooden drum that turns on its axle and brushes a leather pad: a purr, as a loop of one second. */
export function purr(rate: number): Float32Array {
  const [n, over] = [rate, Math.floor(rate * 0.1)]
  const raw = new Float32Array(n + over)
  breath(raw, rate, 0, 110, 380, 0.001, 1e4, 1)
  const out = raw.slice(0, n)
  for (let i = 0; i < over; i++) out[i] = raw[i] * Math.sqrt(i / over) + raw[n + i] * Math.sqrt(1 - i / over)
  let sum = 0
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI
    // It leans on the pad a little more at two places of each turn, and the wood hums along.
    out[i] = out[i] * (0.72 + 0.28 * Math.sin(18 * t)) * (0.85 + 0.15 * Math.sin(3 * t + 1))
    sum += out[i] ** 2
  }
  const level = 0.12 / Math.sqrt(sum / n)
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI
    out[i] = out[i] * level + (0.03 * Math.sin(172 * t) + 0.014 * Math.sin(258 * t + 2)) * (0.7 + 0.3 * Math.sin(18 * t))
  }
  return out
}
/** The bell on the rod, shaken by a fish: a few soft strokes. */
export function bell(rate: number, hard: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 2.6))
  let at = 0
  for (let k = 0; k < 2 + Math.round(3 * hard); k++) {
    const loud = (0.10 + 0.05 * Math.random()) * (0.6 + 0.4 * hard) * (k % 2 ? 0.7 : 1)
    for (const [pitch, share, dies] of [[1720, 1, 3.4], [1733, 0.5, 3.8], [3450, 0.22, 8], [4890, 0.07, 14]]) ring(out, rate, at, pitch, dies, loud * share, 0.004)
    at += Math.floor(rate * (0.13 + 0.09 * Math.random()))
  }
  return out
}
/** Cane and line through the air. */
export function whoosh(rate: number, hard: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 0.9))
  breath(out, rate, 0, 160, 520 + 620 * hard, 0.12, 0.085, 0.5 + 0.6 * hard)
  return out
}
/** Something small goes into the water: air closes behind it and sings for a moment. */
export function plop(rate: number, big: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 0.6))
  ring(out, rate, 0, 620 - 330 * big, 24 - 9 * big, 0.2 + 0.16 * big, 0.006, 1.6)
  ring(out, rate, Math.floor(rate * 0.055), 940 - 420 * big, 34, 0.07, 0.004, 2)
  breath(out, rate, 0, 250, 1500, 0.012, 0.05 + 0.05 * big, 0.12 + 0.16 * big)
  return out
}

/** The same skies, with the rod heard under them. */
export function withRod(skies: Skies) {
  let context: AudioContext | null = null
  let reel: { stand: Stand; from: AudioBufferSourceNode } | null = null
  let places: Stand[] = []
  let next = 0
  let runs = 0
  let turning = 0

  function play(make: (rate: number) => Float32Array, at: Vector, loud: number) {
    if (!context || context.state !== 'running') return
    const stand = places[next++ % places.length]
    const samples = make(context.sampleRate)
    const buffer = context.createBuffer(1, samples.length, context.sampleRate)
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
    const from = context.createBufferSource()
    from.buffer = buffer
    from.connect(stand.gain)
    Object.assign(stand, { at, level: loud })
    from.start(context.currentTime + 0.02)
  }
  const own: Skies = {
    open(c, stand) {
      skies.open(c, stand)
      context = c
      const samples = purr(c.sampleRate)
      const buffer = c.createBuffer(1, samples.length, c.sampleRate)
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
      const from = c.createBufferSource()
      Object.assign(from, { buffer, loop: true })
      reel = { stand: stand([0, 2, 6.9], 'out', LOUD.reel, 0.8), from }
      reel.stand.level = 0
      from.connect(reel.stand.gain)
      from.start()
      places = [0, 1, 2, 3].map(() => stand([0, 2, 7], 'out', 1, 2.5))
    },
    step(scene, here) {
      skies.step(scene, here)
      if (!reel || !context) return
      // It takes a moment to get going, and to come to rest.
      turning += (Math.min(6, Math.abs(runs)) - turning) * (1 - Math.exp(-scene.dt * 9))
      reel.stand.level = turning < 0.03 ? 0 : Math.min(1, 0.25 + 0.3 * turning ** 0.7) * Math.min(1, turning * 4)
      reel.from.playbackRate.setTargetAtTime(0.55 + 0.3 * turning ** 0.8, context.currentTime, 0.05)
    },
  }
  Object.defineProperty(own, 'slaps', { get: () => skies.slaps })
  return {
    skies: own,
    /** How fast the line runs, m/s, and where the reel is. */
    reel(fast: number, at: Vector) {
      runs = fast
      if (reel) reel.stand.at = at
    },
    bell: (at: Vector, hard: number) => play((r) => bell(r, hard), at, LOUD.bell),
    cast: (at: Vector, hard: number) => play((r) => whoosh(r, hard), at, LOUD.air),
    plop: (at: Vector, big: number) => play((r) => plop(r, big), at, LOUD.water),
  }
}
