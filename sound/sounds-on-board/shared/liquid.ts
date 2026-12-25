/* Water, tea and the sea in small amounts, made of single bubbles as in water.ts, but written out beforehand. */

import { breath, ring } from './struck.ts'

const some = (much: number) => 1 + (Math.random() * 2 - 1) * much
/** One bubble of this radius in metres, from this second on. */
function bubble(into: Float32Array, rate: number, at: number, radius: number, loud: number, rises: number) {
  const decay = 0.13 / radius + 0.0072 * radius ** -1.5
  ring(into, rate, Math.max(0, Math.round(at * rate)), 3 / radius, decay, loud, 0.0002, rises * decay)
}
/** Radii between two sizes, small ones far more common. */
const size = (least: number, most: number, steep = 1.2) => (least ** -steep + Math.random() * (most ** -steep - least ** -steep)) ** (-1 / steep)

/** Something falls into the sea: `big` is its radius in metres. */
export function splash(rate: number, big: number, hard: number): Float32Array {
  const out = new Float32Array(Math.ceil(1.7 * rate))
  breath(out, rate, 0, 180, 2200, 0.004, 0.05, 0.9 * hard)
  // The hole in the water closes behind it.
  const shut = 0.07 + 0.9 * Math.sqrt(big) * 0.4
  for (let k = 0; k < 3; k++) bubble(out, rate, shut + 0.03 * k, big * (0.45 - 0.1 * k) * some(0.2), 0.34 * hard * (1 - 0.25 * k), 0.12)
  for (let k = 0; k < 90 * hard; k++) bubble(out, rate, 0.03 + 0.3 * Math.random() ** 2, size(0.0008, 0.007), 0.05 * hard * Math.random(), Math.random() < 0.3 ? 0.1 : 0)
  // What flew up comes down again.
  for (let k = 0; k < 70 * hard; k++) bubble(out, rate, 0.35 + 0.35 * (Math.random() + Math.random()), size(0.0006, 0.003), 0.035 * hard * Math.random(), 0.05)
  breath(out, rate, Math.round(0.04 * rate), 900, 6500, 0.05, 0.16, 0.22 * hard)
  return out
}

/** Hot water into a mug, which sounds higher as it fills: the air left above the water is a shorter and shorter pipe. */
export function pour(rate: number, secs: number, tall = 0.085): Float32Array {
  const out = new Float32Array(Math.ceil((secs + 0.3) * rate))
  for (let t = 0; t < secs; t += 0.004 * some(0.9)) {
    const left = tall * (1 - 0.8 * (t / secs))
    const pipe = 343 / (4 * (left + 0.024))
    const e = Math.min(1, t / 0.15) * Math.min(1, (secs - t) / 0.15)
    bubble(out, rate, t, size(0.0009, 0.0055), 0.045 * e * Math.random(), 0.08)
    for (const [k, a] of [[1, 1], [3, 0.35]]) ring(out, rate, Math.round(t * rate), pipe * k * some(0.012), 150 * k, 0.017 * a * e * Math.random(), 0.001)
  }
  breath(out, rate, 0, 1500, 6000, 0.1, secs / 3, 0.02)
  return out
}

/** Water in a kettle, as a loop. While it warms, bubbles form at the bottom and collapse: it sings. Boiling, they reach the top. */
export function boiling(rate: number, rolling: boolean): Float32Array {
  const long = 3
  const spare = new Float32Array((long + 1) * rate)
  const many = rolling ? 260 : 900
  for (let k = 0; k < many * long; k++) {
    const at = Math.random() * long
    if (rolling) bubble(spare, rate, at, size(0.0016, 0.014, 0.8), 0.06 * Math.random() ** 2, 0.05)
    else ring(spare, rate, Math.round(at * rate), (1700 + 3800 * Math.random() ** 2) * some(0.1), 700, 0.05 * Math.random() ** 3, 0.0001)
  }
  // The thin steel around it answers.
  for (let k = 0; k < 140 * long; k++) ring(spare, rate, Math.floor(Math.random() * long * rate), [620, 1130, 1840][k % 3] * some(0.03), 90, 0.012 * Math.random(), 0.001)
  const out = new Float32Array(long * rate)
  for (let i = 0; i < spare.length; i++) out[i % out.length] += spare[i]
  return out
}

/** A sip that is a little too hot. */
export function sip(rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(0.9 * rate))
  breath(out, rate, 0, 1100, 4200, 0.16, 0.05, 0.07)
  for (let k = 0; k < 26; k++) bubble(out, rate, 0.05 + 0.2 * Math.random(), size(0.0009, 0.003), 0.03 * Math.random(), 0.1)
  bubble(out, rate, 0.52, 0.0085, 0.05, 0.2)
  return out
}

/** The bow or a side falls on a wave: the hull booms, water is thrown up, and it patters on deck. 0 to 1. */
export function slam(rate: number, hard: number): Float32Array {
  const out = new Float32Array(Math.ceil(2.6 * rate))
  for (const [f, d, a] of [[34, 9, 0.8], [52, 12, 0.8], [81, 16, 0.6], [128, 24, 0.4], [215, 40, 0.22]]) ring(out, rate, 0, f * some(0.05), d, a * hard, 0.006)
  breath(out, rate, 0, 90, 900, 0.006, 0.09, 1.1 * hard)
  breath(out, rate, Math.round(0.05 * rate), 700, 6000, 0.12, 0.28, 0.4 * hard)
  for (let k = 0; k < 160 * hard; k++) {
    const at = Math.round((0.55 + 0.75 * (Math.random() + Math.random())) * rate)
    ring(out, rate, at, 900 + 2600 * Math.random(), 420, 0.03 * hard * Math.random(), 0.0003)
  }
  return out
}
