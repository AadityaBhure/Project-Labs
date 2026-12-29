/* The tray for cards: where each card lies on the felt, how it gets there, and the hand that moves it. */

import type { Quaternion } from '../../switches-and-objects/shared/falling.ts'
import type { Gadget } from '../../switches-and-objects/shared/hands.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Gaze } from '../../walking-on-deck/shared/show.ts'
import type { Flat, Sheet } from './draw.ts'
import type { Card, Layout, Spot } from './patience.ts'
import { createPatience, rank, suit } from './patience.ts'

/** A card, metres, and half the felt (the-boat/blender/house.py). */
const [WIDE, TALL] = [0.054, 0.075]
const FELT = { wide: 0.215, tall: 0.155 }
const COLUMN = 0.0605
const TOP = FELT.tall - 0.007 - TALL / 2
const PILES = TOP - TALL - 0.009
/** How far apart cards of a pile lie: shut ones and open ones. */
const STEPS = { shut: 0.0075, open: 0.0185 }
const across = (i: number) => (i - 3) * COLUMN

// ---------------------------------------------------------------- the picture of all cards

const [CELL, ROW, W, H] = [146, 204, 140, 194]
const SIZE = [2048, 1024]
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const at = (column: number, row: number): Flat['from'] => [(column * CELL + 3) / SIZE[0], (row * ROW + 3) / SIZE[1], W / SIZE[0], H / SIZE[1]]
const PICTURE = { back: at(0, 4), place: at(1, 4), shade: at(2, 4), finger: at(3, 4), again: at(4, 4) }

function sign(pen: CanvasRenderingContext2D, which: number, x: number, y: number, size: number) {
  pen.save()
  pen.translate(x, y)
  pen.scale(size, size)
  pen.beginPath()
  if (which === 3) {
    pen.moveTo(0, -0.56)
    pen.quadraticCurveTo(0.16, -0.22, 0.42, 0)
    pen.quadraticCurveTo(0.16, 0.22, 0, 0.56)
    pen.quadraticCurveTo(-0.16, 0.22, -0.42, 0)
    pen.quadraticCurveTo(-0.16, -0.22, 0, -0.56)
  } else if (which === 2) {
    for (const [a, b] of [[0, -0.24], [-0.24, 0.1], [0.24, 0.1]]) {
      pen.moveTo(a + 0.235, b)
      pen.arc(a, b, 0.235, 0, 7)
    }
    pen.moveTo(-0.05, 0)
    pen.lineTo(0.05, 0)
    pen.quadraticCurveTo(0.05, 0.36, 0.17, 0.5)
    pen.lineTo(-0.17, 0.5)
    pen.quadraticCurveTo(-0.05, 0.36, -0.05, 0)
  } else {
    // A heart, and upside down on a stem a spade.
    const f = which === 1 ? 1 : -1
    pen.moveTo(0, 0.5 * f)
    pen.bezierCurveTo(-0.14, 0.26 * f, -0.5, 0.1 * f, -0.5, -0.18 * f)
    pen.bezierCurveTo(-0.5, -0.52 * f, -0.1, -0.54 * f, 0, -0.2 * f)
    pen.bezierCurveTo(0.1, -0.54 * f, 0.5, -0.52 * f, 0.5, -0.18 * f)
    pen.bezierCurveTo(0.5, 0.1 * f, 0.14, 0.26 * f, 0, 0.5 * f)
    if (which === 0) {
      pen.moveTo(-0.04, 0.1)
      pen.lineTo(0.04, 0.1)
      pen.quadraticCurveTo(0.05, 0.4, 0.17, 0.52)
      pen.lineTo(-0.17, 0.52)
      pen.quadraticCurveTo(-0.05, 0.4, -0.04, 0.1)
    }
  }
  pen.fill()
  pen.restore()
}
/** Where the signs of a card stand, as on every pack since long ago: across and up, from the middle. */
const PIPS: Record<number, [number, number][]> = (() => {
  const [l, r] = [-0.24, 0.24]
  const four = (y: number): [number, number][] => [[l, -y], [r, -y], [l, y], [r, y]]
  const mid = (...ys: number[]): [number, number][] => ys.map((y) => [0, y])
  const six: [number, number][] = [...four(0.3), [l, 0], [r, 0]]
  const nine: [number, number][] = [...four(0.31), ...four(0.105)]
  return { 1: mid(-0.3, 0.3), 2: mid(-0.3, 0, 0.3), 3: four(0.3), 4: [...four(0.3), [0, 0]], 5: six, 6: [...six, [0, -0.15]], 7: [...six, [0, -0.15], [0, 0.15]], 8: [...nine, [0, 0]], 9: [...nine, [0, -0.208], [0, 0.208]] }
})()

function printed(): Sheet {
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE[0], height: SIZE[1] })
  const pen = canvas.getContext('2d')!
  const blank = (x: number, y: number, fill: string) => {
    pen.beginPath()
    pen.roundRect(x, y, W, H, 10)
    pen.fillStyle = fill
    pen.fill()
  }
  pen.textAlign = 'center'
  pen.textBaseline = 'alphabetic'
  for (let c = 0; c < 52; c++) {
    const [s, r] = [suit(c), rank(c)]
    const [x, y] = [r * CELL + 3, s * ROW + 3]
    blank(x, y, '#f4efe2')
    pen.strokeStyle = 'rgba(60, 45, 30, 0.35)'
    pen.lineWidth = 1.5
    pen.stroke()
    pen.fillStyle = s % 2 ? '#b3201c' : '#1c1d22'
    for (const half of [0, 1]) {
      pen.save()
      pen.translate(x + W / 2, y + H / 2)
      if (half) pen.rotate(Math.PI)
      pen.font = '700 35px "Archivo Variable", Arial, sans-serif'
      pen.fillText(RANKS[r], -W / 2 + (r === 9 ? 25 : 20), -H / 2 + 31, 40)
      sign(pen, s, -W / 2 + 51 + (r === 9 ? 7 : 0), -H / 2 + 19, 24)
      if (r > 0 && r < 10) for (const [px, py] of PIPS[r]) if (py < 0 || (!half && py === 0)) sign(pen, s, px * W * 0.86, py * H * 0.72 + 9 * (py < 0 ? 1 : 0), 27)
      if (r > 9) {
        // Two halves of a plain figure: a crown or a cap over a robe.
        pen.beginPath()
        pen.rect(-44, -62, 88, 62)
        pen.save()
        pen.clip()
        const ink: string = s % 2 ? '#b3201c' : '#1c1d22'
        pen.fillStyle = s % 2 ? '#d9a441' : '#c99a3c'
        pen.beginPath()
        if (r === 12) for (const [i, [a, b]] of [[-22, -26], [-26, -58], [-11, -42], [0, -61], [11, -42], [26, -58], [22, -26]].entries()) pen[i ? 'lineTo' : 'moveTo'](a, b)
        else if (r === 11) {
          pen.moveTo(-24, -30)
          pen.quadraticCurveTo(0, -68, 24, -30)
        } else {
          pen.moveTo(-24, -34)
          pen.lineTo(24, -44)
          pen.lineTo(20, -30)
          pen.lineTo(-22, -26)
        }
        pen.fill()
        pen.fillStyle = '#e8c9a4'
        pen.beginPath()
        pen.ellipse(0, -24, 14, 15, 0, 0, 7)
        pen.fill()
        pen.fillStyle = ink
        pen.beginPath()
        pen.moveTo(-44, 0)
        pen.lineTo(-44, -7)
        pen.quadraticCurveTo(-30, -14, -11, -14)
        pen.lineTo(0, -5)
        pen.lineTo(11, -14)
        pen.quadraticCurveTo(30, -14, 44, -7)
        pen.lineTo(44, 0)
        pen.fill()
        pen.fillStyle = '#d9a441'
        for (const x of [-36, -27, 24, 33]) pen.fillRect(x, -12, 3, 12)
        pen.fillStyle = ink
        pen.fillRect(-7, -27, 4, 3)
        pen.fillRect(4, -27, 4, 3)
        if (r !== 10) pen.fillRect(-4, -17, 9, 2)
        pen.restore()
        pen.lineWidth = 2
        pen.strokeStyle = ink
        pen.strokeRect(-44, -62, 88, 62)
      }
      pen.restore()
    }
    if (r === 0) sign(pen, s, x + W / 2, y + H / 2, 78)
  }
  // The back: small waves in a frame.
  const [x0, y0] = [3, 4 * ROW + 3]
  blank(x0, y0, '#f4efe2')
  pen.save()
  pen.beginPath()
  pen.roundRect(x0 + 8, y0 + 8, W - 16, H - 16, 6)
  pen.fillStyle = '#1f3f63'
  pen.fill()
  pen.clip()
  pen.strokeStyle = '#8fb0c9'
  pen.lineWidth = 2
  for (let y = -10; y < H + 20; y += 13) for (let x = -10 + ((y + 10) % 26 ? 13 : 0); x < W + 20; x += 26) {
    for (const r of [11, 7]) {
      pen.beginPath()
      pen.arc(x0 + x, y0 + y, r, Math.PI, 0)
      pen.stroke()
    }
  }
  pen.restore()
  // An empty place, a shadow, the fingertip, and the sign for turning the pack over.
  pen.strokeStyle = 'rgba(225, 235, 220, 0.3)'
  pen.lineWidth = 3
  for (const k of [1, 4]) {
    pen.beginPath()
    pen.roundRect(k * CELL + 6, y0 + 3, W - 6, H - 6, 9)
    pen.stroke()
  }
  pen.beginPath()
  pen.arc(4 * CELL + 3 + W / 2, y0 + H / 2, 30, 0.6, 5.7)
  pen.stroke()
  pen.save()
  pen.filter = 'blur(7px)'
  pen.fillStyle = '#000'
  pen.beginPath()
  pen.roundRect(2 * CELL + 3 + 16, y0 + 16, W - 32, H - 32, 10)
  pen.fill()
  pen.restore()
  const dot = pen.createRadialGradient(3 * CELL + 3 + W / 2, y0 + H / 2, 0, 3 * CELL + 3 + W / 2, y0 + H / 2, 62)
  for (const [t, c] of [[0, 'rgba(255, 250, 235, 0.95)'], [0.24, 'rgba(255, 250, 235, 0.95)'], [0.34, 'rgba(20, 20, 20, 0.5)'], [1, 'rgba(20, 20, 20, 0)']] as const) dot.addColorStop(t, c)
  pen.fillStyle = dot
  pen.fillRect(3 * CELL + 3, y0, W, H)
  return { canvas, changed: true }
}

// ---------------------------------------------------------------- the game on the tray

interface Lying {
  x: number
  y: number
  turn: number
  /** 0 shut, 1 open. */
  face: number
  /** How high it is held, and its place in the order from the felt up. */
  high: number
  order: number
}
interface Stored {
  layout?: Layout
  played: number
  out: number
}
function remembered(): Stored {
  try {
    const was = JSON.parse(localStorage.getItem('patience') ?? '') as Stored
    if (typeof was.played === 'number') return was
  } catch {
    // Not played yet, or storage is blocked.
  }
  return { played: 0, out: 0 }
}

export type Rustle = 'lay' | 'turn' | 'shuffle'

export function createTray(told: { out(minutes: number): void; sound(what: Rustle): void }) {
  const stored = remembered()
  const game = createPatience(Math.random, stored.layout)
  const sheet = printed()
  const cards: Lying[] = Array.from({ length: 52 }, () => ({ x: across(0), y: TOP, turn: 0, face: 0, high: 0, order: 0 }))
  const finger = { x: 0, y: -0.02 }
  /** What is being dragged, from where, and where the finger took hold of it. */
  let grip: { from: Spot; cards: Card[]; x: number; y: number; fx: number; fy: number; far: number } | null = null
  let over = game.won
  let since = 0
  let began = 0
  let hint = 14
  let free = true

  function store() {
    stored.layout = game.now
    try {
      localStorage.setItem('patience', JSON.stringify(stored))
    } catch {
      // Storage is blocked: the game lasts until the page closes.
    }
  }
  /** Where every card belongs. */
  function places(): (Lying & { card: Card })[] {
    const { stock, waste, homes, piles } = game.now
    const out: (Lying & { card: Card })[] = []
    let order = 0
    // A hand never lays them quite straight.
    const put = (card: Card, x: number, y: number, face: number) => {
      const [a, b] = [Math.sin(card * 12.9898 + x * 40) * 0.5, Math.sin(card * 78.233 + y * 40) * 0.5]
      out.push({ card, x: x + a * 0.0014, y: y + b * 0.0012, turn: a * b * 0.05, face, high: 0, order: order++ })
    }
    stock.forEach((c, i) => put(c, across(0) + i * 0.00006, TOP + i * 0.0001, 0))
    waste.forEach((c) => put(c, across(1), TOP, 1))
    homes.forEach((h, i) => h.forEach((c) => put(c, across(3 + i), TOP, 1)))
    piles.forEach(({ cards: pile, shut }, i) => {
      const long = Math.max(0, pile.length - 1)
      const [a, b] = [Math.min(shut, long) * STEPS.shut, Math.max(0, long - shut) * STEPS.open]
      const room = PILES + FELT.tall - TALL / 2 - 0.004
      // Long piles are pushed together, the open part last.
      const tight = a + b > room ? Math.max(0.3, (room - a) / b) : 1
      let y = PILES
      pile.forEach((c, k) => {
        put(c, across(i), y, k >= shut ? 1 : 0)
        y -= k >= shut ? STEPS.open * tight : STEPS.shut
      })
    })
    return out
  }
  let wanted = places()
  for (const w of wanted) Object.assign(cards[w.card], w)
  function changed(sound: Rustle | null = 'lay') {
    wanted = places()
    store()
    if (sound) told.sound(sound)
    if (game.won && !over) {
      over = true
      stored.out++
      stored.layout = undefined
      store()
      told.out(since / 60)
    }
  }
  function deal() {
    game.deal()
    stored.played++
    over = false
    since = 0
    grip = null
    for (const c of cards) Object.assign(c, { face: 0 })
    began = 0.9
    changed('shuffle')
  }

  /** What lies under the finger. */
  function under(x: number, y: number, asPlace = false): Spot | null {
    const near = (cx: number, cy: number, more = 0) => Math.abs(x - cx) < WIDE / 2 + 0.003 && Math.abs(y - cy) < TALL / 2 + 0.003 + more
    if (near(across(0), TOP)) return { on: 'stock' }
    if (near(across(1), TOP)) return { on: 'waste' }
    for (let i = 0; i < 4; i++) if (near(across(3 + i), TOP)) return { on: 'home', at: i }
    for (let i = 0; i < 7; i++) {
      if (Math.abs(x - across(i)) > COLUMN / 2 || y > PILES + TALL / 2 + 0.004) continue
      const pile = game.now.piles[i].cards
      if (asPlace || !pile.length) return { on: 'pile', at: i, from: 0 }
      for (let k = pile.length - 1; k >= 0; k--) {
        const w = wanted.find((o) => o.card === pile[k])!
        if (y < w.y + TALL / 2 && y > w.y - TALL / 2 - 0.004) return { on: 'pile', at: i, from: k }
      }
      return asPlace ? { on: 'pile', at: i, from: 0 } : null
    }
    return null
  }
  const go = (x: number, y: number) => {
    const [a, b] = [Math.max(-FELT.wide, Math.min(FELT.wide, x)), Math.max(-FELT.tall, Math.min(FELT.tall, y))]
    if (grip) grip.far += Math.hypot(a - finger.x, b - finger.y)
    Object.assign(finger, { x: a, y: b })
  }

  const gadget: Gadget = {
    name: 'loose-tray', up: false, wide: false, far: 0.5, small: 0.55, label: 'E to play, click to put the card tray down',
    /** Tipped towards the eyes, a little below where they look. */
    lies({ eye, ahead, right, up }: Gaze) {
      const [c, s] = [Math.cos(0.42), Math.sin(0.42)]
      const face = ahead.map((v, i) => -v * c + up[i] * s) as Vector
      const back = up.map((v, i) => -v * c - ahead[i] * s) as Vector
      return { at: eye.map((v, i) => v + ahead[i] * 0.475 - up[i] * 0.012) as Vector, q: turned(right, face, back) }
    },
    slide(right, down) {
      free = false
      go(finger.x + right * 0.42, finger.y - down * 0.42)
    },
    touch(x, y) {
      free = true
      go(x, y)
      return !!grip || (Math.abs(x) < FELT.wide + 0.03 && Math.abs(y) < FELT.tall + 0.03)
    },
    press() {
      if (began > 0) return
      if (over) return deal()
      hint = Math.min(hint, 5)
      const from = under(finger.x, finger.y)
      if (!from) return
      if (from.on === 'stock') return void (game.turn() && changed('turn'))
      const lifted = game.lifted(from)
      if (!lifted.length) return
      const w = wanted.find((o) => o.card === lifted[0])!
      grip = { from, cards: lifted, x: w.x, y: w.y, fx: finger.x, fy: finger.y, far: 0 }
    },
    release() {
      if (!grip) return
      const { from, cards: lifted, far, x, y, fx, fy } = grip
      grip = null
      if (far < 0.006) {
        const to = game.best(from)
        if (to && game.move(from, to)) changed()
        return
      }
      // The place that the lifted card covers most, or the one under the finger.
      const [cx, cy] = [x + finger.x - fx, y + finger.y - fy]
      for (const [a, b] of [[cx, cy], [finger.x, finger.y]]) {
        const to = under(a, b, true)
        if (to && to.on !== 'stock' && to.on !== 'waste' && game.fits(lifted, to) && game.move(from, to)) return changed()
      }
    },
    wheel: () => {},
  }

  return {
    gadget, sheet, game, finger, stored,
    /** For the keyboard. */
    key(code: string): boolean {
      if (code === 'KeyZ') {
        if (!grip && !over && game.back()) changed()
      } else if (code === 'KeyN') deal()
      else return false
      return true
    },
    /** What to say about it now. */
    get hint(): string {
      if (over) return `It came out${stored.out > 1 ? `, for the ${ordinal(stored.out)} time` : ''}. Click to deal again`
      return hint > 0 ? 'Click a card to send it where it fits, or drag it. Z takes a move back, N deals again, E puts the tray down' : ''
    },
    step(dt: number) {
      const up = gadget.up
      if (up) {
        since += dt
        hint -= dt
      } else grip = null
      if (began > 0) began -= dt
      const next = up && !grip && !over && began <= 0 ? game.ending() : null
      if (next && cards.every((c) => c.high < 0.002)) {
        game.move(...next)
        changed()
      }
      for (const w of wanted) {
        const c = cards[w.card]
        const k = grip ? grip.cards.indexOf(w.card) : -1
        let [x, y, turn, high] = [w.x, w.y, w.turn, 0]
        if (k >= 0 && grip!.far > 0.003) [x, y, turn, high] = [grip!.x + finger.x - grip!.fx, grip!.y + finger.y - grip!.fy - k * STEPS.open, 0, 0.012 + 0.0004 * k]
        // Dealt one after another.
        const wait = began > 0 && began > 0.75 - 0.013 * w.order
        const soon = wait ? 0 : 1 - Math.exp(-dt * (k >= 0 ? 38 : 13))
        const off = Math.hypot(x - c.x, y - c.y)
        c.x += (x - c.x) * soon
        c.y += (y - c.y) * soon
        c.turn += (turn - c.turn) * soon
        c.high += (Math.max(high, Math.min(0.01, off * 0.3)) - c.high) * (1 - Math.exp(-dt * 20))
        c.face += Math.max(-dt * 6, Math.min(dt * 6, (wait ? 0 : w.face) - c.face))
        c.order = w.order + (k >= 0 || off > 0.004 ? 100 : 0)
      }
    },
    /** Everything that lies on the felt, from the bottom up. */
    flats(): Flat[] {
      const out: Flat[] = []
      const { stock, waste } = game.now
      const flat = (x: number, y: number, z: number, from: Flat['from'], more: Partial<Flat> = {}) => out.push({ x, y, z, turn: 0, wide: WIDE, tall: TALL, from, ...more })
      if (!stock.length) flat(across(0), TOP, 0.0002, waste.length ? PICTURE.again : PICTURE.place)
      for (let i = 0; i < 4; i++) if (!game.now.homes[i].length) flat(across(3 + i), TOP, 0.0002, PICTURE.place)
      game.now.piles.forEach((p, i) => !p.cards.length && flat(across(i), PILES, 0.0002, PICTURE.place))
      const order = wanted.map((w) => w.card).sort((a, b) => cards[a].order - cards[b].order)
      // Of cards that lie on one another at rest only the top two can show.
      const buried = new Set([...stock.slice(0, -2), ...waste.slice(0, -2), ...game.now.homes.flatMap((h) => h.slice(0, -2))])
      let z = 0.0004
      for (const card of order) {
        const c = cards[card]
        if (buried.has(card) && c.order < 100) continue
        z += 0.00012
        const shown = Math.abs(2 * c.face - 1)
        const [x, y, turn] = [c.x, c.y, c.turn]
        const lift = c.high
        flat(x + 0.0008 + lift * 0.35, y - 0.0012 - lift * 0.6, z, PICTURE.shade, { shadow: true, cover: 0.34 - Math.min(0.12, lift * 8), wide: WIDE * (1.16 + lift * 6), tall: TALL * (1.13 + lift * 5), turn })
        flat(x, y, z + lift + 0.00005, c.face > 0.5 ? at(rank(card), suit(card)) : PICTURE.back, { wide: WIDE * Math.max(0.04, shown), turn })
      }
      if (gadget.up && !free) flat(finger.x, finger.y, z + 0.016, PICTURE.finger, { wide: 0.024, tall: 0.0333 })
      return out
    },
  }
}
export type Tray = ReturnType<typeof createTray>

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

/** The turn that lays x, y and z along these. */
export function turned(x: Vector, y: Vector, z: Vector): Quaternion {
  const t = x[0] + y[1] + z[2]
  if (t > 0) {
    const s = 2 * Math.sqrt(t + 1)
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2])
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2])
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1])
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]
}
