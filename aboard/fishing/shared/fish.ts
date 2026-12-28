/*
 * The fish that gather under a boat adrift in the Arabian Sea: how large they grow, how much they weigh, how hard
 * they pull, and at what hours they feed.
 */

/** Half the depth of the body above and below its middle, and half its width, as shares of its length. */
export type Outline = [along: number, up: number, down: number, wide: number][]
/** A fin: along the back (1), the belly (-1) or a side (2), from here to there, and how it stands up on the way. */
export interface Fin {
  side: 1 | -1 | 2
  from: number
  to: number
  /** Heights as shares of the length, evenly spread. */
  high: number[]
  /** How far its edge lies behind its root. */
  swept: number
}

export interface Kind {
  name: string
  /** Shortest and longest that take this hook, cm. */
  cm: [number, number]
  /** Weight in grams from length in centimetres: a times the length to the power b. */
  weight: [a: number, b: number]
  /** Newtons for a fish of one kilogram, and how fast it can swim, m/s. */
  pull: number
  fast: number
  /** How readily it leaps, times a second near the surface. */
  leaps: number
  /** How likely it is to be the next, by day, when the sun is low, and by night. */
  often: [day: number, low: number, night: number]
  body: Outline
  fins: Fin[]
  /** The tail: how far it spreads up and down, how long it is, and how deeply it is cut. */
  tail: [spread: number, long: number, cut: number]
  /** Size of the eye and how far back it lies, as shares of the length. */
  eye: [size: number, along: number, up: number]
}

export const KINDS: Kind[] = [
  {
    name: 'Bigeye scad', cm: [17, 27], weight: [0.0062, 3.15], pull: 11, fast: 2.2, leaps: 0, often: [2, 3, 6],
    body: [[0, 0.004, 0.006, 0.004], [0.04, 0.036, 0.038, 0.026], [0.1, 0.066, 0.072, 0.046], [0.2, 0.098, 0.106, 0.064], [0.34, 0.116, 0.126, 0.072], [0.5, 0.106, 0.116, 0.064], [0.66, 0.074, 0.08, 0.046], [0.8, 0.036, 0.038, 0.026], [0.9, 0.017, 0.017, 0.016], [0.95, 0.018, 0.018, 0.009]],
    fins: [{ side: 1, from: 0.33, to: 0.46, high: [0.01, 0.085, 0.07, 0.035, 0.008], swept: 0.02 }, { side: 1, from: 0.5, to: 0.86, high: [0.015, 0.07, 0.04, 0.03, 0.024, 0.02, 0.012], swept: 0.03 }, { side: -1, from: 0.55, to: 0.86, high: [0.015, 0.055, 0.034, 0.026, 0.022, 0.012], swept: 0.03 }, { side: 2, from: 0.27, to: 0.31, high: [0.17, 0.12, 0.05], swept: 0.12 }],
    tail: [0.13, 0.17, 0.62], eye: [0.036, 0.1, 0.016],
  },
  {
    name: 'Flying fish', cm: [18, 30], weight: [0.0085, 3], pull: 9, fast: 3.2, leaps: 0.5, often: [2, 3, 3],
    body: [[0, 0.006, 0.008, 0.006], [0.04, 0.034, 0.036, 0.03], [0.1, 0.056, 0.058, 0.048], [0.22, 0.074, 0.078, 0.062], [0.4, 0.078, 0.084, 0.066], [0.6, 0.066, 0.072, 0.054], [0.76, 0.044, 0.048, 0.036], [0.88, 0.024, 0.024, 0.02], [0.95, 0.02, 0.02, 0.01]],
    fins: [{ side: 1, from: 0.7, to: 0.86, high: [0.02, 0.06, 0.04, 0.02, 0.01], swept: 0.03 }, { side: -1, from: 0.74, to: 0.86, high: [0.015, 0.045, 0.03, 0.01], swept: 0.03 }, { side: 2, from: 0.24, to: 0.3, high: [0.6, 0.5, 0.36, 0.22, 0.1], swept: 0.3 }, { side: -1, from: 0.58, to: 0.64, high: [0.14, 0.11, 0.05], swept: 0.08 }],
    tail: [0.15, 0.17, 0.66], eye: [0.028, 0.085, 0.016],
  },
  {
    name: 'Oceanic triggerfish', cm: [22, 38], weight: [0.0269, 2.92], pull: 12, fast: 1.5, leaps: 0, often: [6, 3, 0.6],
    body: [[0, 0.018, 0.02, 0.014], [0.04, 0.05, 0.052, 0.03], [0.12, 0.1, 0.11, 0.05], [0.26, 0.17, 0.18, 0.068], [0.4, 0.205, 0.215, 0.07], [0.54, 0.195, 0.2, 0.06], [0.68, 0.14, 0.14, 0.044], [0.8, 0.075, 0.075, 0.028], [0.9, 0.05, 0.05, 0.016], [0.95, 0.054, 0.054, 0.01]],
    fins: [{ side: 1, from: 0.3, to: 0.42, high: [0.11, 0.06, 0.02], swept: 0.03 }, { side: 1, from: 0.52, to: 0.82, high: [0.05, 0.2, 0.15, 0.09, 0.05, 0.03], swept: 0.1 }, { side: -1, from: 0.55, to: 0.82, high: [0.05, 0.19, 0.14, 0.08, 0.04, 0.03], swept: 0.1 }, { side: 2, from: 0.27, to: 0.31, high: [0.08, 0.09, 0.05], swept: 0.05 }],
    tail: [0.14, 0.14, 0.2], eye: [0.024, 0.17, 0.085],
  },
  {
    name: 'Rainbow runner', cm: [38, 75], weight: [0.0135, 2.92], pull: 15, fast: 3.4, leaps: 0.03, often: [3, 4, 1],
    body: [[0, 0.005, 0.006, 0.004], [0.05, 0.03, 0.032, 0.024], [0.12, 0.055, 0.056, 0.04], [0.24, 0.082, 0.084, 0.056], [0.4, 0.094, 0.096, 0.06], [0.56, 0.082, 0.082, 0.052], [0.72, 0.052, 0.052, 0.036], [0.84, 0.026, 0.026, 0.021], [0.91, 0.016, 0.016, 0.015], [0.95, 0.017, 0.017, 0.009]],
    fins: [{ side: 1, from: 0.31, to: 0.41, high: [0.02, 0.045, 0.03, 0.008], swept: 0.02 }, { side: 1, from: 0.42, to: 0.83, high: [0.02, 0.075, 0.035, 0.024, 0.02, 0.018, 0.01], swept: 0.04 }, { side: -1, from: 0.54, to: 0.83, high: [0.015, 0.058, 0.03, 0.02, 0.01], swept: 0.04 }, { side: 2, from: 0.23, to: 0.27, high: [0.1, 0.075, 0.03], swept: 0.07 }],
    tail: [0.155, 0.17, 0.74], eye: [0.017, 0.085, 0.01],
  },
  {
    name: 'Skipjack tuna', cm: [38, 62], weight: [0.0167, 2.948], pull: 19, fast: 4.2, leaps: 0, often: [3, 4, 0.4],
    body: [[0, 0.005, 0.007, 0.005], [0.05, 0.045, 0.045, 0.034], [0.12, 0.082, 0.082, 0.062], [0.25, 0.12, 0.124, 0.09], [0.42, 0.134, 0.138, 0.1], [0.58, 0.116, 0.118, 0.086], [0.72, 0.072, 0.074, 0.056], [0.84, 0.032, 0.032, 0.03], [0.91, 0.013, 0.013, 0.02], [0.95, 0.015, 0.015, 0.008]],
    fins: [{ side: 1, from: 0.32, to: 0.5, high: [0.015, 0.105, 0.06, 0.03, 0.018, 0.006], swept: 0.02 }, { side: 1, from: 0.55, to: 0.66, high: [0.02, 0.07, 0.03, 0.006], swept: 0.07 }, { side: -1, from: 0.6, to: 0.7, high: [0.02, 0.065, 0.03, 0.006], swept: 0.07 }, { side: 2, from: 0.28, to: 0.32, high: [0.13, 0.08, 0.03], swept: 0.08 }],
    tail: [0.175, 0.1, 0.72], eye: [0.018, 0.09, 0.012],
  },
  {
    name: 'Mahi-mahi', cm: [50, 105], weight: [0.0217, 2.786], pull: 17, fast: 4.6, leaps: 0.22, often: [2, 3, 0.4],
    body: [[0, 0.02, 0.018, 0.012], [0.025, 0.066, 0.036, 0.024], [0.07, 0.096, 0.054, 0.036], [0.14, 0.112, 0.072, 0.045], [0.26, 0.114, 0.084, 0.047], [0.42, 0.098, 0.08, 0.041], [0.6, 0.073, 0.064, 0.032], [0.76, 0.046, 0.043, 0.023], [0.88, 0.025, 0.025, 0.015], [0.95, 0.021, 0.021, 0.008]],
    fins: [{ side: 1, from: 0.09, to: 0.88, high: [0.025, 0.085, 0.1, 0.098, 0.09, 0.08, 0.068, 0.055, 0.042, 0.03, 0.02], swept: 0.05 }, { side: -1, from: 0.5, to: 0.88, high: [0.015, 0.045, 0.034, 0.028, 0.024, 0.016], swept: 0.04 }, { side: 2, from: 0.19, to: 0.23, high: [0.12, 0.09, 0.03], swept: 0.08 }, { side: -1, from: 0.2, to: 0.25, high: [0.11, 0.07, 0.02], swept: 0.1 }],
    tail: [0.17, 0.2, 0.82], eye: [0.014, 0.07, 0.012],
  },
]

export interface Fish {
  kind: number
  /** Length in metres and weight in kilograms. */
  long: number
  heavy: number
  /** Which one of its kind it is, 0 to 1. */
  seed: number
}

/** What there is to be caught now. */
export interface Hour {
  hours: number
  /** A lamp on deck draws small fish at night. */
  lamp: boolean
}
/** How much of each kind of light there is: high sun, low sun, night. */
export function lightAt(hours: number): [day: number, low: number, night: number] {
  const from = Math.min(Math.abs(hours - 6.2), Math.abs(hours - 18.4))
  const low = Math.max(0, 1 - from / 1.8)
  const day = hours > 6.2 && hours < 18.4 ? 1 - low : 0
  return [day, low, Math.max(0, 1 - low - day)]
}
export function choose({ hours, lamp }: Hour, chance: () => number = Math.random): Fish {
  const light = lightAt(hours)
  const often = KINDS.map((k, i) => k.often.reduce((sum, v, j) => sum + v * light[j], 0) * (lamp && light[2] > 0.5 && i < 2 ? 2 : 1))
  let dice = chance() * often.reduce((a, b) => a + b)
  let kind = 0
  while (kind < KINDS.length - 1 && (dice -= often[kind]) > 0) kind++
  return made(kind, Math.min(chance(), 0.35 + 0.65 * chance()), chance())
}
/** A fish of this kind: `size` runs from the smallest, 0, to the largest, 1. */
export function made(kind: number, size: number, seed = 0.5): Fish {
  const { cm: [least, most], weight: [a, b] } = KINDS[kind]
  const cm = least + (most - least) * size
  return { kind, long: cm / 100, heavy: (a * cm ** b) / 1000, seed }
}
/** In words, as someone would say it. */
export function described({ kind, long, heavy }: Fish): string {
  const weight = heavy < 1 ? `${Math.round(heavy * 100) * 10} g` : `${heavy.toFixed(1)} kg`
  return `${KINDS[kind].name}, ${Math.round(long * 100)} cm, ${weight}`
}
