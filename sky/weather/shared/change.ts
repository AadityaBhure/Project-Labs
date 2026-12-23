/*
 * One weather turning into another. Everything that weather consists of is known for both, and every place
 * has its own share of the new one. That share is all that moves, so nothing can jump.
 */

import type { Turning } from '../../clouds/shared/kinds.ts'
import type { Weather } from './weathers.ts'
import { between, sizes } from './weathers.ts'

/** Everywhere at once, or a front that comes in from upwind. */
export type Kind = 'everywhere' | 'fronts'

/** Where a front begins and ends its way, in kilometres before and past the viewer, and how gradual it is. */
const FROM = -26
const TO = 18
const SOFT = 3.5

const ease = (from: number, to: number, x: number) => {
  const f = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return f * f * (3 - 2 * f)
}

export function createChange(kind: Kind, first: Weather, events: { sea(to: Weather, seconds: number): void }) {
  let from = first
  let to = first
  let scales: Turning['scales'] = [sizes(first), sizes(first)]
  let next: { weather: Weather; seconds: number } | null = null
  /** How much of the change is done, how long it takes, and how much faster it goes because another waits. */
  let done = 1
  let seconds = 60
  let haste = 1
  let told = true
  let heading: [number, number] = [1, 0]

  /** The same sum as the graphics card does, for the viewer's own place or any other. */
  function share(x = 0, z = 0): number {
    if (done >= 1) return 0
    if (kind === 'everywhere') return ease(0, 1, done)
    const along = x * heading[0] + z * heading[1]
    const across = z * heading[0] - x * heading[1]
    const bends = 1.1 * Math.sin(across * 0.31 + 1) + 0.7 * Math.sin(across * 0.83 + 0.12 * along)
    return Math.max(ease(0, 0.12, done) * ease(-SOFT, SOFT, come() - along + bends), ease(0.75, 1, done))
  }
  const come = () => FROM + (TO - FROM) * done

  function begin(weather: Weather, length: number) {
    to = weather
    scales = [scales[0], sizes(weather)]
    done = 0
    seconds = length
    haste = 1
    told = false
    next = null
  }

  return {
    get from() {
      return from
    },
    /** Where things are heading, counting what still waits. */
    get aim() {
      return next?.weather ?? to
    },
    get to() {
      return to
    },
    /** 1 when the weather is settled. */
    get done() {
      return done
    },
    share,
    /** Weather where the viewer is. */
    here: () => between(from, to, share()),
    at: (x: number, z: number) => between(from, to, share(x, z)),
    start(weather: Weather, length: number) {
      if (done >= 1) return begin(weather, length)
      if (kind === 'everywhere' && weather.name === from.name) {
        // Turning back needs no new start.
        ;[from, to] = [to, weather]
        scales = [scales[1], scales[0]]
        done = 1 - done
        seconds = length
        next = null
        haste = 1
        told = false
        return
      }
      next = { weather, seconds: length }
      haste = Math.max(1, (seconds * (1 - done)) / Math.min(8, length / 3))
    },
    /** The settled or coming weather, a little different: for changes by hand, which ease in by themselves. */
    adjust(weather: Weather) {
      if (next) next.weather = weather
      else to = weather
      if (done >= 1) from = to
    },
    /** Moves on. Time here is that of the room, not of the sky. */
    step(dt: number, wind: [number, number]) {
      if (done >= 1) {
        const long = Math.hypot(...wind) || 1
        // A front keeps its course once it is under way.
        heading = [wind[0] / long, wind[1] / long]
        return
      }
      done = Math.min(1, done + (dt * haste) / seconds)
      const left = ((1 - done) * seconds) / haste
      if (!told && (kind === 'everywhere' || share() > 0.02)) {
        told = true
        events.sea(to, kind === 'everywhere' ? left : Math.max(6, left * 0.6))
      }
      if (done < 1) return
      if (!told) events.sea(to, 6)
      told = true
      from = to
      scales = [scales[1], scales[1]]
      if (next) begin(next.weather, next.seconds)
    },
    turning(): Turning {
      const settled = done >= 1
      const front = kind === 'fronts' && !settled
      return {
        clouds: [from.clouds, to.clouds], scales, heading,
        come: front ? come() : share(),
        soft: front ? SOFT : 0,
        most: front ? ease(0, 0.12, done) : 1,
        least: front ? ease(0.75, 1, done) : 0,
        here: share(),
        pace: settled ? 0 : Math.min(1, ((front ? 18 : 9) * haste) / seconds) * Math.min(1, 12 * done, 12 * (1 - done)),
      }
    },
  }
}
export type Change = ReturnType<typeof createChange>
