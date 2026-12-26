/*
 * Music from another tab or app on the visitor's own computer, played from a small speaker on board.
 *
 * The browser hands over the sound and the picture of one tab or window, after asking. A tab is silenced, so its
 * music is heard from the speaker only: fainter further away, duller behind the wall, with the cabin's echo. An app
 * goes on sounding by itself, and no web page can stop that. Windows can send it to an output nobody listens to, and
 * the browser still gets it. Muting it in the Windows mixer does not help: then the browser gets silence as well.
 * Nothing is recorded, and nothing leaves the computer.
 */

import { BASS, BEAT, CHORDS, MELODY, pitch } from '../../../aboard/walking-on-deck/shared/sounds.ts'
import { bench, DYE, INK, LINE } from '../shared/bench.ts'
import type { Out, Room } from '../shared/bench.ts'
import { createRooms } from '../shared/rooms.ts'
import { OUTPUTS, PLACES } from '../shared/water.ts'
import address from '../shared/worklet.ts?worker&url'

type Spot = [number, number]
/** What Chrome and Edge understand beyond the common list. */
interface Wishes extends DisplayMediaStreamOptions {
  controller?: { setFocusBehavior(to: 'no-focus-change'): void }
  selfBrowserSurface?: 'exclude'
  surfaceSwitching?: 'include'
  systemAudio?: 'exclude'
  windowAudio?: 'window'
}

/** Metres, seen from above: the cabin at the left, the deck at the right, the wall between them and its door. */
const [LONG, WIDE, WALL, DOOR] = [8, 2.8, 4, [1.5, 2.3] as const]
const KINDS = ['Small wireless speaker', 'Old radio', 'Unchanged'] as const

const speaker: Spot = [0.9, 0.7]
const ear: Spot = [2.4, 1.9]
let open = true
let kind = 0
let head: PanningModelType = 'HRTF'
let volume = 0.8
let sea = true
let stream: MediaStream | null = null
let tune = false
let next = 0
let beat = 0
/** What the visitor should know now. */
let says = 'Play some music in another tab, then connect it'
/** What is shared: a tab, which can be silenced, or an app, which cannot. */
let app = false
let twice = false
/** How much an app that was turned down is turned up again. */
let boost = 1
let quiet = 0
let heard = false
/** Loudness of what arrives, for the last ten seconds. */
const past = new Float32Array(300)
let due = 0
let pulse = 0

interface Chain {
  into: GainNode
  /** For our own tune, which stops at once when a tab takes over. */
  own: GainNode
  lift: GainNode
  tone: BiquadFilterNode[]
  loud: GainNode
  dull: BiquadFilterNode
  panner: PannerNode
  send: GainNode
  meter: AnalyserNode
  waves: GainNode | null
  muffle: BiquadFilterNode
}
let chain: Chain | null = null
let source: MediaStreamAudioSourceNode | null = null
const screen = document.createElement('video')
screen.muted = true
screen.playsInline = true

const rooms = createRooms((name) => (name === 'door-starboard' && open ? 1 : 0))
const inside = ([x]: Spot) => x < WALL

function build(out: Out): Chain {
  if (chain) return chain
  const c = out.context
  const [into, own, lift, loud, send, meter] = [c.createGain(), c.createGain(), c.createGain(), c.createGain(), c.createGain(), c.createAnalyser()]
  const [dull, muffle] = [c.createBiquadFilter(), c.createBiquadFilter()]
  const panner = c.createPanner()
  // One small speaker: left and right become one.
  into.channelCount = 1
  into.channelCountMode = 'explicit'
  meter.fftSize = 2048
  dull.type = muffle.type = 'lowpass'
  dull.Q.value = muffle.Q.value = 0.5
  Object.assign(panner, { panningModel: head, distanceModel: 'inverse', refDistance: 0.8, rolloffFactor: 1 })
  const tone = [0, 1, 2, 3].map(() => c.createBiquadFilter())
  own.connect(into)
  into.connect(meter)
  let end: AudioNode = into.connect(lift)
  for (const f of tone) end = end.connect(f)
  end.connect(loud).connect(dull)
  dull.connect(panner).connect(out.dry)
  dull.connect(send).connect(out.room)
  muffle.connect(out.dry)
  chain = { into, own, lift, tone, loud, dull, panner, send, meter, muffle, waves: null }
  shape()
  void waves(c)
  return chain
}
/** A bit of sea, to hear whether the music sits among other sounds. */
async function waves(c: AudioContext) {
  try {
    await c.audioWorklet.addModule(address)
  } catch {
    return // Only the music is heard then.
  }
  const water = new AudioWorkletNode(c, 'water', { numberOfInputs: 0, numberOfOutputs: OUTPUTS, outputChannelCount: Array.from({ length: OUTPUTS }, () => 1) })
  water.port.postMessage({ wind: 7, rough: 0.3, speed: 0, sides: [0.25, 0.25, 0.2] })
  const all = c.createGain()
  all.gain.value = 0
  ;[[PLACES.around, -0.8], [PLACES.around + 1, 0.8], [PLACES.port, -0.4], [PLACES.starboard, 0.5]].forEach(([output, side]) => {
    const pan = c.createStereoPanner()
    pan.pan.value = side
    water.connect(pan, output).connect(all)
  })
  all.connect(chain!.muffle)
  chain!.waves = all
}
/** What the speaker does to the music. */
function shape() {
  if (!chain) return
  const [a, b, c, d] = chain.tone
  const set = (f: BiquadFilterNode, type: BiquadFilterType, frequency: number, gain = 0, Q = 0.7) => {
    f.type = type
    f.frequency.value = frequency
    f.gain.value = gain
    f.Q.value = Q
  }
  const flat = (...all: BiquadFilterNode[]) => all.forEach((f) => set(f, 'peaking', 1000))
  flat(a, b, c, d)
  if (kind === 0) {
    set(a, 'highpass', 85)
    set(b, 'peaking', 130, 4, 1)
    set(c, 'peaking', 2600, 2, 0.8)
    set(d, 'lowpass', 14000)
  } else if (kind === 1) {
    set(a, 'highpass', 190)
    set(b, 'peaking', 420, 5, 1.2)
    set(c, 'peaking', 1500, 4, 0.9)
    set(d, 'lowpass', 4200)
  }
}

function leave(why: string) {
  source?.disconnect()
  source = null
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  screen.srcObject = null
  says = why
  app = twice = false
  boost = 1
  link.textContent = CONNECT
}
const CONNECT = 'Connect a tab or app'
async function connect() {
  if (stream) return leave('Disconnected')
  if (!navigator.mediaDevices?.getDisplayMedia) {
    says = 'This browser cannot share sound. Chrome and Edge on a computer can'
    return
  }
  const chained = build(page.sound())
  tune = false
  const known = navigator.mediaDevices.getSupportedConstraints() as { restrictOwnAudio?: boolean }
  const wishes: Wishes = {
    video: { displaySurface: 'browser', frameRate: 15 },
    // Untouched: what helps in a call spoils music. Silencing is meant for a tab. For an app, Chrome and Edge would
    // mute the whole computer instead, this page included, unless they are asked to leave out their own sound.
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true, restrictOwnAudio: true } as MediaTrackConstraints,
    selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'exclude', windowAudio: 'window',
  }
  const Controller = (window as unknown as { CaptureController?: new () => NonNullable<Wishes['controller']> }).CaptureController
  if (Controller) {
    wishes.controller = new Controller()
    try {
      wishes.controller.setFocusBehavior('no-focus-change')
    } catch {
      // Then the shared tab comes to the front, and the visitor switches back.
    }
  }
  says = 'Pick the tab or the window with the music, and leave its sound switched on'
  let got: MediaStream
  try {
    got = await navigator.mediaDevices.getDisplayMedia(wishes)
  } catch (e) {
    says = (e as Error).name === 'NotAllowedError' ? 'Nothing was shared' : `The browser could not share it: ${(e as Error).message}`
    return
  }
  stream = got
  link.textContent = 'Disconnect'
  const [picture] = got.getVideoTracks()
  const [sound] = got.getAudioTracks()
  screen.srcObject = got
  void screen.play().catch(() => undefined)
  for (const t of got.getTracks()) t.addEventListener('ended', () => stream === got && leave('The sharing has ended'))
  if (!sound) {
    leave('Only the picture was shared, no sound. In Chrome or Edge, pick a tab or a window and switch on its sound')
    return
  }
  heard = false
  quiet = 0
  app = picture?.getSettings().displaySurface !== 'browser'
  if (app && !known.restrictOwnAudio) {
    leave('This version of the browser would mute the whole computer. Share a tab instead, or update the browser')
    return
  }
  twice = !app && (sound.getSettings() as { suppressLocalAudioPlayback?: boolean }).suppressLocalAudioPlayback !== true
  source = page.sound().context.createMediaStreamSource(got)
  source.connect(chained.into)
}

/** Our own tune, to hear the speaker without sharing anything. */
function play(c: AudioContext, into: AudioNode) {
  if (next < c.currentTime - 0.5) next = c.currentTime + 0.1
  const sound = (midi: number, long: number, loud: number) => {
    for (const [times, much] of [[1, 1], [2.001, 0.35], [3.003, 0.16]]) {
      const [o, g] = [c.createOscillator(), c.createGain()]
      o.frequency.value = pitch(midi) * times
      g.gain.setValueAtTime(0, next)
      g.gain.linearRampToValueAtTime(loud * much, next + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0005, next + long)
      o.connect(g).connect(into)
      o.start(next)
      o.stop(next + long + 0.05)
    }
  }
  while (next < c.currentTime + 1.2) {
    const bar = Math.floor(beat / 3) % BASS.length
    const high = MELODY[beat % MELODY.length]
    if (high) sound(high, 1.5, 0.25)
    if (beat % 3 === 0) sound(BASS[bar], 1.2, 0.3)
    else for (const k of CHORDS[bar]) sound(k, 0.42, 0.08)
    next += BEAT
    beat++
  }
}

const page = bench('Shared tab', 'A cabin and the deck beside it from above, with a speaker and a listener that can be dragged, and the picture of what is shared', draw, { stays: true })
const link = page.button(CONNECT, () => void connect())
page.button('Play our tune', () => {
  if (stream) leave('Disconnected')
  build(page.sound())
  tune = !tune
  heard = false
  says = tune ? 'Our own tune, without sharing anything' : 'Play some music in another tab, then connect it'
})
page.speaker()
page.slider('Speaker volume', [0, 100, 1, 80], (v) => `${v}%`, (v) => (volume = (v / 100) ** 1.5))
page.choice('Speaker', [...KINDS], (i) => {
  kind = i
  shape()
})
page.tick('Door open', true, (on) => (open = on))
page.tick('Sea around the boat', true, (on) => (sea = on))
page.choice('Listen with', ['Headphones', 'Speakers'], (i) => {
  head = i ? 'equalpower' : 'HRTF'
  if (chain) chain.panner.panningModel = head
})
page.help('Drag the speaker or yourself, or walk with the arrow keys. You face the top of the picture. Change songs in the shared tab or app, or with the media keys on your keyboard. Nothing is recorded or sent anywhere.')

const once = document.createElement('details')
once.innerHTML = `<summary>Hear an app only once</summary>
  <p class="help">A shared tab goes silent by itself. An app does not, so sharing the music’s web page in a tab is easiest.</p>
  <p class="help">To use an app on Windows with two sound outputs: open Settings, System, Sound, Volume mixer. Under the app, set Output device to the one you do not listen to. Keep the volume in the app up, and do not mute it in the mixer, or nothing arrives here.</p>
  <p class="help">With only one output, turn the volume inside the app down low. The speaker here makes up for it.</p>`
document.querySelector('form')!.append(once)

// ------------------------------------------------------------------ dragging
const canvas = document.querySelector('canvas')!
canvas.tabIndex = 0
let [ox, oy, scale] = [0, 0, 1]
let held: Spot | null = null
const place = (e: PointerEvent): Spot => [(e.clientX - ox) / scale, (e.clientY - oy) / scale]
const near = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1])
const nearest = (p: Spot) => [speaker, ear].filter((s) => near(p, s) < 0.45).sort((a, b) => near(p, a) - near(p, b))[0] ?? null
function put(s: Spot, x: number, y: number) {
  s[0] = Math.min(LONG - 0.25, Math.max(0.25, x))
  s[1] = Math.min(WIDE - 0.25, Math.max(0.25, y))
}
canvas.addEventListener('pointerdown', (e) => {
  held = nearest(place(e))
  if (held) canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove', (e) => {
  if (held) put(held, ...place(e))
  canvas.style.cursor = held ? 'grabbing' : nearest(place(e)) ? 'grab' : 'default'
})
for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, () => (held = null))
const pressed = new Set<string>()
document.addEventListener('keydown', (e) => {
  if (!e.key.startsWith('Arrow') || (e.target as Element).closest('form')) return
  e.preventDefault()
  pressed.add(e.key)
})
document.addEventListener('keyup', (e) => pressed.delete(e.key))
window.addEventListener('blur', () => pressed.clear())

// ------------------------------------------------------------------ every picture
const wave = new Float32Array(2048)
/** Sets how the speaker is heard from here. */
function hear(c: AudioContext, ch: Chain) {
  const ways = rooms.listen(inside(ear) ? 'house' : 'out')
  const way = ways.get(inside(speaker) ? 'house' : 'out')!
  const door: Spot = [WALL, (DOOR[0] + DOOR[1]) / 2]
  const apart = inside(ear) !== inside(speaker)
  const from = apart ? door : speaker
  const now = c.currentTime
  const { panner, loud, dull, send } = ch
  panner.positionX.setTargetAtTime(from[0] - ear[0], now, 0.03)
  panner.positionY.setTargetAtTime(-0.3, now, 0.03)
  panner.positionZ.setTargetAtTime(from[1] - ear[1], now, 0.03)
  loud.gain.setTargetAtTime(volume * way.much * (apart ? 0.8 / (0.8 + near(speaker, door)) : 1), now, 0.05)
  dull.frequency.setTargetAtTime(way.dull, now, 0.05)
  send.gain.setTargetAtTime(inside(ear) ? 0.35 : apart ? 0.1 : 0, now, 0.08)
  const out = ways.get('out')!
  ch.waves?.gain.setTargetAtTime(sea ? 0.9 * out.much : 0, now, 0.1)
  ch.muffle.frequency.setTargetAtTime(out.dull, now, 0.1)
}

function draw(pen: CanvasRenderingContext2D, room: Room, dt: number) {
  const walk = 1.6 * dt
  const [dx, dy] = [(pressed.has('ArrowRight') ? 1 : 0) - (pressed.has('ArrowLeft') ? 1 : 0), (pressed.has('ArrowDown') ? 1 : 0) - (pressed.has('ArrowUp') ? 1 : 0)]
  if (dx || dy) put(ear, ear[0] + dx * walk, ear[1] + dy * walk)

  const c = page.out?.context
  let level = 0
  if (c && chain) {
    if (tune) play(c, chain.own)
    chain.own.gain.setTargetAtTime(tune ? 1 : 0, c.currentTime, 0.02)
    hear(c, chain)
    chain.meter.getFloatTimeDomainData(wave)
    level = Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length)
  }
  if (stream) {
    if (level > 1e-4) {
      heard = true
      quiet = 0
    } else quiet += dt
    // An app turned down low is brought back to the loudness of ordinary music, slowly, and never while it is silent.
    if (app && level > 3e-4) boost += (Math.min(40, Math.max(1, 0.12 / level)) - boost) * (1 - Math.exp(-dt / 2.5))
    chain?.lift.gain.setTargetAtTime(boost, c!.currentTime, 0.1)
    if (heard && page.muted) says = 'Music arrives, but this page is muted. Press Sound on'
    else if (heard && c?.state !== 'running') says = 'Music arrives, but the browser holds back this page. Press any button here'
    else if (heard && app && quiet < 3) says = 'Music arrives from the app. If you hear it twice, open Hear an app only once in the controls'
    else if (heard && quiet < 3) says = twice ? 'Music arrives, but its own tab may be heard as well' : 'Music arrives from the tab, and only the speaker is heard'
    else if (quiet > 3) says = heard ? 'Connected, but silent now' : 'Connected, but only silence arrives. Is the music playing there?'
  }
  level *= boost
  if (!stream && boost === 1) chain?.lift.gain.setTargetAtTime(1, c!.currentTime, 0.05)
  if ((due += dt) > 1 / 30) {
    due = 0
    past.copyWithin(0, 1)
    past[past.length - 1] = Math.min(1, Math.max(0, 1 + Math.log10(level + 1e-6) / 2.6))
  }

  // ---------------------------------------------------------------- the plan
  const small = room.width < 480
  scale = Math.min(room.width / LONG, (room.height * (small ? 0.4 : 0.5)) / WIDE)
  ox = room.left + (room.width - LONG * scale) / 2
  oy = room.top
  const at = ([x, y]: Spot): Spot => [ox + x * scale, oy + y * scale]
  const line = (...points: Spot[]) => {
    pen.beginPath()
    for (const p of points) pen.lineTo(...at(p))
    pen.stroke()
  }
  pen.fillStyle = '#c3d0d2'
  pen.font = '15px "Archivo Variable", system-ui, sans-serif'
  pen.textAlign = 'left'
  pen.textBaseline = 'top'
  pen.fillText('Cabin', at([0.15, 0])[0], at([0, 0.13])[1])
  pen.fillText('Deck', at([WALL + 0.18, 0])[0], at([0, 0.13])[1])
  // Planks of the deck.
  pen.strokeStyle = LINE
  pen.lineWidth = 1
  pen.globalAlpha = 0.35
  for (let y = 0.7; y < WIDE - 0.1; y += 0.35) line([WALL + 0.1, y], [LONG, y])
  pen.globalAlpha = 1
  pen.strokeStyle = INK
  pen.lineWidth = 2.5
  line([WALL, DOOR[0]], [WALL, 0], [0, 0], [0, WIDE], [WALL, WIDE], [WALL, DOOR[1]])
  if (open) line([WALL, DOOR[0]], [WALL + 0.55, DOOR[0] - 0.55])
  else line([WALL, DOOR[0]], [WALL, DOOR[1]])
  pen.strokeStyle = LINE
  pen.lineWidth = 1.5
  line([WALL, 0], [LONG, 0], [LONG, WIDE], [WALL, WIDE])

  // The speaker, with rings as strong as the music.
  const beatNow = past[past.length - 1]
  pulse = (pulse + dt * 0.9) % 1
  const [sx, sy] = at(speaker)
  pen.strokeStyle = DYE
  pen.fillStyle = DYE
  for (let k = 0; k < 3; k++) {
    const r = (pulse + k) / 3
    pen.globalAlpha = beatNow * (1 - r) * 0.8
    pen.lineWidth = 2
    pen.beginPath()
    pen.arc(sx, sy, (0.2 + r * 0.8) * scale, 0, 2 * Math.PI)
    pen.stroke()
  }
  pen.globalAlpha = 1
  pen.beginPath()
  pen.roundRect(sx - 0.17 * scale, sy - 0.1 * scale, 0.34 * scale, 0.2 * scale, 0.07 * scale)
  pen.fill()

  // The listener from above: a head, two ears and a nose.
  const [ex, ey] = at(ear)
  const r = 0.13 * scale
  pen.fillStyle = '#16262c'
  pen.strokeStyle = INK
  pen.lineWidth = 2.5
  pen.beginPath()
  pen.moveTo(ex - r * 0.3, ey - r * 0.95)
  pen.lineTo(ex, ey - r * 1.4)
  pen.lineTo(ex + r * 0.3, ey - r * 0.95)
  pen.moveTo(ex + r * 1.25, ey)
  pen.ellipse(ex, ey, r * 1.25, r * 0.35, 0, 0, 2 * Math.PI)
  pen.stroke()
  pen.beginPath()
  pen.arc(ex, ey, r, 0, 2 * Math.PI)
  pen.fill()
  pen.stroke()

  // ---------------------------------------------------------------- what is going on
  pen.fillStyle = INK
  pen.font = `${small ? 15 : 18}px "Archivo Variable", system-ui, sans-serif`
  pen.textAlign = 'center'
  let y = oy + WIDE * scale + 18
  let words = ''
  for (const word of `${says}.`.split(' ')) {
    if (words && pen.measureText(`${words} ${word}`).width > room.width) {
      pen.fillText(words, room.left + room.width / 2, y)
      y += 22
      words = ''
    }
    words += (words ? ' ' : '') + word
  }
  pen.fillText(words, room.left + room.width / 2, y)

  // ---------------------------------------------------------------- the phone and the loudness
  const top = y + 38
  const rest = room.top + room.height - top
  if (rest < 60) return
  const wide = small ? room.width : Math.min(room.width * 0.56, (rest - 16) * (16 / 9) + 16)
  const high = Math.min(rest, ((wide - 16) * 9) / 16 + 16)
  const [px, py] = [room.left, top]
  pen.strokeStyle = INK
  pen.lineWidth = 2.5
  pen.beginPath()
  pen.roundRect(px, py, wide, high, 14)
  pen.stroke()
  const [iw, ih] = [wide - 16, high - 16]
  if (stream && screen.videoWidth) {
    const fit = Math.min(iw / screen.videoWidth, ih / screen.videoHeight)
    const [w, h] = [screen.videoWidth * fit, screen.videoHeight * fit]
    pen.drawImage(screen, px + 8 + (iw - w) / 2, py + 8 + (ih - h) / 2, w, h)
  } else {
    pen.fillStyle = '#c3d0d2'
    pen.font = '15px "Archivo Variable", system-ui, sans-serif'
    pen.textBaseline = 'middle'
    pen.fillText('What you share shows here', px + wide / 2, py + high / 2)
  }
  if (small) return
  const [left, long, foot, tall] = [px + wide + 28, room.left + room.width - px - wide - 28, py + high, high - 30]
  pen.fillStyle = '#c3d0d2'
  pen.font = '15px "Archivo Variable", system-ui, sans-serif'
  pen.textAlign = 'left'
  pen.textBaseline = 'top'
  pen.fillText('Loudness of what arrives', left, py)
  pen.strokeStyle = LINE
  pen.lineWidth = 1
  pen.beginPath()
  pen.moveTo(left, foot)
  pen.lineTo(left + long, foot)
  pen.stroke()
  pen.strokeStyle = DYE
  pen.lineWidth = 2
  pen.beginPath()
  past.forEach((v, i) => pen.lineTo(left + (long * i) / (past.length - 1), foot - 1 - v * tall))
  pen.stroke()
}

if (import.meta.env.DEV) Object.assign(window, { __bench: { page, tell: () => ({ says, heard, twice, app, boost, quiet, shared: !!stream, level: past[past.length - 1], video: [screen.videoWidth, screen.videoHeight] }), ear, speaker, get chain() { return chain } } })
