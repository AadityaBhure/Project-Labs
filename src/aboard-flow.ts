/*
 * The drawing for Aboard: a boat under way over a swell, from the side, with someone walking on it. The dyed
 * line is where their eyes have been. The boat turns about its middle, so the bow goes up and down most.
 * And the drawing for The boat: sunlight in the wheelhouse, on its way from wall to wall to someone's eye.
 */

import type { Drawing, Stage } from './drawing.ts'
import { handle, mount } from './drawing.ts'

/** Metres and seconds: two swells of the sea, by height, length and pace. */
const SWELLS: [number, number, number][] = [[0.42, 27, 0.95], [0.12, 11, 1.5]]
const SPEED = 2.2
const EYES = 1.65
const deck = (f: number) => 1.15 + 0.45 * Math.max(0, f / 7) ** 2 + 0.08 * Math.min(0, f / 7) ** 2
const keel = (f: number) => -0.95 + 0.5 * Math.max(0, (f / 7 - 0.35) / 0.65) ** 2 + 0.35 * Math.max(0, (-f / 7 - 0.4) / 0.6) ** 2
/** What is underfoot along the boat: stern deck, cabin roof, wheelhouse floor, foredeck. */
const FLOORS: [number, number][] = [[-7, deck(-7)], [-5.75, deck(-5.7)], [-5.3, 1.8], [-1.75, 1.8], [-1.1, 0.45], [1.6, 0.45], [2.5, deck(2.5)], [7, deck(7)]]
function floor(f: number) {
  const i = Math.max(1, FLOORS.findIndex(([at]) => at >= f))
  const [[a, low], [b, high]] = [FLOORS[i - 1], FLOORS[i]]
  return low + ((high - low) * (f - a)) / (b - a)
}

function walking(stage: Stage): Drawing {
  let [width, high, scale] = [1, 1, 1]
  let time = 0
  /** Where the person is along the boat, forward of its middle, and where they are going. */
  let place = -4
  let going = 5.6
  let stride = 0
  let left = 0
  let moving = false
  let [heave, pitch] = [0, 0]
  /** Heights of the eyes, and how far the boat had come. */
  const trail: [number, number][] = []
  const at: [number, number] = [0.5, 0.5]

  const middle = () => width * (width < 600 ? 0.56 : 0.6)
  const line = () => high * 0.76
  const sea = (x: number) => SWELLS.reduce((sum, [tall, long, pace]) => sum + tall * Math.sin((2 * Math.PI * x) / long + pace * time), 0)
  /** From the boat to the page. */
  const page = (f: number, y: number): [number, number] => [
    middle() + scale * (f * Math.cos(pitch) - y * Math.sin(pitch)), line() - scale * (heave + f * Math.sin(pitch) + y * Math.cos(pitch)),
  ]

  const grip = handle(stage, 'The person on deck.', at, () => {
    if (moving) return
    place = going = Math.min(6.1, Math.max(-6.4, (at[0] * width - middle()) / scale))
    left = 4
    trail.length = 0
    put()
  })
  grip.button.classList.add('handle--drawn')
  function put() {
    moving = true
    const [x, y] = page(place, floor(place) + 0.9)
    ;[at[0], at[1]] = [x / width, y / high]
    grip.fit(width, high, Math.max(28, scale * 0.9), Math.max(44, scale * 2))
    moving = false
  }
  function float() {
    // The hull averages the water along its length.
    let [mean, slope, weight] = [0, 0, 0]
    for (let f = -6; f <= 6; f++) {
      mean += sea(f) / 13
      slope += f * sea(f)
      weight += f * f
    }
    ;[heave, pitch] = [mean, Math.atan(slope / weight)]
  }

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      scale = Math.min((w * 0.62) / 14, h / 10.2)
      trail.length = 0
      // So that a still picture has a line as well.
      const from = time
      const long = middle() / scale / SPEED + 4
      for (time = from - long; time < from; time += 0.08) {
        float()
        trail.push([heave + place * Math.sin(pitch) + (floor(place) + EYES) * Math.cos(pitch), time * SPEED])
      }
      time = from
      float()
      put()
    },
    step(seconds) {
      time += seconds
      float()
      left = Math.max(0, left - seconds)
      if (!left) {
        const far = going - place
        if (Math.abs(far) < 0.05) {
          left = 2.5
          going = going > 0 ? -6 : 5.6
        } else {
          place += Math.sign(far) * Math.min(Math.abs(far), seconds * 0.8)
          stride += seconds * 5
        }
      }
      trail.push([heave + place * Math.sin(pitch) + (floor(place) + EYES) * Math.cos(pitch), time * SPEED])
      while (trail.length && (time * SPEED - trail[0][1]) * scale > width * 1.2) trail.shift()
      put()
    },
    draw(pen, { ink, stream, dye }) {
      const trace = (points: [number, number][], close = false) => {
        pen.beginPath()
        for (const p of points) pen.lineTo(...page(...p))
        if (close) pen.closePath()
        pen.stroke()
      }
      // The water, and the slower water under it.
      for (let depth = 0; depth < 5; depth++) {
        pen.strokeStyle = depth ? stream : ink
        pen.lineWidth = depth ? 1 : 1.5
        pen.beginPath()
        let on = false
        for (let x = -4; x <= width + 4; x += 6) {
          const f = (x - middle()) / scale
          const y = sea(f) * Math.exp(-0.32 * depth) - depth * 0.62
          // Broken off where the hull is.
          const along = f / Math.cos(pitch)
          const hull = Math.abs(along) < 6.98 && y > heave + along * Math.sin(pitch) + keel(along)
          if (hull) on = false
          else if (on) pen.lineTo(x, line() - y * scale)
          else {
            pen.moveTo(x, line() - y * scale)
            on = true
          }
        }
        pen.stroke()
      }
      pen.lineJoin = 'round'
      pen.strokeStyle = stream
      pen.lineWidth = 1
      // Inside: floors and stairs, then railing, stays and portholes.
      trace([[-5.4, -0.35], [-1.75, -0.35], [-1.1, 0.45], [1.6, 0.45], [2.4, -0.65], [6, -0.65]])
      trace([[-6.9, deck(-6.9) + 0.78], ...Array.from({ length: 13 }, (_, i): [number, number] => [-6 + i, deck(-6 + i) + 0.78]), [6.75, deck(6.75) + 0.88]])
      trace([[-2.15, 7.4], [6.6, deck(6.6)]])
      trace([[-2.15, 7.4], [-6.8, deck(-6.8)]])
      for (const f of [3.05, 3.95, 4.8, -2.5, -3.5, -4.5]) {
        pen.beginPath()
        pen.arc(...page(f, 0.76), 0.12 * scale, 0, 2 * Math.PI)
        pen.stroke()
      }
      pen.strokeStyle = ink
      pen.lineWidth = 1.5
      const along = Array.from({ length: 29 }, (_, i) => -7 + i / 2)
      trace([...along.map((f): [number, number] => [f, deck(f)]), ...along.reverse().map((f): [number, number] => [f, keel(f)])], true)
      trace([[-5.4, deck(-5.4)], [-5.4, 1.8], [-1.6, 1.8]])
      trace([[-1.6, deck(-1.6)], [-1.6, 2.7], [2.2, 2.7], [2.4, 1.55], [2.4, deck(2.4)]])
      trace([[-2.15, 1.8], [-2.15, 7.4]])

      // Where the eyes have been.
      pen.strokeStyle = dye
      pen.lineWidth = 3
      pen.beginPath()
      const [ex, ey] = page(place, floor(place) + EYES)
      const now = time * SPEED
      for (const [y, came] of trail) pen.lineTo(ex - (now - came) * scale, line() - y * scale)
      pen.lineTo(ex, ey)
      pen.stroke()

      // The person stays upright, as people do.
      const [fx, fy] = page(place, floor(place))
      const foot = fy
      const hip = foot - 0.88 * scale
      const swing = left ? 0.06 : 0.2 * Math.sin(stride)
      pen.strokeStyle = ink
      pen.fillStyle = ink
      pen.lineWidth = Math.max(2, 0.09 * scale)
      pen.beginPath()
      pen.moveTo(fx - swing * scale, foot)
      pen.lineTo(ex, hip)
      pen.lineTo(fx + swing * scale, foot)
      pen.moveTo(ex, hip)
      pen.lineTo(ex, foot - 1.42 * scale)
      pen.stroke()
      pen.beginPath()
      pen.arc(ex, foot - 1.62 * scale, Math.max(3, 0.14 * scale), 0, 2 * Math.PI)
      pen.fill()
    },
  }
}

/** The wheelhouse cut across, in metres: right of its middle, and up from its floor. */
const ROOM = { half: 1.05, high: 2, sill: 0.95, lintel: 1.72 }

function bouncing(stage: Stage): Drawing {
  let [width, high, scale] = [1, 1, 1]
  let time = 0
  const at: [number, number] = [0.86, 0.2]
  const page = (x: number, y: number): [number, number] => [width * 0.46 + x * scale, high * 0.86 - y * scale]
  const grip = handle(stage, 'The sun.', at)
  /** Which way light leaves a rough wall is chance; these throws stay the same, so the drawing is calm. */
  const chance = (i: number) => {
    const v = Math.sin(i * 127.1 + 311.7) * 43758.5453
    return v - Math.floor(v)
  }
  type Spot = [number, number]
  /** How far a ray inside goes, and the way out of the wall it meets. Null if it leaves through a window. */
  function meet([x, y]: Spot, [dx, dy]: Spot): { far: number; out: Spot | null } {
    const sideways = dx > 0 ? (ROOM.half - x) / dx : dx < 0 ? (-ROOM.half - x) / dx : Infinity
    const upright = dy > 0 ? (ROOM.high - y) / dy : dy < 0 ? -y / dy : Infinity
    if (upright < sideways) return { far: upright, out: [0, -Math.sign(dy)] }
    const level = y + dy * sideways
    return { far: sideways, out: level > ROOM.sill && level < ROOM.lintel ? null : [-Math.sign(dx), 0] }
  }
  /** One ray from the sun: through the window on that side, then from wall to wall. */
  function follow(i: number, count: number, way: Spot, side: number): Spot[] {
    const y = ROOM.sill + ((i + 0.5) / count) * (ROOM.lintel - ROOM.sill)
    let from: Spot = [side * ROOM.half, y]
    const path: Spot[] = [[from[0] - way[0] * 9, y - way[1] * 9], from]
    for (let turn = 0; turn < 4; turn++) {
      const { far, out } = meet(from, way)
      from = [from[0] + way[0] * far, from[1] + way[1] * far]
      path.push(from)
      if (!out) break
      const lean = (chance(i * 7 + turn * 13) - 0.5) * 2.2
      way = [out[0] * Math.cos(lean) - out[1] * Math.sin(lean), out[0] * Math.sin(lean) + out[1] * Math.cos(lean)]
      from = [from[0] + out[0] * 1e-4, from[1] + out[1] * 1e-4]
    }
    return path
  }

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      scale = Math.min(w / 5.2, h / 2.75)
      grip.fit(w, h, 40, 40)
    },
    step(seconds) {
      time += seconds
    },
    draw(pen, { ink, stream, dye }) {
      const line = (points: Spot[], close = false) => {
        pen.beginPath()
        for (const p of points) pen.lineTo(...page(...p))
        if (close) pen.closePath()
        pen.stroke()
      }
      const [sx, sy] = [(at[0] * width - width * 0.46) / scale, (high * 0.86 - at[1] * high) / scale]
      const side = sx < 0 ? -1 : 1
      const [ax, ay] = [side * ROOM.half - sx, 1.33 - sy]
      const long = Math.hypot(ax, ay) || 1
      // It comes from the sun's side, however close to the wall the sun is held.
      const way: Spot = [-side * Math.max(0.12, Math.abs(ax / long)), ay / long]
      const COUNT = 9
      for (let i = 0; i < COUNT; i++) {
        if (i === 4) continue
        const path = follow(i, COUNT, way, side)
        // Every bounce leaves less of it.
        for (let k = 0; k + 1 < path.length; k++) {
          pen.strokeStyle = stream
          pen.lineWidth = 1.5
          pen.globalAlpha = [1, 1, 0.75, 0.5, 0.3, 0.2][k] ?? 0.2
          line([path[k], path[k + 1]])
        }
      }
      pen.globalAlpha = 1
      pen.lineJoin = 'round'

      // One of them in dye, and a grain of light that runs along it.
      const path = follow(4, COUNT, way, side)
      pen.strokeStyle = dye
      pen.lineWidth = 3
      line(path)
      const parts = path.slice(1).map((p, k) => Math.hypot(p[0] - path[k][0], p[1] - path[k][1]))
      // It starts just outside the picture.
      let gone = parts[0] - 2.4 + ((time * 1.6) % (parts.reduce((a, b) => a + b, 0) - parts[0] + 3.2))
      for (let k = 0; k < parts.length; k++) {
        if (gone > parts[k]) {
          gone -= parts[k]
          continue
        }
        const share = gone / parts[k]
        pen.fillStyle = dye
        pen.beginPath()
        pen.arc(...page(path[k][0] + (path[k + 1][0] - path[k][0]) * share, path[k][1] + (path[k + 1][1] - path[k][1]) * share), 6, 0, 2 * Math.PI)
        pen.fill()
        break
      }

      pen.strokeStyle = ink
      pen.lineWidth = 2
      const { half, high: top, sill, lintel } = ROOM
      line([[-half, sill], [-half, 0], [half, 0], [half, sill]])
      line([[-half, lintel], [-half, top - 0.04], [-half * 0.5, top + 0.02], [0, top + 0.04], [half * 0.5, top + 0.02], [half, top - 0.04], [half, lintel]])
      line([[-half - 0.12, top - 0.05], [-half, top - 0.04]])
      line([[half + 0.12, top - 0.05], [half, top - 0.04]])
      pen.lineWidth = 1
      for (const s of [-1, 1]) line([[s * half, sill], [s * half, lintel]])
      // A sofa, a table, and the decks outside.
      line([[-half, 0.42], [-0.45, 0.42], [-0.45, 0]])
      line([[-0.2, 0.68], [0.45, 0.68]])
      line([[0.12, 0.68], [0.12, 0]])
      line([[-1.7, 0.72], [-half, 0.75]])
      line([[half, 0.75], [1.7, 0.72]])
      line([[1.66, 0.72], [1.7, 1.5]])
      line([[-1.66, 0.72], [-1.7, 1.5]])
    },
  }
}

for (const tank of document.querySelectorAll<HTMLElement>('.flow')) mount(tank, tank.dataset.flow === 'light' ? bouncing : walking)
