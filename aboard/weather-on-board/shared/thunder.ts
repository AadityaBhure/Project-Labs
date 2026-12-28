/*
 * Thunder, worked out from the bolt that is seen (after A. A. Few, 1969). The whole channel bangs at the same
 * moment, but it is kilometres long, so its nearest stretch is heard first and its far end many seconds later. That
 * is why thunder rolls. Air swallows high notes on the way, so near lightning cracks and far lightning rumbles.
 * Runs in Node too.
 */

import { createNoise, Low } from '../../../sound/sounds-on-board/shared/filters.ts'

export const SOUND = 343
/** Thunder has nothing above a few kHz left once it arrives, so half the usual samples do. */
export const RATE = 22_050
const LONGEST = 16

/** A bolt that stays in its cloud, or behind it: a wandering way through it. Kilometres in, metres out, as lightning.ts gives. */
export function hidden(x: number, z: number, base: number, seed: number): Float32Array {
  const noise = createNoise(seed)
  const lines: number[] = []
  let at = [x * 1000, base * 1000 + 700, z * 1000]
  let way = noise() * Math.PI
  for (let i = 0; i < 70; i++) {
    way += noise() * 0.7
    const next = [at[0] + Math.cos(way) * 60 + noise() * 25, Math.max(base * 1000, at[1] + noise() * 45), at[2] + Math.sin(way) * 60 + noise() * 25]
    lines.push(...at, ...next, 0.7)
    at = next
  }
  return new Float32Array(lines)
}

/** What reaches someone at the origin, and how many seconds after the flash. */
export function thunder(bolt: Float32Array, seed: number): { samples: Float32Array; after: number } {
  const noise = createNoise(seed)
  // Cut into stretches of a few metres, each bent its own way.
  const bangs: [when: number, much: number, long: number][] = []
  for (let i = 0; i + 6 < bolt.length; i += 7) {
    const [a, b] = [bolt.subarray(i, i + 3), bolt.subarray(i + 3, i + 6)]
    const d = [0, 1, 2].map((c) => b[c] - a[c])
    const long = Math.hypot(...d)
    const cuts = Math.max(1, Math.round(long / 9))
    for (let k = 0; k < cuts; k++) {
      const f = (k + 0.5) / cuts
      const p = d.map((v, c) => a[c] + v * f + noise() * 5)
      const far = Math.hypot(...p)
      // Loudest to those who look square at a stretch, softest along it.
      const along = Math.abs(d[0] * p[0] + d[1] * p[1] + d[2] * p[2]) / (long * far + 1)
      bangs.push([far / SOUND, ((bolt[i + 6] * long) / cuts / 9) * (1 - 0.8 * along) * (1000 / Math.max(300, far)) * (0.35 + 0.65 * Math.abs(noise())), 0.004 + 0.007 * bolt[i + 6] * (0.6 + 0.4 * Math.abs(noise()))])
    }
  }
  if (!bangs.length) return { samples: new Float32Array(1), after: 0 }
  const after = bangs.reduce((least, [t]) => Math.min(least, t), Infinity)
  const last = Math.min(LONGEST - 4, bangs.reduce((most, [t]) => Math.max(most, t), 0) - after)
  const x = new Float32Array(Math.ceil((last + 4) * RATE))
  for (const [when, much, long] of bangs) {
    // An N: the pressure jumps, falls through zero, and jumps back.
    const from = Math.round((when - after + 0.01) * RATE)
    const many = Math.round(long * 2 * RATE)
    for (let k = 0; k < many && from + k < x.length; k++) x[from + k] += much * (1 - (2 * k) / many)
  }
  // The sea and the cloud throw some of it back, later and later, each time softer and duller.
  const dry = x.slice()
  const dull = new Low(RATE, 180)
  for (let e = 0; e < 14; e++) {
    const late = Math.round((0.18 + 3.4 * Math.abs(noise())) * RATE)
    const much = 0.24 * Math.exp((-late / RATE) * 0.75) * (noise() > 0 ? 1 : -1)
    for (let i = x.length - 1; i >= late; i--) x[i] += much * dry[i - late]
  }
  // Air takes about 5 dB a kilometre from 1 kHz, 30 from 4 kHz, and next to nothing from the deep notes.
  const km = (after * SOUND) / 1000
  const [one, two] = [new Low(RATE, 2600 / km), new Low(RATE, 3400 / km ** 0.8)]
  let high = 0
  let before = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE
    const y = two.run(one.run(x[i])) + 0.35 * dull.run(x[i])
    // Ears and loudspeakers do little with what lies below 35 Hz.
    high = 0.99 * (high + y - before)
    before = y
    x[i] = high * Math.min(1, Math.max(0, (x.length / RATE - t) / 2.5))
  }
  // Much louder near than far, but the far ones must still be heard over the sea.
  const most = x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6)
  const loud = Math.min(1, 1.25 / km ** 0.75) / most
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(1.3 * x[i] * loud) / Math.tanh(1.3)
  return { samples: x, after }
}
