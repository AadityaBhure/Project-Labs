/*
 * The drawings for Sky, in the same thin lines as the water.
 *
 * "sun" is the path of the sun over a day, once for every half month, seen from 40° north looking
 * south. Each height follows from the hour, the season and the latitude, so moving the sun picks both.
 *
 * "air" is sunlight on its way through the air to someone at sea. Low sunlight has far more air to cross.
 *
 * The others, "cloud", "drop" and "dipper", have files of their own.
 */

import { dipper } from './dipper.ts'
import type { Drawing, Stage } from './drawing.ts'
import { handle, mount } from './drawing.ts'
import { raindrop } from './raindrop.ts'
import { rising } from './rising-air.ts'

const RAD = Math.PI / 180
const LATITUDE = 40 * RAD
const TILT = 23.44 * RAD
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** Height of the sun, in radians, at an hour angle on a day when it stands `season` from the equator. */
const heightAt = (hour: number, season: number) =>
  Math.asin(Math.sin(LATITUDE) * Math.sin(season) + Math.cos(LATITUDE) * Math.cos(season) * Math.cos(hour))

function sun(stage: Stage): Drawing {
  const RADIUS = 13
  let [width, high] = [1, 1]
  let hour = -0.6
  let year = 0.31
  let left = 0
  let moving = false
  const at: [number, number] = [0.5, 0.5]
  const season = () => -TILT * Math.cos(2 * Math.PI * year)
  const horizon = () => high * 0.76
  const across = (h: number) => width / 2 + (h / Math.PI) * (width / 2 + 2)
  const up = (height: number) => horizon() - (Math.sin(height) / Math.sin(74 * RAD)) * (horizon() - RADIUS - 12)

  const grip = handle(stage, 'The sun.', at, () => {
    if (moving) return
    // The hour from left and right; the season whose path passes closest from up and down.
    hour = clamp((at[0] * width - width / 2) / (width / 2 + 2), -1, 1) * Math.PI
    let nearest = Infinity
    for (let y = 0; y <= 0.5; y += 0.005) {
      const off = Math.abs(up(heightAt(hour, -TILT * Math.cos(2 * Math.PI * y))) - at[1] * high)
      if (off < nearest) [nearest, year] = [off, y]
    }
    left = 1.5
    put()
  })
  function put() {
    moving = true
    at[0] = across(hour) / width
    at[1] = up(heightAt(hour, season())) / high
    grip.fit(width, high, RADIUS * 3, RADIUS * 3)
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
      hour += seconds * 0.24
      if (hour > Math.PI) hour -= 2 * Math.PI
      put()
    },
    draw(pen, { ink, stream, dye }) {
      const path = (s: number, colour: string, wide: number) => {
        // Dotted where the sun is under the horizon.
        for (const below of [false, true]) {
          pen.save()
          pen.beginPath()
          pen.rect(0, below ? horizon() : 0, width, below ? high - horizon() : horizon())
          pen.clip()
          pen.beginPath()
          for (let i = 0; i <= 180; i++) {
            const h = (i / 90 - 1) * Math.PI
            pen.lineTo(across(h), up(heightAt(h, s)))
          }
          pen.setLineDash(below ? [1, 7] : [])
          pen.strokeStyle = colour
          pen.lineWidth = wide
          pen.stroke()
          pen.restore()
        }
      }
      for (let i = 0; i <= 12; i++) path(-TILT * Math.cos((Math.PI * i) / 12), stream, 1)
      path(season(), dye, 3)
      pen.beginPath()
      pen.moveTo(0, horizon())
      pen.lineTo(width, horizon())
      pen.strokeStyle = ink
      pen.lineWidth = 1.5
      pen.stroke()
      // A mark for every hour on the horizon.
      pen.beginPath()
      for (let h = -11; h <= 11; h++) {
        const x = across((h / 12) * Math.PI)
        pen.moveTo(x, horizon())
        pen.lineTo(x, horizon() + (h % 6 ? 5 : 11))
      }
      pen.stroke()
    },
  }
}

function air(): Drawing {
  let [width, high] = [1, 1]
  let seconds = 6
  return {
    resize(w, h) {
      ;[width, high] = [w, h]
    },
    step: (time) => void (seconds += time),
    draw(pen, { ink, stream, dye }) {
      // The curve of the earth and the depth of its air, both far steeper than in life.
      const radius = width * 1.15
      const deep = high * 0.24
      const [x0, y0] = [width / 2, high * 0.74]
      const centre = y0 + radius
      const ring = (r: number) => {
        pen.beginPath()
        for (let x = 0; x <= width; x += 8) pen.lineTo(x, centre - Math.sqrt(r * r - (x - x0) ** 2))
      }
      pen.lineWidth = 1
      pen.strokeStyle = stream
      // Closer together where the air is thicker.
      for (const share of [0.08, 0.18, 0.3, 0.45, 0.65, 1]) {
        ring(radius + deep * share)
        pen.stroke()
      }
      ring(radius)
      pen.strokeStyle = ink
      pen.lineWidth = 1.5
      pen.stroke()
      // Overhead, then slowly down to the horizon and back.
      const angle = (Math.PI / 2) * (0.5 - 0.5 * Math.cos(seconds * 0.35)) * 0.985
      const [dx, dy] = [Math.sin(angle), Math.cos(angle)]
      /** How far along the ray the air ends. */
      const end = -radius * dy + Math.sqrt((radius * dy) ** 2 + deep * deep + 2 * radius * deep)
      const far = Math.min(dy > 0.01 ? (y0 - 22) / dy : Infinity, (width / 2 - 22) / Math.max(dx, 0.01))
      const reach = Math.min(end, far)
      pen.beginPath()
      pen.moveTo(x0 + dx * far, y0 - dy * far)
      pen.lineTo(x0 + dx * reach, y0 - dy * reach)
      pen.strokeStyle = ink
      pen.lineWidth = 1
      pen.stroke()
      pen.beginPath()
      pen.moveTo(x0 + dx * reach, y0 - dy * reach)
      pen.lineTo(x0, y0)
      pen.strokeStyle = dye
      pen.lineWidth = 4
      pen.stroke()
      pen.fillStyle = ink
      pen.beginPath()
      pen.arc(x0 + dx * far, y0 - dy * far, 10, 0, 2 * Math.PI)
      pen.fill()
      pen.beginPath()
      pen.arc(x0, y0, 4, 0, 2 * Math.PI)
      pen.fill()
    },
  }
}

const DRAWINGS: Record<string, (stage: Stage) => Drawing> = { sun, air, cloud: rising, drop: raindrop, dipper }

for (const tank of document.querySelectorAll<HTMLElement>('.flow')) mount(tank, DRAWINGS[tank.dataset.flow ?? 'sun'])
