/* The page around a sky test: the finished sea under a sky, a clock, and the controls. */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createContext, createTimer } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createOcean } from '../../../fluid-dynamics/sea/shared/ocean.ts'
import type { Settings } from '../../../fluid-dynamics/sea/shared/options.ts'
import { DEFAULTS, PRESETS } from '../../../fluid-dynamics/sea/shared/options.ts'
import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'
import { signs } from '../../../fluid-dynamics/sea/shared/tests.ts'
import '../../../fluid-dynamics/sea/shared/viewer.css'
import { phone, stop, whenReady } from '../../../fluid-dynamics/sea/shared/viewer.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import { lookFrom } from '../../../fluid-dynamics/sea/shared/water.ts'
import { createWholeSea } from '../../../fluid-dynamics/sea/shared/whole-sea.ts'
import type { Heavens, Place } from './heavens.ts'
import { heavens, shipHours } from './heavens.ts'
import { find, galaxy, midnight, MOMENTS, PLACES } from './moments.ts'
import { createStars } from './night.ts'
import type { Sky } from './skies.ts'
import { PATH, TESTS } from './tests.ts'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const EYE = 3
const PACES: [speed: number, name: string][] = [
  [0, 'stopped'], [1, 'real'], [20, '20 times'], [60, 'a minute a second'], [300, '5 minutes a second'], [1200, '20 minutes a second'],
]
const clockText = (hours: number) => `${String(Math.floor(hours) % 24).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}`
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

/** What a page needs to add controls of its own. */
export interface Tools {
  form: HTMLFormElement
  link: URLSearchParams
  choice(label: string, names: string[], act: (index: number) => void): HTMLSelectElement
  /** Returns a function that moves the slider without changing anything. */
  slider(label: string, max: number, step: number, change: (value: number) => void, text: () => string): (at: number) => void
  /** Controls made inside go into a part that folds. */
  fold(name: string, open: boolean, fill: () => void): void
  /** Turns the sea into another one over this many seconds. */
  turnSea(next: Settings, seconds: number): void
  /** Writes the address again, for changes no control made. */
  save(): void
  /** Where the viewer looks and how closely. `most` is the closest the wheel goes. */
  gaze: { yaw: number; pitch: number; closer: number; most: number }
  /** The moment and place being shown, and a way to go to another moment. */
  clock: { readonly time: number; readonly place: Place; go(time: number): void }
}

/** Something more in the sky than sun, moon and stars. */
export interface Extension {
  controls(tools: Tools): void
  /** Called before the view of a frame is settled, to turn the viewer's eyes. */
  look?(now: Heavens, dt: number): void
  /** Metres from the water to the viewer's eyes, if not the usual ones on a boat. */
  height?(): number
  /** It draws the stars itself. */
  ownStars?: boolean
  /** Work before each frame. `moved` is how many seconds went by in the sky. */
  frame(moved: number, dt: number, state: Settings, view: View): void
  /** See-through things to draw over sea and sky. */
  draw?(view: View, t: number, dt: number): void
  /** More places to look, each with a button. */
  faces?: { name: string; towards(): [number, number, number] }[]
  /** A line under the choice of moment. */
  describe?(): string
  /** What to remember in the address. */
  link(): Record<string, string>
  /** Makes itself cheaper on a slow device; false if it cannot. `last` once nothing else is left to try. */
  lighten(last: boolean): boolean
  /** Told once a second whether the device keeps up easily, to do more if it wants to. */
  easy(): void
  details(): string[]
}

export interface Page {
  tests: Test[]
  path: [string, string][]
  /** Which moment to start from. */
  start: string
  sea: number
  /** Which speed of time it starts with. */
  pace?: number
  /** The page changes the sea by itself, so it is not offered as a choice. */
  ownSea?: boolean
}

const PAGE: Page = { tests: TESTS, path: PATH, start: 'Sunset', sea: 1 }

export function show(title: string, build: (context: Context) => Sky & { extension?: Extension }, { tests, path, start, sea: usualSea, pace: usualPace = 3, ownSea = false }: Page = PAGE): void {
  document.body.innerHTML = `
    <canvas aria-label="${title}: the sea under a changing sky. Drag to look around."></canvas>
    ${signs(title, tests, path)}
    <details class="panel" ${phone ? '' : 'open'}><summary>Controls</summary><form></form>
      <details class="reading"><summary>Measuring speed</summary><div></div></details></details>`
  const canvas = document.querySelector('canvas')!
  const context = createContext(canvas)
  if (!context) {
    canvas.remove()
    stop('This test needs WebGL2 with floating-point textures, which this browser does not offer.')
    return
  }
  const { gl } = context
  const sky = build(context)
  context.light = sky.light
  const timer = createTimer(gl)
  const sea = createWholeSea(context, timer, phone)
  const { extension } = sky
  const stars = extension?.ownStars ? null : createStars(context, sky.starlight ?? sky.light)
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const link = new URLSearchParams(location.hash.slice(1))
  const chosen = (name: string, most: number, usual: number) => {
    const n = Number(link.get(name) ?? NaN)
    return Number.isFinite(n) ? Math.min(most, Math.max(0, n)) : usual
  }
  let place = PLACES.find((p) => p.slug === link.get('place')) ?? PLACES[0]
  let pace = Math.round(chosen('pace', PACES.length - 1, still ? 0 : usualPace))
  let night = chosen('night', 1, 0.5)
  let weather = Math.round(chosen('sea', PRESETS.length - 1, usualSea))
  let state: Settings = { ...DEFAULTS, ...PRESETS[weather].sea }
  /** The sea that a slow change is heading for. */
  let coming: Settings | null = null
  const linked = Date.parse(link.get('time') ?? '')
  /** The moment being shown, in milliseconds as computers count them. */
  let time = Number.isFinite(linked) ? linked : find(MOMENTS.find((m) => m.name === start)!, Date.now(), place)
  let yaw = 0
  let pitch = 0.1
  let closer = 1
  const gaze = {
    get yaw() { return yaw },
    set yaw(to) { yaw = to },
    get pitch() { return pitch },
    set pitch(to) { pitch = to },
    get closer() { return closer },
    set closer(to) { closer = to },
    most: 25,
  }
  let surface = createOcean(context, state, { resolution: phone ? 128 : 256 })
  let now: Heavens = heavens(time, place)

  const form = document.querySelector('form')!
  const reading = document.querySelector('.reading div')!
  const rate = document.querySelector('.reading summary')!

  let saving = 0
  /** Keeps the address up to date, so it always leads back here. */
  function save() {
    clearTimeout(saving)
    saving = window.setTimeout(() => {
      const parts = new URLSearchParams({
        time: new Date(time).toISOString().slice(0, 16) + 'Z', place: place.slug, pace: String(pace), night: String(night), ...(ownSea ? {} : { sea: String(weather) }), ...extension?.link(),
      })
      history.replaceState(null, '', `#${parts}`)
    }, 200)
  }

  function turnTo([x, y, z]: [number, number, number], aside: number) {
    // Straight at it when looking closer; otherwise high things stay near the top, with sea below.
    const height = Math.asin(y)
    yaw = Math.atan2(-x, -z) + (closer > 2 ? 0 : aside)
    pitch = closer > 2 ? Math.max(0, height) : Math.min(0.22, Math.max(0.05, height * 0.62))
  }
  const face = (what: 'sun' | 'moon' | 'galaxy') =>
    turnTo(what === 'sun' ? now.sun : what === 'moon' ? now.moon : galaxy(now), what === 'galaxy' ? 0 : 0.12)

  let into: HTMLElement = form
  function choice(label: string, names: string[], act: (index: number) => void) {
    const box = document.createElement('label')
    box.innerHTML = '<span></span><select></select>'
    box.firstElementChild!.textContent = label
    const select = box.querySelector('select')!
    for (const name of names) select.add(new Option(name))
    select.addEventListener('change', () => {
      act(select.selectedIndex)
      save()
    })
    into.append(box)
    return select
  }
  function slider(label: string, max: number, step: number, change: (value: number) => void, text: () => string) {
    const box = document.createElement('label')
    box.innerHTML = '<span></span><output></output><input type="range" min="0">'
    const [name, value, input] = [...box.children] as [HTMLElement, HTMLElement, HTMLInputElement]
    name.textContent = label
    Object.assign(input, { max: String(max), step: String(step) })
    into.append(box)
    const write = (at: number) => {
      input.value = String(at)
      value.textContent = text()
      input.setAttribute('aria-valuetext', text())
    }
    input.addEventListener('input', () => {
      change(Number(input.value))
      write(Number(input.value))
      save()
    })
    return write
  }

  function fold(name: string, open: boolean, fill: () => void) {
    const box = document.createElement('details')
    box.open = open && !phone
    box.innerHTML = '<summary></summary>'
    box.firstElementChild!.textContent = name
    form.append(box)
    into = box
    fill()
    into = form
  }

  extension?.controls({
    form, link, choice, slider, fold, save, gaze,
    clock: {
      get time() { return time },
      get place() { return place },
      go(to) {
        time = to
        own()
        write()
        save()
      },
    },
    turnSea(next, seconds) {
      // A change still under way has to finish first, so it is not given long.
      surface.hurry?.(5)
      surface.setState((coming = next), seconds)
    },
  })
  const moment = choice('Moment', [...MOMENTS.map((m) => m.name), 'Right now', 'Your own'], (i) => {
    if (i === MOMENTS.length) {
      time = Date.now()
      pace = 1
    } else if (MOMENTS[i]) time = find(MOMENTS[i], time, place)
    now = heavens(time, place)
    face(MOMENTS[i]?.face ?? (now.sunHeight > -8 || now.moonHeight < 0 ? 'sun' : 'moon'))
    write()
  })
  moment.options[MOMENTS.length + 1].hidden = true
  const own = () => (moment.selectedIndex = MOMENTS.length + 1)
  const about = document.createElement('p')
  about.className = 'help'
  form.append(about)
  const writeHour = slider("Ship's time", 23.98, 0.02, (hours) => {
    time = midnight(time, place.longitude) + hours * HOUR
    own()
  }, () => clockText(shipHours(time, place.longitude)))
  /** The date on board, where the sun's noon is 12 o'clock. */
  const aboard = () => new Date(time + (place.longitude / 15) * HOUR)
  const dayOfYear = () => Math.floor((aboard().getTime() - Date.UTC(aboard().getUTCFullYear(), 0, 1)) / DAY)
  if (extension) fold(ownSea ? 'Date and place' : 'Date, place and sea', false, () => void 0)
  if (extension) into = form.lastElementChild as HTMLElement
  const writeDay = slider('Date', 364, 1, (day) => {
    time += (day - dayOfYear()) * DAY
    own()
  }, () => aboard().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }))
  const writePace = slider('Speed of time', PACES.length - 1, 1, (p) => (pace = p), () => PACES[pace][1])
  const places = choice('Place', PLACES.map((p) => p.name), (i) => {
    // The same hour on board, somewhere else.
    time += ((place.longitude - PLACES[i].longitude) / 15) * HOUR
    place = PLACES[i]
    own()
  })
  places.selectedIndex = PLACES.indexOf(place)
  const seas = ownSea ? null : choice('Sea', PRESETS.map((p) => p.name), (i) => {
    weather = i
    state = { ...DEFAULTS, ...PRESETS[i].sea }
    surface.setState(state)
    sea.unsettle()
  })
  if (seas) seas.selectedIndex = weather
  const writeNight = slider('Eyes in the dark', 1, 0.05, (v) => (night = v), () => (night < 0.2 ? 'hardly adjust' : night < 0.45 ? 'adjust a little' : night < 0.65 ? 'adjust' : night < 0.85 ? 'adjust well' : 'like a cat'))
  into = form
  function write() {
    writeHour(shipHours(time, place.longitude))
    writeDay(dayOfYear())
    writePace(pace)
    writeNight(night)
  }

  const buttons = document.createElement('div')
  buttons.className = 'buttons'
  form.append(buttons)
  const button = (name: string, act: (b: HTMLButtonElement) => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = name
    b.addEventListener('click', () => act(b))
    buttons.append(b)
  }
  button('Face the sun', () => face('sun'))
  button('Face the moon', () => face('moon'))
  for (const { name, towards } of extension?.faces ?? []) button(name, () => turnTo(towards(), 0))
  button('Copy link', (b) => {
    navigator.clipboard.writeText(location.href).then(
      () => (b.textContent = 'Copied'),
      () => (b.textContent = 'Copy it from the address bar'),
    )
    setTimeout(() => (b.textContent = 'Copy link'), 2000)
  })
  const help = document.createElement('p')
  help.className = 'help'
  help.textContent = 'Drag to look around. Scroll to look closer, as with binoculars.'
  form.append(help)
  form.addEventListener('submit', (event) => event.preventDefault())
  if (Number.isFinite(linked)) own()
  else moment.selectedIndex = MOMENTS.findIndex((m) => m.name === start)
  face(start === 'Milky Way' && now.sunHeight < -12 ? 'galaxy' : now.sunHeight > -8 || now.moonHeight < 0 ? 'sun' : 'moon')
  write()

  let ratio = Math.min(window.devicePixelRatio, phone ? 1.5 : 2)
  let view: View = lookFrom([0, EYE, 0], yaw, pitch, 1, 1)
  let finger: { id: number; x: number; y: number } | null = null
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (finger?.id !== e.pointerId) return
    const scale = (2 * view.halfAngle) / canvas.clientHeight
    yaw += ((e.clientX - finger.x) * scale) / Math.max(0.3, Math.cos(pitch))
    pitch = Math.min(1.5, Math.max(-1.45, pitch + (e.clientY - finger.y) * scale))
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY }
  })
  for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, () => (finger = null))
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    closer = Math.min(gaze.most, Math.max(1, closer * Math.exp(-e.deltaY * 0.0014)))
  }, { passive: false })

  let t = 20
  let level = 0

  function render(dt: number) {
    const w = Math.round(canvas.clientWidth * ratio)
    const h = Math.round(canvas.clientHeight * ratio)
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    now = heavens(time, place)
    extension?.look?.(now, dt)
    const water = surface.height(0, 0, t)
    level += (water - level) * Math.min(1, dt * 3)
    view = lookFrom([0, Math.max(level, water - 0.5) + (extension?.height?.() ?? EYE), 0], yaw, pitch, w, h, closer)
    timer.measure('sky', () => sky.update(now, night, (2 * view.halfAngle) / h))
    if (extension) timer.measure('clouds', () => extension.frame(dt * PACES[pace][0], dt, state, view))
    timer.measure('sea', () => surface.step(t, dt))
    sea.draw(surface, state, view, t, dt, {
      after() {
        stars?.draw(view, now, sky.candelas, still ? 0 : t, ratio, closer)
        extension?.draw?.(view, t, dt)
      },
    })
  }

  function describe() {
    const up = (height: number) => (height > -0.3 ? `${Math.max(0, height).toFixed(0)}° up` : `${(-height).toFixed(0)}° below the horizon`)
    const lux = sky.lux
    const light = lux >= 100 ? Number(lux.toPrecision(2)).toLocaleString('en') : lux >= 1 ? lux.toFixed(0) : lux >= 0.01 ? lux.toFixed(2) : lux.toFixed(3)
    about.textContent = `Sun ${up(now.sunHeight)} in the ${POINTS[Math.round(now.sunBearing / 45) % 8]}. Moon ${Math.round(now.lit * 100)}% lit, ${up(now.moonHeight)}. Light: ${light} lux.${extension?.describe ? ` ${extension.describe()}` : ''}`
  }

  function report(fps: number) {
    const ms = timer.collect()
    const part = (label: string) => (ms.has(label) ? [`${label} ${ms.get(label)!.toFixed(2)} ms`] : [])
    rate.textContent = `${fps.toFixed(0)} frames a second`
    reading.innerHTML = ''
    for (const line of [
      timer.available ? ['Graphics time:', ...['sky', 'clouds', 'sea', 'foam', 'breaking', 'drawing'].flatMap(part)].join(' ') : 'This browser hides graphics timings.',
      `Sky: ${sky.detail}`,
      ...(extension?.details() ?? []),
      `Sea: ${surface.detail}`,
    ]) {
      const row = document.createElement('span')
      row.textContent = line
      reading.append(row)
    }
  }

  let lost = false
  let held = false
  canvas.addEventListener('webglcontextlost', () => {
    lost = true
    stop('The graphics device stopped. Reload the page to start again.')
  })
  let previous = performance.now()
  let since = previous
  let told = 0
  let [frames, late, slow] = [0, 0, 0]
  let small = phone
  function frame(at: number) {
    if (lost || held) return
    requestAnimationFrame(frame)
    if (phone && at - previous < 1000 / 30 - 3) return
    // The first frame can be stamped earlier than the end of loading, and time must never run backwards.
    const passed = Math.max(0, at - previous)
    const dt = Math.min(0.1, passed / 1000)
    previous = at
    time += dt * 1000 * PACES[pace][0]
    t += dt * (still ? 0.35 : 1)
    render(dt * (still ? 0.35 : 1))
    frames++
    if (passed > 1000 / (phone ? 27 : 50)) late++
    // Browsers hold back pages that are out of sight. That says nothing about the device.
    if (passed > 700) {
      frames = late = slow = 0
      since = at
    }
    if (at - told > 200) {
      told = at
      describe()
      if (pace) {
        writeHour(shipHours(time, place.longitude))
        writeDay(dayOfYear())
      }
    }
    if (at - since > 1000) {
      report((frames * 1000) / (at - since))
      // Two slow seconds in a row: a simpler sea first, then fewer pixels.
      slow = late > frames / 2 ? slow + 1 : 0
      if (late < frames / 20) extension?.easy()
      if (slow >= 2) {
        slow = 0
        if (!extension?.lighten(false) && !sea.lighten()) {
          if (!small) {
            small = true
            surface.dispose()
            surface = createOcean(context!, state, { resolution: 128 })
            if (coming) surface.setState(coming, 5)
          } else if (ratio > 0.75) ratio = Math.max(0.75, ratio - 0.25)
          else extension?.lighten(true)
        }
      }
      frames = late = 0
      since = at
    }
  }
  sea.prepare(surface)
  void whenReady(gl, () => {
    previous = since = performance.now()
    requestAnimationFrame(frame)
  })

  if (import.meta.env.DEV) {
    // For automated checks; not in the published site.
    Object.assign(window, {
      __sky: {
        sky, timer, context, stars, heavens: () => now,
        /** A picture of one moment, after letting the foam settle. */
        shot(at: number | string, options: { face?: 'sun' | 'moon' | 'galaxy'; yaw?: number; pitch?: number; closer?: number; place?: number; sea?: number; night?: number; steps?: number; dt?: number } = {}) {
          held = true
          if (options.place !== undefined) place = PLACES[options.place]
          if (options.sea !== undefined) surface.setState((state = { ...DEFAULTS, ...PRESETS[options.sea].sea }))
          night = options.night ?? night
          time = typeof at === 'number' ? at : find(MOMENTS.find((m) => m.name === at)!, time, place)
          now = heavens(time, place)
          closer = options.closer ?? 1
          if (options.face) face(options.face)
          yaw = options.yaw ?? yaw
          pitch = options.pitch ?? pitch
          for (let i = options.steps ?? 30; i > 0; i--) {
            render(options.dt ?? 1 / 15)
            t += options.dt ?? 1 / 15
          }
          render(0)
          describe()
          return { picture: canvas.toDataURL('image/jpeg', 0.92), about: about.textContent }
        },
      },
    })
  }
}
