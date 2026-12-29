/* Worlds: a few ready-made ones, and those that a visitor keeps in the browser. Needs no browser to be checked. */

import { WEATHERS } from '../../../sky/weather/shared/weathers.ts'
import type { Swell } from '../../weather-on-board/shared/weather.ts'
import { FASTEST } from './clock.ts'
import type { Changes } from './fine.ts'
import { sensible } from './fine.ts'

/** The first one leaves the swell to the weather. */
export const SWELLS: [Swell | null, string][] = [[null, 'As the weather brings it'], [[0.25, 9], 'Hardly any'], [[1, 11], 'Low, 1 metre'], [[3, 14], 'Long, 3 metres'], [[5.5, 16], 'Huge, 5.5 metres']]

export interface World {
  name: string
  /** One of the moments that the sky knows, or an exact time. */
  at: string | number
  /** Seconds that pass in one of ours. */
  pace: number
  weather: string
  /** Whether the weather changes by itself. */
  alone: boolean
  /** Its place in `SWELLS`. */
  swell: number
  magic: number
  /** Which lamps are lit: in the cabins, on deck, and for others to see her by. */
  lamps: [boolean, boolean, boolean]
  /** Everything that was changed under Advanced. */
  fine?: Changes
}

export const READY: World[] = [
  { name: 'Evening turns to magic', at: 'Golden hour', pace: 72, weather: 'Fair', alone: false, swell: 0, magic: 1, lamps: [true, false, false] },
  { name: 'An ordinary day', at: 'Sunrise', pace: 72, weather: 'Fair', alone: true, swell: 0, magic: 0, lamps: [false, false, false] },
  { name: 'Night of magic', at: 'Milky Way', pace: 0, weather: 'Clear', alone: false, swell: 1, magic: 1, lamps: [true, false, false] },
  { name: 'Sunset over a huge swell', at: 'Sunset', pace: 0, weather: 'Clear', alone: false, swell: 4, magic: 0, lamps: [false, false, false] },
  { name: 'Moonlit gale', at: 'Full moon', pace: 1, weather: 'Gale', alone: false, swell: 0, magic: 0.5, lamps: [true, false, true] },
  { name: 'Lights in the fog', at: 'First light', pace: 0, weather: 'Sea fog', alone: false, swell: 1, magic: 0.7, lamps: [true, false, true] },
]

export const MOST = 20
const KEY = 'worlds'
const among = <T,>(list: readonly T[], i: unknown): i is number => typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < list.length

/** What was kept may be old, or changed by hand. What makes no sense is left out. */
export function readable(found: unknown): World[] {
  if (!Array.isArray(found)) return []
  return found.filter((w): w is World => !!w && typeof w === 'object'
    && typeof w.name === 'string' && w.name.length > 0 && w.name.length <= 40
    // Within a few hundred years, for which the sky's sums are made.
    && typeof w.at === 'number' && Math.abs(w.at) < 1e13
    && typeof w.pace === 'number' && w.pace >= 0 && w.pace <= FASTEST
    && WEATHERS.some(({ name }) => name === w.weather)
    && typeof w.alone === 'boolean' && among(SWELLS, w.swell)
    && typeof w.magic === 'number' && w.magic >= 0 && w.magic <= 1
    && Array.isArray(w.lamps) && w.lamps.length === 3 && w.lamps.every((l: unknown) => typeof l === 'boolean')).slice(0, MOST).map((w) => ({ ...w, fine: sensible(w.fine) }))
}
export function kept(): World[] {
  try {
    return readable(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  } catch {
    return []
  }
}
/** False if the browser does not let us keep anything. */
export function keep(worlds: World[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(worlds))
    return true
  } catch {
    return false
  }
}
