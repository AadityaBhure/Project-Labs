/* What the sea sounds like from inside it: the fall, slow strokes, small waves at the ears, and water running off. All made here, and soft. */

import type { Skies, Stand } from '../../../sound/sounds-on-board/shared/ears.ts'
import { splash } from '../../../sound/sounds-on-board/shared/liquid.ts'
import { breath, ring } from '../../../sound/sounds-on-board/shared/struck.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'

/** How loud each is, next to the sea and the engines in ears.ts. */
export const LOUD = { plunge: 0.55, stroke: 0.85, laps: 0.17, face: 1, runs: 0.8 }

/** A body falls into the sea: a deep thump, the rush of bubbles past the ears, and drops that fall back. */
export function plunge(rate: number, hard: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 2.6))
  ring(out, rate, 0, 58, 9, 0.5 * hard, 0.012)
  ring(out, rate, 0, 91, 13, 0.25 * hard, 0.012)
  breath(out, rate, 0, 70, 420, 0.03, 0.3, 1.1 * hard)
  // Under the ears for a moment: everything high is gone.
  breath(out, rate, Math.floor(rate * 0.06), 160, 780, 0.12, 0.42, 0.8 * hard)
  const top = splash(rate, 0.12, 0.8 * hard)
  for (let i = 0; i < top.length && i < out.length; i++) out[i] += 0.35 * top[i]
  breath(out, rate, Math.floor(rate * 0.55), 300, 1900, 0.25, 0.5, 0.3 * hard)
  return out
}
/** Two arms push the water back. */
export function stroke(rate: number, hard: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 1.3))
  breath(out, rate, 0, 170, 760, 0.24, 0.24, 0.5 + 0.3 * hard)
  breath(out, rate, Math.floor(rate * 0.12), 420, 1700, 0.2, 0.2, 0.1 + 0.16 * hard)
  return out
}
/** Small waves around the head, as a loop: they come and go like breathing. */
export function laps(rate: number): Float32Array {
  const secs = 9
  const n = Math.floor(rate * secs)
  const out = new Float32Array(n)
  const raw = new Float32Array(n + rate)
  for (let t = 0; t < secs; t += 0.3 + 0.35 * Math.random()) breath(raw, rate, Math.floor(t * rate), 160, 480 + 260 * Math.random(), 0.22 + 0.15 * Math.random(), 0.26, 0.35 + 0.4 * Math.random())
  // What rings on past the end belongs to the beginning.
  for (let i = 0; i < raw.length; i++) out[i % n] += raw[i]
  const share = 0.1 / Math.sqrt(out.reduce((sum, v) => sum + v * v, 0) / n || 1)
  return out.map((v) => v * share)
}
/** Water runs out of clothes and falls on wood. */
export function runs(rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 3))
  breath(out, rate, 0, 260, 1500, 0.2, 0.75, 0.6)
  breath(out, rate, Math.floor(rate * 0.3), 700, 2600, 0.3, 0.6, 0.2)
  return out
}

/** The same skies, with someone in the water under them. */
export function withWater(skies: Skies) {
  let context: AudioContext | null = null
  let places: Stand[] = []
  let next = 0
  let around: Stand | null = null
  let level = 0
  let to = 0
  const wrap = (samples: Float32Array): AudioBuffer => {
    const buffer = context!.createBuffer(1, samples.length, context!.sampleRate)
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
    return buffer
  }
  function play(make: (rate: number) => Float32Array, at: Vector, loud: number) {
    if (!context || context.state !== 'running') return
    const stand = places[next++ % places.length]
    const from = context.createBufferSource()
    from.buffer = wrap(make(context.sampleRate))
    from.connect(stand.gain)
    Object.assign(stand, { at, level: loud })
    from.start(context.currentTime + 0.01)
  }
  const own: Skies = {
    open(c, stand) {
      skies.open(c, stand)
      context = c
      const from = Object.assign(c.createBufferSource(), { buffer: wrap(laps(c.sampleRate)), loop: true })
      around = stand([0, 0, 0], 'out', LOUD.laps, 2, true)
      around.level = 0
      from.connect(around.gain)
      from.start()
      places = [0, 1, 2].map(() => stand([0, 0, 9], 'out', 1, 2))
    },
    step(scene, here) {
      skies.step(scene, here)
      if (!around) return
      level += (to - level) * (1 - Math.exp(-scene.dt * 3))
      around.at = scene.eye
      around.level = level < 0.004 ? 0 : level
    },
  }
  Object.defineProperty(own, 'slaps', { get: () => skies.slaps })
  return {
    skies: own,
    /** How much water there is around the ears, 0 to 1. */
    around: (much: number) => (to = much),
    plunge: (at: Vector, hard: number) => play((r) => plunge(r, hard), at, LOUD.plunge),
    stroke: (at: Vector, hard: number) => play((r) => stroke(r, hard), at, LOUD.stroke),
    face: (at: Vector) => play((r) => stroke(r, 1), at, LOUD.face),
    runs: (at: Vector) => play(runs, at, LOUD.runs),
  }
}
