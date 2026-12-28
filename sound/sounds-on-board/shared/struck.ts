/*
 * What solid things sound like when they meet.
 *
 * A mug has a few pitches at which its wall can swing, and they follow from its size, how thick it is and what it is
 * made of. So does a table top. When the two meet, how long they touch follows from how fast, how heavy and how soft
 * they are (Hertz, 1882), and only pitches that swing more slowly than that touch are set going: a gentle knock is
 * dull and a hard one bright. How fast each pitch dies tells the ear what the stuff is: glass rings, wood does not.
 */

import { createNoise } from './filters.ts'

interface Stuff {
  /** Stiffness and weight: pascals and kilograms a cubic metre. */
  stiff: number
  heavy: number
  /** Share of the swing that is lost in the stuff itself. */
  loss: number
  /** How far its outside gives way where it is touched, pascals. */
  skin: number
}
const STUFF = {
  china: { stiff: 6e10, heavy: 2400, loss: 0.0035, skin: 5e10 },
  glass: { stiff: 7e10, heavy: 2500, loss: 0.0018, skin: 6e10 },
  steel: { stiff: 1.95e11, heavy: 7800, loss: 0.0025, skin: 1.6e11 },
  brass: { stiff: 1.05e11, heavy: 8500, loss: 0.002, skin: 9e10 },
  mahogany: { stiff: 1.05e10, heavy: 560, loss: 0.02, skin: 1.1e9 },
  teak: { stiff: 1.2e10, heavy: 650, loss: 0.022, skin: 1.4e9 },
  paper: { stiff: 3e9, heavy: 800, loss: 0.12, skin: 2e7 },
  cloth: { stiff: 1e5, heavy: 60, loss: 0.5, skin: 2.5e4 },
  peel: { stiff: 5e6, heavy: 950, loss: 0.25, skin: 4e6 },
  rubber: { stiff: 5e6, heavy: 1100, loss: 0.2, skin: 2.4e7 },
  wax: { stiff: 1e9, heavy: 900, loss: 0.1, skin: 3e8 },
} satisfies Record<string, Stuff>
export type StuffName = keyof typeof STUFF

/** One way something can swing: pitch in Hz, how fast it dies each second, and how much of it there is. */
export type Mode = [pitch: number, decay: number, loud: number]
export interface Voice {
  stuff: StuffName
  modes: Mode[]
  /** Rustle of cloth or pages, 0 to 1. */
  rustle: number
  /** Stands on a flat bottom, so it rattles a little when it is put down. */
  flat: boolean
  weight: number
}

/** A small thing moves little air at low pitches: it only sounds well from where a wave is no longer than it is round. */
function carries(pitch: number, size: number): number {
  const k = ((2 * Math.PI * pitch * size) / 343) ** 2
  return k / (1 + k)
}
/** How fast a pitch dies in this stuff, with what the thing loses to what holds it or stands under it. */
const dies = (stuff: Stuff, pitch: number, held: number) => Math.PI * pitch * stuff.loss + held

/** The wall of a mug, bowl or bottle, bending into an oval, a triangle and so on (Rayleigh). `firm` counts its bottom and curves. */
function wall(name: StuffName, radius: number, thick: number, firm: number, held: number, count = 5): Mode[] {
  const s = STUFF[name]
  const base = Math.sqrt((s.stiff * thick * thick) / (12 * s.heavy * radius ** 4)) / (2 * Math.PI)
  const out: Mode[] = []
  for (let n = 2; n < 2 + count; n++) {
    const pitch = base * firm * ((n * (n * n - 1)) / Math.sqrt(n * n + 1)) ** (1 / Math.sqrt(firm))
    if (pitch > 15000) break
    // A handle or a flaw makes two pitches of each, close together.
    out.push([pitch, dies(s, pitch, held), 1 / (n - 1)], [pitch * 1.028, dies(s, pitch, held), 0.6 / (n - 1)])
  }
  return out.map(([f, d, a]) => [f, d, a * carries(f, radius)])
}
/** A board, by its length, width and thickness, lying free or fixed along its edges. */
function board(name: StuffName, long: number, wide: number, thick: number, held: number, most = 14): Mode[] {
  const s = STUFF[name]
  const c = Math.sqrt(s.stiff / s.heavy)
  const out: Mode[] = []
  // Along the grain wood is far stiffer than across it.
  const across = name === 'mahogany' || name === 'teak' ? 0.28 : 1
  for (let m = 0; m < 6; m++) {
    for (let n = 0; n < 5; n++) {
      if (m + n === 0) continue
      const pitch = 0.4534 * c * thick * Math.hypot(((m + 0.5) / long) ** 2, across * ((n + 0.35) / wide) ** 2) * 1.4
      if (pitch > 9000 || pitch < 25) continue
      out.push([pitch, dies(s, pitch, held), carries(pitch, Math.sqrt(long * wide) / 2) / (0.6 + 0.4 * (m + n))])
    }
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, most)
}
const voice = (stuff: StuffName, weight: number, modes: Mode[], flat = false, rustle = 0): Voice => ({ stuff, modes, rustle, flat, weight })

const book: Voice = voice('paper', 0.35, [[165, 95, 0.5], [290, 140, 0.4], [520, 230, 0.22]], true, 0.35)
const cushion: Voice = voice('cloth', 0.6, [[70, 80, 0.12]], false, 1)
/** Everything loose on board, by the start of its name. Metres and kilograms. */
const LOOSE: Record<string, Voice> = {
  mug: voice('china', 0.34, wall('china', 0.041, 0.0045, 1.7, 24), true),
  cup: voice('china', 0.19, wall('china', 0.038, 0.003, 1.9, 20), true),
  bowl: voice('china', 0.42, wall('china', 0.12, 0.005, 6, 12), true),
  jar: voice('glass', 0.38, wall('glass', 0.04, 0.0032, 1.6, 30), true),
  bottle: voice('glass', 0.9, wall('glass', 0.038, 0.0032, 1.45, 26), true),
  amber: voice('glass', 0.65, wall('glass', 0.034, 0.0028, 1.45, 24), true),
  kettle: voice('steel', 1.3, [...wall('steel', 0.09, 0.0009, 9, 22, 4), ...board('steel', 0.15, 0.15, 0.0012, 20, 8)].map(([f, d, a]) => [f, d, a * 0.45]), true),
  lemon: voice('peel', 0.11, [[210, 120, 0.3], [390, 190, 0.2]]),
  book, magazine: voice('paper', 0.18, [[240, 160, 0.12]], true, 1),
  binoculars: voice('rubber', 0.78, [[320, 90, 0.5], [760, 140, 0.3], [1850, 160, 0.12]], true),
  pencil: voice('mahogany', 0.007, [[1500, 70, 1.6], [3900, 170, 1.1], [7200, 340, 0.6]]),
  candle: voice('wax', 0.42, [[260, 130, 0.4], [610, 190, 0.3]], true),
  cushion, pillow: cushion,
}
/** What they land on. Boards that are part of the boat lose more of their swing, to everything they are screwed to. */
const UNDER = {
  table: voice('mahogany', 9, board('mahogany', 1.08, 0.52, 0.035, 26)),
  counter: voice('mahogany', 12, board('mahogany', 1.5, 0.55, 0.03, 42)),
  sole: voice('teak', 20, [[84, 34, 0.9], ...board('teak', 0.45, 0.6, 0.02, 48)] as Mode[]),
  deck: voice('teak', 30, [[58, 30, 0.8], [112, 42, 0.7], ...board('teak', 0.36, 0.7, 0.03, 62)] as Mode[]),
  roof: voice('teak', 25, [[74, 26, 1], [138, 38, 0.8], ...board('teak', 0.45, 0.9, 0.022, 45)] as Mode[]),
  steps: voice('mahogany', 8, [[120, 40, 0.8], ...board('mahogany', 0.66, 0.26, 0.028, 40)] as Mode[]),
  side: voice('teak', 25, [[96, 45, 0.8], ...board('teak', 0.4, 0.3, 0.025, 60)] as Mode[]),
  door: voice('mahogany', 14, [[68, 26, 1], ...board('mahogany', 1.7, 0.7, 0.03, 34)] as Mode[]),
  cupboard: voice('mahogany', 3, [[150, 46, 0.8], ...board('mahogany', 0.4, 0.35, 0.016, 40)] as Mode[]),
  metal: voice('steel', 6, [...board('steel', 0.5, 0.5, 0.0012, 30, 14), ...board('steel', 0.34, 0.34, 0.003, 24, 6)].map(([f, d, a]) => [f, d, a * 0.7])),
  china: voice('china', 0.4, wall('china', 0.1, 0.005, 4, 20)),
  cushion,
} satisfies Record<string, Voice>
export type Under = keyof typeof UNDER

export const thing = (name: string): Voice => LOOSE[Object.keys(LOOSE).find((k) => name.replace(/^(loose|part)-/, '').startsWith(k)) ?? ''] ?? book
export const under = (name: Under): Voice => UNDER[name]
export const NAMES = Object.keys(LOOSE)

/** Seconds that two things touch. */
export function touches(a: Voice, b: Voice, speed: number): number {
  const give = 1 / (1 / STUFF[a.stuff].skin + 1 / STUFF[b.stuff].skin)
  // Things land on an edge and turn, so only about a third of their weight is behind the touch.
  const mass = 0.35 / (1 / a.weight + 1 / b.weight)
  return Math.min(0.05, 2.9 * ((mass * mass) / (0.02 * give * give * Math.max(0.05, speed))) ** 0.2)
}
/** How much of a push this long is felt at a pitch: that of half a wave. */
export function felt(pitch: number, long: number): number {
  const x = 2 * pitch * long
  return Math.abs(x - 1) < 0.02 ? Math.PI / 4 : Math.abs(Math.cos((Math.PI * x) / 2) / (1 - x * x))
}

const some = (much: number) => 1 + (Math.random() * 2 - 1) * much
let seeds = 1

/** Adds a pitch that dies out to what is already there, from this sample on. */
export function ring(into: Float32Array, rate: number, from: number, pitch: number, decay: number, loud: number, rise = 0.0002, glide = 0) {
  if (loud < 1e-5 || pitch > rate * 0.45) return
  const n = Math.min(into.length, from + Math.ceil((Math.log(loud / 2e-5) / decay) * rate))
  const w = (2 * Math.PI * pitch) / rate
  const r = Math.exp(-decay / rate)
  const soft = 1 / Math.max(1, rise * rate)
  let [p, q, up] = [0, loud, 0]
  let [c, s] = [Math.cos(w) * r, Math.sin(w) * r]
  for (let i = from; i < n; i++) {
    if (glide && (i - from) % 32 === 0) {
      const g = w * (1 + (glide * (i - from)) / rate)
      ;[c, s] = [Math.cos(g) * r, Math.sin(g) * r]
    }
    const t = p * c + q * s
    q = q * c - p * s
    p = t
    if (up < 1) up += soft
    into[i] += p * (up < 1 ? up * up * (3 - 2 * up) : 1)
  }
}
/** Adds a breath of noise between two pitches, which rises and dies. */
export function breath(into: Float32Array, rate: number, from: number, low: number, high: number, rise: number, fall: number, loud: number) {
  const noise = createNoise(seeds++)
  const [a, b] = [1 - Math.exp((-2 * Math.PI * high) / rate), 1 - Math.exp((-2 * Math.PI * low) / rate)]
  const n = Math.min(into.length, from + Math.ceil((rise + fall * 7) * rate))
  let [x, y, z] = [0, 0, 0]
  for (let i = from; i < n; i++) {
    const t = (i - from) / rate
    x += (noise() - x) * a
    y += (x - y) * a
    z += (y - z) * b
    into[i] += (y - z) * loud * (t < rise ? t / rise : Math.exp((rise - t) / fall))
  }
}

/** Something hits something: metres a second, and which share of the sound of each is heard. */
export function strike(rate: number, a: Voice, b: Voice, speed: number, shares: [number, number] = [1, 1]): Float32Array {
  const long = touches(a, b, speed)
  const ringing = Math.min(1.6, Math.max(0.09, ...[a, b].flatMap((v) => v.modes.map((m) => 5 / m[1]))))
  const out = new Float32Array(Math.ceil((ringing + 0.12) * rate))
  const push = Math.min(1.5, Math.sqrt(Math.min(a.weight, b.weight))) * speed ** 0.85
  const hits: [number, number][] = [[0, 1]]
  // A flat bottom does not land all at once.
  if (a.flat && speed > 0.12) for (let k = 0, t = 0; k < 3; k++) hits.push([(t += 0.006 + 0.022 * Math.random()), (0.5 - 0.13 * k) * Math.random()])
  for (const [after, much] of hits) {
    const from = Math.round(after * rate)
    ;[a, b].forEach((v, which) => {
      const off = some(0.015)
      for (const [f, d, l] of v.modes) ring(out, rate, from, f * off, d, l * push * much * shares[which] * felt(f, long) * some(0.35) * (which ? 0.35 : 1.1), Math.min(0.004, long * 0.5))
    })
    // The touch itself: a tick when both are hard, a pat when one is soft.
    const sharp = Math.min(9000, 0.6 / long)
    breath(out, rate, from, sharp * 0.25, sharp, long * 0.3, Math.max(0.0008, long * 0.8), push * much * 0.35)
  }
  const rustle = Math.max(a.rustle, b.rustle * 0.7)
  if (rustle) breath(out, rate, 0, 700, 4200, 0.008, 0.035, rustle * push * 0.3)
  // Ears turn themselves down for very loud knocks.
  let most = 0
  for (const v of out) most = Math.max(most, Math.abs(v))
  if (most > 0.6) {
    const less = (0.6 / most) ** 0.65
    for (let i = 0; i < out.length; i++) out[i] *= less
  }
  return out
}

/** A step: the heel, then the ball of the foot, in soft shoes. */
export function step(rate: number, floor: Under, hurry: number): Float32Array {
  const on = UNDER[floor]
  const out = new Float32Array(Math.ceil(0.55 * rate))
  const shoe: Voice = { stuff: 'rubber', modes: [], rustle: 0, flat: false, weight: 2.2 }
  const apart = (hurry > 0.5 ? 0.075 : 0.13) * some(0.2)
  for (const [after, speed, much] of [[0, 0.42 + 0.35 * hurry, 1], [apart, 0.3 + 0.2 * hurry, 0.5]]) {
    const from = Math.round(after * rate)
    const long = touches(shoe, on, speed) * (after ? 1.5 : 1)
    const off = some(0.05)
    for (const [f, d, l] of on.modes) ring(out, rate, from, f * off, d, l * speed * much * felt(f, long) * some(0.4) * 1.15, 0.003)
    breath(out, rate, from, 90, 700, 0.003, 0.014, 0.42 * speed * much)
  }
  // The sole rubs a little as it lets go.
  breath(out, rate, Math.round((apart + 0.05) * rate), 1400, 5200, 0.03, 0.03, 0.016 * some(0.6) * (floor === 'cushion' ? 3 : 1))
  return out
}

/** Wood that is bent until it slips, over and over: a creak. `slow` is about how many slips a second it starts with. */
export function creak(rate: number, slow: number, long: number): Float32Array {
  const out = new Float32Array(Math.ceil((long + 0.2) * rate))
  const body = [310, 520, 790, 1240, 1900, 2700].map((f) => f * some(0.18))
  const bend = some(0.6)
  for (let t = 0; t < long;) {
    const along = t / long
    const much = Math.sin(Math.PI * along) ** 0.7 * some(0.4)
    body.forEach((f, k) => ring(out, rate, Math.round(t * rate), f, 90 + f * 0.09, (much * 0.09) / (1 + 0.45 * k)))
    t += (1 / (slow * (1 + bend * along))) * some(0.12)
  }
  return out
}

/** A switch: the spring gives way, and a moment later the lever meets its stop. */
export function click(rate: number, size: 'switch' | 'knob' | 'lever' | 'key'): Float32Array {
  const out = new Float32Array(Math.ceil(0.22 * rate))
  const [after, loud, low] = { switch: [0.013, 1, 1], knob: [0.008, 0.55, 1.25], lever: [0.03, 1.5, 0.45], key: [0.045, 0.8, 1.1] }[size]
  for (const [t, much] of [[0, 0.45], [after * some(0.2), 1]]) {
    const from = Math.round(t * rate)
    for (const [f, d, a] of [[2750, 420, 0.12], [4300, 520, 0.1], [6900, 760, 0.06], [980, 260, 0.13], [520, 170, 0.11], [235, 110, 0.1]]) ring(out, rate, from, f * low * some(0.03), d * (0.4 + 0.6 * low), a * much * loud, 0.0001)
    breath(out, rate, from, 1500, 8000, 0.0003, 0.0012, 0.22 * much * loud)
  }
  return out
}

/** The wipers go over once: a small motor behind its gears, rubber on glass, and a knock where they turn round. */
export function wipe(rate: number, long: number): Float32Array {
  const out = new Float32Array(Math.ceil((long + 0.25) * rate))
  const hiss = new Float32Array(out.length)
  breath(hiss, rate, 0, 500, 3400, 0.01, 1000, 0.34)
  const hum = 96 * some(0.012)
  const grips = 0.3 + 0.7 * Math.random()
  let [turn, squeak] = [Math.random(), 0]
  for (let i = 0; i < long * rate; i++) {
    const t = i / rate / long
    // Quickest halfway; there the motor also has the lightest work.
    const quick = Math.sin(Math.PI * t)
    turn += (hum * (0.94 + 0.08 * quick)) / rate
    squeak += (430 + 170 * quick) / rate
    const w = 2 * Math.PI * turn
    out[i] = 0.035 * Math.min(1, t * 12, (1 - t) * 12) * (Math.sin(w) + 0.55 * Math.sin(2 * w + 1) + 0.4 * Math.sin(5 * w) * (1 + 0.4 * Math.sin(w / 3)) + 0.22 * Math.sin(11 * w))
    out[i] += hiss[i] * quick ** 1.5 + 0.012 * grips * Math.max(0, quick - 0.86) * 7 * Math.sin(2 * Math.PI * squeak) * (1 + Math.sin(w * 0.7))
  }
  const end = Math.round((long - 0.02) * rate)
  for (const [f, d, a] of [[118, 60, 0.16], [265, 85, 0.1], [610, 140, 0.05], [1450, 260, 0.02]]) ring(out, rate, end, f * some(0.04), d, a * some(0.2), 0.002)
  return out
}

/** The clock on the bulkhead: an escapement in a brass case screwed to wood. */
export function tick(rate: number, tock: boolean): Float32Array {
  const out = new Float32Array(Math.ceil(0.12 * rate))
  const off = tock ? 0.93 : 1
  for (const [t, a] of [[0, 1], [0.009, 0.4], [0.017, 0.25]]) for (const [f, d, l] of [[3600, 520, 0.05], [5150, 640, 0.045], [1480, 260, 0.04], [610, 190, 0.035]]) ring(out, rate, Math.round(t * rate), f * off, d, l * a, 0.0001)
  return out
}

/** Something that slides or rolls: many small knocks of its roughness, as a loop. */
export function rub(rate: number, a: Voice, b: Voice, rolls: boolean): Float32Array {
  const long = 2
  const out = new Float32Array(long * rate)
  const spare = new Float32Array(Math.ceil((long + 0.4) * rate))
  const many = rolls ? 70 : 420
  for (let k = 0; k < many * long; k++) {
    const from = Math.floor(Math.random() * long * rate)
    const turn = rolls ? 0.55 + 0.45 * Math.sin((2 * Math.PI * 3 * from) / rate) : 1
    const much = Math.random() ** 3 * turn
    for (const v of [a, b]) {
      const m = v.modes[Math.floor(Math.random() * Math.min(8, v.modes.length))]
      if (m) ring(spare, rate, from, m[0] * some(0.05), m[1] * 1.6 + 30, m[2] * much * 0.16, 0.0006)
    }
  }
  breath(spare, rate, 0, rolls ? 60 : 500, rolls ? 300 : 3200, 0.01, 1000, 0.05)
  // What rings on past the end is heard at the beginning, so the loop has no seam.
  for (let i = 0; i < spare.length; i++) out[i % out.length] += spare[i]
  return out
}
