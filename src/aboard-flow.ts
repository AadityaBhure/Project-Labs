/*
 * The drawing for Aboard: a boat under way over a swell, from the side, with someone walking on it. The dyed
 * line is where their eyes have been. The boat turns about its middle, so the bow goes up and down most.
 * And the drawing for The boat: sunlight in the wheelhouse, on its way from wall to wall to someone's eye.
 * And the one for Switches and objects: a table seen from on board, where it is not the table that leans, but down.
 * And the one for Radio and phone: the dial of a radio, and what comes out of its loudspeaker.
 * And the one for Weather on board: the boat cut across, and rain from any side. Dyed is what it can reach.
 * And the one for Fishing: a rod that bends as far as a fish pulls, and a reel that gives line when it pulls too hard.
 * And the one for Pastimes: a boat at anchor, held by the weight of the chain that she has to lift.
 * And the one for Overboard: the sea from above, someone in it, and the way that the boat takes back to them.
 * And the one for World settings: one day from midnight to midnight, with the sun to drag, and what comes out when it is gone.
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

/** The table: half its length, which fits the page, and the height of its raised edges, in metres. */
const TABLE = { half: 0.62, edge: 0.03 }
const LEMON = 0.042
const MUG = { half: 0.05, tall: 0.1 }
const BOTTLE = { half: 0.042, tall: 0.3 }

function leaning(stage: Stage): Drawing {
  let [width, high, scale] = [1, 1, 1]
  let time = 0
  /** How far down leans over, radians, and how long ago someone last held the line. */
  let lean = 0
  let since = 99
  let moving = false
  /** Where the bottle belongs. */
  let stand = 0.36
  const at: [number, number] = [0.5, 0.5]
  const HANG = { up: 0.74, long: 0.33 }
  const lemon = { x: 0.1, v: 0, turned: 0 }
  const mug = { x: -0.3, v: 0 }
  /** `fallen` is its angle, 0 upright. */
  const bottle = { x: 0.36, v: 0, fallen: 0, spin: 0 }

  const page = (x: number, y: number): [number, number] => [width * 0.5 + x * scale, high * 0.86 - y * scale]
  const grip = handle(stage, 'The plumb line.', at, () => {
    if (moving) return
    const [x, y] = [(at[0] * width - width * 0.5) / scale, HANG.up - (high * 0.86 - at[1] * high) / scale]
    lean = Math.max(-0.62, Math.min(0.62, Math.atan2(x, Math.max(0.05, y))))
    since = 0
    put()
  })
  grip.button.classList.add('handle--drawn')
  function put() {
    moving = true
    const [x, y] = page(HANG.long * Math.sin(lean), HANG.up - HANG.long * Math.cos(lean))
    ;[at[0], at[1]] = [x / width, y / high]
    grip.fit(width, high, 44, 44)
    moving = false
  }
  /** Something that slides: it stays put until down leans further than its grip allows. */
  function slide(it: { x: number; v: number }, grip: number, dt: number) {
    const [pull, rub] = [9.81 * Math.sin(lean), 9.81 * Math.cos(lean) * grip]
    if (Math.abs(it.v) < 0.004 && Math.abs(pull) < rub) it.v = 0
    else {
      it.v += pull * dt
      it.v -= Math.sign(it.v) * Math.min(Math.abs(it.v), rub * dt)
    }
    it.x += it.v * dt
  }
  function small(dt: number) {
    slide(mug, 0.36, dt)
    lemon.v += (5 / 7) * 9.81 * Math.sin(lean) * dt
    lemon.v *= Math.exp(-0.7 * dt)
    lemon.x += lemon.v * dt
    // A bottle tips when down passes the edge that it stands on.
    const side = Math.sign(bottle.fallen || lean)
    if (Math.abs(bottle.fallen) < 1.57) {
      const heavy = Math.sin(lean - side * (Math.atan(BOTTLE.half / (BOTTLE.tall / 2)) - Math.abs(bottle.fallen))) * side
      if (bottle.fallen || heavy > 0) {
        bottle.spin += (heavy * side * 9.81 * dt) / 0.24
        bottle.fallen += bottle.spin * dt
        if (bottle.fallen * side < 0) bottle.fallen = bottle.spin = 0
        if (Math.abs(bottle.fallen) >= 1.57) {
          bottle.fallen = side * 1.571
          bottle.spin = 0
        }
      }
    }
    slide(bottle, 0.4, dt)
    // The raised edges, and each other.
    const all: { it: { x: number; v: number }; low: number; high: number }[] = [
      { it: mug, low: MUG.half, high: MUG.half + 0.034 }, { it: lemon, low: LEMON, high: LEMON },
      { it: bottle, low: bottle.fallen < -0.4 ? BOTTLE.half + BOTTLE.tall * Math.sin(-bottle.fallen) : BOTTLE.half, high: bottle.fallen > 0.4 ? BOTTLE.half + BOTTLE.tall * Math.sin(bottle.fallen) : BOTTLE.half },
    ]
    for (let round = 0; round < 3; round++) {
      for (const { it, low, high: up } of all) {
        if (it.x - low < -TABLE.half) Object.assign(it, { x: low - TABLE.half, v: Math.max(0, -0.2 * it.v) })
        if (it.x + up > TABLE.half) Object.assign(it, { x: TABLE.half - up, v: Math.min(0, -0.2 * it.v) })
      }
      for (const [a, b] of [[all[0], all[1]], [all[1], all[2]], [all[0], all[2]]]) {
        const over = a.it.x + a.high - (b.it.x - b.low)
        if (over <= 0) continue
        a.it.x -= over / 2
        b.it.x += over / 2
        const mean = (a.it.v + b.it.v) / 2
        if (a.it.v > b.it.v) a.it.v = b.it.v = mean
      }
    }
  }

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      scale = Math.min(w / 1.3, h / 0.92)
      TABLE.half = Math.min(1.15, (w / scale) * 0.5 - 0.06)
      stand = 0.55 * TABLE.half
      if (since > 90) Object.assign(bottle, { x: stand })
      put()
    },
    step(seconds) {
      time += seconds
      since += seconds
      if (since > 1.5) {
        // Left alone, she rolls gently.
        const to = 0.13 * Math.sin(time * 1.35) + 0.05 * Math.sin(time * 0.6)
        lean += (to - lean) * Math.min(1, seconds * 2.5)
        // Somebody stands the bottle up again.
        if (since > 5 && bottle.fallen) {
          bottle.fallen -= Math.sign(bottle.fallen) * Math.min(Math.abs(bottle.fallen), seconds * 2.6)
          bottle.spin = 0
          if (Math.abs(bottle.x - stand) > 0.01) bottle.x += (stand - bottle.x) * Math.min(1, seconds * 3)
        }
        put()
      }
      const was = lemon.x
      for (let left = seconds; left > 0; left -= 1 / 240) small(Math.min(left, 1 / 240))
      lemon.turned += (lemon.x - was) / LEMON
    },
    draw(pen, { ink, stream, dye }) {
      const line = (points: [number, number][], close = false) => {
        pen.beginPath()
        for (const p of points) pen.lineTo(...page(...p))
        if (close) pen.closePath()
        pen.stroke()
      }
      pen.lineJoin = pen.lineCap = 'round'
      // The sea outside, square to down, through two windows.
      pen.strokeStyle = stream
      pen.lineWidth = 1
      const far = TABLE.half - 0.04
      for (const [low, up] of [[-far, -0.2], [0.2, far]]) {
        pen.save()
        pen.beginPath()
        const [x0, y0] = page(low, 0.74)
        pen.roundRect(x0, y0, (up - low) * scale, 0.36 * scale, 0.05 * scale)
        pen.stroke()
        pen.clip()
        for (let i = 0; i < 6; i++) {
          const y = 0.58 - 0.012 * i * (i + 3)
          const wave = (x: number) => y - x * Math.tan(-lean) + 0.004 * i * Math.sin(x * 16 + time * 1.4 + i * 2)
          pen.strokeStyle = i ? stream : ink
          line(Array.from({ length: 49 }, (_, k): [number, number] => [-1.2 + k / 20, wave(-1.2 + k / 20)]))
        }
        pen.restore()
      }

      // The table.
      pen.strokeStyle = ink
      pen.lineWidth = 2
      const { half, edge } = TABLE
      line([[-half - 0.02, edge], [-half, edge], [-half, 0], [half, 0], [half, edge], [half + 0.02, edge], [half + 0.02, -0.035], [-half - 0.02, -0.035]], true)
      line([[-0.6 * half, -0.035], [-0.6 * half, -0.2]])
      line([[0.6 * half, -0.035], [0.6 * half, -0.2]])

      // Mug, lemon and bottle.
      const m = mug.x
      line([[m - MUG.half, MUG.tall], [m - MUG.half * 0.86, 0.004], [m + MUG.half * 0.86, 0.004], [m + MUG.half, MUG.tall]], true)
      line([[m + MUG.half, 0.08], [m + MUG.half + 0.032, 0.074], [m + MUG.half + 0.03, 0.036], [m + MUG.half * 0.93, 0.028]])
      pen.beginPath()
      pen.arc(...page(lemon.x, LEMON), LEMON * scale, 0, 2 * Math.PI)
      pen.stroke()
      const [a, b] = [Math.cos(lemon.turned), Math.sin(lemon.turned)]
      line([[lemon.x + b * LEMON * 0.45, LEMON + a * LEMON * 0.45], [lemon.x + b * LEMON, LEMON + a * LEMON]])
      const side = Math.sign(bottle.fallen) || 1
      const [c, n] = [Math.cos(bottle.fallen), Math.sin(bottle.fallen)]
      const foot = bottle.x + (bottle.fallen ? side * BOTTLE.half : 0)
      const spot = ([x, y]: [number, number]): [number, number] => {
        const dx = x - (bottle.fallen ? side * BOTTLE.half : 0)
        return [foot + dx * c + y * n, 0.004 + y * c - dx * n]
      }
      const { half: r, tall } = BOTTLE
      line(([[-r, 0], [-r, tall * 0.6], [-r * 0.34, tall * 0.76], [-r * 0.34, tall], [r * 0.34, tall], [r * 0.34, tall * 0.76], [r, tall * 0.6], [r, 0]] as [number, number][]).map(spot), true)
      line(([[-r, tall * 0.48], [r, tall * 0.48]] as [number, number][]).map(spot))
      line(([[-r, tall * 0.16], [r, tall * 0.16]] as [number, number][]).map(spot))

      // Which way is down.
      const end: [number, number] = [HANG.long * Math.sin(lean), HANG.up - HANG.long * Math.cos(lean)]
      line([[-0.05, HANG.up], [0.05, HANG.up]])
      pen.strokeStyle = pen.fillStyle = dye
      pen.lineWidth = 3
      line([[0, HANG.up], end])
      pen.beginPath()
      pen.arc(...page(...end), 9, 0, 2 * Math.PI)
      pen.fill()
    },
  }
}

/** The stations: where on the dial, and the tune that each of them plays. */
const SENDERS: [number, [number, number][]][] = [
  [0.14, [[1, 1], [2, 0.5]]], [0.38, [[1.5, 0.7], [2.25, 0.6], [3, 0.4]]], [0.63, [[0.75, 1], [3.75, 0.35]]], [0.87, [[1.25, 0.8], [1.5, 0.7]]],
]
function tuning(stage: Stage): Drawing {
  let [width, high] = [1, 1]
  let time = 0
  let since = 99
  let [needle, moving] = [0.38, false]
  /** Left alone, it goes from one station to the next. */
  let to = 1
  /** What the loudspeaker did in the last moments, newest first. */
  const past: number[] = []
  let left = 0
  const at: [number, number] = [0.5, 0.8]
  const [EDGE, LINE] = [0.06, 0.8]

  const place = (share: number) => (EDGE + (1 - 2 * EDGE) * share) * width
  const near = (x: number, centre: number) => Math.exp(-(((x - centre) / 0.034) ** 2))
  const grip = handle(stage, 'The needle on the dial.', at, () => {
    if (moving) return
    needle = Math.min(1, Math.max(0, (at[0] - EDGE) / (1 - 2 * EDGE)))
    since = 0
    put()
  })
  grip.button.classList.add('handle--drawn')
  function put() {
    moving = true
    ;[at[0], at[1]] = [place(needle) / width, LINE]
    grip.fit(width, high, 44, 88)
    moving = false
  }

  const drawing: Drawing = {
    resize(w, h) {
      ;[width, high] = [w, h]
      put()
      // Something has been playing already.
      while (past.length < 520) drawing.step(0.04)
    },
    step(seconds) {
      time += seconds
      since += seconds
      if (since > 3.5) {
        // It rests on each station for a while.
        if (time % 5 < seconds) to = (to + 1) % SENDERS.length
        needle += (SENDERS[to][0] - needle) * Math.min(1, seconds * 1.4)
        put()
      }
      for (left += seconds; left > 1 / 120; left -= 1 / 120) {
        const now = time - left
        let [tune, clear] = [0, 0]
        for (const [centre, parts] of SENDERS) {
          const much = near(needle, centre)
          clear = Math.max(clear, much)
          for (const [pitch, loud] of parts) tune += 0.55 * much * loud * Math.sin(2 * Math.PI * pitch * 1.6 * now)
        }
        past.unshift(tune * (0.75 + 0.25 * Math.sin(now * 2.1)) + (1 - clear) * (Math.random() * 1.5 - 0.75))
      }
      past.length = Math.min(past.length, 720)
    },
    draw(pen, { ink, stream, dye }) {
      pen.lineJoin = pen.lineCap = 'round'
      const y = LINE * high
      // The dial, and how strongly each station comes in along it.
      pen.strokeStyle = stream
      pen.lineWidth = 1
      for (let i = 0; i <= 50; i++) {
        pen.beginPath()
        pen.moveTo(place(i / 50), y)
        pen.lineTo(place(i / 50), y + (i % 5 ? 7 : 14))
        pen.stroke()
      }
      pen.strokeStyle = ink
      pen.lineWidth = 2
      pen.beginPath()
      for (let i = 0; i <= 400; i++) pen.lineTo(place(i / 400), y - 0.17 * high * SENDERS.reduce((sum, [centre]) => sum + near(i / 400, centre), 0))
      pen.stroke()

      // The loudspeaker, from the side, and the sound that leaves it.
      const [x, middle, r] = [place(0) + 0.035 * high, 0.31 * high, 0.15 * high]
      const push = (past[0] ?? 0) * 0.02 * high
      pen.beginPath()
      pen.moveTo(x, middle - r)
      pen.lineTo(x - 0.05 * high + push, middle - r * 0.35)
      pen.lineTo(x - 0.05 * high + push, middle + r * 0.35)
      pen.lineTo(x, middle + r)
      pen.closePath()
      pen.stroke()
      const [from, end] = [x + 0.03 * high, place(1)]
      const step = Math.max(1.6, (end - from) / 520)
      pen.strokeStyle = pen.fillStyle = dye
      pen.lineWidth = 2
      pen.beginPath()
      for (let i = 0; from + i * step < end && i < past.length; i++) pen.lineTo(from + i * step, middle - past[i] * 0.15 * high)
      pen.stroke()

      // The needle.
      pen.lineWidth = 3
      pen.beginPath()
      pen.moveTo(place(needle), y - 0.21 * high)
      pen.lineTo(place(needle), y + 20)
      pen.stroke()
      pen.beginPath()
      pen.arc(place(needle), y + 20, 8, 0, 2 * Math.PI)
      pen.fill()
    },
  }
  return drawing
}

/** The boat cut across at her wheelhouse, in metres from her middle and from the water. */
const HULL_LINE: [number, number][] = [[0, -0.84], [-0.25, -0.62], [-1.0, -0.4], [-1.52, -0.08], [-1.72, 0.3], [-1.74, 1.3], [-1.66, 1.3], [-1.66, 1.2], [-1.12, 1.2], [-1.12, 2.62], [-1.2, 2.62], [-1.2, 2.69], [0, 2.76], [1.2, 2.69], [1.2, 2.62], [1.12, 2.62], [1.12, 1.2], [1.66, 1.2], [1.66, 1.3], [1.74, 1.3], [1.72, 0.3], [1.52, -0.08], [1, -0.4], [0.25, -0.62], [0, -0.84]]
const RAILS: [number, number][][] = [-1, 1].map((side) => [[side * 1.68, 1.3], [side * 1.68, 1.98]])
const FINE = 0.02

function raining(stage: Stage): Drawing {
  let [width, high, scale] = [1, 1, 1]
  let time = 0
  let since = 99
  let moving = false
  /** How far the rain slants, in radians, and how far she leans. */
  let [slant, roll] = [0.5, 0]
  const at: [number, number] = [0.3, 0.12]
  const drops: { u: number; s: number; fast: number }[] = []
  const splashes: { x: number; y: number; age: number; sea: boolean }[] = []
  /** The lines of the boat, cut into short stretches as she lies now. */
  let lines: [number, number][][] = []
  /** For every path the rain can take, how far along it the first thing stands in its way. */
  let first = new Float32Array(1)

  const middle = () => width * 0.5
  const water = () => high * 0.79
  const swell = (x: number) => 0.06 * Math.sin(x * 1.1 - time * 1.3) + 0.03 * Math.sin(x * 2.3 + time * 1.7)
  const reach = () => 0.6 * (width / scale + high / scale) + 1
  const bin = (u: number) => Math.round((u + reach()) / FINE)
  const across = (x: number, y: number) => x * Math.cos(slant) + y * Math.sin(slant)
  const along = (x: number, y: number) => x * Math.sin(slant) - y * Math.cos(slant)

  const grip = handle(stage, 'Where the rain comes from.', at, () => {
    if (moving) return
    since = 0
    put(at[0])
  })
  grip.button.classList.add('handle--drawn')
  function put(x: number) {
    moving = true
    // It hangs on an arc around the boat, no further to the side than rain is blown.
    const most = Math.min(0.42, (1.35 * high) / width)
    at[0] = Math.min(0.5 + most, Math.max(0.5 - most, x))
    slant = -Math.atan(((at[0] - 0.5) * width) / (1.05 * high))
    at[1] = 0.13
    grip.fit(width, high, 52, 52)
    moving = false
  }

  function look() {
    const [c, s] = [Math.cos(roll), Math.sin(roll)]
    first.fill(1e6)
    lines = [HULL_LINE, ...RAILS].map((line) => {
      const points: [number, number][] = []
      line.forEach(([x, y], i) => {
        const [a, b] = line[Math.min(i + 1, line.length - 1)]
        const many = Math.max(1, Math.ceil(Math.hypot(a - x, b - y) / FINE))
        for (let k = 0; k < many; k++) {
          const [p, q] = [x + ((a - x) * k) / many, y + ((b - y) * k) / many]
          points.push([p * c - q * s, p * s + q * c])
        }
      })
      return points
    })
    for (const line of lines) for (const [x, y] of line) {
      const i = bin(across(x, y))
      const far = along(x, y)
      for (const k of [i - 1, i, i + 1]) if (far < first[k]) first[k] = far
    }
  }
  function fall(drop: (typeof drops)[number], anywhere: boolean) {
    drop.u = (Math.random() * 2 - 1) * (reach() - 0.5)
    drop.s = -(high / scale) * 1.3 + (anywhere ? Math.random() * 1.6 * (high / scale) : -Math.random() * 2)
    drop.fast = 5.5 + 2.5 * Math.random()
  }

  const drawing: Drawing = {
    resize(w, h) {
      ;[width, high, scale] = [w, h, h / 4.3]
      first = new Float32Array(Math.ceil((2 * reach()) / FINE) + 4)
      put(at[0])
      look()
      drops.length = 0
      for (let i = 0; i < Math.min(420, w * 0.34); i++) {
        const drop = { u: 0, s: 0, fast: 6 }
        fall(drop, true)
        drops.push(drop)
      }
      for (let i = 0; i < 60; i++) drawing.step(1 / 60)
    },
    step(seconds) {
      time += seconds
      since += seconds
      roll = 0.085 * Math.sin(time * 1.15) + 0.03 * Math.sin(time * 0.7)
      // Left alone, the wind goes round to the other side and back.
      if (since > 4) put(at[0] + (0.5 + 0.3 * Math.sin(time * 0.28) - at[0]) * Math.min(1, seconds * 0.9))
      look()
      for (const drop of drops) {
        drop.s += drop.fast * seconds
        const stop = first[Math.min(first.length - 1, Math.max(0, bin(drop.u)))]
        const long = Math.min(drop.s, stop)
        const [x, y] = [drop.u * Math.cos(slant) + long * Math.sin(slant), drop.u * Math.sin(slant) - long * Math.cos(slant)]
        const sea = y < swell(x)
        if (!sea && drop.s < stop) continue
        if (drop.s - long < 1) splashes.push({ x, y: sea ? swell(x) : y, age: 0, sea })
        fall(drop, false)
      }
      for (const one of splashes) one.age += seconds
      while (splashes[0]?.age > 0.3) splashes.shift()
    },
    draw(pen, { ink, stream, dye }) {
      pen.lineJoin = pen.lineCap = 'round'
      const [X, Y] = [(x: number) => middle() + x * scale, (y: number) => water() - y * scale]
      pen.strokeStyle = stream
      pen.lineWidth = 1.4
      pen.beginPath()
      for (const { u, s } of drops) {
        for (const far of [s - 0.26, s]) {
          const [x, y] = [X(u * Math.cos(slant) + far * Math.sin(slant)), Y(u * Math.sin(slant) - far * Math.cos(slant))]
          if (far === s) pen.lineTo(x, y)
          else pen.moveTo(x, y)
        }
      }
      pen.stroke()

      // The sea, as far as the boat leaves room for it.
      pen.beginPath()
      const half = 1.71
      for (let px = 0; px <= width; px += 6) {
        const x = (px - middle()) / scale
        if (Math.abs(x) < half - 0.08) continue
        if (Math.abs(x - 6 / scale) < half - 0.08) pen.moveTo(px, Y(swell(x)))
        else pen.lineTo(px, Y(swell(x)))
      }
      pen.stroke()
      pen.beginPath()
      for (const { x, y, age, sea } of splashes) {
        const r = (sea ? 0.05 : 0.03) + age * 0.35
        if (sea) {
          pen.moveTo(X(x + r), Y(y))
          pen.ellipse(X(x), Y(y), r * scale, r * scale * 0.25, 0, 0, 2 * Math.PI)
        } else for (const side of [-1, 1]) {
          pen.moveTo(X(x + side * r * 0.5), Y(y + 0.02 + age * 0.3 - age * age * 1.2))
          pen.lineTo(X(x + side * r * 0.8), Y(y + 0.04 + age * 0.3 - age * age * 1.2))
        }
      }
      pen.stroke()

      // Someone inside, on the floor of the wheelhouse, and the floor.
      const [c, s] = [Math.cos(roll), Math.sin(roll)]
      const P = (x: number, y: number): [number, number] => [X(x * c - y * s), Y(x * s + y * c)]
      pen.strokeStyle = pen.fillStyle = ink
      pen.lineWidth = 2
      pen.beginPath()
      pen.moveTo(...P(-1.12, 0.45))
      pen.lineTo(...P(1.12, 0.45))
      // Knees and hips give way, so the head stays level.
      const head: [number, number] = [X(0.1), Y(2.1)]
      const hips: [number, number] = [X(0.12 - 0.4 * s), Y(1.32)]
      for (const x of [-0.05, 0.3]) {
        pen.moveTo(...P(x, 0.45))
        pen.lineTo(...hips)
      }
      pen.lineTo(X(0.1), Y(1.95))
      pen.stroke()
      pen.beginPath()
      pen.arc(...head, 0.11 * scale, 0, 2 * Math.PI)
      pen.fill()

      // The boat: thin where she is dry, dyed where the rain can see her.
      for (const wet of [false, true]) {
        pen.strokeStyle = wet ? dye : ink
        pen.lineWidth = wet ? 3.5 : 2
        pen.beginPath()
        for (const line of lines) {
          let on = false
          for (const [x, y] of line) {
            const open = y > swell(x) - 0.03 && along(x, y) < first[bin(across(x, y))] + 0.16
            if (open === wet || !wet) {
              if (on) pen.lineTo(X(x), Y(y))
              else pen.moveTo(X(x), Y(y))
              on = true
            } else on = false
          }
        }
        pen.stroke()
      }

      // Where it comes from: a ring to drag, with the way it blows.
      pen.strokeStyle = pen.fillStyle = ink
      pen.lineWidth = 2
      const [x, y] = [at[0] * width, at[1] * high]
      pen.beginPath()
      pen.arc(x, y, 13, 0, 2 * Math.PI)
      const [dx, dy] = [Math.sin(slant), Math.cos(slant)]
      pen.moveTo(x + 13 * dx, y + 13 * dy)
      pen.lineTo(x + 34 * dx, y + 34 * dy)
      for (const side of [-1, 1]) {
        pen.moveTo(x + 34 * dx, y + 34 * dy)
        pen.lineTo(x + 26 * dx + side * 6 * dy, y + 26 * dy - side * 6 * dx)
      }
      pen.stroke()
    },
  }
  return drawing
}

/** A fish on a line, in metres: the rod bends first, and the reel gives line once the pull is more than it holds. */
function pulling(stage: Stage): Drawing {
  let [width, high, scale] = [1, 1, 1]
  let time = 0
  let since = 99
  let moving = false
  const LONG = 2.7
  const SOFT = 24
  const HOLDS = 17
  let line = 3
  const bent: [number, number] = [0, 0]
  let turned = 0
  let pull = 0
  /** Which way the fish looks: along its last few places. */
  let faces = 0
  const at: [number, number] = [0.72, 0.72]
  const way: [number, number] = [Math.cos(1.02), Math.sin(1.02)]
  const butt = (): [number, number] => [width * 0.13, high * 0.66]
  const water = (x: number) => high * 0.68 + 4 * Math.sin(x * 0.012 + time * 1.4) + 2 * Math.sin(x * 0.027 - time * 1.9)

  const grip = handle(stage, 'The fish on the line.', at, () => {
    if (!moving) since = 0
  })
  grip.button.classList.add('handle--drawn')
  /** A place along the rod, on the page. */
  const along = (share: number): [number, number] => {
    const [x, y] = butt()
    const gives = share * share * (1.5 - 0.5 * share)
    return [x + scale * (way[0] * LONG * share + bent[0] * gives), y - scale * (way[1] * LONG * share + bent[1] * gives)]
  }

  const drawing: Drawing = {
    resize(w, h) {
      ;[width, high, scale] = [w, h, Math.min(h / 3.9, w / 7)]
      moving = true
      grip.fit(w, h, 72, 44)
      moving = false
      line = (0.6 * w) / scale
    },
    step(seconds) {
      time += seconds
      since += seconds
      if (since > 3) {
        // Left alone, it runs, tires, and comes in again.
        const to = [0.66 + 0.2 * Math.sin(time * 0.55) + 0.05 * Math.sin(time * 1.7), 0.84 + 0.05 * Math.sin(time * 0.9)]
        const was = at[0]
        moving = true
        for (const i of [0, 1]) at[i] += (to[i] - at[i]) * Math.min(1, seconds * 1.6)
        grip.fit(width, high, 72, 44)
        moving = false
        faces += (Math.sign(at[0] - was) - faces) * Math.min(1, seconds * 4)
      } else faces += (1 - faces) * Math.min(1, seconds * 4)
      const steps = 4
      for (let i = 0; i < steps; i++) {
        const dt = seconds / steps
        const [x, y] = along(1)
        const off = [(at[0] * width - x) / scale, (y - at[1] * high) / scale]
        const far = Math.hypot(...off)
        const wants = Math.max(0, SOFT * (far - line))
        pull += (wants - pull) * Math.min(1, dt * 14)
        const was = line
        if (pull > HOLDS) line += Math.min(6, (pull - HOLDS) * 0.5) * dt
        else line -= Math.max(0, 1 - pull / HOLDS) * 0.75 * dt
        line = Math.max(1.4, line)
        turned += (line - was) * 9
        // Only what pulls across the rod bends it.
        const lengthwise = (off[0] * way[0] + off[1] * way[1]) / far
        const bends = 1.35 * (1 - Math.exp(-pull / 26))
        for (const k of [0, 1] as const) bent[k] += ((off[k] / far - lengthwise * way[k]) * bends - bent[k]) * Math.min(1, dt * 12)
      }
    },
    draw(pen, { ink, stream, dye }) {
      pen.lineJoin = pen.lineCap = 'round'
      const [fx, fy] = [at[0] * width, at[1] * high]
      pen.strokeStyle = stream
      pen.lineWidth = 1.4
      pen.beginPath()
      const stern = width * 0.18
      for (let x = stern; x <= width; x += 8) pen.lineTo(x, water(x))
      pen.stroke()
      // The stern of the boat, with its rail.
      pen.strokeStyle = ink
      pen.lineWidth = 2
      pen.beginPath()
      pen.moveTo(0, high * 0.86)
      pen.lineTo(stern, high * 0.86)
      pen.quadraticCurveTo(stern - 2, high * 0.95, stern - 14, high)
      pen.moveTo(0, high * 0.72)
      pen.lineTo(stern - 6, high * 0.72)
      pen.lineTo(stern - 6, high * 0.86)
      pen.stroke()

      // The rod, thinner towards its tip, and the hand's end of it.
      pen.strokeStyle = pen.fillStyle = ink
      for (let i = 0; i < 24; i++) {
        pen.lineWidth = i < 3 ? 9 : 4.4 - 3 * (i / 24)
        pen.beginPath()
        pen.moveTo(...along(i / 24))
        pen.lineTo(...along((i + 1) / 24))
        pen.stroke()
      }
      // The reel, and its two handles.
      const [rx, ry] = along(0.1)
      const [cx, cy, r] = [rx + 0.17 * scale * way[1], ry + 0.17 * scale * way[0], 0.13 * scale]
      pen.lineWidth = 2
      pen.beginPath()
      pen.arc(cx, cy, r, 0, 2 * Math.PI)
      pen.moveTo(rx, ry)
      pen.lineTo(cx, cy)
      pen.stroke()
      for (const side of [0, Math.PI]) {
        pen.beginPath()
        pen.arc(cx + 0.62 * r * Math.cos(turned + side), cy + 0.62 * r * Math.sin(turned + side), 3, 0, 2 * Math.PI)
        pen.fill()
      }

      // The line: straight while something pulls, hanging when nothing does.
      const [tx, ty] = along(1)
      const slack = Math.min(1, Math.max(0, line - Math.hypot(fx - tx, fy - ty) / scale))
      pen.strokeStyle = dye
      pen.lineWidth = 2.5
      pen.beginPath()
      const f = Math.abs(faces) < 0.15 ? 0.15 * (Math.sign(faces) || 1) : faces
      const mouth = fx + 30 * f
      pen.moveTo(cx + 0.7 * r, cy - 0.7 * r)
      // Through its rings, a little below the rod.
      for (const share of [0.3, 0.5, 0.7, 0.86, 1]) {
        const [x, y] = along(share)
        const off = 0.075 * scale * (1 - share)
        pen.lineTo(x + off * way[1], y + off * way[0])
      }
      pen.quadraticCurveTo((tx + mouth) / 2, (ty + fy) / 2 + 0.7 * scale * Math.sqrt(slack), mouth, fy)
      pen.stroke()

      // The fish, with its head to where it wants to go.
      const beat = Math.sin(time * (5 + pull * 0.5)) * 5
      pen.strokeStyle = ink
      pen.lineWidth = 2
      pen.beginPath()
      pen.moveTo(fx + 30 * f, fy)
      pen.quadraticCurveTo(fx + 6 * f, fy - 19, fx - 26 * f, fy + beat * 0.4)
      pen.lineTo(fx - 42 * f, fy - 12 + beat)
      pen.lineTo(fx - 37 * f, fy + beat)
      pen.lineTo(fx - 42 * f, fy + 12 + beat)
      pen.lineTo(fx - 26 * f, fy + beat * 0.4)
      pen.quadraticCurveTo(fx + 6 * f, fy + 17, fx + 30 * f, fy)
      pen.stroke()
      pen.beginPath()
      pen.arc(fx + 19 * f, fy - 3, 2, 0, 2 * Math.PI)
      pen.fill()
    },
  }
  return drawing
}

/** The boat lies back on her chain. Wind pushes her, and the more chain she lifts, the harder it pulls. */
function anchored(stage: Stage): Drawing {
  let [width, high, scale] = [1, 1, 1]
  let time = 0
  let since = 99
  let moving = false
  /** Metres: the chain, from the sea bed up to the bow, and the sea. */
  const LONG = 40
  const UP = 13.6
  const DEEP = 12
  /** How far the bow may be from the anchor before the last link leaves the ground. */
  const MOST = (LONG ** 2 - UP ** 2) / (2 * UP)
  const FAR = MOST * Math.asinh(LONG / MOST)
  /** Where the anchor lies and where the bow is, metres from the left. */
  let anchor = 4
  let bow = 34
  let [heave, pitch] = [0, 0]
  /** Where the anchor has ploughed. */
  let furrow = 4
  const at: [number, number] = [0.7, 0.3]
  const line = () => high * 0.39
  const X = (x: number) => x * scale
  const Y = (y: number) => line() - y * scale
  const sea = (x: number) => 0.32 * Math.sin(x * 0.24 + time * 1.05) + 0.1 * Math.sin(x * 0.62 + time * 1.7)
  const put = () => {
    moving = true
    at[0] = (X(bow) + 7 * scale) / width
    at[1] = (line() - 0.4 * scale) / high
    grip.fit(width, high, 14 * scale, 3.4 * scale)
    moving = false
  }
  const grip = handle(stage, 'The boat at anchor.', at, () => {
    if (moving) return
    since = 0
    bow = Math.max(anchor + 22, (at[0] * width) / scale - 7)
    pulled()
  })
  grip.button.classList.add('handle--drawn')
  /** Pulled too far, the anchor comes along. */
  function pulled() {
    if (bow - anchor > FAR) anchor = bow - FAR
  }
  /** The chain that hangs: how it curves, by the length of it that is lifted. */
  function curve(): number {
    let [low, top] = [0.05, MOST]
    for (let i = 0; i < 26; i++) {
      const a = (low + top) / 2
      const lifted = Math.sqrt(UP * UP + 2 * a * UP)
      if (LONG - lifted + a * Math.asinh(lifted / a) < bow - anchor) low = a
      else top = a
    }
    return low
  }
  return {
    resize(w, h) {
      ;[width, high, scale] = [w, h, Math.min(w / 58, h / 22)]
      anchor = furrow = Math.max(2.5, w / scale / 2 - 27)
      bow = anchor + 32
      put()
    },
    step(seconds) {
      time += seconds
      since += seconds
      if (since > 2.5) {
        // Left alone, she goes to and fro with the gusts.
        const home = Math.max(2.5, width / scale / 2 - 27)
        const back = (home - anchor) * Math.min(1, seconds * 0.7)
        anchor += back
        furrow += back
        bow += back + (anchor + 32.2 + 2 * Math.sin(time * 0.35) + 0.7 * Math.sin(time * 0.83) - bow - back) * Math.min(1, seconds * 0.55)
      }
      furrow = Math.min(furrow, anchor)
      heave += ((sea(bow + 4) + sea(bow + 10)) / 2 - heave) * Math.min(1, seconds * 5)
      pitch += ((sea(bow + 2) - sea(bow + 12)) / 10 - pitch) * Math.min(1, seconds * 4)
      put()
    },
    draw(pen, { ink, stream, dye }) {
      pen.lineJoin = pen.lineCap = 'round'
      // The boat, with her bow to the left, where the wind comes from.
      const boat = (f: number, y: number): [number, number] => [X(bow + 7 - f * Math.cos(pitch) + y * Math.sin(pitch)), Y(heave + f * Math.sin(pitch) + y * Math.cos(pitch))]
      const trace = (points: [number, number][], close = false) => {
        pen.beginPath()
        for (const p of points) pen.lineTo(...boat(...p))
        if (close) pen.closePath()
        pen.stroke()
      }
      pen.strokeStyle = stream
      pen.lineWidth = 1.4
      pen.beginPath()
      let on = false
      for (let x = 0; x <= width + 6; x += 6) {
        const m = x / scale
        const f = bow + 7 - m
        const hull = Math.abs(f) < 6.9 && sea(m) > heave + f * Math.sin(pitch) + keel(f)
        if (!hull) pen[on ? 'lineTo' : 'moveTo'](x, Y(sea(m)))
        on = !hull
      }
      pen.stroke()
      pen.lineWidth = 1
      trace([[-2.15, 7.4], [6.6, deck(6.6)]])
      trace([[-2.15, 7.4], [-6.8, deck(-6.8)]])
      pen.strokeStyle = ink
      pen.lineWidth = 1.6
      const along = Array.from({ length: 29 }, (_, i) => -7 + i / 2)
      trace([...along.map((f): [number, number] => [f, deck(f)]), ...along.reverse().map((f): [number, number] => [f, keel(f)])], true)
      trace([[-5.4, deck(-5.4)], [-5.4, 1.8], [-1.6, 1.8]])
      trace([[-1.6, deck(-1.6)], [-1.6, 2.7], [2.2, 2.7], [2.4, 1.55], [2.4, deck(2.4)]])
      trace([[-2.15, 1.8], [-2.15, 7.4]])

      // The sea bed, with the furrow of an anchor that came along.
      pen.strokeStyle = stream
      pen.lineWidth = 1.4
      const bed = (m: number) => -DEEP + 0.12 * Math.sin((m - furrow) * 0.5) - (m > furrow - 0.6 && m < anchor - 0.6 ? 0.35 + 0.1 * Math.sin(m * 7) : 0)
      pen.beginPath()
      for (let x = 0; x <= width + 4; x += 4) pen.lineTo(x, Y(bed(x / scale) - 0.1))
      pen.stroke()

      // The chain, dyed: along the ground first, then up in the curve that its own weight gives it.
      const a = curve()
      const lifted = Math.min(LONG, Math.sqrt(UP * UP + 2 * a * UP))
      const across = a * Math.asinh(lifted / a)
      const [ex, ey] = boat(7, deck(7))
      pen.strokeStyle = dye
      pen.lineWidth = 3
      pen.beginPath()
      pen.moveTo(X(anchor), Y(-DEEP))
      for (let i = 0; i <= 40; i++) {
        const t = i / 40
        const y = a * (Math.cosh((across * t) / a) - 1)
        pen.lineTo(X(bow - across * (1 - t)) + (ex - X(bow)) * t * t, Y(-DEEP + y) + (ey - Y(UP - DEEP)) * t * t)
      }
      pen.stroke()

      // The anchor: its shank along the chain, its arms in the ground.
      const [ax, ay] = [X(anchor), Y(-DEEP)]
      const big = Math.max(9, 1.1 * scale)
      pen.strokeStyle = ink
      pen.lineWidth = 2.5
      pen.beginPath()
      pen.moveTo(ax, ay)
      pen.lineTo(ax - big * 1.3, ay + big * 0.25)
      pen.moveTo(ax - big * 0.75, ay - big * 0.35)
      pen.quadraticCurveTo(ax - big * 1.5, ay - big * 0.05, ax - big * 1.25, ay + big * 0.25)
      pen.quadraticCurveTo(ax - big * 1.2, ay + big * 0.75, ax - big * 0.45, ay + big * 0.85)
      pen.stroke()
    },
  }
}

/** From above: metres to the right and down the page, headings clockwise from the right. The wind blows down the page. */
function returning(stage: Stage): Drawing {
  let [width, high, scale] = [1, 1, 1]
  let time = 0
  /** Who is in the water, metres from the middle, and where the boat is. */
  const who: [number, number] = [-6, 8]
  const at: [number, number] = [0.5, 0.5]
  const boat = { x: 0, y: 0, heading: 0, speed: 3 }
  /** Seconds that she glides on, before she turns, and that she has lain beside them. */
  let glides = 0
  let lies = 0
  let stopped = false
  let moving = false
  const path: [number, number][] = []
  const PASSES = 6.5

  const X = (m: number) => width / 2 + m * scale
  const Y = (m: number) => high / 2 + m * scale
  const grip = handle(stage, 'The person in the water.', at, () => {
    if (moving) return
    const [w, h] = [width / 2 / scale - 3, high / 2 / scale - 3]
    who[0] = Math.min(w, Math.max(-w, (at[0] * width - width / 2) / scale))
    who[1] = Math.min(h, Math.max(-h + 6, (at[1] * high - high / 2) / scale))
    if (stopped) {
      stopped = false
      path.length = 0
    }
    glides = lies = 0
    if (!path.length) path.push([boat.x, boat.y])
    put()
  })
  function put() {
    moving = true
    ;[at[0], at[1]] = [X(who[0]) / width, Y(who[1]) / high]
    grip.fit(width, high, 40, 40)
    moving = false
  }
  /** Someone falls in beside her while she is under way. */
  function falls() {
    const ahead = Math.max(-26, 9 - width / scale / 2)
    who[1] = Math.min(8, high / 2 / scale - 4)
    Object.assign(boat, { x: ahead, y: who[1] - 2.6, heading: -0.12, speed: 4.6 })
    who[0] = ahead
    who[1] = boat.y + 2.6
    glides = Math.min(6.5, width / scale / 15)
    lies = 0
    stopped = false
    path.length = 0
    path.push([boat.x, boat.y])
    put()
  }
  function sail(dt: number) {
    if (stopped) {
      lies += dt
      if (lies > 9) falls()
      return
    }
    // Upwind of them, so that she drifts towards them.
    const [dx, dy] = [who[0] - boat.x, who[1] - PASSES - boat.y]
    const far = Math.hypot(dx, dy)
    const off = Math.atan2(Math.sin(Math.atan2(dy, dx) - boat.heading), Math.cos(Math.atan2(dy, dx) - boat.heading))
    glides -= dt
    if (glides > 0) boat.speed += (1.8 - boat.speed) * dt * 0.3
    else {
      const wanted = far < 1.5 ? 0 : Math.min(3.4, 0.7 + far * 0.16) * (Math.abs(off) > 1.2 ? 0.45 : 1)
      boat.speed += (wanted - boat.speed) * dt * 0.9
      boat.heading += Math.max(-0.42, Math.min(0.42, off * 1.2)) * dt * Math.min(1, far / 4)
      if (far < 1.5 && boat.speed < 0.5) stopped = true
    }
    boat.x += Math.cos(boat.heading) * boat.speed * dt
    boat.y += Math.sin(boat.heading) * boat.speed * dt
    const last = path[path.length - 1]
    if (Math.hypot(boat.x - last[0], boat.y - last[1]) > 0.3) path.push([boat.x, boat.y])
  }

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      scale = Math.min(w / 58, h / 34)
      falls()
      // So that a still picture shows the whole way.
      for (let i = 0; i < 900 && !stopped; i++) sail(1 / 30)
      put()
    },
    step(seconds) {
      time += seconds
      sail(seconds * 1.6)
    },
    draw(pen, { ink, stream, dye }) {
      // Crests, square to the wind, and moving with it.
      pen.strokeStyle = stream
      pen.lineWidth = 1
      const gap = 4.6 * scale
      for (let row = -1; row < high / gap + 1; row++) {
        const y0 = row * gap + ((time * 0.5 * scale) % gap)
        pen.beginPath()
        for (let x = -5; x <= width + 5; x += 9) {
          const m = x / scale
          const y = y0 + scale * (0.5 * Math.sin(m * 0.23 + row * 1.9) + 0.22 * Math.sin(m * 0.61 - row * 2.7))
          // Broken where the hull lies.
          const [bx, by] = [(x - X(boat.x)) / scale, (y - Y(boat.y)) / scale]
          const along = bx * Math.cos(boat.heading) + by * Math.sin(boat.heading)
          const across = -bx * Math.sin(boat.heading) + by * Math.cos(boat.heading)
          if (Math.abs(along) < 7.1 && Math.abs(across) < 1.9) {
            pen.stroke()
            pen.beginPath()
          } else pen.lineTo(x, y)
        }
        pen.stroke()
      }
      // The way she took since someone fell in.
      pen.lineJoin = 'round'
      pen.strokeStyle = dye
      pen.lineWidth = 3
      pen.beginPath()
      for (const [x, y] of path) pen.lineTo(X(x), Y(y))
      pen.lineTo(X(boat.x), Y(boat.y))
      pen.stroke()

      pen.save()
      pen.translate(X(boat.x), Y(boat.y))
      pen.rotate(boat.heading)
      pen.scale(scale, scale)
      pen.lineWidth = 2 / scale
      pen.strokeStyle = ink
      const trace = (points: [number, number][]) => {
        pen.beginPath()
        for (const [x, y] of points) pen.lineTo(x, y)
        pen.closePath()
        pen.stroke()
      }
      const side = Array.from({ length: 25 }, (_, i): [number, number] => {
        const s = -1 + i / 12
        return [s * 7, 1.7 * (s > -0.2 ? 1 - ((s + 0.2) / 1.2) ** 3.6 : 1 - 0.18 * ((-0.2 - s) / 0.8) ** 2)]
      })
      trace([...side, ...side.map(([x, y]): [number, number] => [x, -y]).reverse()])
      pen.lineWidth = 1.2 / scale
      trace([[-1.6, 1.1], [2.4, 1.1], [2.4, -1.1], [-1.6, -1.1]])
      trace([[-5.4, 0.95], [-1.6, 0.95], [-1.6, -0.95], [-5.4, -0.95]])
      trace([[-7.8, 1.1], [-7, 1.1], [-7, -1.1], [-7.8, -1.1]])
      pen.restore()

      // Rings on the water around whoever is in it.
      const [x, y] = [X(who[0]), Y(who[1])]
      for (let i = 0; i < 3; i++) {
        const t = (time * 0.4 + i / 3) % 1
        pen.globalAlpha = 1 - t
        pen.lineWidth = 1.5
        pen.beginPath()
        pen.arc(x, y, 7 + 22 * t, 0, 7)
        pen.stroke()
      }
      pen.globalAlpha = 1
    },
  }
}

/** The day from left to right. The dyed line is the way the sun has come. */
function passing(stage: Stage): Drawing {
  let [width, high] = [1, 1]
  let time = 0
  /** Hours since midnight, and seconds that the sun still rests where it was put. */
  let hour = 15.5
  let left = 0
  let moving = false
  const at: [number, number] = [0.65, 0.4]
  const STARS = Array.from({ length: 70 }, (_, i): [number, number, number] => [(i * 0.6180339887 + 0.03) % 1, ((i * 0.7548776662 + 0.1) % 1) * 0.56, i % 4])
  const X = (h: number) => (h / 24) * width
  const sea = () => high * 0.64
  const rise = (h: number) => -Math.cos((h / 12) * Math.PI)
  /** Higher above the sea than deep under it, and without a bend where they meet. */
  const Y = (h: number) => sea() - high * (0.37 * rise(h) + 0.11 * rise(h) ** 2)
  const wave = (x: number) => 4.5 * Math.sin(x * 0.012 + time * 0.8) + 1.8 * Math.sin(x * 0.031 + time * 1.3)

  const grip = handle(stage, 'The sun.', at, () => {
    if (moving) return
    hour = Math.min(23.9, Math.max(0.1, at[0] * 24))
    left = 4
    put()
  })
  grip.button.classList.add('handle--drawn')
  function put() {
    moving = true
    ;[at[0], at[1]] = [X(hour) / width, Y(hour) / high]
    grip.fit(width, high, 44, 44)
    moving = false
  }

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      put()
    },
    step(seconds) {
      time += seconds
      if (left > 0) left -= seconds
      // Slower where the light changes most.
      else hour = (hour + seconds * (0.35 + 0.75 * Math.abs(rise(hour)))) % 24
      put()
    },
    draw(pen, { ink, stream, dye }) {
      const dark = Math.min(1, Math.max(0, (0.08 - rise(hour)) / 0.45))
      pen.lineCap = pen.lineJoin = 'round'

      // ---------------------------------------------------------- what comes out in the dark
      pen.strokeStyle = pen.fillStyle = ink
      for (const [x, y, size] of STARS) {
        pen.globalAlpha = dark * (0.5 + 0.4 * Math.sin(time * (0.7 + size * 0.4) + x * 40))
        pen.beginPath()
        pen.arc(x * width, y * high, 0.8 + 0.35 * size, 0, 7)
        pen.fill()
      }
      pen.strokeStyle = stream
      pen.lineWidth = 1.5
      for (let i = 0; i * 9 < width; i++) {
        const x = i * 9
        const y = high * (0.3 + 0.05 * Math.sin(x * 0.006 + time * 0.13) + 0.028 * Math.sin(x * 0.017 - time * 0.21))
        pen.globalAlpha = dark * (0.35 + 0.5 * Math.sin(x * 0.021 + time * 0.3) ** 2)
        pen.beginPath()
        pen.moveTo(x, y)
        pen.lineTo(x, y - high * (0.07 + 0.06 * Math.sin(x * 0.05 - time * 0.5) ** 2))
        pen.stroke()
      }

      // ---------------------------------------------------------- the sea, and the way of the sun
      pen.globalAlpha = 1
      pen.strokeStyle = stream
      pen.lineWidth = 1.25
      for (let row = 0; row < 7; row++) {
        const down = row * row * 2.4 + row * 5
        pen.globalAlpha = 1 - row * 0.11
        pen.beginPath()
        for (let x = 0; x <= width + 8; x += 8) pen.lineTo(x, sea() + down + wave(x + row * 170) * (1 + row * 0.12))
        pen.stroke()
      }
      pen.globalAlpha = 0.45
      pen.beginPath()
      for (let h = hour; h <= 24.01; h += 0.1) pen.lineTo(X(h), Y(h))
      pen.stroke()
      pen.globalAlpha = 1
      pen.strokeStyle = dye
      pen.lineWidth = 3
      pen.beginPath()
      for (let h = 0; h < hour; h += 0.1) pen.lineTo(X(h), Y(h))
      pen.lineTo(X(hour), Y(hour))
      pen.stroke()

      // ---------------------------------------------------------- the boat, from the side
      const long = Math.min(150, width * 0.24)
      const x = width * 0.5
      const lean = Math.atan((wave(x + long / 3) - wave(x - long / 3)) / (long / 1.5))
      pen.save()
      pen.translate(x, sea() + wave(x))
      pen.rotate(lean)
      pen.scale(long / 14, long / 14)
      pen.strokeStyle = ink
      pen.lineWidth = (2 * 14) / long
      for (const part of [
        [[-7, -1.15], [-6.6, 0.35], [6, 0.25], [7.2, -1.65], [2.5, -1.3], [-7, -1.15]],
        [[-5.4, -1.2], [-5.2, -1.95], [-1.7, -1.95], [-1.5, -3.1], [1.4, -3.1], [1.9, -1.3]],
        [[3.4, -1.35], [3.6, -5.6]],
      ]) {
        pen.beginPath()
        for (const [px, py] of part) pen.lineTo(px, py)
        pen.stroke()
      }
      // The lamp is lit in the evening.
      pen.globalAlpha = 0.25 + 0.75 * dark
      pen.fillStyle = ink
      for (const px of [-1.05, 0.15]) {
        if (dark > 0.05) pen.fillRect(px, -2.75, 0.95, 0.7)
        pen.strokeRect(px, -2.75, 0.95, 0.7)
      }
      pen.restore()

      // ---------------------------------------------------------- the sun
      const [sx, sy] = [X(hour), Y(hour)]
      pen.globalAlpha = rise(hour) > 0 ? 1 : 0.5
      pen.fillStyle = dye
      pen.beginPath()
      pen.arc(sx, sy, 11, 0, 7)
      pen.fill()
      pen.globalAlpha = 1
    },
  }
}

const DRAWINGS: Record<string, (stage: Stage) => Drawing> = { light: bouncing, down: leaning, dial: tuning, rain: raining, rod: pulling, anchor: anchored, back: returning, day: passing }
for (const tank of document.querySelectorAll<HTMLElement>('.flow')) mount(tank, DRAWINGS[tank.dataset.flow ?? ''] ?? walking)
