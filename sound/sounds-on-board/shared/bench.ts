/* The page around the two tests on a workbench: a drawing, the controls at the right, and one way out for the sound. */

import '../../../fluid-dynamics/sea/shared/viewer.css'
import { signs } from '../../../fluid-dynamics/sea/shared/tests.ts'
import { echo } from './rooms.ts'
import { PATH, TESTS } from './tests.ts'

export const INK = '#eef3f2'
export const LINE = '#7f979c'
export const DYE = '#f08cac'

/** The room for a drawing between the signs and the controls, in pixels. */
export interface Room {
  left: number
  top: number
  width: number
  height: number
}
export interface Out {
  context: AudioContext
  /** Straight to the ears. */
  dry: GainNode
  /** Into a cabin that echoes. */
  room: GainNode
  /** Everything together, to look at. */
  seen: AnalyserNode
}

/** `stays`: goes on sounding while another tab is in front. */
export function bench(name: string, about: string, draw: (pen: CanvasRenderingContext2D, room: Room, dt: number) => void, { stays = false } = {}) {
  document.body.innerHTML = `
    <canvas aria-label="${about}"></canvas>
    ${signs(name, TESTS, PATH)}
    <details class="panel" open><summary>Controls</summary><form></form></details>`
  const canvas = document.querySelector('canvas')!
  canvas.style.cursor = 'default'
  const pen = canvas.getContext('2d')!
  const [header, panel, form] = [document.querySelector('header')!, document.querySelector('.panel')!, document.querySelector('form')!]
  form.addEventListener('submit', (e) => e.preventDefault())
  if (window.innerWidth < 700) panel.removeAttribute('open')

  let out: Out | null = null
  let muted = false
  try {
    muted = localStorage.getItem('sound') === 'off'
  } catch {
    // Storage is blocked: sound starts on.
  }
  /** Browsers allow sound only after a press, so this is called from one. */
  function sound(): Out {
    if (out) {
      void out.context.resume()
      return out
    }
    const context = new AudioContext({ latencyHint: 'interactive' })
    const [dry, room, all, seen, squash, walls] = [context.createGain(), context.createGain(), context.createGain(), context.createAnalyser(), context.createDynamicsCompressor(), context.createConvolver()]
    for (const [p, v] of [[squash.threshold, -12], [squash.knee, 8], [squash.ratio, 6], [squash.attack, 0.004], [squash.release, 0.18]] as const) p.value = v
    const sides = echo(context.sampleRate, 'house')
    const buffer = context.createBuffer(2, sides[0].length, context.sampleRate)
    sides.forEach((side, i) => buffer.copyToChannel(side as Float32Array<ArrayBuffer>, i))
    walls.normalize = false
    walls.buffer = buffer
    seen.fftSize = 8192
    seen.smoothingTimeConstant = 0
    seen.minDecibels = -100
    seen.maxDecibels = -25
    all.gain.value = muted ? 0 : 1
    dry.connect(seen)
    room.connect(walls).connect(seen)
    seen.connect(all).connect(squash).connect(context.destination)
    out = { context, dry, room, seen }
    mute = (to) => all.gain.setTargetAtTime(to ? 0 : 1, context.currentTime, 0.03)
    return out
  }
  let mute: (to: boolean) => void = () => undefined
  if (!stays) document.addEventListener('visibilitychange', () => void (document.hidden ? out?.context.suspend() : out?.context.resume()))

  const buttons = document.createElement('div')
  buttons.className = 'buttons'
  buttons.style.marginBottom = '0.7rem'
  form.append(buttons)
  function button(label: string, act: () => void) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.addEventListener('click', act)
    buttons.append(b)
    return b
  }
  function choice(label: string, names: string[], act: (index: number) => void) {
    const box = document.createElement('label')
    box.innerHTML = '<span></span><select></select>'
    box.firstElementChild!.textContent = label
    const select = box.querySelector('select')!
    for (const n of names) select.add(new Option(n))
    select.addEventListener('change', () => act(select.selectedIndex))
    form.append(box)
    return select
  }
  function slider(label: string, [min, max, step, at]: [number, number, number, number], say: (v: number) => string, act: (v: number) => void) {
    const box = document.createElement('label')
    box.innerHTML = '<span></span><output></output><input type="range">'
    box.firstElementChild!.textContent = label
    const [shown, input] = [box.querySelector('output')!, box.querySelector('input')!]
    Object.assign(input, { min: `${min}`, max: `${max}`, step: `${step}`, value: `${at}` })
    const put = () => {
      shown.textContent = say(+input.value)
      act(+input.value)
    }
    input.addEventListener('input', put)
    form.append(box)
    put()
    return input
  }
  function tick(label: string, on: boolean, act: (on: boolean) => void) {
    const box = document.createElement('label')
    box.className = 'toggle'
    box.innerHTML = '<input type="checkbox"><span></span>'
    box.lastElementChild!.textContent = label
    const input = box.querySelector('input')!
    input.checked = on
    input.addEventListener('change', () => act(input.checked))
    form.append(box)
    return input
  }
  function help(text: string) {
    const p = document.createElement('p')
    p.className = 'help'
    p.textContent = text
    form.append(p)
  }
  function speaker() {
    const b = button(muted ? 'Sound on' : 'Mute', () => {
      muted = !muted
      b.textContent = muted ? 'Sound on' : 'Mute'
      mute(muted)
      try {
        localStorage.setItem('sound', muted ? 'off' : 'on')
      } catch {
        // Storage is blocked: the choice lasts until the page closes.
      }
    })
  }

  let last = performance.now()
  function frame(now: number) {
    requestAnimationFrame(frame)
    const ratio = Math.min(2, window.devicePixelRatio)
    const [w, h] = [canvas.clientWidth, canvas.clientHeight]
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
    }
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen.clearRect(0, 0, w, h)
    pen.lineCap = pen.lineJoin = 'round'
    const [a, b] = [header.getBoundingClientRect(), panel.getBoundingClientRect()]
    const wide = b.left - a.right > 420
    const room = wide ? { left: a.right + 32, top: 32, width: b.left - a.right - 64, height: h - 64 } : { left: 20, top: a.bottom + 20, width: w - 40, height: h - a.bottom - 100 }
    if (room.width > 60 && room.height > 60) draw(pen, room, Math.min(0.05, (now - last) / 1000))
    last = now
  }
  requestAnimationFrame(frame)
  return { button, choice, slider, tick, help, speaker, sound, get out() {
    return out
  }, get muted() {
    return muted
  } }
}

/** Replaces the controls with the reason that nothing is heard. */
export function stop(reason: string) {
  const note = document.createElement('p')
  note.className = 'panel'
  note.setAttribute('role', 'alert')
  note.textContent = reason
  document.querySelector('.panel')!.replaceWith(note)
}

/** Pitches from left to right, evenly by octave. */
export const LOWEST = 30
export const HIGHEST = 12000
export const across = (pitch: number) => Math.log(pitch / LOWEST) / Math.log(HIGHEST / LOWEST)

/** What was heard in the last seconds: time to the right, pitch upwards, brighter where it is louder. */
export function createTrace() {
  const [wide, high] = [600, 160]
  const picture = document.createElement('canvas')
  Object.assign(picture, { width: wide, height: high })
  const pen = picture.getContext('2d', { willReadFrequently: false })!
  const strip = pen.createImageData(2, high)
  let bins: Uint8Array<ArrayBuffer> | null = null
  let due = 0
  return {
    listen({ seen, context }: Out, dt: number) {
      if ((due += dt) < 1 / 62) return
      due = 0
      bins ??= new Uint8Array(seen.frequencyBinCount)
      seen.getByteFrequencyData(bins)
      const each = context.sampleRate / seen.fftSize
      for (let y = 0; y < high; y++) {
        const pitch = (k: number) => LOWEST * (HIGHEST / LOWEST) ** (1 - k / high)
        const [from, to] = [Math.floor(pitch(y + 1) / each), Math.ceil(pitch(y) / each)]
        let most = 0
        for (let b = from; b <= to; b++) most = Math.max(most, bins[b])
        const v = (most / 255) ** 1.6
        for (const x of [0, 1]) strip.data.set([240 - 60 * (1 - v), 140 + 100 * v ** 2, 172 + 60 * v ** 2, 255 * Math.min(1, v * 1.25)], (y * 2 + x) * 4)
      }
      pen.globalCompositeOperation = 'copy'
      pen.drawImage(picture, -2, 0)
      pen.globalCompositeOperation = 'source-over'
      pen.putImageData(strip, wide - 2, 0)
    },
    draw(on: CanvasRenderingContext2D, { left, top, width, height }: Room) {
      on.strokeStyle = LINE
      on.fillStyle = '#c3d0d2'
      on.lineWidth = 1
      on.font = '14px "Archivo Variable", system-ui, sans-serif'
      on.textBaseline = 'bottom'
      on.textAlign = 'left'
      for (const [f, label] of [[50, '50 Hz'], [200, '200 Hz'], [1000, '1,000 Hz'], [5000, '5,000 Hz']] as const) {
        const y = top + height * (1 - across(f))
        on.globalAlpha = 0.35
        on.beginPath()
        on.moveTo(left, y)
        on.lineTo(left + width, y)
        on.stroke()
        on.globalAlpha = 1
        on.fillText(label, left, y - 2)
      }
      on.drawImage(picture, left + 64, top, width - 64, height)
    },
  }
}
