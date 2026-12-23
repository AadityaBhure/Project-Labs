/*
 * How a cloud begins: warm, damp air rises from the sea, cools on the way, and at some height its water
 * turns into drops. The air goes round in cells, up in the middle and down at the sides. The dampest air
 * rises in the middle, so there the underside hangs lowest. Drawn, not simulated.
 */

import type { Drawing, Stage } from './drawing.ts'
import { handle } from './drawing.ts'

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
/** Pixels a second where the air rises fastest. */
const SPEED = 34

export function rising(stage: Stage): Drawing {
  let [width, high, sea, deep, long] = [1, 1, 1, 1, 1]
  /** Height at which drops form in the dampest air, as a share of the depth of the cells. */
  let level = 0.4
  let moving = false
  let marks: { x: number; h: number; size: number }[] = []
  const at: [number, number] = [0.5, 0.5]

  const grip = handle(stage, 'Height at which drops form.', at, () => {
    if (moving) return
    level = clamp((sea - at[1] * high) / deep, 0.2, 0.66)
    put()
  })
  function put() {
    moving = true
    at[0] = 0.5
    at[1] = (sea - under(width / 2)!) / high
    grip.fit(width, high, 24, 24)
    moving = false
  }

  /** Which cloud x belongs to, and how far it is from the middle of it, where 1 is halfway to the next. */
  function place(x: number): [number, number] {
    const cell = (x - width / 2) / long
    const near = Math.round(cell)
    return [near, (cell - near) * 2]
  }
  const lumps = (x: number, cloud: number) => Math.sin(x * 0.045 + cloud * 2.1) + 0.6 * Math.sin(x * 0.105 + cloud * 4.7)
  /** Clouds are not all alike. */
  const wide = (cloud: number) => (0.72 + 0.1 * Math.sin(cloud * 2.4 + 0.8)) * Math.sqrt(clamp((0.94 - level) / 0.54, 0, 1.2))
  const tall = (cloud: number) => 0.87 + 0.06 * Math.sin(cloud * 1.7 + 1)

  /** Height of the underside at x, or null between the clouds. */
  function under(x: number): number | null {
    const [cloud, off] = place(x)
    const out = off / wide(cloud)
    if (Math.abs(out) > 1) return null
    return deep * (level + 0.09 * out * out) + 4 * lumps(x, cloud) * Math.min(1, Math.abs(out) * 3)
  }
  function over(x: number): number {
    const [cloud, off] = place(x)
    const out = off / wide(cloud)
    const low = level + 0.09
    return deep * (low + (tall(cloud) - low) * Math.max(0, 1 - out * out) ** 0.7) + 7 * lumps(x * 0.9 + 40, cloud) * (1 - out * out)
  }
  /** How large the drops are at a place: nothing outside the cloud, growing as the air climbs in it. */
  function drops(x: number, h: number): number {
    const low = under(x)
    if (low === null || h < low || h > over(x)) return 0
    return 1.7 + 3 * clamp((h - low) / (deep * 0.4), 0, 1)
  }

  return {
    resize(w, tall) {
      ;[width, high] = [w, tall]
      sea = high - 14
      deep = sea * 1.04
      long = clamp(width * 0.3, 230, 400)
      marks = []
      for (let i = 0; i < (width * sea) / 75; i++) {
        const [x, h] = [Math.random() * (width + 40) - 20, Math.random() * deep]
        marks.push({ x, h, size: drops(x, h) })
      }
      put()
    },
    step(seconds) {
      const k = (2 * Math.PI) / long
      const m = Math.PI / deep
      const flow = (x: number, h: number): [number, number] => {
        const a = k * (x - width / 2)
        return [(-SPEED * m * Math.sin(a) * Math.cos(m * h)) / k, SPEED * Math.cos(a) * Math.sin(m * h)]
      }
      for (const mark of marks) {
        // Half a step first, so that marks stay on their lines.
        const [u, v] = flow(mark.x, mark.h)
        const [u2, v2] = flow(mark.x + (u * seconds) / 2, mark.h + (v * seconds) / 2)
        mark.x += u2 * seconds
        mark.h = clamp(mark.h + v2 * seconds, 1, deep - 1)
        mark.size += (drops(mark.x, mark.h) - mark.size) * Math.min(1, seconds * 5)
      }
    },
    draw(pen, { ink, stream, dye }) {
      // The paths of the air: where sin(k x) sin(m h) keeps one value.
      pen.strokeStyle = stream
      pen.lineWidth = 1
      const cells = Math.ceil(width / long) + 1
      for (const value of [0.12, 0.34, 0.58, 0.82]) {
        const from = Math.asin(value)
        for (let cell = -cells; cell <= cells; cell++) {
          pen.beginPath()
          for (let i = 0; i <= 80; i++) {
            const turn = (i / 80) * 2 * Math.PI
            // Up one side and down the other, between the lowest and the highest point of this path.
            const h = Math.PI / 2 - (Math.PI / 2 - from) * Math.cos(turn)
            const side = Math.asin(Math.min(1, value / Math.sin(h)))
            const a = turn < Math.PI ? side : Math.PI - side
            pen.lineTo(width / 2 + (cell * long) / 2 + (a / (2 * Math.PI)) * long, sea - (h / Math.PI) * deep)
          }
          pen.stroke()
        }
      }
      pen.fillStyle = ink
      marks.forEach(({ x, h, size }, i) => {
        // Clear air needs only a few marks to show where it goes.
        if (size < 0.7 && i % 3) return
        pen.beginPath()
        pen.arc(x, sea - h, Math.max(0.8, size), 0, 2 * Math.PI)
        pen.fill()
      })
      // The underside.
      pen.strokeStyle = dye
      pen.lineWidth = 3
      let open = false
      pen.beginPath()
      for (let x = -4; x <= width + 4; x += 2) {
        const h = under(x)
        if (h !== null) pen[open ? 'lineTo' : 'moveTo'](x, sea - h)
        open = h !== null
      }
      pen.stroke()
      pen.beginPath()
      pen.moveTo(0, sea)
      pen.lineTo(width, sea)
      pen.strokeStyle = ink
      pen.lineWidth = 1.5
      pen.stroke()
    },
  }
}
