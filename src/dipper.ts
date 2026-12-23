/*
 * The seven stars of the Big Dipper at their real places and distances, from the Hipparcos catalogue.
 * From the Earth they make a dipper. Walk around them and the shape falls apart, because Dubhe and
 * Alkaid are farther away than the other five.
 */

import type { Drawing, Stage } from './drawing.ts'
import { handle } from './drawing.ts'

type Vector = [number, number, number]
const RAD = Math.PI / 180
/** Right ascension and declination in degrees, distance in light years, brightness in magnitudes. */
const STARS = [
  [206.88, 49.31, 100.7, 1.83], // Alkaid
  [200.98, 54.93, 78.2, 2.25], // Mizar
  [193.51, 55.96, 80.9, 1.75], // Alioth
  [183.86, 57.03, 81.4, 3.33], // Megrez
  [178.46, 53.69, 83.7, 2.42], // Phecda
  [165.46, 56.38, 79.4, 2.33], // Merak
  [165.93, 61.75, 123.7, 1.79], // Dubhe
]
/** The handle from star to star, then round the bowl and back to where it began. */
const SHAPE = [0, 1, 2, 3, 4, 5, 6, 3]
/** Distance of the point in their midst that the view turns around. */
const MIDST = 92
const RING = 20

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const mix = (a: Vector, m: number, b: Vector, n: number): Vector => [a[0] * m + b[0] * n, a[1] * m + b[1] * n, a[2] * m + b[2] * n]
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vector): Vector => mix(a, 1 / Math.hypot(...a), a, 0)

const towards = STARS.map(([ra, dec]): Vector => [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)])
const stars = towards.map((v, i) => mix(v, STARS[i][2], v, 0))
/** The middle of the dipper, seen from the Earth, and the way from the end of the handle to the bowl. */
const ahead = unit(mix(mix(towards[0], 1, towards[6], 1), 1, mix(towards[4], 1, towards[5], 0.6), 1))
const along = mix(towards[6], 1, towards[0], -1)
const right = unit(mix(along, 1, ahead, -dot(along, ahead)))
const up = cross(right, ahead)

export function dipper(stage: Stage): Drawing {
  let [width, high] = [1, 1]
  /** How far round we are: 0 is seen from the Earth, 1 from the side. */
  let round = 0
  let clock = 0
  let left = 0
  let moving = false
  const at: [number, number] = [0.5, 0.5]
  const reach = () => Math.min(150, width * 0.36)
  const track = () => high - 16

  const grip = handle(stage, 'Seen from the Earth at the left, from the side at the right.', at, () => {
    if (moving) return
    round = Math.min(1, Math.max(0, (at[0] * width - width / 2) / (2 * reach()) + 0.5))
    // Carry on from here, turning away from the Earth.
    clock = 3 + 7 * (Math.acos(1 - 2 * round) / Math.PI)
    left = 3
    put()
  })
  function put() {
    moving = true
    at[0] = (width / 2 + (round - 0.5) * 2 * reach()) / width
    at[1] = track() / high
    grip.fit(width, high, 22, 22)
    moving = false
  }

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      put()
    },
    step(seconds) {
      left = Math.max(0, left - seconds)
      if (left) return
      // Three seconds as we know it, seven round, three from the side, seven back.
      clock = (clock + seconds) % 20
      const part = clock < 3 ? 0 : clock < 10 ? (clock - 3) / 7 : clock < 13 ? 1 : (20 - clock) / 7
      round = 0.5 - 0.5 * Math.cos(Math.PI * part)
      put()
    },
    draw(pen, { ink, stream, dye }) {
      const angle = (round * Math.PI) / 2
      const lift = 0.3 * Math.sin(angle)
      const level = mix(ahead, Math.cos(angle), right, -Math.sin(angle))
      const over = mix(right, Math.cos(angle), ahead, Math.sin(angle))
      const look = mix(level, Math.cos(lift), up, -Math.sin(lift))
      const top = mix(up, Math.cos(lift), level, Math.sin(lift))
      const back = MIDST + 30 * round
      const middle = width * (0.5 + (width < 600 ? 0.18 : 0.13) * round)
      // From the side, small enough that the Earth is in the picture too.
      const near = Math.min(2.6 * high, 1.25 * width)
      const size = near + (Math.min(near, ((middle - 20) * back) / MIDST) - near) * round
      const eye = mix(ahead, MIDST, look, -back)
      /** Across, up and away from the eye. */
      const seen = (p: Vector): Vector => {
        const from = mix(p, 1, eye, -1)
        return [dot(from, over), dot(from, top), dot(from, look)]
      }
      const page = ([x, y, z]: Vector): [number, number] => [middle + (x / z) * size, high * 0.46 - (y / z) * size]
      /** A line in space, cut off where it passes the eye. */
      const line = (a: Vector, b: Vector) => {
        const edge = 2
        if (a[2] < edge && b[2] < edge) return
        if (a[2] < edge) a = mix(a, (b[2] - edge) / (b[2] - a[2]), b, (edge - a[2]) / (b[2] - a[2]))
        if (b[2] < edge) b = mix(b, (a[2] - edge) / (a[2] - b[2]), a, (edge - b[2]) / (a[2] - b[2]))
        pen.moveTo(...page(a))
        pen.lineTo(...page(b))
      }
      const earth = seen([0, 0, 0])

      // Rings of distance around the Earth, once we have left it.
      pen.lineWidth = 1
      pen.strokeStyle = stream
      pen.globalAlpha = Math.min(1, round * 3)
      pen.beginPath()
      for (let far = RING; far <= 120; far += RING) {
        let last: Vector | null = null
        for (let i = -10; i <= 10; i++) {
          const a = (i / 10) * 0.42
          const next = seen(mix(ahead, far * Math.cos(a), right, far * Math.sin(a)))
          if (last) line(last, next)
          last = next
        }
      }
      pen.stroke()
      // The way the light of each star takes to us.
      pen.strokeStyle = ink
      pen.beginPath()
      for (const star of stars) line(earth, seen(star))
      pen.stroke()
      pen.globalAlpha = 1

      const places = stars.map((star) => page(seen(star)))
      pen.strokeStyle = dye
      pen.lineWidth = 3
      pen.lineJoin = 'round'
      pen.beginPath()
      for (const i of SHAPE) pen.lineTo(...places[i])
      pen.stroke()
      pen.fillStyle = ink
      places.forEach(([x, y], i) => {
        pen.beginPath()
        pen.arc(x, y, 7.2 - 1.2 * STARS[i][3], 0, 2 * Math.PI)
        pen.fill()
      })
      if (earth[2] > 2) {
        pen.globalAlpha = Math.min(1, round * 3)
        pen.beginPath()
        pen.arc(...page(earth), 4, 0, 2 * Math.PI)
        pen.fill()
        pen.globalAlpha = 1
      }
      pen.strokeStyle = stream
      pen.lineWidth = 1
      pen.beginPath()
      pen.moveTo(width / 2 - reach(), track())
      pen.lineTo(width / 2 + reach(), track())
      pen.stroke()
    },
  }
}
