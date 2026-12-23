/* The page around a test: canvas, camera, sliders and measurements. */

import type { Boat } from './boat.ts'
import type { Roll } from './breakers.ts'
import { createBreakers } from './breakers.ts'
import type { FoamField } from './foam.ts'
import { createFoam } from './foam.ts'
import type { Context } from './gl.ts'
import { createContext, createTimer } from './gl.ts'
import type { Option, Settings } from './options.ts'
import { DEFAULTS, fromLink, GROUPS, position, PRESETS, toLink, valueAt } from './options.ts'
import type { SeaState } from './spectrum.ts'
import type { Surface } from './surface.ts'
import { signs } from './tests.ts'
import type { Patch, View } from './water.ts'
import { createWater, foamCover, lookFrom } from './water.ts'
import './viewer.css'

export interface Slider {
  label: string
  min: number
  max: number
  step: number
  value: number
  unit?: string
  /** How the value reads, where the number alone would not say it. */
  show?(value: number): string
  change(value: number): void
}

export interface Scene {
  /** Where this scene's subject will be in so many seconds. */
  ahead?(seconds: number): [number, number]
  /** The boat, if there is one, so the water can be lit around it. */
  boat?: Boat
  surface: Surface
  /** Extra controls for this test. */
  sliders?: Slider[]
  toggles?: { label: string; on: boolean; change(on: boolean): void }[]
  /** Extra simulation before drawing, timed separately. */
  simulate?(t: number, dt: number): Patch | null
  /** Boats and the like, drawn with depth testing on. */
  draw?(view: View, t: number, dt: number): void
  /** Spray and other see-through things, drawn last. */
  after?(view: View, t: number): void
  /** Makes the simulation cheaper when the device cannot keep up; false once nothing is left to cut. */
  lighten?(): boolean
  /** Starting tilt of the camera. */
  tilt?: number
  /** What the camera circles, with its distance and the direction it faces at rest. */
  follow?(t: number, dt: number): { at: [number, number, number]; distance: number; yaw: number }
  tap?(x: number, z: number): void
  /** How to move about, in one or two sentences. */
  help?: string
  /** Extra lines for the measurements. */
  notes?(): string[]
  setState?(state: SeaState): void
}

/** Replaces the controls with the reason that nothing moves. */
export function stop(reason: string) {
  const note = document.createElement('p')
  note.className = 'panel'
  note.setAttribute('role', 'alert')
  note.textContent = reason
  document.querySelector('.panel')!.replaceWith(note)
}

export const phone = window.matchMedia('(pointer: coarse)').matches

export function show(title: string, build: (context: Context, state: Settings) => Scene, start: Partial<Settings> = {}): void {
  document.body.innerHTML = `
    <canvas aria-label="${title}: a moving sea. Drag to look around."></canvas>
    ${signs(title)}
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
  const form = document.querySelector('form')!
  const reading = document.querySelector('.reading div')!
  const rate = document.querySelector('.reading summary')!
  const begin: Settings = { ...DEFAULTS, ...start }
  let state = fromLink(location.hash.slice(1), begin)
  const scene = build(context, state)
  const water = createWater(context, phone ? 'low' : 'high')
  const timer = createTimer(gl)
  let foam: ReturnType<typeof createFoam> | null = null
  let foamDetail = phone ? 512 : 1024
  let breakers: ReturnType<typeof createBreakers> | null = null
  let eyeHeight = 3
  /** Where the viewer stands; only checks move it. */
  const stand = [0, 0]
  let yaw = 0
  let pitch = scene.tilt ?? -0.06

  function slider(parent: HTMLElement, name: string, min: number, max: number, step: number) {
    const label = document.createElement('label')
    label.innerHTML = '<span></span><output></output><input type="range">'
    const [text, value, input] = [...label.children] as [HTMLElement, HTMLElement, HTMLInputElement]
    text.textContent = name
    Object.assign(input, { min: String(min), max: String(max), step: String(step) })
    parent.append(label)
    return { value, input }
  }

  function addSlider(s: Slider) {
    const { value, input } = slider(special, s.label, s.min, s.max, s.step)
    input.value = String(s.value)
    const write = () => (value.textContent = s.show?.(Number(input.value)) ?? `${input.value}${s.unit ? ` ${s.unit}` : ''}`)
    write()
    input.addEventListener('input', write)
    // Rebuilding a simulation takes a moment, so wait until the slider is let go.
    input.addEventListener('change', () => s.change(Number(input.value)))
  }

  let due = 0
  /** Passes the settings on, at most a few times a second while a slider moves. */
  function apply() {
    if (due) return
    due = window.setTimeout(() => {
      due = 0
      ;(scene.setState ?? ((s: SeaState) => scene.surface.setState(s)))({ ...state })
      foam?.unsettle()
      breakers?.unsettle()
      const link = toLink(state, begin)
      history.replaceState(null, '', link ? `#${link}` : location.pathname)
    }, 90)
  }

  const picker = document.createElement('label')
  picker.innerHTML = '<span>Sea</span><select></select>'
  const select = picker.querySelector('select')!
  const own = start.wind === undefined ? [] : [{ name: 'This test', sea: start }]
  for (const preset of [...own, ...PRESETS]) select.add(new window.Option(preset.name))
  const custom = new window.Option('Your own')
  custom.hidden = true
  select.add(custom)
  form.append(picker)
  const buttons = document.createElement('div')
  buttons.className = 'buttons'
  form.append(buttons)
  /** What belongs to this test alone, above the controls that every sea shares. */
  const special = document.createElement('div')
  form.append(special)
  const controls: { option: Option; write(): void }[] = []
  select.addEventListener('change', () => {
    const preset = [...own, ...PRESETS][select.selectedIndex]
    if (!preset) return
    state = { ...DEFAULTS, ...preset.sea }
    controls.forEach((c) => c.write())
    apply()
  })
  for (const group of GROUPS) {
    const box = document.createElement('details')
    box.open = group.open === true && !phone
    box.innerHTML = '<summary></summary>'
    box.firstElementChild!.textContent = group.name
    for (const option of group.options) {
      const { value, input } = slider(box, option.label, option.min, option.max, option.step)
      const write = () => {
        input.value = String(position(option, state))
        value.textContent = option.show(state[option.key])
        input.setAttribute('aria-valuetext', option.show(state[option.key]))
      }
      write()
      controls.push({ option, write })
      input.addEventListener('input', () => {
        state = { ...state, [option.key]: valueAt(option, Number(input.value)) }
        value.textContent = option.show(state[option.key])
        input.setAttribute('aria-valuetext', option.show(state[option.key]))
        custom.selected = true
        apply()
      })
    }
    form.append(box)
  }
  if (toLink(state, begin)) custom.selected = true

  const button = (name: string, act: (b: HTMLButtonElement) => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = name
    b.addEventListener('click', () => act(b))
    buttons.append(b)
    return b
  }
  let bigWave = 0
  let sender: HTMLButtonElement | null = null
  if (scene.surface.send) {
    sender = button('Send a big wave', () => {
      // Gathers where the camera or boat will be, twice as high as an ordinary crest.
      const place = scene.ahead?.(12) ?? [view.eye[0] - Math.sin(yaw) * 30, view.eye[2] - Math.cos(yaw) * 30]
      bigWave = t + 12
      scene.surface.send!(place[0], place[1], bigWave, Math.max(1.5, scene.surface.waveHeight * 1.15))
    })
  }
  button('Copy link', (b) => {
    navigator.clipboard.writeText(location.href).then(
      () => (b.textContent = 'Copied'),
      () => (b.textContent = 'Copy it from the address bar'),
    )
    setTimeout(() => (b.textContent = 'Copy link'), 2000)
  })

  if (!scene.follow) addSlider({ label: 'Eye height', min: 1, max: 60, step: 1, value: eyeHeight, unit: 'm', change: (v) => (eyeHeight = v) })
  scene.sliders?.forEach(addSlider)
  scene.toggles?.forEach((t) => {
    const label = document.createElement('label')
    label.className = 'toggle'
    label.innerHTML = '<input type="checkbox"><span></span>'
    label.querySelector('span')!.textContent = t.label
    const input = label.querySelector('input')!
    input.checked = t.on
    input.addEventListener('change', () => t.change(input.checked))
    special.append(label)
  })
  const help = document.createElement('p')
  help.className = 'help'
  help.textContent = scene.help ?? 'Drag to look around.'
  buttons.after(help)
  form.addEventListener('submit', (event) => event.preventDefault())

  let finger: { id: number; x: number; y: number; moved: number } | null = null
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (finger?.id !== e.pointerId) return
    const scale = (2 * view.halfAngle) / canvas.clientHeight
    yaw += (e.clientX - finger.x) * scale
    pitch = Math.min(1.2, Math.max(-1.45, pitch + (e.clientY - finger.y) * scale))
    finger = { ...finger, x: e.clientX, y: e.clientY, moved: finger.moved + Math.abs(e.movementX) + Math.abs(e.movementY) }
  })
  canvas.addEventListener('pointerup', (e) => {
    if (finger && finger.moved < 8 && scene.tap) {
      // Where the tapped direction meets the average water level.
      const t = Math.tan(view.halfAngle)
      const px = ((e.clientX / canvas.clientWidth) * 2 - 1) * t * (view.width / view.height)
      const py = (1 - (e.clientY / canvas.clientHeight) * 2) * t
      const dy = py * Math.cos(pitch) + Math.sin(pitch)
      const dz = py * Math.sin(pitch) - Math.cos(pitch)
      if (dy < -0.01) {
        const d = view.eye[1] / -dy
        scene.tap(view.eye[0] + (px * Math.cos(yaw) + dz * Math.sin(yaw)) * d, view.eye[2] + (-px * Math.sin(yaw) + dz * Math.cos(yaw)) * d)
      }
    }
    finger = null
  })
  canvas.addEventListener('pointercancel', () => (finger = null))

  let zoom = 1
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    zoom = Math.min(8, Math.max(0.45, zoom * Math.exp(e.deltaY * 0.0012)))
  }, { passive: false })

  let ratio = Math.min(window.devicePixelRatio, phone ? 1.5 : 2)
  let view: View = lookFrom([0, 3, 0], 0, 0, 1, 1)
  let t = 20
  let previous = performance.now()
  let frames = 0
  let late = 0
  let slow = 0
  let since = previous
  let triangles = 0
  let smoothEye = 0
  let field: FoamField | null = null
  let roll: Roll | null = null
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  /** The way most breaking waves travel: with the wind, unless swell is much the stronger. */
  function heading(): [number, number] {
    const swell = state.swellHeight ** 2
    const cross = state.crossHeight ** 2
    const wind = 3 * Math.max(0.05, scene.surface.waveHeight ** 2 - swell - cross)
    const x = wind * Math.cos(state.windAngle) + swell * Math.cos(state.swellAngle) + cross * Math.cos(state.crossAngle)
    const z = wind * Math.sin(state.windAngle) + swell * Math.sin(state.swellAngle) + cross * Math.sin(state.crossAngle)
    const long = Math.hypot(x, z) || 1
    return [x / long, z / long]
  }

  /** Violent seas carry water metres sideways, so the mesh is centred on the water that is below the viewer now. */
  function middle(): [number, number] {
    const [x, , z] = view.eye
    const at = scene.surface.rest?.(x, z, t)
    if (!at) return [x, z]
    const far = Math.hypot(at[0] - x, at[1] - z)
    const share = Math.min(1, Math.max(0, (far - 0.5) / 1.5))
    return [x + (at[0] - x) * share, z + (at[1] - z) * share]
  }

  function render(dt: number, simulate = true, ready?: Patch | null) {
    const w = Math.round(canvas.clientWidth * ratio)
    const h = Math.round(canvas.clientHeight * ratio)
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    let patch: Patch | null = ready ?? null
    if (simulate) timer.measure('sea', () => scene.surface.step(t, dt))
    if (simulate && scene.simulate) timer.measure('extra', () => (patch = scene.simulate!(t, dt)))

    const focus = scene.follow?.(t, dt)
    if (focus) {
      const turned = yaw + focus.yaw
      const far = focus.distance * zoom
      const x = focus.at[0] + Math.sin(turned) * Math.cos(pitch) * far
      const z = focus.at[2] + Math.cos(turned) * Math.cos(pitch) * far
      // Never under water.
      const y = Math.max(focus.at[1] - Math.sin(pitch) * far, scene.surface.height(x, z, t) + 1.1)
      view = lookFrom([x, y, z], turned, pitch, w, h)
    } else {
      const level = scene.surface.height(stand[0], stand[1], t)
      smoothEye += (level - smoothEye) * Math.min(1, dt * 3)
      view = lookFrom([stand[0], Math.max(smoothEye, level - 0.5) + eyeHeight, stand[1]], yaw, pitch, w, h)
    }

    const look = { wind: state.wind, windAngle: state.windAngle, sharp: state.sharp, foam: state.foam, middle: middle() }
    field = null
    roll = null
    if (scene.surface.foams) {
      foam ??= createFoam(context!, foamDetail, 0.45)
      timer.measure('foam', () => (field = foam!.step(scene.surface, dt, [view.eye[0], view.eye[2]], {
        cover: foamCover(look), life: state.foamLife, sharp: state.sharp,
        // The top of the sea moves at about 3% of the wind.
        drift: [Math.cos(state.windAngle) * state.wind * 0.03, Math.sin(state.windAngle) * state.wind * 0.03],
      })))
      breakers ??= createBreakers(context!, foamDetail > 512 ? { cells: 512, drops: 224 } : { cells: 256, drops: 112 })
      timer.measure('breaking', () => (roll = breakers!.step(scene.surface, dt, [view.eye[0], view.eye[2]], {
        // About a seventh of whitecap cover is water breaking now; the rest is what it leaves behind.
        cover: foamCover(look) * 0.15,
        heading: heading(), wind: [Math.cos(state.windAngle) * state.wind, Math.sin(state.windAngle) * state.wind],
        gravity: state.gravity, sharp: state.sharp, curl: state.curl, spray: state.spray,
      })))
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    timer.measure('drawing', () => {
      scene.draw?.(view, t, dt)
      triangles = water.draw(scene.surface, view, look, patch, field, scene.boat?.pose, roll)
      water.drawSky(view)
      scene.after?.(view, t)
      if (roll) breakers!.draw(view)
    })
  }

  function report(fps: number) {
    const ms = timer.collect()
    const part = (name: string, label: string) => (ms.has(label) ? [`${name} ${ms.get(label)!.toFixed(2)} ms`] : [])
    rate.textContent = `${fps.toFixed(0)} frames a second`
    if (sender) sender.textContent = t < bigWave ? `Big wave in ${Math.ceil(bigWave - t)} s` : 'Send a big wave'
    reading.innerHTML = ''
    for (const line of [
      timer.available ? ['Graphics time:', part('sea', 'sea'), part('foam', 'foam'), part('breaking', 'breaking'), part('extra', 'extra'), part('drawing', 'drawing')].flat().join(' ') : 'This browser hides graphics timings.',
      `Waves ${scene.surface.waveHeight.toFixed(1)} m high, ${scene.surface.detail}, ${(scene.surface.memory / 1e6).toFixed(1)} MB`,
      ...(scene.notes?.() ?? []),
    ]) {
      const row = document.createElement('span')
      row.textContent = line
      reading.append(row)
    }
  }

  let lost = false
  /** Set by automated checks, which move time on themselves. */
  let held = false
  canvas.addEventListener('webglcontextlost', () => {
    lost = true
    stop('The graphics device stopped. Reload the page to start again.')
  })

  function frame(now: number) {
    if (lost || held) return
    requestAnimationFrame(frame)
    if (phone && now - previous < 1000 / 30 - 3) return
    const last = previous
    const dt = Math.min(0.1, (now - previous) / 1000)
    previous = now
    // Reduced motion: a slow sea rather than none, since the motion is what these pages show.
    const pace = dt * state.pace * (still ? 0.35 : 1)
    t += pace
    render(pace)
    frames++
    if (now - last > 1000 / (phone ? 27 : 50)) late++
    if (now - since > 1000) {
      report((frames * 1000) / (now - since))
      // Two slow seconds in a row: simplify the simulation first, then draw fewer pixels.
      slow = late > frames / 2 ? slow + 1 : 0
      if (slow >= 2) {
        slow = 0
        if (foam && foamDetail > 512) {
          foamDetail = 512
          foam.dispose()
          foam = null
          breakers?.dispose()
          breakers = null
        } else if (!scene.lighten?.() && ratio > 0.75) ratio = Math.max(0.75, ratio - 0.25)
      }
      frames = late = 0
      since = now
    }
  }
  requestAnimationFrame(frame)

  if (import.meta.env.DEV) {
    // For automated checks; not in the published site.
    Object.assign(window, {
      __sea: {
        scene, timer, context, foam: () => foam, breakers: () => breakers, stand, settings: () => state, now: () => t, view: () => view,
        set(s: Partial<Settings>) {
          state = { ...state, ...s }
          ;(scene.setState ?? ((x: SeaState) => scene.surface.setState(x)))({ ...state })
        }, triangles: () => triangles,
        /** Runs in steps the browser can breathe between, so the boat hears its own waves. */
        async run(from: number, to: number, each?: (t: number) => void, step = 1 / 30) {
          held = true
          for (t = from; t < to; t += step) {
            scene.surface.step(t, step)
            render(step, false, scene.simulate?.(t, step))
            each?.(t)
            await new Promise((done) => setTimeout(done))
          }
        },
        shot(at: number, height: number, direction: number, tilt: number, steps = 40, away = 1) {
          eyeHeight = height
          yaw = direction
          pitch = tilt
          zoom = away
          for (let i = steps; i >= 0; i--) {
            t = at - i / 30
            scene.surface.step(t, 1 / 30)
            if (i) scene.simulate?.(t, 1 / 30)
            if (i && i % 2 === 0) render(1 / 15, false)
          }
          smoothEye = scene.surface.height(stand[0], stand[1], at)
          render(0)
          return canvas.toDataURL('image/jpeg', 0.92)
        },
      },
    })
  }
}
