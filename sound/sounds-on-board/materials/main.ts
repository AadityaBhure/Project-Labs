/*
 * One thing falls on another. The lines are the pitches at which each of them can swing: they jump up with the
 * strength the knock gave them, and sink ten times more slowly than they really die out, or nobody could follow.
 */

import { across, bench, DYE, HIGHEST, INK, LINE, LOWEST } from '../shared/bench.ts'
import type { Room } from '../shared/bench.ts'
import type { Mode, Under, Voice } from '../shared/struck.ts'
import { felt, step, strike, thing, touches, under } from '../shared/struck.ts'

type Outline = [number, number][]
/** Half outlines in centimetres, from the bottom up, and how much of its speed each keeps when it bounces off wood. */
const THINGS: { name: string; key: string; shape: Outline; more?: Outline; bounce: number }[] = [
  { name: 'Mug', key: 'mug', shape: [[3.9, 0], [4.1, 0.6], [4.1, 9.5]], more: [[4.1, 8], [6.4, 7.6], [6.8, 5], [6, 2.8], [4.1, 2.2]], bounce: 0.32 },
  { name: 'Cup', key: 'cup', shape: [[2.4, 0], [3.4, 1.6], [4.2, 6]], more: [[4, 5], [5.8, 4.8], [5.6, 2.8], [3.6, 2]], bounce: 0.32 },
  { name: 'Fruit bowl', key: 'bowl', shape: [[4.5, 0], [5, 0.8], [9.5, 3.2], [12, 8]], bounce: 0.22 },
  { name: 'Bottle', key: 'bottle', shape: [[3.8, 0], [3.8, 17], [3.2, 19.5], [1.5, 23], [1.4, 29]], bounce: 0.3 },
  { name: 'Jar', key: 'jar', shape: [[4, 0], [4, 10], [3.4, 11.2], [3.4, 13]], bounce: 0.3 },
  { name: 'Steel kettle', key: 'kettle', shape: [[9, 0], [9.6, 2], [8.2, 9], [4, 12.5], [1.2, 13], [1.2, 14.5]], more: [[8.6, 6], [14, 11], [15, 10.6]], bounce: 0.15 },
  { name: 'Lemon', key: 'lemon', shape: [[0.8, 0], [2.4, 0.8], [3.1, 3], [2.4, 5.4], [0.7, 6.8]], bounce: 0.42 },
  { name: 'Book', key: 'book', shape: [[11, 0], [11, 3]], bounce: 0.05 },
  { name: 'Binoculars', key: 'binoculars', shape: [[9, 0], [9, 9], [6, 14], [3, 14], [2, 8]], bounce: 0.2 },
  { name: 'Pencil', key: 'pencil', shape: [[8.5, 0], [8.5, 0.7]], bounce: 0.45 },
  { name: 'Cushion', key: 'cushion', shape: [[16, 0.5], [20, 6], [16, 11.5]], bounce: 0.02 },
]
const SURFACES: { name: string; key: Under; keeps: number }[] = [
  { name: 'The table', key: 'table', keeps: 1 }, { name: 'The galley counter', key: 'counter', keeps: 1 }, { name: 'The cabin floor', key: 'sole', keeps: 0.9 }, { name: 'The teak deck', key: 'deck', keeps: 0.9 },
  { name: 'The wheelhouse roof', key: 'roof', keeps: 0.9 }, { name: 'The steel cooker', key: 'metal', keeps: 1.1 }, { name: 'A cushion', key: 'cushion', keeps: 0.15 },
]

let what = THINGS[0]
let onto = SURFACES[0]
let from = 0.3
/** Height of its bottom above the surface, metres, and its speed upwards. */
let height = from
let speed = 0
let falls = false
let shook = 0
let said = ''
interface Bar { pitch: number; decay: number; now: number; own: boolean }
let bars: Bar[] = []

function lines() {
  const from = (v: Voice, own: boolean) => v.modes.map(([pitch, decay]: Mode) => ({ pitch, decay, now: 0, own }))
  bars = [...from(thing(what.key), true), ...from(under(onto.key), false)]
}
function play(samples: Float32Array, loud: number) {
  const { context, dry, room } = page.sound()
  const buffer = context.createBuffer(1, samples.length, context.sampleRate)
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
  const [source, gain, send] = [context.createBufferSource(), context.createGain(), context.createGain()]
  source.buffer = buffer
  gain.gain.value = loud
  send.gain.value = 0.25
  source.connect(gain).connect(dry)
  gain.connect(send).connect(room)
  source.start()
}
function land(v: number) {
  const [a, b] = [thing(what.key), under(onto.key)]
  play(strike(page.sound().context.sampleRate, a, b, v), 0.8)
  const long = touches(a, b, v)
  const push = Math.min(1.5, Math.sqrt(Math.min(a.weight, b.weight))) * v ** 0.85
  const all = [...a.modes.map((m) => [m, 1.1] as const), ...b.modes.map((m) => [m, 0.35] as const)]
  all.forEach(([[f, , loud], share], i) => (bars[i].now = Math.max(bars[i].now, loud * push * share * felt(f, long))))
  shook = Math.min(1, v / 3)
  if (!said) said = `They touch for ${(long * 1000).toFixed(long < 0.001 ? 2 : 1)} thousandths of a second`
}
function drop() {
  page.sound()
  height = from
  speed = 0
  falls = true
  said = ''
}
function put() {
  height = from
  falls = false
  said = ''
  lines()
}

const page = bench('Materials', 'Something falls on a surface, and lines show the pitches that both swing at', draw)
page.button('Drop it', drop)
page.button('Walk on it', () => {
  const { context } = page.sound()
  for (let k = 0; k < 5; k++) setTimeout(() => play(step(context.sampleRate, onto.key, 0), 0.8), k * 560)
})
page.speaker()
page.choice('What', THINGS.map((t) => t.name), (i) => {
  what = THINGS[i]
  put()
})
page.choice('On', SURFACES.map((s) => s.name), (i) => {
  onto = SURFACES[i]
  put()
})
page.slider('From', [1, 150, 1, 30], (v) => `${v} cm`, (v) => {
  from = v / 100
  height = from
  falls = false
})
page.help('A higher fall is not only louder but brighter, because the two touch for a shorter time. Try the mug on the table, then on a cushion. The lines below are the pitches of both; they sink ten times more slowly than the sound.')
lines()

function draw(pen: CanvasRenderingContext2D, room: Room, dt: number) {
  // Small steps, so that a quick bounce is not missed.
  for (let k = 0; k < 4 && falls; k++) {
    speed -= (9.81 * dt) / 4
    height += (speed * dt) / 4
    if (height > 0 || speed > 0) continue
    height = 0
    const hit = -speed
    if (hit > 0.1) land(hit)
    speed = hit * what.bounce * onto.keeps
    if (speed < 0.1) {
      speed = 0
      falls = false
    }
  }
  shook *= Math.exp(-dt * 14)

  // ---------------------------------------------------------------- the fall
  const cut = room.top + room.height * 0.6
  const middle = room.left + room.width / 2
  // The fall and the thing above it just fit.
  const u = Math.min(1500, (cut - room.top) / (from + what.shape[what.shape.length - 1][1] / 100 + 0.02))
  const sink = onto.key === 'cushion' && height < 0.02 ? 0.02 : 0
  const base = cut - (height - sink) * u
  const half = Math.min(room.width * 0.44, 0.7 * u)
  pen.strokeStyle = INK
  pen.lineWidth = 2
  pen.beginPath()
  pen.moveTo(middle - half, cut)
  pen.quadraticCurveTo(middle, cut + shook * 7 + sink * u * 2, middle + half, cut)
  pen.lineTo(middle + half, cut + 0.035 * u)
  pen.lineTo(middle - half, cut + 0.035 * u)
  pen.closePath()
  pen.stroke()
  pen.strokeStyle = DYE
  pen.fillStyle = '#16262c'
  pen.lineWidth = 2.5
  const cm = u / 100
  if (what.more) {
    pen.beginPath()
    for (const [x, y] of what.more) pen.lineTo(middle + x * cm, base - y * cm)
    pen.stroke()
  }
  pen.beginPath()
  for (const [x, y] of what.shape) pen.lineTo(middle + x * cm, base - y * cm)
  for (const [x, y] of [...what.shape].reverse()) pen.lineTo(middle - x * cm, base - y * cm)
  pen.closePath()
  pen.fill()
  pen.stroke()

  // ---------------------------------------------------------------- the pitches
  const [low, tall] = [room.top + room.height - 26, room.height * 0.25]
  const x = (f: number) => room.left + across(f) * room.width
  pen.font = '15px "Archivo Variable", system-ui, sans-serif'
  pen.textAlign = 'center'
  pen.textBaseline = 'top'
  pen.fillStyle = '#c3d0d2'
  pen.strokeStyle = LINE
  pen.lineWidth = 1
  pen.beginPath()
  pen.moveTo(room.left, low)
  pen.lineTo(room.left + room.width, low)
  pen.stroke()
  for (const [f, label] of [[50, '50 Hz'], [200, '200'], [1000, '1,000'], [5000, '5,000']] as const) pen.fillText(label, x(f), low + 6)
  for (const bar of bars) {
    bar.now *= Math.exp((-bar.decay * dt) / 10)
    if (bar.pitch < LOWEST || bar.pitch > HIGHEST) continue
    // By ear: every ten decibels a step.
    const up = Math.max(0, 1 + Math.log10(Math.max(1e-6, bar.now)) / 3)
    pen.strokeStyle = bar.own ? DYE : INK
    pen.globalAlpha = up ? 1 : 0.55
    pen.lineWidth = up ? 3 : 2
    pen.beginPath()
    pen.moveTo(x(bar.pitch), low - 1)
    pen.lineTo(x(bar.pitch), low - 7 - Math.min(1.1, up) * tall)
    pen.stroke()
  }
  pen.globalAlpha = 1
  pen.fillStyle = INK
  pen.fillText(said, middle, cut + 0.035 * u + 10)
}

if (import.meta.env.DEV) Object.assign(window, { __bench: { page, drop, bars: () => bars } })
