/*
 * Sunlight in a raindrop. Each ray bends on its way in, turns back at the far side and bends again on its
 * way out, by the law of refraction. Whatever part of the drop it meets, it never comes back at more than
 * about 42 degrees from where it came, and most rays come back close to that. That is where the bow is.
 */

import type { Drawing, Stage } from './drawing.ts'
import { handle } from './drawing.ts'

/** How much slower light is in water. */
const WATER = 1.333
/** How steeply the sunlight comes down. */
const STEEP = (22 * Math.PI) / 180
const RAYS = 20
/** Pixels a second for the marks, outside the drop. */
const SPEED = 70

type Point = [number, number]

export function raindrop(stage: Stage): Drawing {
  let [width, high, radius, x0, y0] = [1, 1, 1, 1, 1]
  /** How far above the middle of the drop the chosen ray comes in, as a share of its radius. */
  let chosen = 0.861
  let turn = 1.05
  let left = 0
  let seconds = 0
  let moving = false
  const at: Point = [0.5, 0.5]

  /** From the drop's own frame, where light travels along x, to the page. */
  const page = (x: number, y: number): Point => [
    x0 + radius * (x * Math.cos(STEEP) + y * Math.sin(STEEP)),
    y0 + radius * (x * Math.sin(STEEP) - y * Math.cos(STEEP)),
  ]
  /** The five corners of a ray's way: from the sun, in, back, out, and off. */
  function way(b: number): Point[] {
    const into = Math.asin(b)
    const bent = Math.asin(b / WATER)
    const far = (width + high) / radius
    const rim = (a: number) => page(Math.cos(a), Math.sin(a))
    const [first, chord] = [Math.PI - into, Math.PI - 2 * bent]
    const last = first - 2 * chord
    const back = 4 * bent - 2 * into
    return [
      page(-far, b), rim(first), rim(first - chord), rim(last),
      page(Math.cos(last) - far * Math.cos(back), Math.sin(last) - far * Math.sin(back)),
    ]
  }

  const grip = handle(stage, 'Where the ray meets the drop.', at, () => {
    if (moving) return
    const [x, y] = [(at[0] * width - x0) / radius, (at[1] * high - y0) / radius]
    chosen = Math.min(0.985, Math.max(0.03, x * Math.sin(STEEP) - y * Math.cos(STEEP)))
    turn = Math.acos(1 - (2 * (chosen - 0.03)) / 0.955)
    left = 3
    put()
  })
  function put() {
    moving = true
    const [x, y] = way(chosen)[1]
    ;[at[0], at[1]] = [x / width, y / high]
    grip.fit(width, high, 20, 20)
    moving = false
  }

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      radius = Math.min(h * 0.26, w * 0.2)
      ;[x0, y0] = [w * (w < 600 ? 0.72 : 0.6), h * 0.4]
      put()
    },
    step(time) {
      seconds += time
      left = Math.max(0, left - time)
      if (left) return
      turn += time * 0.3
      chosen = 0.03 + 0.955 * (0.5 - 0.5 * Math.cos(turn))
      put()
    },
    draw(pen, { ink, stream, dye }) {
      const trace = (points: Point[]) => {
        pen.beginPath()
        for (const p of points) pen.lineTo(...p)
        pen.stroke()
      }
      const ways = Array.from({ length: RAYS }, (_, i) => way((i + 0.5) / RAYS))
      pen.strokeStyle = stream
      pen.lineWidth = 1
      for (const points of ways) trace(points)
      // Marks that travel with the light, slower in water.
      pen.strokeStyle = ink
      pen.lineWidth = 1.75
      pen.beginPath()
      const every = 0.9
      for (const points of ways) {
        // Late enough at first that marks in step reach the drop as one front.
        let start = -(seconds % every)
        for (let i = 1; i < points.length; i++) {
          const [[ax, ay], [bx, by]] = [points[i - 1], points[i]]
          const long = Math.hypot(bx - ax, by - ay)
          const pace = SPEED / (i === 2 || i === 3 ? WATER : 1)
          const [dx, dy] = [(bx - ax) / long, (by - ay) / long]
          const lasts = long / pace
          for (let t = (((-start % every) + every) % every); t < lasts; t += every) {
            const [x, y] = [ax + dx * t * pace, ay + dy * t * pace]
            if (x < -5 || x > width + 5 || y < -5 || y > high + 5) continue
            pen.moveTo(x - dx * 2.5, y - dy * 2.5)
            pen.lineTo(x + dx * 2.5, y + dy * 2.5)
          }
          start += lasts
        }
      }
      pen.stroke()
      pen.lineWidth = 1.5
      pen.beginPath()
      pen.arc(x0, y0, radius, 0, 2 * Math.PI)
      pen.stroke()
      pen.strokeStyle = dye
      pen.lineWidth = 3
      pen.lineJoin = 'round'
      trace(way(chosen))
    },
  }
}
