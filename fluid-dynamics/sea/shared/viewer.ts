/* The page around a test: canvas, camera, sliders and measurements. */

import type { Boat } from './boat.ts'
import type { Context } from './gl.ts'
import { createContext, createTimer } from './gl.ts'
import type { SeaState } from './spectrum.ts'
import { REFERENCE } from './spectrum.ts'
import type { Surface } from './surface.ts'
import type { Patch, View } from './water.ts'
import { createWater, lookFrom } from './water.ts'
import './viewer.css'

export interface Slider {
  label: string
  min: number
  max: number
  step: number
  value: number
  unit?: string
  change(value: number): void
}

export interface Scene {
  /** For automated checks only. */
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
  /** Wind over the water, if not the slider's. */
  wind?(): number
  /** Makes the simulation cheaper when the device cannot keep up; false once nothing is left to cut. */
  lighten?(): boolean
  /** Starting tilt of the camera. */
  tilt?: number
  /** What the camera circles, with its distance and the direction it faces at rest. */
  follow?(t: number, dt: number): { at: [number, number, number]; distance: number; yaw: number }
  tap?(x: number, z: number): void
  notes?(): string[]
  setState?(state: SeaState): void
}

export const phone = window.matchMedia('(pointer: coarse)').matches

export function show(title: string, build: (context: Context) => Scene): void {
  document.body.innerHTML = `
    <canvas aria-label="${title}: a moving sea. Drag to look around."></canvas>
    <nav><a href="/fluid-dynamics/sea/">Sea tests</a></nav>
    <details class="panel" ${phone ? '' : 'open'}><summary>${title}</summary><form></form><p class="reading" role="status"></p></details>`
  const canvas = document.querySelector('canvas')!
  const context = createContext(canvas)
  if (!context) {
    canvas.remove()
    document.querySelector('.panel')!.innerHTML = '<p>This test needs WebGL2 with floating-point textures, which this browser does not offer.</p>'
    return
  }
  const { gl } = context
  const form = document.querySelector('form')!
  const reading = document.querySelector('.reading')!
  const state = { ...REFERENCE }
  const scene = build(context)
  const water = createWater(context, phone ? 'low' : 'high')
  const timer = createTimer(gl)
  let sharp = 1
  let eyeHeight = 3
  let yaw = 0
  let pitch = scene.tilt ?? -0.06

  function addSlider(s: Slider) {
    const label = document.createElement('label')
    label.innerHTML = `<span></span><output></output><input type="range">`
    const [name, value, input] = [...label.children] as [HTMLElement, HTMLElement, HTMLInputElement]
    name.textContent = s.label
    const write = () => (value.textContent = `${input.value}${s.unit ? ` ${s.unit}` : ''}`)
    Object.assign(input, { min: String(s.min), max: String(s.max), step: String(s.step), value: String(s.value) })
    write()
    input.addEventListener('input', write)
    // Rebuilding the sea takes a moment, so wait until the slider is let go.
    input.addEventListener('change', () => s.change(Number(input.value)))
    form.append(label)
  }
  const restate = () => (scene.setState ?? ((s: SeaState) => scene.surface.setState(s)))({ ...state })
  addSlider({ label: 'Wind', min: 3, max: 20, step: 1, value: state.wind, unit: 'm/s', change: (v) => { state.wind = v; restate() } })
  addSlider({ label: 'Swell', min: 0, max: 6, step: 0.5, value: state.swellHeight, unit: 'm', change: (v) => { state.swellHeight = Math.max(0.001, v); restate() } })
  if (!scene.follow) addSlider({ label: 'Eye height', min: 1, max: 60, step: 1, value: eyeHeight, unit: 'm', change: (v) => (eyeHeight = v) })
  addSlider({ label: 'Crest sharpness', min: 0, max: 1.4, step: 0.1, value: 1, change: (v) => (sharp = v) })
  scene.sliders?.forEach(addSlider)
  scene.toggles?.forEach((t) => {
    const label = document.createElement('label')
    label.className = 'toggle'
    label.innerHTML = '<input type="checkbox"><span></span>'
    label.querySelector('span')!.textContent = t.label
    const input = label.querySelector('input')!
    input.checked = t.on
    input.addEventListener('change', () => t.change(input.checked))
    form.append(label)
  })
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
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  function render(dt: number) {
    const w = Math.round(canvas.clientWidth * ratio)
    const h = Math.round(canvas.clientHeight * ratio)
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    let patch: Patch | null = null
    timer.measure('sea', () => scene.surface.step(t, dt))
    if (scene.simulate) timer.measure('extra', () => (patch = scene.simulate!(t, dt)))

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
      const level = scene.surface.height(0, 0, t)
      smoothEye += (level - smoothEye) * Math.min(1, dt * 3)
      view = lookFrom([0, Math.max(smoothEye, level - 0.5) + eyeHeight, 0], yaw, pitch, w, h)
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    timer.measure('drawing', () => {
      scene.draw?.(view, t, dt)
      triangles = water.draw(scene.surface, view, scene.wind?.() ?? state.wind, sharp, patch)
      water.drawSky(view)
      scene.after?.(view, t)
    })
  }

  function report(fps: number) {
    const ms = timer.collect()
    const part = (name: string, label: string) => (ms.has(label) ? [`${name} ${ms.get(label)!.toFixed(2)} ms`] : [])
    reading.innerHTML = ''
    for (const line of [
      `${fps.toFixed(0)} frames a second`,
      timer.available ? ['Graphics time:', part('sea', 'sea'), part('extra', 'extra'), part('drawing', 'drawing')].flat().join(' ') : 'This browser hides graphics timings.',
      `Waves ${scene.surface.waveHeight.toFixed(1)} m high, ${scene.surface.detail}, ${(scene.surface.memory / 1e6).toFixed(1)} MB`,
      ...(scene.notes?.() ?? []),
    ]) {
      const row = document.createElement('span')
      row.textContent = line
      reading.append(row)
    }
  }

  let lost = false
  canvas.addEventListener('webglcontextlost', () => {
    lost = true
    reading.textContent = 'The graphics device stopped. Reload the page to start again.'
  })

  function frame(now: number) {
    if (lost) return
    requestAnimationFrame(frame)
    if (phone && now - previous < 1000 / 30 - 3) return
    const last = previous
    const dt = Math.min(0.1, (now - previous) / 1000)
    previous = now
    // Reduced motion: a slow sea rather than none, since the motion is what these pages show.
    const pace = still ? dt * 0.35 : dt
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
        if (!scene.lighten?.() && ratio > 0.75) ratio = Math.max(0.75, ratio - 0.25)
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
        scene, timer, context, triangles: () => triangles,
        shot(at: number, height: number, direction: number, tilt: number, steps = 40, away = 1) {
          eyeHeight = height
          yaw = direction
          pitch = tilt
          zoom = away
          for (let i = steps; i >= 0; i--) {
            t = at - i / 30
            scene.surface.step(t, 1 / 30)
            if (i) scene.simulate?.(t, 1 / 30)
          }
          smoothEye = scene.surface.height(0, 0, at)
          render(0)
          return canvas.toDataURL('image/jpeg', 0.92)
        },
      },
    })
  }
}
