/* Places to be, and moments worth seeing there. */

import type { Heavens, Place } from './heavens.ts'
import { dot, heavens, next, shipHours } from './heavens.ts'

export const PLACES: (Place & { slug: string })[] = [
  { slug: 'arabian-sea', name: 'Arabian Sea', latitude: 18, longitude: 69 },
  { slug: 'north-atlantic', name: 'North Atlantic', latitude: 48, longitude: -30 },
  { slug: 'pacific', name: 'Pacific, on the equator', latitude: 0, longitude: -140 },
  { slug: 'norwegian-sea', name: 'Norwegian Sea, Arctic', latitude: 70, longitude: 8 },
  { slug: 'southern-ocean', name: 'Southern Ocean', latitude: -56, longitude: -40 },
]

const HOUR = 3_600_000
/** Midnight, ship's time, on the day that holds this moment. */
export const midnight = (time: number, longitude: number) => time - shipHours(time, longitude) * HOUR

export interface Moment {
  name: string
  /** What to turn towards. */
  face: 'sun' | 'moon' | 'galaxy'
  /** Tries these in turn, since far north and south some moments never come. */
  when: ((h: Heavens, before: Heavens) => boolean)[]
}

/** Height of the middle of the galaxy, as a sine. */
const CENTRE: [number, number, number] = [0.0549, -0.8734, -0.4839]
export const galaxy = ({ turn }: Heavens): [number, number, number] => [0, 1, 2].map((row) => dot([turn[row], turn[row + 3], turn[row + 6]], CENTRE)) as [number, number, number]

const falling = (height: number) => (h: Heavens, before: Heavens) => h.sunHeight < height && before.sunHeight > h.sunHeight
const rising = (height: number) => (h: Heavens, before: Heavens) => h.sunHeight > height && before.sunHeight < h.sunHeight
const night = (h: Heavens) => h.sunTrue < -17

export const MOMENTS: Moment[] = [
  { name: 'First light', face: 'sun', when: [rising(-7)] },
  { name: 'Sunrise', face: 'sun', when: [rising(0.4)] },
  { name: 'Midday', face: 'sun', when: [(h, before) => h.sunHeight > 1 && before.sunHeight > h.sunHeight] },
  { name: 'Golden hour', face: 'sun', when: [falling(9)] },
  { name: 'Sunset', face: 'sun', when: [falling(1.6)] },
  { name: 'Blue hour', face: 'sun', when: [falling(-4.5)] },
  { name: 'Full moon', face: 'moon', when: [(h) => night(h) && h.lit > 0.985 && h.moonHeight > 14 && h.moonHeight < 30, (h) => h.sunTrue < -6 && h.lit > 0.95 && h.moonHeight > 5] },
  { name: 'Young moon', face: 'moon', when: [(h) => h.sunTrue < -7 && h.lit > 0.03 && h.lit < 0.12 && h.growing && h.moonHeight > 7] },
  { name: 'Milky Way', face: 'galaxy', when: [
    (h) => night(h) && h.moonHeight < -5 && galaxy(h)[1] > 0.42,
    (h) => night(h) && h.moonHeight < -5 && galaxy(h)[1] > 0.1,
    (h) => night(h) && h.moonHeight < -5,
  ] },
]

/** When this comes next, counting from the start of the present day. */
export function find(moment: Moment, time: number, place: Place): number {
  const from = midnight(time, place.longitude)
  for (const when of moment.when) {
    const found = next(from, (t) => when(heavens(t, place), heavens(t - 60_000, place)), 600_000)
    if (found !== null) return found
  }
  return time
}
