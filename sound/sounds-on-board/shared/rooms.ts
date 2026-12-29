/*
 * Where on board someone listens, how sound finds its way there from another place, and how each cabin echoes.
 *
 * Sound goes through an open door almost whole. Through a shut one, or through planks, mostly the deep part comes
 * across: a wall twice as heavy, or a pitch twice as high, lets through half as much.
 *
 * What fills the air outside is much softer inside, even through an open door: only what meets the opening gets in, and
 * curtains, cushions and thin boards swallow it. For an opening of S square metres into a cabin that swallows as much as
 * A square metres of nothing would, that is S / A of its power: about 8 dB less through a wheelhouse door, 13 through
 * the hatch. Shut wood and glass of this thickness take away 20 to 25.
 */

import type { Vector } from '../../../aboard/walking-on-deck/shared/model.ts'
import { deckAt, halfAt, LENGTH } from '../../../aboard/walking-on-deck/shared/hull.ts'
import { createNoise } from './filters.ts'

export type Space = 'out' | 'house' | 'fore' | 'aft' | 'bilge' | 'sea' | 'water'
const SPACES: Space[] = ['out', 'house', 'fore', 'aft', 'bilge', 'sea', 'water']

/** Which space a place on board is in. */
export function spaceOf([x, y, z]: Vector): Space {
  const f = -z
  // Beside the bow, in the water, is not in the cabin behind the planks.
  const s = f / (LENGTH / 2)
  if (Math.abs(x) < 1.65 && f > -5.5 && f < 6.1 && (y > deckAt(s) || Math.abs(x) < halfAt(s, Math.max(-0.2, y)) + 0.05)) {
    if (f > -1.56 && f < 2.36 && Math.abs(x) < 1.14 && y > 0.42 && y < 2.65) return 'house'
    if (f >= 2.36 && y < 1.36) return 'fore'
    if (f <= -1.56 && y < 1.62) return 'aft'
    // On the stairs, below the floor of the wheelhouse.
    if (y <= 0.42) return f > 0.4 ? 'fore' : 'aft'
  }
  return 'out'
}

/** A way from one space to another: the opening, how open it is, and what a wall or a shut door still lets through. */
interface Gap {
  between: [Space, Space]
  at: Vector
  open(): number
  /** Share of the loudness that comes through when it is shut, and up to which pitch. */
  shut: [number, number]
  /** The same for what comes in from outside, and the share that comes in when it is open. */
  into?: [number, number, number]
}
export interface Way {
  /** Share of the loudness that arrives, the pitch above which it is dulled, and where it seems to come from. */
  much: number
  dull: number
  from: Vector | null
}

export function createRooms(open: (name: string) => number) {
  const gaps: Gap[] = [
    { between: ['out', 'house'], at: [-1.12, 1.4, -0.55], open: () => open('door-port'), shut: [0.2, 800], into: [0.09, 700, 0.42] },
    { between: ['out', 'house'], at: [1.12, 1.4, -0.55], open: () => open('door-starboard'), shut: [0.2, 800], into: [0.09, 700, 0.42] },
    { between: ['house', 'fore'], at: [0.66, 0.75, -2.36], open: () => 0.8, shut: [0.2, 700] },
    { between: ['house', 'aft'], at: [-0.72, 0.75, 1.5], open: () => 0.8, shut: [0.2, 700] },
    { between: ['out', 'fore'], at: [0, 1.4, -4.35], open: () => open('hatch'), shut: [0.14, 650], into: [0.06, 600, 0.25] },
    { between: ['out', 'aft'], at: [0, 1.5, 3.5], open: () => 0, shut: [0.13, 600], into: [0.06, 550, 0.06] },
    // The engines lie under the floor of the wheelhouse, behind boards with matting under them.
    { between: ['bilge', 'house'], at: [0, 0.45, -0.4], open: () => 0, shut: [0.36, 1100] },
    { between: ['bilge', 'fore'], at: [0, -0.2, -2.4], open: () => 0, shut: [0.24, 620] },
    { between: ['bilge', 'aft'], at: [0, -0.1, 1.6], open: () => 0, shut: [0.26, 650] },
    { between: ['bilge', 'out'], at: [0, 0.9, -0.4], open: () => 0, shut: [0.1, 420] },
    // The propellers and the blows of the waves shake the hull itself.
    { between: ['sea', 'fore'], at: [0, -0.3, -4], open: () => 0, shut: [0.55, 900] },
    { between: ['sea', 'aft'], at: [0, -0.2, 3.6], open: () => 0, shut: [0.55, 900] },
    { between: ['sea', 'house'], at: [0, 0.4, 0], open: () => 0, shut: [0.16, 500] },
    { between: ['sea', 'out'], at: [0, 0, 0], open: () => 1, shut: [1, 20000] },
    // Water that laps and runs along the planks: three centimetres of wood, with frames and lining boards behind them.
    { between: ['water', 'fore'], at: [0, -0.3, -4], open: () => 0, shut: [0.2, 480] },
    { between: ['water', 'aft'], at: [0, -0.2, 3.6], open: () => 0, shut: [0.2, 480] },
    { between: ['water', 'house'], at: [0, 0.4, 0], open: () => 0, shut: [0.06, 380] },
    { between: ['water', 'out'], at: [0, 0, 0], open: () => 1, shut: [1, 20000] },
  ]
  const ways = new Map<Space, Way>(SPACES.map((s) => [s, { much: 0, dull: 20000, from: null }]))
  return {
    /** Works out the best way from every space to this one. */
    listen(to: Space) {
      for (const [space, way] of ways) Object.assign(way, space === to ? { much: 1, dull: 20000, from: null } : { much: 0, dull: 20000, from: null })
      // Three rounds are enough for the longest way there is.
      for (let round = 0; round < 3; round++) {
        for (const g of gaps) {
          const e = Math.min(1, Math.max(0, g.open())) ** 0.6
          for (const [a, b] of [g.between, [g.between[1], g.between[0]] as [Space, Space]]) {
            const beyond = ways.get(b)!
            const here = ways.get(a)!
            // What is heard over the sea has not been under it.
            if (a === 'out' && (b === 'sea' || b === 'water')) continue
            // `here` is where the sound sets out, `beyond` is one step nearer to the listener.
            const [least, pitch, most] = a === 'out' && g.into ? g.into : [...g.shut, Math.max(0.85, g.shut[0])]
            const much = least + (most - least) * e
            const dull = pitch * (16000 / pitch) ** e
            if (beyond.much * much > here.much * 1.001 && a !== to) Object.assign(here, { much: beyond.much * much, dull: Math.min(beyond.dull, dull), from: beyond.from ?? g.at })
          }
        }
      }
      return ways
    },
  }
}

/** Inner size of each cabin, m, and seconds that deep, middle and high sounds need to die in it. Curtains and cushions swallow the high ones. */
const CABINS: Record<'house' | 'fore' | 'aft', { size: Vector; dies: Vector }> = {
  house: { size: [2.2, 2.1, 3.9], dies: [0.34, 0.24, 0.17] },
  fore: { size: [2.7, 1.75, 3.6], dies: [0.3, 0.2, 0.13] },
  aft: { size: [2.6, 1.8, 3.9], dies: [0.26, 0.16, 0.1] },
}
/** The echo of a cabin, for the left and the right ear: the first bounces off its walls one by one, then the rest as a blur. */
export function echo(rate: number, cabin: keyof typeof CABINS): [Float32Array, Float32Array] {
  const { size, dies } = CABINS[cabin]
  const noise = createNoise(cabin.length * 733 + 5)
  const out: [Float32Array, Float32Array] = [new Float32Array(Math.ceil(0.36 * rate)), new Float32Array(Math.ceil(0.36 * rate))]
  // Someone standing a little off the middle, hearing something nearby, and its mirror images in the walls.
  const [ear, mouth] = [size.map((s) => s * 0.44), [size[0] * 0.62, size[1] * 0.55, size[2] * 0.3]]
  for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
    const bounces = Math.abs(i) + Math.abs(j) + Math.abs(k)
    if (!bounces || bounces > 4) continue
    const at = [i, j, k].map((n, a) => (n % 2 ? size[a] * (n + 1) - mouth[a] : size[a] * n + mouth[a]) - ear[a])
    const far = Math.hypot(...at)
    const much = (0.72 ** bounces * (noise() > 0 ? 1 : -1)) / Math.max(1, far)
    for (const side of [0, 1]) {
      const s = Math.round(((far + (side ? -0.09 : 0.09) * (at[0] / far)) / 343) * rate)
      const louder = 1 + (side ? 0.45 : -0.45) * (at[0] / far)
      // Every bounce also blurs it a little.
      for (let b = 0; b <= bounces * 2; b++) if (s + b < out[side].length) out[side][s + b] += (much * louder) / (1 + bounces)
    }
  }
  const [low, high] = [1 - Math.exp((-2 * Math.PI * 350) / rate), 1 - Math.exp((-2 * Math.PI * 2800) / rate)]
  for (const side of [0, 1]) {
    let [a, b] = [0, 0]
    for (let n = 0; n < out[side].length; n++) {
      const t = n / rate
      const w = noise()
      a += (w - a) * low
      b += (w - b) * high
      const [deep, middle, bright] = [a, b - a, w - b].map((v, i) => v * 10 ** ((-3 * t) / dies[i]))
      out[side][n] += (deep * 2.2 + middle + bright * 0.6) * 0.075 * Math.min(1, Math.max(0, (t - 0.006) / 0.012)) * Math.min(1, (out[side].length - n) / 800)
    }
  }
  // The same loudness for each, so that a cabin changes the colour and not the volume.
  const all = Math.sqrt(out.reduce((sum, o) => sum + o.reduce((s, v) => s + v * v, 0), 0) / 2)
  return out.map((o) => o.map((v) => v / all)) as [Float32Array, Float32Array]
}
