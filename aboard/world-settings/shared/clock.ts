/* The clock of a world: it stands still, keeps real time, or lets a day pass in minutes. Times are in milliseconds, as everywhere. Needs no browser. */

export const DAY = 86_400_000

/** Seconds that pass in the world in one of the room's. */
export const PACES: [number, string][] = [[0, 'Stands still'], [1, 'As in real life'], [72, 'A day in 20 minutes'], [288, 'A day in 5 minutes']]

/** A day in a minute. Any faster, and the light only flickers. */
export const FASTEST = 1440

export function createClock(pace: number) {
  /** On the way to another moment, which the sun goes to instead of jumping. */
  let way: { from: number; to: number; gone: number; secs: number } | null = null
  let asked: { to: number; quick: boolean } | null = null

  return {
    pace,
    /** Goes to a moment. The date changes at once and the hour in a few seconds, by the shorter way round. */
    goTo(to: number, quick = false) {
      asked = { to, quick }
    },
    get travels() {
      return !!way || !!asked
    },
    step(time: number, dt: number): number {
      if (asked) {
        const { to, quick } = asked
        const from = time + Math.round((to - time) / DAY) * DAY
        way = quick ? null : { from, to, gone: 0, secs: 1.2 + (4 * Math.abs(to - from)) / (DAY / 2) }
        asked = null
        if (!way) return to
      }
      if (!way) return time + dt * 1000 * this.pace
      way.gone = Math.min(way.secs, way.gone + dt)
      const f = way.gone / way.secs
      const now = way.from + (way.to - way.from) * f * f * (3 - 2 * f)
      if (f >= 1) way = null
      return now
    },
  }
}
