/*
 * One engine of the yacht on its own: start it, load it, and hear it from elsewhere on board.
 * The drawing turns more slowly than the sound, or the pistons would be a blur.
 */

import { bench, createTrace, DYE, INK, LINE, stop } from '../shared/bench.ts'
import type { Out, Room } from '../shared/bench.ts'
import { ORDER } from '../shared/diesel.ts'
import { LOUD } from '../shared/ears.ts'
import type { Space } from '../shared/rooms.ts'
import { createRooms } from '../shared/rooms.ts'
import address from '../shared/worklet.ts?worker&url'

const [IDLE, MOST, SLOW] = [650, 2500, 240]
/** Where to stand, with how far the engine, the pipe and the propeller are from there. */
const PLACES: { name: string; space: Space; far: [number, number, number]; echo: number }[] = [
  { name: 'Beside the engine', space: 'bilge', far: [1, 6.5, 5.6], echo: 0.25 },
  { name: 'In the wheelhouse', space: 'house', far: [1.6, 7, 6], echo: 0.4 },
  { name: 'In the forward cabin', space: 'fore', far: [2.8, 10, 8.6], echo: 0.4 },
  { name: 'In the aft cabin', space: 'aft', far: [3, 4, 2.4], echo: 0.4 },
  { name: 'On the side deck', space: 'out', far: [2.4, 6.6, 6], echo: 0 },
  { name: 'Behind the stern', space: 'out', far: [8, 1.4, 3], echo: 0 },
]
const PARTS = ['Everything', 'Iron and pistons', 'Exhaust', 'Gears and propeller', 'Starter'] as const
const ONLY = ['all', 'block', 'exhaust', 'gears', 'starter'] as const

let node: AudioWorkletNode | null = null
let pipes: { gain: GainNode; dull: BiquadFilterNode; send: GainNode }[] = []
let place = 0
let part = 0
let lever = 0
let geared = false
let slow = false
/** Seconds since the button was pressed; less than nothing when it is off. */
let since = -1
let rpm = 0
let cycle = 0
let flywheel = 0
const catches = 1.9
const puffs: number[] = []
const trace = createTrace()
const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

async function build(out: Out) {
  const c = out.context
  if (!c.audioWorklet) return stop('This browser cannot run sound beside the page, which the engine needs. A current version of Chrome, Edge, Firefox or Safari can.')
  try {
    await c.audioWorklet.addModule(address)
  } catch {
    return stop('The engine’s sound could not be loaded. Reload the page to try again.')
  }
  node = new AudioWorkletNode(c, 'diesel', { numberOfInputs: 0, numberOfOutputs: 3, outputChannelCount: [1, 1, 1], processorOptions: { seed: 2 } })
  pipes = [0, 1, 2].map((i) => {
    const [gain, dull, send] = [c.createGain(), c.createBiquadFilter(), c.createGain()]
    gain.gain.value = 0
    dull.type = 'lowpass'
    dull.Q.value = 0.5
    node!.connect(gain, i)
    gain.connect(dull).connect(out.dry)
    dull.connect(send).connect(out.room)
    return { gain, dull, send }
  })
  stand()
  node.port.postMessage({ only: ONLY[part] })
}
function stand() {
  const c = page.out?.context
  if (!c || !node) return
  const { space, far, echo } = PLACES[place]
  const ways = createRooms(() => 0).listen(space)
  ;(['bilge', 'out', 'sea'] as const).forEach((from, i) => {
    const way = ways.get(from)!
    const loud = [LOUD.block, LOUD.exhaust, LOUD.prop][i] * 0.75
    pipes[i].gain.gain.setTargetAtTime((loud * way.much * 1.3) / Math.max(1.3, far[i]), c.currentTime, 0.08)
    pipes[i].dull.frequency.setTargetAtTime(way.dull, c.currentTime, 0.08)
    pipes[i].send.gain.setTargetAtTime(echo, c.currentTime, 0.08)
  })
}

const page = bench('Engine room', 'A six-cylinder engine cut open, with its pistons, crankshaft, starter and exhaust, and below it a picture of its sound', draw)
const starter = page.button('Start the engine', () => {
  const out = page.sound()
  if (!node) void build(out)
  since = since < 0 ? 0 : -1
  starter.textContent = since < 0 ? 'Start the engine' : 'Stop the engine'
})
page.speaker()
page.slider('Lever', [0, 100, 1, 0], (v) => (v ? `${v}%` : 'Idle'), (v) => (lever = v / 100))
page.tick('Propeller in gear', false, (on) => (geared = on))
page.tick('Turn very slowly', false, (on) => (slow = on))
page.choice('Listen', PLACES.map((p) => p.name), (i) => {
  place = i
  stand()
})
page.choice('Hear', [...PARTS], (i) => {
  part = i
  node?.port.postMessage({ only: ONLY[i] })
})
page.help('Turned slowly, every bang can be heard by itself. As it speeds up they run together into a note. The drawing always runs slower than the sound.')

function draw(pen: CanvasRenderingContext2D, room: Room, dt: number) {
  // ---------------------------------------------------------------- the engine
  if (since >= 0) since += dt
  const cranks = since > 0.35 && since < catches
  const on = since >= catches
  const wanted = cranks ? 185 : on ? (slow ? SLOW : IDLE + (MOST - IDLE) * lever) : 0
  const gains = wanted - rpm
  // Fuel is burnt to go faster too, and a propeller takes far more at speed.
  rpm += gains * (1 - Math.exp(-dt / (gains > 0 ? (geared ? 0.9 : 0.45) : on ? 0.5 : 0.22)))
  if (rpm < 1 && !wanted) rpm = 0
  const load = !on ? 0 : Math.min(1, Math.max(0.05, 0.06 + (geared ? 0.9 * (rpm / MOST) ** 2 : 0) + gains / 900))
  node?.port.postMessage({ rpm: on ? rpm : cranks ? 185 : 0, load, crank: cranks, on: since >= 0.35, gear: geared && on, under: 0.12 })

  const shown = Math.min(rpm / 60, 0.9 + rpm / 2600) * (calm.matches ? 0.15 : 1)
  const before = cycle
  cycle = (cycle + (shown / 2) * dt) % 1
  flywheel = (flywheel + shown * dt) % 1

  // ---------------------------------------------------------------- its drawing
  const tall = Math.min(room.height * 0.58, room.width * 0.62)
  const u = Math.min(tall / 10, room.width / 17)
  const x0 = room.left + (room.width - 17 * u) / 2
  const foot = room.top + tall * 0.5 + 5 * u
  const at = (x: number, y: number): [number, number] => [x0 + x * u, foot - y * u]
  const line = (points: [number, number][], shut = false) => {
    pen.beginPath()
    for (const [x, y] of points) pen.lineTo(...at(x, y))
    if (shut) pen.closePath()
    pen.stroke()
  }
  const SHAFT = 2
  const THROW = 0.75
  // Exhaust: six short pipes into one, away to the right and down.
  pen.lineWidth = 1.5
  pen.strokeStyle = LINE
  line([[1.6, 9.35], [14.6, 9.35], [15.4, 8.7], [15.4, 5.6], [16.8, 5.6]])
  line([[1.6, 9.95], [14.8, 9.95], [16, 9], [16, 6.2], [16.8, 6.2]])
  for (let c = 0; c < 6; c++) {
    const x = 2.2 + c * 2
    const phase = (cycle - ORDER[c] / 6 + 1) % 1
    const was = (before - ORDER[c] / 6 + 1) % 1
    // Two turns of the shaft for each cycle.
    const turn = phase * 4 * Math.PI
    const py = THROW * Math.cos(turn)
    const piston = 5 + py
    if (on && was < 0.185 && phase >= 0.185) puffs.push(x)
    pen.strokeStyle = INK
    pen.lineWidth = 2
    line([[x - 0.72, 3.9], [x - 0.72, 7.6], [x + 0.72, 7.6], [x + 0.72, 3.9]])
    // The fire, which dies as the piston goes down.
    if (on && phase < 0.25) {
      pen.fillStyle = DYE
      pen.globalAlpha = (1 - phase / 0.25) ** 1.5
      const [a, b] = [at(x - 0.66, 7.54), at(x + 0.66, piston + 0.95)]
      pen.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1])
      pen.globalAlpha = 1
    }
    line([[x - 0.6, piston], [x - 0.6, piston + 0.95], [x + 0.6, piston + 0.95], [x + 0.6, piston]], true)
    line([[x, piston + 0.4], [x, SHAFT + py]])
    // Valves: one lets air in, the other lets smoke out.
    pen.lineWidth = 1.5
    for (const [side, open] of [[-0.34, phase > 0.5 && phase < 0.76], [0.34, phase > 0.2 && phase < 0.5]] as const) {
      const drop = open ? 0.28 : 0
      line([[x + side, 8.5 - drop], [x + side, 7.66 - drop]])
      line([[x + side - 0.22, 7.66 - drop], [x + side + 0.22, 7.66 - drop]])
    }
    pen.strokeStyle = LINE
    line([[x + 0.34, 8.5], [x + 0.34, 9.35]])
    // The crankshaft with its throws.
    pen.strokeStyle = INK
    pen.lineWidth = 2
    line([[x - 1, SHAFT], [x - 0.4, SHAFT], [x - 0.4, SHAFT + py], [x + 0.4, SHAFT + py], [x + 0.4, SHAFT], [x + 1, SHAFT]])
  }
  // The flywheel, edge on, and the starter that reaches for it.
  line([[13.2, SHAFT], [13.6, SHAFT]])
  line([[13.6, 0.3], [13.6, 3.7], [14.1, 3.7], [14.1, 0.3]], true)
  pen.lineWidth = 1
  for (let k = 0; k < 16; k++) {
    const y = SHAFT + 1.7 * Math.cos((k / 16 + flywheel) * 2 * Math.PI)
    if (Math.sin((k / 16 + flywheel) * 2 * Math.PI) > 0) line([[13.6, y], [14.1, y]])
  }
  pen.lineWidth = 2
  pen.strokeStyle = cranks ? DYE : INK
  const reach = cranks ? 13.55 : 13.05
  line([[reach - 0.5, 3.75], [reach - 0.5, 4.25], [reach + 0.5, 4.25], [reach + 0.5, 3.75]], true)
  pen.strokeStyle = INK
  // Smoke on its way out.
  pen.fillStyle = DYE
  for (let k = puffs.length - 1; k >= 0; k--) {
    puffs[k] += dt * 9 * (0.6 + shown)
    const s = puffs[k]
    const [x, y] = s < 14.6 ? [s, 9.65] : s < 15.7 ? [s, 9.65 - (s - 14.6) * 0.6] : s < 19 ? [15.7, 9 - (s - 15.7)] : [15.7 + (s - 19), 5.9]
    if (x > 17.4) {
      puffs.splice(k, 1)
      continue
    }
    pen.globalAlpha = 0.75
    pen.beginPath()
    pen.arc(...at(x, y), 0.17 * u, 0, 2 * Math.PI)
    pen.fill()
    pen.globalAlpha = 1
  }

  pen.fillStyle = INK
  pen.font = `${Math.max(15, Math.min(20, u * 0.62))}px "Archivo Variable", system-ui, sans-serif`
  pen.textAlign = 'center'
  pen.textBaseline = 'top'
  const says = cranks ? 'The starter turns it over' : rpm < 1 ? 'Stopped' : `${(Math.round(rpm / 10) * 10).toLocaleString('en')} turns a minute, ${Math.round(rpm / 20)} bangs a second`
  pen.fillText(says, room.left + room.width / 2, foot + 0.35 * u)

  // ---------------------------------------------------------------- its sound
  const top = foot + 0.35 * u + 44
  const rest = { left: room.left, top, width: room.width, height: room.top + room.height - top - (room.left > 60 ? 0 : 10) }
  if (page.out?.context.state === 'running') trace.listen(page.out, dt)
  if (rest.height > 50) trace.draw(pen, rest)
}

if (import.meta.env.DEV) Object.assign(window, { __bench: { page, tell: () => ({ rpm, since, place }) } })
