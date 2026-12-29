/*
 * What magic sounds like, made from sums of soft tones: a chord that never ends, the notes of the small lights and
 * the song of the whale. Nothing in it starts suddenly. Needs no browser.
 */

export const RATE = 24_000
const TURN = 2 * Math.PI

/** The chord has no high tones, so half as many samples hold it. */
export const LOW = 12_000
/** Seconds after which the chord is back where it began, without a seam. */
const ROUND = 24
/** D in a mode that never quite comes home: how high, how loud, how often it swells in one round, and where in that it begins. */
const CHORD: [number, number, number, number][] = [
  [73.42, 0.9, 1, 0], [110, 0.7, 2, 0.4], [146.83, 0.8, 1, 0.55], [220, 0.55, 3, 0.1], [277.18, 0.22, 2, 0.75], [329.63, 0.32, 3, 0.6], [369.99, 0.26, 2, 0.2], [415.3, 0.09, 1, 0.85], [493.88, 0.1, 3, 0.35],
]

/** One side of the chord. The other side has its voices a hair apart, which makes it wide. */
export function chord(side: 0 | 1): Float32Array {
  const out = new Float32Array(ROUND * LOW)
  for (const [pitch, loud, swells, from] of CHORD) {
    for (const [apart, over, share] of [[side ? 1.0021 : 0.9983, 1, 1], [side ? 0.9991 : 1.0012, 2, 0.16]]) {
      // Whole numbers of waves in one round.
      const step = (TURN * Math.round(pitch * apart * over * ROUND)) / out.length
      // Each sample follows from the two before it, which is quicker than so many sines.
      const twice = 2 * Math.cos(step)
      let was = Math.sin(from * 9 + over - step)
      let now = Math.sin(from * 9 + over)
      const swelling = (i: number) => {
        const swell = 0.5 - 0.5 * Math.cos(TURN * (swells * (i / out.length) + from + side * 0.13))
        return share * loud * (0.18 + 0.82 * swell * swell)
      }
      for (let i = 0; i < out.length; i += 48) {
        let much = swelling(i)
        const more = (swelling(i + 48) - much) / 48
        for (let k = i; k < i + 48; k++) {
          out[k] += now * much
          much += more
          const next = twice * now - was
          was = now
          now = next
        }
      }
    }
  }
  return even(out, 0.5)
}

const NOTES = [293.66, 369.99, 440, 493.88, 554.37, 659.26, 739.99]
export const notes = NOTES.length
/** The note of a small light: like a glass bowl that is stroked rather than struck. */
export function chime(which: number): Float32Array {
  const pitch = NOTES[which % notes]
  const out = new Float32Array(3.6 * RATE)
  for (const [over, loud, fades] of [[1, 1, 1.05], [2.003, 0.26, 0.62], [2.76, 0.07, 0.3], [0.5, 0.2, 1.3]]) {
    const step = (TURN * pitch * over) / RATE
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE
      const rise = 1 - Math.exp(-t / 0.028)
      out[i] += Math.sin(step * i) * loud * rise * rise * Math.exp(-t / fades) * Math.min(1, (3.6 - t) * 4)
    }
  }
  return even(out, 0.7)
}

/** One phrase of the whale: a few long tones that slide, with the echo of deep water. */
export function call(chance: () => number = Math.random): Float32Array {
  const between = (a: number, b: number) => a + (b - a) * chance()
  const count = 2 + Math.floor(chance() * 2)
  const dry = new Float32Array(12 * RATE)
  let at = 0.1
  for (let n = 0; n < count; n++) {
    const long = between(1.7, 2.9)
    const low = between(95, 150)
    const [from, top, to] = chance() < 0.6 ? [low, low * between(1.9, 2.7), low * between(1.3, 1.8)] : [low * 2.4, low * 2.1, low * between(0.9, 1.2)]
    const first = Math.floor(at * RATE)
    const samples = Math.min(Math.floor(long * RATE), dry.length - first)
    const turns = new Float64Array(5)
    for (let i = 0; i < samples; i++) {
      const f = i / samples
      const a = f * f * (3 - 2 * f)
      const pitch = (from * (1 - a) ** 2 + 2 * top * a * (1 - a) + to * a * a) * (1 + 0.012 * Math.sin((i / RATE) * TURN * 4.3) * f)
      const swell = Math.sin(Math.PI * f ** 0.8) ** 1.5
      let sum = 0
      for (let k = 0; k < turns.length; k++) {
        turns[k] += (TURN * pitch * (k + 1)) / RATE
        sum += Math.sin(turns[k]) * [1, 0.42, 0.2, 0.08, 0.04][k]
      }
      dry[first + i] += sum * swell * (n ? 0.8 : 1)
    }
    at += long * between(0.95, 1.25)
  }
  // It comes back from far away again and again, each time duller.
  const out = new Float32Array(dry.length + 4 * RATE)
  out.set(dry)
  for (const [after, loud, dull] of [[0.31, 0.42, 0.2], [0.47, 0.36, 0.14], [0.83, 0.3, 0.1], [1.27, 0.24, 0.07], [1.9, 0.18, 0.05], [2.7, 0.13, 0.04]]) {
    let soft = 0
    const from = Math.floor(after * RATE)
    for (let i = 0; i + from < out.length && i < dry.length; i++) out[i + from] += (soft += (dry[i] - soft) * dull) * loud
  }
  for (let i = 0; i < RATE; i++) out[out.length - 1 - i] *= i / RATE
  return even(out, 0.7)
}

function even(samples: Float32Array, most: number): Float32Array {
  let top = 1e-6
  for (const v of samples) top = Math.max(top, Math.abs(v))
  for (let i = 0; i < samples.length; i++) samples[i] *= most / top
  return samples
}
