/*
 * The drawings for Sound. "rooms" is sound leaving a bell in one room, thrown back by its walls, and spreading
 * again from the door into the next. The dyed line is the shortest way it has to someone's ear.
 * "note" is the bangs of an engine one after another, and the sound they make together: closer together, they
 * become a note.
 */

import type { Drawing, Stage } from './drawing.ts'
import { handle, mount } from './drawing.ts'

type Spot = [number, number]

function rooms(stage: Stage): Drawing {
  /** Metres: the two rooms side by side, where the wall between them is, and its door. */
  const [LONG, WIDE, WALL, DOOR] = [9, 3.4, 4.6, [1.9, 2.9] as const]
  const BELL: Spot = [1.5, 2.3]
  const PACE = 1.5
  const APART = 0.62
  let [width, high, scale] = [1, 1, 1]
  let time = 4
  const at: Spot = [0.75, 0.35]
  const page = ([x, y]: Spot): Spot => [width / 2 + (x - LONG / 2) * scale, high / 2 + (y - WIDE / 2) * scale]
  const grip = handle(stage, 'The listener.', at)
  const middle: Spot = [WALL, (DOOR[0] + DOOR[1]) / 2]
  /** Images of the bell in the four walls of its room. */
  const images: Spot[] = [[-BELL[0], BELL[1]], [2 * WALL - BELL[0], BELL[1]], [BELL[0], -BELL[1]], [BELL[0], 2 * WIDE - BELL[1]]]

  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      scale = Math.min((w * 0.92) / LONG, (h * 0.9) / WIDE)
      const [x, y] = page([7.3, 1])
      ;[at[0], at[1]] = [x / w, y / h]
      grip.fit(w, h, 30, 30)
    },
    step(seconds) {
      time += seconds
    },
    draw(pen, { ink, stream, dye }) {
      const rings = (from: Spot, before: number, [left, right]: Spot, much: number) => {
        pen.save()
        pen.beginPath()
        const [a, b] = [page([left, 0]), page([right, WIDE])]
        pen.rect(a[0], a[1], b[0] - a[0], b[1] - a[1])
        pen.clip()
        for (let r = (time * PACE) % APART; r < 12; r += APART) {
          if (r <= before) continue
          pen.globalAlpha = Math.min(1, (much * 1.7) / (0.8 + r))
          pen.beginPath()
          pen.arc(...page(from), (r - before) * scale, 0, 2 * Math.PI)
          pen.stroke()
        }
        pen.restore()
      }
      pen.strokeStyle = stream
      pen.lineWidth = 1.5
      rings(BELL, 0, [0, WALL], 1)
      for (const image of images) rings(image, 0, [0, WALL], 0.6)
      rings(middle, Math.hypot(middle[0] - BELL[0], middle[1] - BELL[1]), [WALL, LONG], 1.1)

      pen.strokeStyle = ink
      pen.lineWidth = 2
      const line = (points: Spot[]) => {
        pen.beginPath()
        for (const p of points) pen.lineTo(...page(p))
        pen.stroke()
      }
      line([[WALL, 0], [LONG, 0], [LONG, WIDE], [0, WIDE], [0, 0], [WALL, 0], [WALL, DOOR[0]]])
      line([[WALL, DOOR[1]], [WALL, WIDE]])
      // The door, open.
      line([[WALL, DOOR[0]], [WALL + 0.75, DOOR[0] - 0.62]])

      // Straight to the ear, or through the door and around its edge.
      const ear: Spot = [(at[0] * width - width / 2) / scale + LONG / 2, (at[1] * high - high / 2) / scale + WIDE / 2]
      const way: Spot[] = [BELL]
      if (ear[0] > WALL) {
        const straight = BELL[1] + ((ear[1] - BELL[1]) * (WALL - BELL[0])) / (ear[0] - BELL[0])
        way.push([WALL, Math.min(DOOR[1] - 0.04, Math.max(DOOR[0] + 0.04, straight))])
      }
      way.push(ear)
      pen.strokeStyle = pen.fillStyle = dye
      pen.lineWidth = 3
      line(way)
      const parts = way.slice(1).map((p, k) => Math.hypot(p[0] - way[k][0], p[1] - way[k][1]))
      const all = parts.reduce((a, b) => a + b, 0)
      for (let gone = (time * PACE) % (APART * 4); gone < all; gone += APART * 4) {
        const k = gone > parts[0] ? 1 : 0
        const share = (gone - (k ? parts[0] : 0)) / parts[k]
        pen.beginPath()
        pen.arc(...page([way[k][0] + (way[k + 1][0] - way[k][0]) * share, way[k][1] + (way[k + 1][1] - way[k][1]) * share]), 5, 0, 2 * Math.PI)
        pen.fill()
      }

      // The bell, swinging with every ring it sends out.
      const swing = 0.22 * Math.cos((time * PACE * Math.PI) / APART)
      pen.save()
      pen.translate(...page(BELL))
      pen.rotate(swing)
      pen.scale(scale / 100, scale / 100)
      pen.strokeStyle = ink
      pen.fillStyle = getComputedStyle(stage.tank).getPropertyValue('--bench')
      pen.lineWidth = 200 / scale
      pen.beginPath()
      pen.moveTo(-26, 22)
      pen.quadraticCurveTo(-17, 12, -16, -6)
      pen.quadraticCurveTo(-14, -24, 0, -24)
      pen.quadraticCurveTo(14, -24, 16, -6)
      pen.quadraticCurveTo(17, 12, 26, 22)
      pen.closePath()
      pen.fill()
      pen.stroke()
      pen.beginPath()
      pen.arc(-swing * 26, 27, 5, 0, 2 * Math.PI)
      pen.stroke()
      pen.restore()
    },
  }
}

function note(stage: Stage): Drawing {
  /** Seconds that fit in the drawing, slowed down, and how a single bang rings and dies. */
  const [SPAN, RINGS, DIES] = [2, 13, 7]
  let [width, high] = [1, 1]
  let [left, wide] = [0, 1]
  /** Bangs a second, in the drawing's slow time. */
  let pace = 2
  let moving = false
  let time = 0
  /** When each bang fell, newest last, and how hard it was. */
  let bangs: Spot[] = []
  let due = 0
  const at: Spot = [0.2, 0.9]
  const grip = handle(stage, 'The speed of the engine.', at, () => {
    if (moving) return
    const share = Math.min(1, Math.max(0, (at[0] * width - left) / wide))
    pace = 1.4 * 10 ** share
    put()
  })
  function put() {
    moving = true
    ;[at[0], at[1]] = [(left + wide * Math.log10(pace / 1.4)) / width, 0.9]
    grip.fit(width, high, 30, 30)
    moving = false
  }
  function go(seconds: number) {
    time += seconds
    for (due -= seconds * pace; due <= 0; due++) bangs.push([time, 0.8 + 0.4 * Math.random()])
    bangs = bangs.filter(([t]) => time - t < SPAN + 1)
  }
  return {
    resize(w, h) {
      ;[width, high] = [w, h]
      wide = Math.min(w * 0.86, h * 2.8)
      left = (w - wide) / 2
      put()
      if (!bangs.length) for (let i = 0; i < 200; i++) go(1 / 60)
    },
    step(seconds) {
      go(seconds * 0.5)
    },
    draw(pen, { ink, stream, dye }) {
      const x = (t: number) => left + wide * (1 - (time - t) / SPAN)
      const [top, axis, low] = [high * 0.1, high * 0.5, high * 0.9]
      pen.lineWidth = 2
      pen.strokeStyle = ink
      for (const [t, hard] of bangs) {
        if (x(t) < left) continue
        pen.beginPath()
        pen.moveTo(x(t), top)
        pen.lineTo(x(t), top + hard * high * 0.09)
        pen.stroke()
      }
      pen.lineWidth = 1
      pen.strokeStyle = stream
      for (const y of [axis, low]) {
        pen.beginPath()
        pen.moveTo(left, y)
        pen.lineTo(left + wide, y)
        pen.stroke()
      }
      pen.strokeStyle = dye
      pen.lineWidth = 3
      pen.lineJoin = 'round'
      pen.beginPath()
      const count = Math.round(wide / 2)
      const size = (high * 0.21) / Math.sqrt(1 + pace / 7)
      for (let i = 0; i <= count; i++) {
        const t = time - SPAN * (1 - i / count)
        let v = 0
        for (const [from, hard] of bangs) if (from <= t) v += hard * Math.exp((from - t) * DIES) * Math.sin((t - from) * RINGS * 2 * Math.PI)
        pen.lineTo(left + (wide * i) / count, axis - v * size)
      }
      pen.stroke()
    },
  }
}

for (const tank of document.querySelectorAll<HTMLElement>('.flow')) mount(tank, tank.dataset.flow === 'note' ? note : rooms)
