/*
 * The drawings for Visuals. "lens" is light from a lamp on its way through a glass lens, bent at both faces by
 * Snell's law. The dyed line is one of the rays. A round lens does not bring all of them to quite one place.
 * "curve" is how bright each amount of light is shown on a screen, from starlight on the left to the sun.
 */

import type { Drawing, Stage } from './drawing.ts'
import { handle, mount } from './drawing.ts'

type Spot = [number, number]

function lens(stage: Stage): Drawing {
  /** Lengths in heights of the drawing: how round the faces are, how far the glass reaches up, where the film is. */
  const [ROUND, TALL, FILM, GLASS] = [0.95, 0.4, 1.0, 1.52]
  const thick = ROUND - Math.sqrt(ROUND * ROUND - TALL * TALL)
  const COUNT = 15
  let [width, high] = [1, 1]
  let time = 0
  let touched = false
  const at: [number, number] = [0.2, 0.42]
  const grip = handle(stage, 'The lamp.', at, () => (touched = true))
  const middle = () => width * 0.56
  const page = ([x, y]: Spot): Spot => [middle() + x * high, high * 0.5 - y * high]

  /** Bends a direction at a face with this way out, from one material to another. */
  function bend([dx, dy]: Spot, [nx, ny]: Spot, ratio: number): Spot | null {
    const cos = -(dx * nx + dy * ny)
    const left = 1 - ratio * ratio * (1 - cos * cos)
    if (left < 0) return null
    const k = ratio * cos - Math.sqrt(left)
    return [ratio * dx + k * nx, ratio * dy + k * ny]
  }
  /** Where a line meets the round face whose middle lies at `cx`. */
  function meet([x, y]: Spot, [dx, dy]: Spot, cx: number, first: boolean): number | null {
    const b = (x - cx) * dx + y * dy
    const left = b * b - ((x - cx) ** 2 + y * y - ROUND * ROUND)
    return left < 0 ? null : -b + (first ? -1 : 1) * Math.sqrt(left)
  }
  function follow(lamp: Spot, aim: number): Spot[] {
    const to: Spot = [-lamp[0], aim - lamp[1]]
    const long = Math.hypot(...to)
    let way: Spot = [to[0] / long, to[1] / long]
    const go = (p: Spot, far: number): Spot => [p[0] + way[0] * far, p[1] + way[1] * far]
    // The left face is part of a circle around a place to the right, and the other way round.
    const c1 = ROUND - thick
    const one = meet(lamp, way, c1, true)
    if (one === null) return [lamp]
    const a = go(lamp, one)
    const inside = bend(way, [(a[0] - c1) / ROUND, a[1] / ROUND], 1 / GLASS)
    if (!inside) return [lamp, a]
    way = inside
    const two = meet(a, way, -c1, false)
    if (two === null) return [lamp, a]
    const b = go(a, two)
    const out = bend(way, [-(b[0] + c1) / ROUND, -b[1] / ROUND], GLASS)
    if (!out) return [lamp, a, b]
    way = out
    return [lamp, a, b, go(b, Math.max(0, (Math.max(FILM, (width - middle()) / high) + 0.1 - b[0]) / Math.max(0.05, way[0])))]
  }

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      grip.fit(w, h, 34, 34)
      touched = false
    },
    step(seconds) {
      time += seconds
      // Until someone takes it, the lamp sways as if it hung on a boat.
      if (touched) return
      at[1] = 0.42 + 0.1 * Math.sin(time * 0.6)
      grip.fit(width, high, 34, 34)
      touched = false
    },
    draw(pen, { ink, stream, dye }) {
      // The lamp stays in front of the glass.
      const lamp: Spot = [Math.min(-0.45, (at[0] * width - middle()) / high), 0.5 - at[1]]
      const line = (points: Spot[]) => {
        pen.beginPath()
        for (const p of points) pen.lineTo(...page(p))
        pen.stroke()
      }
      for (let i = 0; i < COUNT; i++) {
        if (i === 4) continue
        pen.strokeStyle = stream
        pen.lineWidth = 1
        line(follow(lamp, (i / (COUNT - 1) - 0.5) * 1.84 * TALL))
      }
      // Light that misses the glass goes straight on.
      for (const s of [-1.35, -1.85, 1.35, 1.85]) {
        const y = lamp[1] + ((s * TALL - lamp[1]) * (3 - lamp[0])) / -lamp[0]
        line([lamp, [3, y]])
      }
      const path = follow(lamp, (4 / (COUNT - 1) - 0.5) * 1.84 * TALL)
      pen.strokeStyle = dye
      pen.lineWidth = 3
      line(path)
      // A grain of light runs along it, a little slower in the glass.
      const parts = path.slice(1).map((p, k) => Math.hypot(p[0] - path[k][0], p[1] - path[k][1]) * (k === 1 ? GLASS : 1))
      let gone = (time * 0.45) % (parts.reduce((a, b) => a + b, 0) + 0.2)
      for (let k = 0; k < parts.length; k++) {
        if (gone > parts[k]) {
          gone -= parts[k]
          continue
        }
        const share = gone / parts[k]
        pen.fillStyle = dye
        pen.beginPath()
        pen.arc(...page([path[k][0] + (path[k + 1][0] - path[k][0]) * share, path[k][1] + (path[k + 1][1] - path[k][1]) * share]), 6, 0, 2 * Math.PI)
        pen.fill()
        break
      }
      pen.strokeStyle = ink
      pen.lineWidth = 2
      pen.lineJoin = 'round'
      const half = Math.asin(TALL / ROUND)
      pen.beginPath()
      pen.arc(...page([ROUND - thick, 0]), ROUND * high, Math.PI - half, Math.PI + half)
      pen.arc(...page([-(ROUND - thick), 0]), ROUND * high, -half, half)
      pen.closePath()
      pen.stroke()
    },
  }
}

/** What the finishing stage does to grey light, the same sums as in light-and-lens/shared/studio.ts. */
function shown(light: number): number {
  const c = Math.min(1, Math.max(0, (Math.log2(Math.max(light * 2.15, 1e-10)) + 12.47393) / 16.5))
  const [two, four] = [c * c, c ** 4]
  return Math.max(0, 15.5 * four * two - 40.14 * four * c + 31.96 * four - 6.868 * two * c + 0.4298 * two + 0.1191 * c - 0.00232) ** 1.45
}

function curve(stage: Stage): Drawing {
  /** Doublings of light, from nearly black to far brighter than white paper. */
  const [LEAST, MOST] = [-7.5, 3.6]
  let [width, high, left, wide, foot, tall] = [1, 1, 0, 1, 1, 1]
  let drift = 0
  let light = -1
  let moving = false
  const at: [number, number] = [0.5, 0.5]
  const across = (l: number) => left + ((l - LEAST) / (MOST - LEAST)) * wide
  const up = (v: number) => foot - v * tall
  const grip = handle(stage, 'The light in the room.', at, () => {
    if (moving) return
    light = Math.min(MOST - 0.2, Math.max(LEAST + 0.5, LEAST + ((at[0] * width - left) / wide) * (MOST - LEAST)))
    put()
  })
  function put() {
    moving = true
    ;[at[0], at[1]] = [across(light) / width, up(shown(2 ** light)) / high]
    grip.fit(width, high, 26, 26)
    moving = false
  }
  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      wide = Math.min(w * 0.86, h * 2.6)
      left = (w - wide) / 2
      foot = h * 0.94
      tall = h * 0.86
      put()
    },
    step(seconds) {
      drift = (drift + seconds * 0.12) % 1
    },
    draw(pen, { ink, stream, dye }) {
      const line = (points: Spot[]) => {
        pen.beginPath()
        for (const p of points) pen.lineTo(...p)
        pen.stroke()
      }
      // Every doubling of light, on its way up to the curve and across to the screen.
      pen.lineWidth = 1
      pen.strokeStyle = stream
      for (let l = Math.ceil(LEAST) - 1 + drift; l < MOST; l += 0.5) {
        if (l < LEAST) continue
        const y = up(shown(2 ** l))
        line([[across(l), foot], [across(l), y], [left, y]])
      }
      const trace = (f: (light: number) => number) => {
        const points: Spot[] = []
        for (let i = 0; i <= 120; i++) {
          const l = LEAST + ((MOST - LEAST) * i) / 120
          points.push([across(l), up(f(2 ** l))])
        }
        line(points)
      }
      pen.lineJoin = 'round'
      pen.strokeStyle = ink
      pen.lineWidth = 1.5
      line([[left, up(1.02)], [left, foot], [left + wide, foot]])
      // A plain screen, which has nothing left above white.
      trace((v) => Math.min(1, v) ** (1 / 2.2))
      pen.strokeStyle = dye
      pen.lineWidth = 3
      trace(shown)
      pen.strokeStyle = ink
      pen.lineWidth = 1.5
      line([[across(light), foot], [across(light), at[1] * high], [left, at[1] * high]])
    },
  }
}

for (const tank of document.querySelectorAll<HTMLElement>('.flow')) mount(tank, tank.dataset.flow === 'curve' ? curve : lens)
