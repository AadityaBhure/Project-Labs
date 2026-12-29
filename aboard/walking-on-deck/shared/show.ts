/* The page around a walk on board: the finished sea and sky, the boat afloat on it, and a person on the boat. */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createContext, createTimer, settled } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { STATIONS } from '../../../fluid-dynamics/sea/shared/hull.ts'
import { createOcean } from '../../../fluid-dynamics/sea/shared/ocean.ts'
import type { Settings } from '../../../fluid-dynamics/sea/shared/options.ts'
import { DEFAULTS, PRESETS } from '../../../fluid-dynamics/sea/shared/options.ts'
import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'
import { signs } from '../../../fluid-dynamics/sea/shared/tests.ts'
import '../../../fluid-dynamics/sea/shared/viewer.css'
import { phone, stop } from '../../../fluid-dynamics/sea/shared/viewer.ts'
import type { Hull } from '../../../fluid-dynamics/sea/shared/wake.ts'
import { createWake } from '../../../fluid-dynamics/sea/shared/wake.ts'
import type { Patch, View } from '../../../fluid-dynamics/sea/shared/water.ts'
import { lookFrom } from '../../../fluid-dynamics/sea/shared/water.ts'
import { createWholeSea } from '../../../fluid-dynamics/sea/shared/whole-sea.ts'
import type { Place } from '../../../sky/day-and-night/shared/heavens.ts'
import { heavens, shipHours } from '../../../sky/day-and-night/shared/heavens.ts'
import { find, MOMENTS, PLACES } from '../../../sky/day-and-night/shared/moments.ts'
import { createStars } from '../../../sky/day-and-night/shared/night.ts'
import type { Sky } from '../../../sky/day-and-night/shared/skies.ts'
import { createRealSky } from '../../../sky/day-and-night/shared/skies.ts'
import './aboard.css'
import { HULL } from './hull.ts'
import type { Model, Vector } from './model.ts'
import { loadModel } from './model.ts'
import type { Ship } from './ship.ts'
import { createShip } from './ship.ts'
import type { Sounds } from './sounds.ts'
import { createSounds } from './sounds.ts'
import { PATH, TESTS } from './tests.ts'
import type { Target } from './things.ts'
import type { Things } from './things.ts'
import { bearing, createThings, levers, loudness, running } from './things.ts'
import type { Walker } from './walker.ts'
import { createWalker } from './walker.ts'
import type { Yacht } from './yacht.ts'
import { createYacht } from './yacht.ts'

/** Wider than looking out to sea, because rooms are small. */
const WIDE = 0.76
const SEAS = ['Calm morning', 'Open ocean', 'Trade winds', 'Clean long swell', 'Gale']
const TIMES = ['Sunrise', 'Midday', 'Golden hour', 'Sunset', 'Blue hour', 'Full moon']
const KEYS: Record<string, string> = {
  KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'hurry', ShiftRight: 'hurry',
}
const place = PLACES[0]

function remembered(): boolean {
  try {
    return localStorage.getItem('sound') !== 'off'
  } catch {
    return true
  }
}

/** The parts of a boat that this page needs: the simple one and the detailed one both have them. */
type Boat = Pick<Model, 'parts' | 'boxes'> & { triangles: { length: number } }
type Afloat = Omit<Ship, 'castShadow'> & {
  castShadow(eye?: Vector): void
  lighten?(): boolean
  drawn?: number
  elsewhere?: Map<string, Float32Array>
}
/** What a page's own controls can be made with. */
export interface Tools {
  choice(label: string, names: string[], at: number, act: (index: number) => void): HTMLSelectElement
  tick(label: string, on: boolean, act: (on: boolean) => void): HTMLInputElement
}
/** Another way to make the picture: its own sky, and something done to it before it is shown. */
export interface Looks {
  sky: Sky
  /** The times of day to choose from, the first one to begin with, if not the usual ones. */
  times?: string[]
  /** A clock of the page's own: what time it is after so many seconds. The page then offers no times of day. */
  clock?(time: number, dt: number): number
  /** What a page lets people set, read in every frame: where on Earth, how wide they see, and shares of the usual brightness and pace. */
  own?: { place: Place; wide: number; lamps: number; stars: number; pace: number }
  /** Makes room for a page of this many pixels, and says how many to draw. */
  open(width: number, height: number): [number, number]
  /** The sea to begin with, for a sky that brings its own weather. It then changes `state` itself, and the page offers no choice of sea. */
  sea?: Settings
  /** After the sky knows the moment, and before anything is drawn. `turnSea` lets the waves become others in so many seconds. */
  prepare(moment: { view: View; dt: number; t: number; state: Settings; ship: Afloat; body: Yacht; afloat: ReturnType<typeof createYacht>; things: Things; /** Height of the sun, -1 to 1, and of the sea at a place. */ sun: number; water(x: number, z: number): number; measure: (label: string, work: () => void) => void; turnSea(to: Settings, seconds: number): void }): void
  /** See-through things in the air, after the sea and the sky and before the glass on board. */
  draw?(view: View, t: number, dt: number): void
  finish(moment: { view: View; dt: number; ship: Afloat }): void
  controls(tools: Tools): void
  /** Something cheaper for weak graphics; false when nothing is left. */
  lighten(): boolean
  /** Called in every second without a slow frame. */
  easy?(): void
  details(): string[]
  /** For keys the page does not use itself. */
  key?(code: string): boolean
  keys?: [string, string][]
}
/** Where someone looks from and which ways, in the boat's own directions. */
export interface Gaze {
  eye: Vector
  ahead: Vector
  right: Vector
  up: Vector
}
/** Hands that do more than press: they pull, carry and throw. */
export interface Hands {
  /** What is looked at along a line, given what the page itself found there. */
  aim(from: Vector, way: Vector, other: Target | null): Target | null
  /** Whether a press on this holds on to it, so that moving the mouse pulls it. */
  pulls(target: Target | null): boolean
  /** True if there is nothing left for the page to do. */
  press(target: Target | null): boolean
  release(): void
  /** The mouse moved by so many radians. True if it moved a thing and not the eyes. */
  move(right: number, down: number): boolean
  wheel(up: number): boolean
  throws(): void
  key(code: string, down: boolean): boolean
  step(dt: number, gaze: Gaze): void
  /** Moves someone who is in the water, and says where their eyes are, in the boat's own directions. */
  swim?(dt: number, going: { ahead: number; right: number; hurry: boolean }): Vector
  /** How much closer things are brought by glasses held to the eyes, or null. */
  readonly closer: number | null
  /** How far the head is tilted, radians. */
  readonly tilt?: number
  /** Whether they hold the wheel, which then does not turn back by itself. */
  readonly steers: boolean
  /** Whether they use something that needs no mark in the middle of the picture. */
  readonly busy?: boolean
  buttons: [string, () => void][]
  keys: [string, string][]
  details(): string[]
}
/** What such hands work with. */
export interface Bench {
  model: Boat
  ship: Afloat
  walker: Walker
  things: Things
  sounds: Sounds
  body: Yacht
  /** What pulls at her from outside. */
  tow: ReturnType<typeof createYacht>['tow']
  /** Height of the sea at a place in the world, and how it blows. */
  water(x: number, z: number): number
  /** How the water there moves to and fro, m/s. */
  flows(x: number, z: number): [number, number]
  wind(): { x: number; z: number }
}
/** What someone hears from: where they are on board, and what is going on. Places and directions are the boat's own. */
export interface Scene {
  dt: number
  eye: Vector
  yaw: number
  pitch: number
  body: Yacht
  engines: ReturnType<typeof createYacht>['engines']
  things: Things
  /** The wind as it is felt on board, m/s. */
  wind: Vector
  /** The wind over the sea, m/s. */
  sea: number
  /** How high the water stands above a place on board, m. */
  deep(at: Vector): number
  /** A foot is put down, and whether in a hurry. */
  steps: boolean
  hurry: boolean
}
/** Other ears than the simple ones. */
export interface Ears extends Sounds {
  /** False if the simple sounds are to be heard after all. */
  readonly own: boolean
  /** Seconds of cranking before each engine runs. */
  cranks: [number, number]
  hear(scene: Scene): void
  /** Shares of the usual loudness, by the names of `PARTS` in ears.ts. */
  mix(to: Record<string, number>): void
  controls(tools: Tools): void
  details(): string[]
}
export interface Choices {
  ears?(model: Boat): Ears
  hands?(bench: Bench): Hands
  looks?(context: Context): Looks
  tests: Test[]
  path: [string, string][]
  /** Loads another boat than the simple one. */
  load(detail: 'high' | 'low'): Promise<{ model: Boat; build(context: Context): Afloat }>
}
const SIMPLE: Choices = {
  tests: TESTS,
  path: PATH,
  async load(detail) {
    const model = await loadModel()
    return { model, build: (context) => createShip(context, model, detail) }
  },
}

export async function show(title: string, { tests, path, load, looks: other, hands: able, ears: listen }: Choices = SIMPLE): Promise<void> {
  document.body.innerHTML = `
    <canvas aria-label="${title}: a walk around a small yacht at sea, seen through the eyes of someone on board."></canvas>
    <p class="aim" aria-live="polite" hidden></p><i class="dot" hidden></i><p class="helm" hidden></p>
    ${signs(title, tests, path)}
    <details class="panel" ${phone ? '' : 'open'}><summary>Controls</summary><form></form>
      <details class="reading"><summary>Measuring speed</summary><div></div></details></details>
    <button type="button" class="board" disabled>Loading the boat</button>`
  const canvas = document.querySelector('canvas')!
  const board = document.querySelector<HTMLButtonElement>('.board')!
  const [aimed, helm] = [document.querySelector<HTMLElement>('.aim')!, document.querySelector<HTMLElement>('.helm')!]
  const dot = document.querySelector<HTMLElement>('.dot')!
  const give = (reason: string) => {
    canvas.remove()
    board.remove()
    stop(reason)
  }
  const context = createContext(canvas, true, !other)
  if (!context) return give('This test needs WebGL2 with floating-point textures, which this browser does not offer.')
  let loaded
  try {
    loaded = await load(phone ? 'low' : 'high')
  } catch {
    return give('The boat could not be loaded. Check the connection and reload the page.')
  }

  const { model, build } = loaded
  const { gl } = context
  const looks = other?.(context)
  const sky = looks?.sky ?? createRealSky(context)
  context.light = sky.light
  const ship = build(context)
  context.hollow = ship.hollow
  const timer = createTimer(gl)
  const sea = createWholeSea(context, timer, phone)
  const stars = createStars(context, sky.starlight ?? sky.light)
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const ears = listen?.(model)
  const sounds: Sounds = ears ?? createSounds()
  sounds.muted = !remembered()
  const walker = createWalker(model.boxes, model.boxes.find((b) => b.name === 'start')!)
  const things = createThings(model, ship, walker, sounds)
  const { person, drive } = things
  if (ears) drive.cranks = ears.cranks

  let state: Settings = { ...DEFAULTS, ...PRESETS.find((p) => p.name === SEAS[0])!.sea, ...looks?.sea }
  const times = looks?.times ?? TIMES
  const begins = looks?.times?.[0] ?? 'Golden hour'
  let time = find(MOMENTS.find((m) => m.name === begins)!, Date.now(), place)
  let now = heavens(time, place)
  let surface = createOcean(context, state, { resolution: phone ? 128 : 256 })
  let wake: ReturnType<typeof createWake> | null = phone ? null : createWake(context, 'real', 256, 128, true)
  /** Easier on weak graphics each time: fewer waves worked out, then no wake, then fewer pixels. */
  let ratio = Math.min(window.devicePixelRatio, phone ? 1.5 : 2)
  let small = phone

  // The low sun ahead and a little to starboard, so the first view has light on the sea.
  const start = Math.atan2(-now.sun[0], -now.sun[2]) + 0.5
  const afloat = createYacht({ x: 0, z: 0, heading: start })
  const { body } = afloat
  function flows(x: number, z: number): [number, number] {
    if (!surface.rest) return [0, 0]
    const [was, now] = [surface.rest(x, z, t - 0.05), surface.rest(x, z, t)]
    return [(was[0] - now[0]) / 0.05, (was[1] - now[1]) / 0.05]
  }
  const hands = able?.({ model, ship, walker, things, sounds, body, tow: afloat.tow, water: (x, z) => surface.height(x, z, t), flows, wind: () => ({ x: Math.cos(state.windAngle) * state.wind, z: Math.sin(state.windAngle) * state.wind }) })
  const hull: Hull & { depths: Float32Array; wash: Float32Array } = { x: 0, z: 0, dx: 0, dz: -1, length: HULL.length, beam: HULL.beam, speed: 0, slam: 0, depths: new Float32Array(STATIONS), wash: new Float32Array(8) }

  // ---------------------------------------------------------------- keys, mouse and touch

  const held = new Set<string>()
  let locked = false
  let started = false
  /** The browser does not let the page have the mouse. Dragging and pressing still work. */
  let refused = false
  let caught = false
  let target: Target | null = null
  /** Where the pointer is while it is free, as shares of the picture from its middle. */
  let pointer: [number, number] = [0, 0]
  let view: View = lookFrom([0, 3, 0], 0, 0, 1, 1)

  function look(dx: number, dy: number) {
    person.yaw -= dx
    person.pitch = Math.min(1.45, Math.max(-1.45, person.pitch - dy))
  }
  function use() {
    if (hands?.press(target)) return
    if (target?.act) target.act()
    else if (person.doing === 'scope') things.leave()
  }
  async function aboard() {
    started = true
    board.hidden = true
    sounds.open()
    if (phone) return
    // Without it the page still works: drag to look, press things to use them.
    try {
      await canvas.requestPointerLock()
    } catch {
      // Right after Esc a browser may say no once; that is not a refusal.
      refused = !caught
    }
  }
  document.addEventListener('pointerlockerror', () => (refused = !caught))
  board.addEventListener('click', () => void aboard())
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas
    caught ||= locked
    held.clear()
    hands?.release()
    pointer = [0, 0]
    document.body.classList.toggle('locked', locked)
  })
  window.addEventListener('blur', () => {
    held.clear()
    hands?.release()
  })
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !started) return
    const typing = e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement
    if (typing) return
    if (KEYS[e.code]) {
      held.add(KEYS[e.code])
      // Walking off is the natural way to get up.
      if (person.doing === 'seat' && !e.repeat && !e.code.startsWith('Shift')) things.leave()
    } else if (e.repeat) return
    else if (hands?.key(e.code, true)) return e.preventDefault()
    else if (e.code === 'KeyE') use()
    else if (e.code === 'Space') things.leave()
    else if (e.code === 'KeyM') mute(!sounds.muted)
    else if (e.code === 'KeyH' && person.doing === 'helm') drive.course = drive.course === null && drive.engine ? body.heading : null
    else if (!looks?.key?.(e.code)) return
    e.preventDefault()
  })
  window.addEventListener('keyup', (e) => {
    held.delete(KEYS[e.code])
    if (!hands?.key(e.code, false) && e.code === 'KeyE') hands?.release()
  })
  document.addEventListener('mousemove', (e) => {
    if (!locked) return
    // Some systems report one huge jump as the pointer is caught.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return
    const [dx, dy] = [e.movementX, e.movementY].map((v) => (v * 0.0022) / (hands?.closer ?? person.closer))
    if (!hands?.move(dx, dy)) look(dx, dy)
  })
  /** A finger or the free pointer pulls something. */
  let pulling: { id: number; x: number; y: number } | null = null
  if (hands) {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    document.addEventListener('mousedown', (e) => locked && e.button === 2 && hands.throws())
    document.addEventListener('mouseup', (e) => e.button === 0 && hands.release())
  }
  let finger: { id: number; x: number; y: number; far: number } | null = null
  const share = (e: PointerEvent): [number, number] => [(e.clientX / canvas.clientWidth) * 2 - 1, 1 - (e.clientY / canvas.clientHeight) * 2]
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    if (locked) return use()
    if (!started) return
    canvas.setPointerCapture(e.pointerId)
    pointer = share(e)
    if (hands) {
      aim()
      if (hands.pulls(target)) {
        pulling = { id: e.pointerId, x: e.clientX, y: e.clientY }
        return use()
      }
    }
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (locked) return
    const scale = (2 * view.halfAngle) / canvas.clientHeight
    if (pulling?.id === e.pointerId) {
      hands!.move((e.clientX - pulling.x) * scale, (e.clientY - pulling.y) * scale)
      pulling = { id: pulling.id, x: e.clientX, y: e.clientY }
      // What is held up follows the pointer itself.
      pointer = share(e)
    } else if (finger?.id === e.pointerId) {
      const [dx, dy] = [e.clientX - finger.x, e.clientY - finger.y]
      finger = { id: finger.id, x: e.clientX, y: e.clientY, far: finger.far + Math.hypot(dx, dy) }
      // Dragging moves what is seen, as everywhere in Labs.
      if (finger.far > 5) look(-dx * scale, -dy * scale)
    } else if (started && e.pointerType === 'mouse') pointer = share(e)
  })
  canvas.addEventListener('pointerup', (e) => {
    if (pulling?.id === e.pointerId) {
      pulling = null
      aim()
      return hands!.release()
    }
    if (finger?.id !== e.pointerId) return
    const pressed = finger.far <= 5
    finger = null
    if (!pressed) return
    aim()
    use()
  })
  canvas.addEventListener('pointercancel', () => {
    finger = pulling = null
    hands?.release()
  })
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    if (hands?.wheel(-Math.sign(e.deltaY))) return
    if (person.doing === 'scope') person.closer = Math.min(40, Math.max(3, person.closer * Math.exp(-e.deltaY * 0.0014)))
  }, { passive: false })

  // ---------------------------------------------------------------- the panel

  const form = document.querySelector('form')!
  const reading = document.querySelector('.reading div')!
  const rate = document.querySelector('.reading summary')!
  function choice(label: string, names: string[], at: number, act: (index: number) => void) {
    const box = document.createElement('label')
    box.innerHTML = '<span></span><select></select>'
    box.firstElementChild!.textContent = label
    const select = box.querySelector('select')!
    for (const name of names) select.add(new Option(name))
    select.selectedIndex = at
    select.addEventListener('change', () => {
      act(select.selectedIndex)
      // Or the walking keys would change the choice again.
      select.blur()
    })
    form.append(box)
    return select
  }
  function tick(label: string, on: boolean, act: (on: boolean) => void) {
    const box = document.createElement('label')
    box.className = 'toggle'
    box.innerHTML = '<input type="checkbox"><span></span>'
    box.lastElementChild!.textContent = label
    const input = box.querySelector('input')!
    input.checked = on
    input.addEventListener('change', () => {
      act(input.checked)
      input.blur()
    })
    form.append(box)
    return input
  }
  if (!looks?.clock) choice('Time of day', times, times.indexOf(begins), (i) => {
    time = find(MOMENTS.find((m) => m.name === times[i])!, time, place)
  })
  if (!looks?.sea) choice('Sea', SEAS, 0, (i) => {
    state = { ...DEFAULTS, ...PRESETS.find((p) => p.name === SEAS[i])!.sea }
    // Slowly, or the boat would be thrown about.
    surface.setState(state, 6)
    sea.unsettle()
  })
  looks?.controls({ choice, tick })
  ears?.controls({ choice, tick })
  const buttons = document.createElement('div')
  buttons.className = 'buttons'
  form.append(buttons)
  const button = (name: string, act: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = name
    b.addEventListener('click', () => {
      act()
      b.blur()
    })
    buttons.append(b)
    return b
  }
  button('Back to the start', () => things.restart())
  for (const [name, act] of hands?.buttons ?? []) button(name, act)
  const speaker = button('', () => mute(!sounds.muted))
  function mute(to: boolean) {
    sounds.muted = to
    speaker.textContent = to ? 'Sound on' : 'Mute'
    try {
      localStorage.setItem('sound', to ? 'off' : 'on')
    } catch {
      // Storage is blocked: the choice lasts until the page closes.
    }
  }
  speaker.textContent = sounds.muted ? 'Sound on' : 'Mute'
  const help = document.createElement('dl')
  help.className = 'keys'
  const lines: [string, string][] = phone
    ? [['Drag', 'look around'], ['Tap', 'use what you tap']]
    : [['W A S D', 'walk'], ['Shift', 'walk faster'], ['Mouse', 'look around'], ['Click or E', 'use what you look at'], ...(hands?.keys ?? []), ['Space', 'get up, or let go'], ['M', 'sound on or off'], ...(looks?.keys ?? []), ['Esc', 'free the mouse']]
  for (const [key, does] of lines) help.append(Object.assign(document.createElement('dt'), { textContent: key }), Object.assign(document.createElement('dd'), { textContent: does }))
  form.append(help)
  if (!phone) {
    const atHelm = document.createElement('dl')
    atHelm.className = 'keys'
    for (const [key, does] of [['W S', 'both engines, ahead or astern'], ['A D', 'steer'], ['Shift + A D', 'one engine ahead, one astern: turn on the spot'], ['H', 'autopilot holds this heading']]) atHelm.append(Object.assign(document.createElement('dt'), { textContent: key }), Object.assign(document.createElement('dd'), { textContent: does }))
    form.append(Object.assign(document.createElement('p'), { className: 'help', textContent: 'At the wheel, with the engines started:' }), atHelm)
  }
  if (phone) form.append(Object.assign(document.createElement('p'), { className: 'help', textContent: 'Walking needs a keyboard. On this device you can look around and use what is in reach.' }))
  form.addEventListener('submit', (event) => event.preventDefault())

  // ---------------------------------------------------------------- each frame

  const turned = (v: Vector): Vector => {
    const m = ship.pose.turn
    return [0, 1, 2].map((r) => m[r] * v[0] + m[r + 3] * v[1] + m[r + 6] * v[2]) as Vector
  }
  const back = (v: Vector): Vector => {
    const m = ship.pose.turn
    return [0, 3, 6].map((c) => m[c] * v[0] + m[c + 1] * v[1] + m[c + 2] * v[2]) as Vector
  }

  function aim() {
    // Along the middle of the picture, or towards the pointer while it is free.
    const t = Math.tan(view.halfAngle)
    const [px, py] = locked ? [0, 0] : [(pointer[0] * t * view.width) / view.height, pointer[1] * t]
    const [cy, sy, cp, sp] = [Math.cos(view.yaw), Math.sin(view.yaw), Math.cos(view.pitch), Math.sin(view.pitch)]
    const way: Vector = [cy * px + sy * sp * py - sy * cp, cp * py + sp, -sy * px + cy * sp * py - cy * cp]
    const long = Math.hypot(...way)
    const to = back(way.map((v) => v / long) as Vector)
    target = started ? things.aim(things.eye, to) : null
    if (started && hands) target = hands.aim(things.eye, to, target)
  }

  let t = 20
  /** Seconds that the levers rest in the middle before they go on. */
  let stopped = 0
  let steps = 0
  /** The height of the engine's sound and others depends on where one stands. */
  function hear(dt: number) {
    const [x, y, z] = things.eye
    if (ears?.own) {
      const treads = walker.walked - steps > 0.72
      if (treads) steps = walker.walked
      ears.hear({
        dt, eye: things.eye, yaw: person.yaw, pitch: person.pitch, body, engines: afloat.engines, things,
        wind: back([afloat.air.x - body.vx, 0, afloat.air.z - body.vz]), sea: state.wind,
        deep(at) {
          const [a, b, c] = turned(at)
          return surface.height(body.x + a, body.z + c, t) - body.y - b
        },
        steps: treads && person.doing === 'walk', hurry: held.has('hurry'),
      })
      return
    }
    const inside = Math.abs(x) < 1.1 && y < 2.65 && z > -6 && z < 5.4 && (y < 1.65 || Math.abs(z + 0.4) < 2)
    // What is felt on board: the true wind with its gusts, and her own speed.
    const windy = Math.min(1, Math.hypot(afloat.air.x - body.vx, afloat.air.z - body.vz) / 16)
    sounds.level('water', (0.035 + 0.05 * windy + 0.02 * Math.min(6, Math.abs(body.speed)) + 0.05 * Math.min(1, Math.abs(body.vy))) * (inside ? 0.45 : 1), inside ? 0.6 : 1)
    sounds.level('wind', 0.16 * windy * (inside ? 0.25 : 1), 0.8 + windy)
    const near = 1 / (1 + 0.16 * (x * x + (y + 0.2) ** 2 + (z - 0.5) ** 2))
    for (const side of [0, 1] as const) sounds.diesel(side, afloat.engines[side].rpm, afloat.engines[side].load, 0.07 + 0.24 * near)
    if (body.slam > 0.25) sounds.slam(body.slam * (inside ? 1 : 0.7))
    const galley = 1 / (1 + (x + 0.6) ** 2 + (y - 0.4) ** 2 + (z + 3) ** 2)
    sounds.level('boil', things.kettle.on ? 0.1 * things.kettle.heat ** 2 * galley : 0, 0.7 + 0.5 * things.kettle.heat)
    sounds.radio(things.radio.on, loudness(things.radio.loud) / (1 + 0.5 * ((x - 0.6) ** 2 + (y - 1.5) ** 2 + (z - 1.5) ** 2)))
    if (walker.walked - steps > 0.72) {
      steps = walker.walked
      if (person.doing === 'walk') sounds.step(inside)
    }
  }

  function render(dt: number) {
    const wide = Math.max(1, Math.round(canvas.clientWidth * ratio))
    const high = Math.max(1, Math.round(canvas.clientHeight * ratio))
    if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high })
    const [w, h] = looks?.open(wide, high) ?? [wide, high]
    time = looks?.clock?.(time, dt) ?? time + dt * 1000
    now = heavens(time, looks?.own?.place ?? place)
    walker.pace = looks?.own?.pace ?? 1

    // The levers stay where they are left. The wheel does too, until water past the rudder brings it back.
    const [ahead, right] = [(held.has('ahead') ? 1 : 0) - (held.has('back') ? 1 : 0), (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0)]
    const steering = person.doing === 'helm'
    const twisting = steering && held.has('hurry') && drive.engine
    if (steering && drive.engine) {
      const was = drive.throttle
      if (!ahead) stopped = 0
      else if (stopped > 0) stopped -= dt
      else drive.throttle = Math.min(1, Math.max(-1, was + ahead * dt * 0.4))
      // The levers click into the middle, out of gear, before they go on the other way.
      if (was * drive.throttle < 0) {
        drive.throttle = 0
        stopped = 0.5
        sounds.click({ kind: 'lever', at: things.eye })
      }
      // Levers that were moved one by one come together again.
      if (ahead) drive.apart -= Math.sign(drive.apart) * Math.min(Math.abs(drive.apart), dt * 0.8)
    }
    const twist = twisting ? -right : 0
    drive.twist += Math.sign(twist - drive.twist) * Math.min(Math.abs(twist - drive.twist), dt * 2.5)
    if (steering && right) {
      drive.course = null
      if (!twisting) drive.wheel = Math.min(1, Math.max(-1, drive.wheel - right * dt * 0.5))
    } else if (drive.course !== null) {
      const off = Math.atan2(Math.sin(drive.course - body.heading), Math.cos(drive.course - body.heading))
      const wanted = Math.min(1, Math.max(-1, 2.2 * off - 3 * body.turning))
      drive.wheel += Math.sign(wanted - drive.wheel) * Math.min(Math.abs(wanted - drive.wheel), dt * 0.35)
    } else if (!hands?.steers) drive.wheel -= Math.sign(drive.wheel) * Math.min(Math.abs(drive.wheel), dt * 0.4 * Math.min(1, Math.abs(body.speed) / 2.5))

    if (dt > 0) {
      const blowing = { x: Math.cos(state.windAngle) * state.wind, z: Math.sin(state.windAngle) * state.wind }
      afloat.step(surface, t, dt, { levers: levers(drive), running: running(drive), wheel: drive.wheel }, blowing, state.gravity)
    }
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(body.heading), Math.sin(body.heading), Math.cos(body.pitch), Math.sin(body.pitch), Math.cos(body.roll), Math.sin(body.roll)]
    ship.pose.at = [body.x, body.y, body.z]
    ship.pose.turn.set([cy * cr - sy * sp * sr, -cp * sr, -sy * cr - cy * sp * sr, cy * sr + sy * sp * cr, cp * cr, -sy * sr + cy * sp * cr, sy * cp, -sp, cy * cp])

    if (person.doing === 'walk' && !things.gliding) walker.step(dt, person.yaw, { ahead, right, hurry: held.has('hurry') })
    if (person.doing === 'swim' && hands?.swim) things.swims.eye = hands.swim(dt, { ahead, right, hurry: held.has('hurry') })
    Object.assign(things.going, { heading: body.heading, knots: body.speed * 1.944, hours: shipHours(time, place.longitude), rpm: afloat.engines.map((e) => e.rpm) })
    // The flag streams away from the wind that is felt on board.
    const wind = back([afloat.air.x - body.vx, 0, afloat.air.z - body.vz])
    const strength = Math.min(1, Math.hypot(wind[0], wind[2]) / 8)
    ship.flap = [t * (0.6 + strength), 0.3 + strength]
    things.step(dt, Math.atan2(wind[0], wind[2]))
    if (hands) {
      const [a, b] = [body.heading + person.yaw, person.pitch]
      const [sa, ca, sb, cb] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)]
      hands.step(dt, { eye: things.eye, ahead: back([-sa * cb, sb, -ca * cb]), right: back([ca, 0, -sa]), up: back([sa * sb, cb, ca * sb]) })
    }
    hear(dt)

    const eye = turned(things.eye).map((v, i) => v + ship.pose.at[i]) as Vector
    view = lookFrom(eye, body.heading + person.yaw, person.pitch, w, h, person.doing === 'scope' ? person.closer : hands?.closer ?? looks?.own?.wide ?? WIDE, hands?.tilt)
    aim()

    const { cabin, deck, nav } = things.lights
    // Eyes used to daylight hardly notice a lamp; in the dark it fills the room.
    ship.lamps.set([cabin ? 1 : 0, deck ? 1 : 0, nav ? 1 : 0, Math.min(0.9, 0.06 + 150 / sky.candelas) * (looks?.own?.lamps ?? 1)])
    timer.measure('sky', () => sky.update(now, 0.5, (2 * view.halfAngle) / h))
    looks?.prepare({
      view, dt, t, state, ship, body, afloat, things, sun: now.sun[1], water: (x, z) => surface.height(x, z, t), measure: (label, work) => timer.measure(label, work),
      turnSea(to, seconds) {
        // A change still under way has to finish first, so it is not given long.
        surface.hurry?.(5)
        surface.setState(to, seconds)
      },
    })
    timer.measure('sea', () => surface.step(t, dt))
    let patch: Patch | null = null
    if (wake && dt > 0) {
      Object.assign(hull, { x: body.x, z: body.z, dx: -sy, dz: -cy, speed: Math.abs(body.speed) })
      hull.depths.set(afloat.depths)
      const { apart, at } = afloat.propellers
      for (const i of [0, 1]) {
        const [x, z] = [i ? apart : -apart, -at]
        const deep = Math.min(1, Math.max(0, (Math.abs(afloat.wash[i]) - 0.4) / 5))
        hull.wash.set([body.x + cy * x + sy * z, body.z - sy * x + cy * z, afloat.wash[i], deep * (2 - deep)], i * 4)
      }
      timer.measure('wake', () => (patch = wake!.step(dt, hull, [body.x + sy * 25, body.z + cy * 25], state)))
    }
    timer.measure('shadow', () => ship.castShadow(things.eye))
    sea.draw(surface, state, view, t, dt, {
      patch,
      before: () => ship.draw(view, target?.act ? target.part ?? `part-${target.name}` : null),
      after() {
        stars.draw(view, now, sky.candelas / Math.max(1e-3, looks?.own?.stars ?? 1), still ? 0 : t, ratio, view.halfAngle < 0.3 ? person.closer : 1)
        looks?.draw?.(view, t, dt)
        ship.drawGlass(view)
      },
    })
    if (looks) timer.measure('finishing', () => looks.finish({ view, dt, ship }))
  }

  let wrote = ''
  function write() {
    const label = target?.label ?? ''
    const steering = person.doing === 'helm'
    const knots = Math.abs(things.going.knots)
    const power = Math.round(Math.abs(drive.throttle) * 100)
    const angle = Math.round(Math.abs(afloat.rudder) * 57.3)
    const engines = !drive.engine ? 'Engines off'
      : !running(drive)[1] ? 'Starting the engines'
      : Math.abs(drive.twist) > 0.2 ? `Turning to ${drive.twist > 0 ? 'port' : 'starboard'} with the engines`
      : Math.abs(drive.apart) > 0.05 ? `Levers at ${levers(drive).map((v) => `${Math.round(v * 100)}%`).join(' and ')}`
      : power < 5 ? 'Out of gear' : `${drive.throttle < 0 ? 'Astern' : 'Ahead'} ${power}%`
    const steers = drive.course !== null ? `autopilot holds ${bearing(drive.course)}°` : angle ? `rudder ${angle}° ${afloat.rudder > 0 ? 'port' : 'starboard'}` : 'rudder amidships'
    const text = steering ? `${engines}, ${knots.toFixed(1)} knots, ${steers}, heading ${bearing(body.heading)}°` : ''
    const all = `${label}|${text}|${target?.act ? 1 : 0}|${locked}|${started}|${hands?.busy ? 1 : 0}`
    if (all === wrote) return
    wrote = all
    aimed.hidden = !label
    aimed.textContent = label
    aimed.classList.toggle('only', !target?.act)
    aimed.classList.toggle('low', !!target?.low)
    canvas.style.cursor = !locked && target?.act ? 'pointer' : ''
    helm.hidden = !steering
    helm.textContent = text
    dot.hidden = !locked || person.doing === 'scope' || !!hands?.busy
    // After Esc, the way back in.
    board.hidden = locked || (started && (phone || refused || !!hands?.busy))
    if (started) board.textContent = 'Carry on walking'
  }

  function report(fps: number) {
    const ms = timer.collect()
    const part = (label: string) => (ms.has(label) ? [`${label} ${ms.get(label)!.toFixed(2)} ms`] : [])
    rate.textContent = `${fps.toFixed(0)} frames a second`
    reading.innerHTML = ''
    for (const line of [
      timer.available ? ['Graphics time:', ...['sky', 'clouds', 'sea', 'wake', 'shadow', 'foam', 'breaking', 'drawing', 'finishing'].flatMap(part)].join(' ') : 'This browser hides graphics timings.',
      `Boat: ${Math.round(model.triangles.length / 3).toLocaleString('en')} triangles${ship.drawn ? `, ${ship.drawn.toLocaleString('en')} drawn in all` : ''}`,
      `Sea: ${surface.detail}`,
      ...(looks?.details() ?? []),
      ...(hands?.details() ?? []),
      ...(ears?.details() ?? []),
    ]) reading.append(Object.assign(document.createElement('span'), { textContent: line }))
  }
  /** Something cheaper, one thing at a time. */
  function lighten() {
    if (looks?.lighten() || ship.lighten?.() || sea.lighten()) return
    if (!small) {
      small = true
      surface.dispose()
      surface = createOcean(context!, state, { resolution: 128 })
    } else if (ratio > 1) ratio = Math.max(1, ratio - 0.25)
    else if (wake) {
      wake.dispose()
      wake = null
    } else if (!looks) ratio = Math.max(0.75, ratio - 0.25)
  }

  let lost = false
  let paused = false
  canvas.addEventListener('webglcontextlost', () => {
    lost = true
    stop('The graphics device stopped. Reload the page to start again.')
  })
  document.addEventListener('visibilitychange', () => (document.hidden ? sounds.rest() : started && sounds.wake()))
  let previous = performance.now()
  let since = previous
  let [frames, late, slow] = [0, 0, 0]
  function frame(at: number) {
    if (lost || paused) return
    requestAnimationFrame(frame)
    if (phone && at - previous < 1000 / 30 - 3) return
    const passed = Math.max(0, at - previous)
    previous = at
    const dt = Math.min(0.1, passed / 1000)
    t += dt
    render(dt)
    write()
    frames++
    if (passed > 1000 / (phone ? 27 : 50)) late++
    // Browsers hold back pages that are out of sight. That says nothing about the device.
    if (passed > 700) {
      frames = late = slow = 0
      since = at
    }
    if (at - since > 1000) {
      report((frames * 1000) / (at - since))
      slow = late > frames / 2 ? slow + 1 : 0
      if (slow >= 2) {
        slow = 0
        lighten()
      } else if (!late) looks?.easy?.()
      frames = late = 0
      since = at
    }
  }

  body.y = surface.height(0, 0, t)
  sea.prepare(surface)
  await settled(gl)
  previous = since = performance.now()
  board.disabled = false
  board.textContent = phone ? 'Look around' : 'Step aboard'
  requestAnimationFrame(frame)

  if (import.meta.env.DEV) {
    // For automated checks; not in the published site.
    Object.assign(window, {
      __aboard: {
        things, walker, body, afloat, timer, ship, sky, model, drive, held, looks, hands, ears,
        get target() { return target },
        get view() { return view },
        begin() { started = true; board.hidden = true },
        use, back,
        /** A picture from one place, looking one way, after some seconds. */
        shot({ at, yaw = 0, pitch = 0, when, sea: which, secs = 1, closer }: { at?: Vector; yaw?: number; pitch?: number; when?: string; sea?: string; secs?: number; closer?: number } = {}) {
          paused = true
          started = true
          board.hidden = true
          if (which) surface.setState((state = { ...DEFAULTS, ...PRESETS.find((p) => p.name === which)!.sea }))
          if (when) time = find(MOMENTS.find((m) => m.name === when)!, time, place)
          if (at) walker.put(...at)
          Object.assign(person, { yaw, pitch, closer: closer ?? person.closer })
          for (let i = Math.ceil(secs * 30); i > 0; i--) {
            t += 1 / 30
            render(1 / 30)
          }
          write()
          return canvas.toDataURL('image/jpeg', 0.92)
        },
        resume() { paused = false; previous = performance.now(); requestAnimationFrame(frame) },
      },
    })
  }
}
