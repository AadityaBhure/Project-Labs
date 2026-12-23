/*
 * Where the sun, the moon and the stars really are, for any place and moment.
 *
 * The world here has x to the east, y up and z to the south. The sun follows the Astronomical
 * Almanac's short formula, good to about 0.01 degrees, and the moon its longer one, good to about 0.3.
 */

export type Vector = [number, number, number]

export interface Place {
  name: string
  /** Degrees north and east. */
  latitude: number
  longitude: number
}

export interface Heavens {
  /** Directions as they appear, lifted by the bending of light near the horizon. */
  sun: Vector
  moon: Vector
  /** Degrees above the horizon as they appear, and the sun's without that bending. */
  sunHeight: number
  moonHeight: number
  sunTrue: number
  /** How far around the compass, degrees from north. */
  sunBearing: number
  /** Share of the moon's face that is lit, and whether that share is growing. */
  lit: number
  growing: boolean
  /** Sunlight falling on the sea from the moon, as a share of the sun's own. */
  moonlight: number
  /** Turns directions among the stars into directions here, column by column. */
  turn: Float32Array
}

const RAD = Math.PI / 180
const sin = (degrees: number) => Math.sin(degrees * RAD)
const cos = (degrees: number) => Math.cos(degrees * RAD)
const DAY = 86_400_000
/** Days since noon on 1 January 2000, from a time in milliseconds. */
const days = (time: number) => time / DAY - 10_957.5

export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (v: Vector): Vector => {
  const long = Math.hypot(...v)
  return [v[0] / long, v[1] / long, v[2] / long]
}
/** From longitude and latitude along the ecliptic to directions among the stars. */
function fromEcliptic(along: number, off: number, tilt: number): Vector {
  const [x, y, z] = [cos(off) * cos(along), cos(off) * sin(along), sin(off)]
  return [x, y * cos(tilt) - z * sin(tilt), y * sin(tilt) + z * cos(tilt)]
}

/** How much the air lifts something at this height, in degrees: Saemundsson's formula. */
export function lift(height: number): number {
  const lifted = 1.02 / Math.tan((height + 10.3 / (height + 5.11)) * RAD) / 60
  // It means nothing for things well below the horizon, so let it fade.
  return height > -1 ? lifted : EDGE * Math.max(0, 1 - (-1 - height) / 3)
}
const EDGE = 1.02 / Math.tan((-1 + 10.3 / 4.11) * RAD) / 60

export function heavens(time: number, { latitude, longitude }: Pick<Place, 'latitude' | 'longitude'>): Heavens {
  const d = days(time)
  const tilt = 23.439 - 3.6e-7 * d
  const around = 357.529 + 0.98560028 * d
  const sunAlong = 280.459 + 0.98564736 * d + 1.915 * sin(around) + 0.02 * sin(2 * around)
  const T = d / 36_525
  const wobble = 134.9 + 477_198.85 * T
  const moonAlong = 218.32 + 481_267.883 * T + 6.29 * sin(wobble) - 1.27 * sin(259.2 - 413_335.38 * T) + 0.66 * sin(235.7 + 890_534.23 * T)
    + 0.21 * sin(269.9 + 954_397.7 * T) - 0.19 * sin(357.5 + 35_999.05 * T) - 0.11 * sin(186.6 + 966_404.05 * T)
  const moonOff = 5.13 * sin(93.3 + 483_202.03 * T) + 0.28 * sin(228.2 + 960_400.87 * T) - 0.28 * sin(318.3 + 6_003.18 * T) - 0.17 * sin(217.6 - 407_332.2 * T)
  const near = 0.9508 + 0.0518 * cos(wobble) + 0.0095 * cos(259.2 - 413_335.38 * T) + 0.0078 * cos(235.7 + 890_534.23 * T) + 0.0028 * cos(269.9 + 954_397.7 * T)

  // The sky turns once in 23 hours 56 minutes.
  const turned = 280.46061837 + 360.98564736629 * d + longitude
  const up: Vector = [cos(latitude) * cos(turned), cos(latitude) * sin(turned), sin(latitude)]
  const east: Vector = [-sin(turned), cos(turned), 0]
  const south: Vector = [sin(latitude) * cos(turned), sin(latitude) * sin(turned), -cos(latitude)]
  const here = (v: Vector): Vector => [dot(v, east), dot(v, up), dot(v, south)]

  const sunFar = fromEcliptic(sunAlong, 0, tilt)
  // The moon is near enough that it matters where on Earth you stand.
  const reach = 1 / sin(near)
  const centre = fromEcliptic(moonAlong, moonOff, tilt)
  const moonFar = unit([centre[0] * reach - up[0], centre[1] * reach - up[1], centre[2] * reach - up[2]])

  const seen = (v: Vector) => {
    const h = Math.asin(Math.min(1, Math.max(-1, v[1]))) / RAD
    const height = h + lift(h)
    const flat = Math.hypot(v[0], v[2]) || 1
    const at: Vector = [(v[0] / flat) * cos(height), sin(height), (v[2] / flat) * cos(height)]
    return { at, height, h }
  }
  const sun = seen(here(sunFar))
  const moon = seen(here(moonFar))
  const apart = Math.acos(Math.min(1, Math.max(-1, dot(sunFar, centre)))) / RAD
  /** Angle between sun and viewer, seen from the moon: 0 when it is full. */
  const phase = 180 - apart
  // Allen's law for the moon's brightness, which more than doubles in the last days before it is full.
  const magnitude = -12.73 + 0.026 * phase + 4e-9 * phase ** 4 + 5 * Math.log10(reach / 60.27)
  return {
    sun: sun.at, moon: moon.at, sunHeight: sun.height, moonHeight: moon.height, sunTrue: sun.h,
    sunBearing: (Math.atan2(sun.at[0], -sun.at[2]) / RAD + 360) % 360,
    lit: (1 + cos(phase)) / 2,
    growing: (((moonAlong - sunAlong) % 360) + 360) % 360 < 180,
    moonlight: 10 ** (-0.4 * (magnitude + 26.74)),
    turn: new Float32Array([east[0], up[0], south[0], east[1], up[1], south[1], east[2], up[2], south[2]]),
  }
}

/** Ship's time: the sun is highest near noon wherever you are. */
export const shipHours = (time: number, longitude: number) => ((((time / 3_600_000 + longitude / 15) % 24) + 24) % 24)

/** The next moment, from `time` on, at which `test` goes from false to true, to the nearest few seconds. */
export function next(time: number, test: (time: number) => boolean, step = 240_000, most = 400 * DAY): number | null {
  let before = test(time)
  for (let t = time + step; t < time + most; t += step) {
    const now = test(t)
    if (now && !before) {
      let [low, high] = [t - step, t]
      while (high - low > 4000) {
        const middle = (low + high) / 2
        if (test(middle)) high = middle
        else low = middle
      }
      return high
    }
    before = now
  }
  return null
}
