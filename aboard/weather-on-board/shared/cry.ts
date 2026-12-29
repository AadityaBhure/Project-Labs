/*
 * The call of a gull, made from its overtones: a note that slides up and down, through a throat that favours some
 * pitches. Kept soft and a little dull, as from a way off. Needs no browser.
 */

export const RATE = 24_000

/** One call: a long mew, or a few short notes that grow quieter. */
export function cry(chance: () => number = Math.random): Float32Array {
  const between = (a: number, b: number) => a + (b - a) * chance()
  const long = chance() < 0.55
  const notes = long ? 1 : 2 + Math.floor(chance() * 3)
  const each = long ? between(0.75, 1.15) : between(0.26, 0.34)
  const out = new Float32Array(Math.ceil((notes * each * 1.25 + 0.3) * RATE))
  const base = between(520, 640)
  // How much of each overtone the throat lets through.
  const throat = (f: number) => 0.9 * Math.exp(-(((f - 1150) / 520) ** 2)) + 0.2 * Math.exp(-(((f - 2100) / 480) ** 2)) + 0.3 * Math.exp(-(((f - 620) / 300) ** 2))
  const turns = new Float64Array(8)
  let rough = 0
  for (let n = 0; n < notes; n++) {
    const from = Math.floor(n * each * 1.25 * RATE)
    const count = Math.floor(each * RATE)
    const loud = long ? 1 : 0.95 - 0.16 * n
    const top = base * between(1.28, 1.42) * (1 - 0.04 * n)
    for (let i = 0; i < count; i++) {
      const t = i / count
      // Quickly up, then slowly down.
      const bend = Math.sin(Math.PI * Math.min(1, t ** (long ? 0.62 : 0.75)))
      rough += (chance() * 2 - 1 - rough) * 0.012
      const f = (base * 0.86 + (top - base * 0.86) * bend) * (1 + 0.004 * Math.sin((i / RATE) * 2 * Math.PI * 17) + rough * 0.05)
      const swell = Math.min(1, t / 0.16) * Math.min(1, (1 - t) / 0.42)
      const soft = swell * swell * (3 - 2 * swell) * loud * (1 + rough * 0.8)
      let sum = 0
      for (let k = 0; k < turns.length; k++) {
        turns[k] += (f * (k + 1)) / RATE
        if (f * (k + 1) < 3600) sum += Math.sin(2 * Math.PI * turns[k]) * throat(f * (k + 1)) * (k ? 1 : 0.8)
      }
      out[from + i] += sum * soft
    }
  }
  let most = 0
  for (const v of out) most = Math.max(most, Math.abs(v))
  for (let i = 0; i < out.length; i++) out[i] *= 0.8 / (most || 1)
  return out
}
