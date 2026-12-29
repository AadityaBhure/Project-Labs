/*
 * Small lights that hang over the sea. They have places of their own in the world and only drift a little, so the boat
 * sails in among them and leaves them behind. Those in her way lift over her, and one that someone walks up to makes
 * way with a soft note. Only a square round the boat is filled: what drops out behind her comes back far ahead, where
 * it is still too faint to be seen. Needs no browser.
 */

import { deckAt, halfAt, LENGTH } from '../../../aboard/walking-on-deck/shared/hull.ts'

export type Place = [number, number, number]
export interface Drifter {
  /** In the world. */
  at: Place
  /** And as seen from the boat: right, up and back. */
  aboard: Place
  size: number
  bright: number
  tint: Place
  /** Which note it has. */
  note: number
}
const GOLD: Place = [1, 0.66, 0.28]
const ROSE: Place = [1, 0.5, 0.42]
const PALE: Place = [0.35, 0.9, 0.85]
/** How many there are near the boat and further out, and the sides of the squares they fill, in metres. */
export const [NEAR, OUT] = [110, 40]
const SIDES = [92, 280]
/** From here a light makes way. */
const SHY = 1.25

const smooth = (v: number) => {
  const f = Math.min(1, Math.max(0, v))
  return f * f * (3 - 2 * f)
}
/** What is above nothing, with a soft bend where it begins. */
const above = (v: number) => (v > 0.4 ? v : v < -0.4 ? 0 : (v + 0.4) ** 2 / 1.6)
/** How far a light has to rise to clear the boat, at a place seen from her. It begins some metres before. */
export function rise(x: number, y: number, z: number): number {
  const s = Math.min(1, Math.max(-1, -z / (LENGTH / 2)))
  const deck = deckAt(s)
  const off = Math.hypot(Math.max(0, Math.abs(x) - halfAt(s, deck)), Math.max(0, Math.abs(z) - LENGTH / 2))
  const over = y + above(deck + 1.15 - y) * smooth(1.15 * (1 - off / 3.2))
  const house = Math.hypot(Math.max(0, Math.abs(x) - 1.15), Math.max(0, Math.abs(z + 0.4) - 2.1))
  return over + above(3.35 - over) * smooth(1 - house / 1.8) - y
}

interface Own {
  x: number
  y: number
  z: number
  /** Metres in a second. */
  dx: number
  dz: number
  seed: number
  push: Place
  speed: Place
  flare: number
  quiet: number
}
/** Where the boat is, and her own directions, one after the other: right, up and back. */
interface Boat {
  at: readonly number[]
  turn: ArrayLike<number>
}

export function createLights(chance: () => number = Math.random) {
  const between = (a: number, b: number) => a + (b - a) * chance()
  const lights: Drifter[] = []
  const own: Own[] = []
  for (let i = 0; i < NEAR + OUT; i++) {
    const far = i >= NEAR
    const kind = chance()
    lights.push({ at: [0, 0, 0], aboard: [0, 0, 0], size: far ? between(0.07, 0.14) : between(0.022, 0.045), bright: 0, tint: far || kind < 0.25 ? PALE : kind < 0.38 ? ROSE : GOLD, note: Math.floor(chance() * 7) })
    const [turn, pace] = [chance() * 2 * Math.PI, between(0.08, 0.35)]
    own.push({ x: chance() * SIDES[+far], y: far ? between(1.2, 6) : between(1, 4.4), z: chance() * SIDES[+far], dx: Math.cos(turn) * pace, dz: Math.sin(turn) * pace, seed: chance() * 100, push: [0, 0, 0], speed: [0, 0, 0], flare: 0, quiet: 2 })
  }
  /** Lights that were just met: which note, and where on board. Emptied by whoever sounds them. */
  const met: { note: number; at: Place }[] = []

  return {
    lights,
    met,
    /** How many of them shine, 0 to 1, and how brightly, compared with the usual. */
    taste: { many: 1, bright: 1 },
    /** `eye` is where someone looks from, on board. */
    step(dt: number, t: number, eye: readonly number[], { at: boat, turn: m }: Boat) {
      const from = [0, 1, 2].map((r) => m[r] * eye[0] + m[3 + r] * eye[1] + m[6 + r] * eye[2] + boat[r])
      const aboard = (p: Place): Place => {
        const [x, y, z] = p.map((v, i) => v - boat[i])
        return [0, 3, 6].map((c) => m[c] * x + m[c + 1] * y + m[c + 2] * z) as Place
      }
      lights.forEach((l, i) => {
        const o = own[i]
        const side = SIDES[+(i >= NEAR)]
        // The nearest of its places in a sea that repeats itself.
        const round = (v: number, middle: number) => v - middle - side * Math.floor((v - middle) / side + 0.5)
        const dx = round(o.x + o.dx * t + 0.8 * Math.sin(t * 0.13 + o.seed), boat[0])
        const dz = round(o.z + o.dz * t + 0.8 * Math.sin(t * 0.11 + o.seed * 3), boat[2])
        const rests: Place = [boat[0] + dx, o.y + 0.35 * Math.sin(t * 0.31 + o.seed * 2) + 0.07 * Math.sin(t * 0.93 + o.seed), boat[2] + dz]
        const lifted = (p: Place) => {
          const seen = aboard(p)
          if (Math.abs(seen[0]) > 6 || Math.abs(seen[2]) > 11) return
          p[1] += rise(...seen)
        }
        lifted(rests)

        o.quiet -= dt
        o.flare *= Math.exp(-dt / 1.4)
        const now = rests.map((v, k) => v + o.push[k]) as Place
        const off = now.map((v, k) => v - from[k])
        const d = Math.max(0.05, Math.hypot(...off))
        const shows = Math.min(1, Math.max(0, (this.taste.many * 1.05 - ((i * 0.618034) % 1)) * 20))
        const near = shows && Math.max(0, 1 - d / SHY)
        if (near > 0.15 && o.quiet <= 0) {
          o.quiet = 5
          o.flare = 1
          if (met.length < 3) met.push({ note: l.note, at: aboard(now) })
        }
        if (near > 0 || o.push.some((v) => Math.abs(v) > 1e-4)) {
          for (let k = 0; k < 3; k++) {
            // Pushed off by whoever comes close, and drawn back to its path as if through honey.
            const force = (off[k] / d) * near * 9 + (k === 1 ? near * 2.5 : 0) - o.push[k] * 1.1 - o.speed[k] * 2.6
            o.speed[k] += force * dt
            o.push[k] += o.speed[k] * dt
            now[k] = rests[k] + o.push[k]
          }
          lifted(now)
        }
        l.at = now
        l.aboard = aboard(now)
        // Each breathes at its own pace, and comes out of the dark slowly as the boat draws near.
        const breath = 0.62 + 0.38 * Math.sin(t * (0.55 + 0.3 * Math.sin(o.seed)) + o.seed * 7)
        l.bright = shows * this.taste.bright * (breath * breath + 1.6 * o.flare) * smooth((1 - (2 * Math.hypot(dx, dz)) / side) / 0.35)
      })
    },
  }
}
