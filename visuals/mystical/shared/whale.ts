/*
 * A whale made of stars: the shape of a humpback, from numbers, and its way round the boat. Lengths are shares of the
 * whale's own; its nose points to -z and up is y. Needs no browser.
 */

/** Metres from nose to tail: four times a real one. */
export const LONG = 58
/** What bends with what: the body, a fin on either side, or the tail. */
export const PARTS = { body: 0, port: 1, starboard: 2 } as const
export const SHOULDER = { x: 0.07, y: -0.035, z: -0.1 }

/** From nose to tail: how far back, half its width, half its height, and how high its middle lies. */
const RINGS: [number, number, number, number][] = [
  [-0.35, 0.004, 0.004, 0.004], [-0.338, 0.024, 0.016, 0.002], [-0.31, 0.041, 0.031, -0.003], [-0.26, 0.058, 0.05, -0.012], [-0.2, 0.072, 0.068, -0.019], [-0.12, 0.083, 0.083, -0.021], [-0.03, 0.087, 0.088, -0.016],
  [0.06, 0.082, 0.082, -0.008], [0.16, 0.068, 0.07, 0], [0.27, 0.047, 0.054, 0.006], [0.37, 0.029, 0.04, 0.009], [0.46, 0.017, 0.029, 0.01], [0.54, 0.012, 0.019, 0.009], [0.6, 0.009, 0.011, 0.008], [0.625, 0.002, 0.004, 0.008],
]
function ring(z: number): [number, number, number] {
  let i = 1
  while (i < RINGS.length - 1 && RINGS[i][0] < z) i++
  const [a, b] = [RINGS[i - 1], RINGS[i]]
  const f = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])))
  const g = f * f * (3 - 2 * f) * 0.4 + f * 0.6
  return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * g) as [number, number, number]
}
/** A place on the skin. `turn` is 0 on the starboard side and a quarter round on the back. */
function skin(z: number, turn: number): [number, number, number] {
  const [w, h, y] = ring(z)
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  // The throat is fuller than the back.
  const full = s < 0 ? 1 + 0.12 * Math.max(0, 1 - Math.abs(z + 0.16) / 0.2) : 1
  // And the small fin far back.
  const fin = s > 0.96 ? 0.03 * Math.max(0, 1 - Math.abs(z - 0.215) / 0.045) : 0
  return [w * c, y + h * s * full + fin, z]
}
/** A long fin, as far out as a third of the whale. `u` runs to its tip, `v` from front to back. */
function flipper(side: number, u: number, v: number): [number, number, number] {
  const wide = 0.074 * (1 - 0.55 * u) * Math.sqrt(Math.max(0, 1 - u ** 5)) + 0.003
  // Knobs along the front, as only humpbacks have.
  const front = SHOULDER.z + 0.03 + 0.11 * u + 0.05 * u * u - 0.004 * Math.sin(u * 40) * (1 - v)
  return [side * (SHOULDER.x + 0.34 * u), SHOULDER.y - 0.05 * u, front + (v - 0.5) * wide]
}
/** Half of the tail. */
function fluke(side: number, u: number, v: number): [number, number, number] {
  const front = 0.585 + 0.072 * u ** 1.35
  const back = 0.632 + 0.028 * Math.sin(u * Math.PI * 0.9) + 0.03 * u ** 3
  return [side * 0.185 * u, 0.008 + 0.004 * u, front + (Math.max(front, back) - front) * v]
}

function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

/** Six numbers for each star: place, part, size, and a number of its own. Lines join two stars each. */
export const STAR = 6
/** Eight for each corner of the skin: place, which way it faces, part, and how solid it is. */
export const CORNER = 8

export function whale() {
  const chance = random(27)
  const stars: number[] = []
  const add = (at: [number, number, number], part: number, size: number) => stars.push(...at, part, size, chance()) / STAR - 1
  const lines: number[] = []

  // Bright ones first: the figure that people would have seen in it.
  const { body, port, starboard } = PARTS
  const big = (z: number, turn: number, size = 1) => add(skin(z, turn), body, size)
  const up = Math.PI / 2
  const nose = add(skin(-0.35, 0), body, 1.1)
  const back = [-0.27, -0.15, -0.01, 0.12, 0.215, 0.34, 0.47, 0.585].map((z, i) => big(z, up, i === 4 ? 1.25 : 0.9))
  const belly = [-0.28, -0.17, -0.04, 0.1, 0.25, 0.42].map((z) => big(z, -up, 0.85))
  const join = (list: number[]) => list.forEach((s, i) => i && lines.push(list[i - 1], s))
  join([nose, ...back])
  join([nose, ...belly, back[7]])
  for (const side of [1, -1]) {
    const face = (z: number, turn: number, size = 1) => big(z, side > 0 ? turn : Math.PI - turn, size)
    const eye = face(-0.215, -0.25, 1.5)
    const jaw = face(-0.29, -0.15, 0.7)
    join([nose, jaw, eye, belly[1]])
    join([eye, back[1]])
    const which = side > 0 ? starboard : port
    const fin = [0.02, 0.3, 0.62, 0.97].map((u, i) => add(flipper(side, u, i % 2 ? 0.1 : 0.4), which, 0.95))
    const behind = [0.7, 0.35].map((u) => add(flipper(side, u, 0.95), which, 0.6))
    join([belly[1], ...fin, ...behind, fin[0]])
    const tail = [add(fluke(side, 0.5, 0), body, 0.8), add(fluke(side, 1, 0.5), body, 1.3), add(fluke(side, 0.45, 1), body, 0.7)]
    join([back[7], ...tail, back[7]])
  }

  // Then dust: along the pleats of the throat, on the edges of the fins, and all over.
  for (let line = 0; line < 13; line++) {
    const turn = -up + ((line - 6) / 6) * 1.15
    for (let i = 0; i < 46; i++) {
      const z = -0.325 + 0.36 * ((i + 0.6 * chance()) / 46)
      add(skin(z, turn), body, 0.16 + 0.16 * chance())
    }
  }
  // As many where it is thick as its size asks for, or the thin tail would shine brightest.
  for (let i = 0; i < 1500;) {
    const z = -0.35 + 0.96 * chance()
    if (chance() > ring(z)[1] / 0.088) continue
    add(skin(z, chance() * 2 * Math.PI), body, 0.1 + 0.32 * chance() ** 4)
    i++
  }
  for (let i = 0; i < 260; i++) add(skin(-0.33 + 0.93 * chance(), up + (chance() - 0.5) * 0.35), body, 0.14 + 0.3 * chance() ** 3)
  for (const side of [1, -1]) {
    for (let i = 0; i < 150; i++) {
      const edge = chance() < 0.6
      add(flipper(side, chance(), edge ? (chance() < 0.6 ? 0 : 1) : chance()), side > 0 ? starboard : port, 0.1 + 0.28 * chance() ** 3)
    }
    for (let i = 0; i < 110; i++) {
      const edge = chance() < 0.6
      add(fluke(side, chance(), edge ? (chance() < 0.5 ? 0 : 1) : chance()), body, 0.1 + 0.28 * chance() ** 3)
    }
  }

  const corners: number[] = []
  const index: number[] = []
  const corner = (at: [number, number, number], n: number[], part: number, solid: number) => corners.push(...at, ...n, part, solid) / CORNER - 1
  const [along, around] = [44, 20]
  for (let i = 0; i <= along; i++) {
    const z = -0.35 + 0.975 * (i / along) ** 1.15
    const slope = (ring(z + 0.004)[1] - ring(z - 0.004)[1]) / 0.008
    for (let j = 0; j <= around; j++) {
      const turn = (j / around) * 2 * Math.PI
      const n = [Math.cos(turn), Math.sin(turn), -slope]
      const size = Math.hypot(...n)
      const at = corner(skin(z, turn), n.map((v) => v / size), body, 1)
      if (i && j) index.push(at, at - 1, at - around - 1, at - 1, at - around - 2, at - around - 1)
    }
  }
  const sheet = (place: (u: number, v: number) => [number, number, number], part: number) => {
    const [out, deep] = [12, 4]
    for (let i = 0; i <= out; i++) {
      for (let j = 0; j <= deep; j++) {
        const at = corner(place(i / out, j / deep), [0, 1, 0], part, 0)
        if (i && j) index.push(at, at - 1, at - deep - 1, at - 1, at - deep - 2, at - deep - 1)
      }
    }
  }
  for (const side of [1, -1]) {
    sheet((u, v) => flipper(side, u, v), side > 0 ? starboard : port)
    sheet((u, v) => fluke(side, u, v), body)
  }
  return { stars: new Float32Array(stars), lines: new Uint16Array(lines), corners: new Float32Array(corners), index: new Uint16Array(index) }
}

export interface Swimming {
  /** From the boat, in the world's directions. */
  at: [number, number, number]
  heading: number
  /** Nose up, and leaning into its turn. */
  pitch: number
  bank: number
  /** Where it is in the beat of its tail, and how strongly it beats. */
  beat: number
  strong: number
  /** How much its back is curved sideways. */
  bend: number
}

const ROUND = 170
/** Where it is after so many seconds: once round the boat in about three minutes, and on every round down into the sea and out again. */
function way(t: number): [number, number, number] {
  const a = (t / ROUND) * 2 * Math.PI
  const far = 88 + 22 * Math.sin(a * 0.618 + 0.6)
  return [Math.sin(a) * far, 27 + 41 * Math.sin(a + 0.35) + 5 * Math.sin(a * 2.3), -Math.cos(a) * far]
}
/** The second of its round at which it is left of the middle of the view, low, and about to climb across it. */
export const START = -12

/** `turned` is the way that someone faced when it began. */
export function swim(t: number, turned: number): Swimming {
  const [p, q, r] = [way(t - 0.5), way(t), way(t + 0.5)]
  const go = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]
  const flat = Math.hypot(go[0], go[2])
  const heading = Math.atan2(-go[0], -go[2])
  const [c, s] = [Math.cos(turned), Math.sin(turned)]
  const beat = t * ((2 * Math.PI) / 7.5)
  return {
    at: [q[0] * c + q[2] * s, q[1], -q[0] * s + q[2] * c],
    heading: heading + turned,
    pitch: Math.atan2(go[1], flat),
    bank: -0.3,
    beat,
    // It beats harder when it climbs, and glides downwards.
    strong: 0.055 + 0.03 * Math.max(0, Math.sin(Math.atan2(go[1], flat)) * 2),
    bend: -0.16,
  }
}
