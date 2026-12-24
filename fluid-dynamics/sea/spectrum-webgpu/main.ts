/* Test 3: is WebGPU worth it for the open sea? */

import { REFERENCE } from '../shared/spectrum.ts'
import { lookFrom } from '../shared/water.ts'
import { signs } from '../shared/tests.ts'
import '../shared/viewer.css'
import { createDrawing } from './draw.ts'
import { createGpuOcean } from './gpu-ocean.ts'

document.body.innerHTML = `
  <canvas aria-label="A moving sea drawn with WebGPU. Drag to look around."></canvas>
  ${signs('Spectral sea on WebGPU')}
  <details class="panel" open><summary>Controls</summary>
    <form><label><span>Wind</span><output>9 m/s</output><input type="range" min="3" max="20" value="9"></label></form>
    <p class="reading">Starting</p></details>`
const canvas = document.querySelector('canvas')!
const reading = document.querySelector('.reading')!

async function begin() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) {
    canvas.remove()
    document.querySelector('form')!.remove()
    reading.textContent = 'This browser does not offer WebGPU yet. The other sea tests work without it.'
    return
  }
  const timed = adapter.features.has('timestamp-query')
  const device = await adapter.requestDevice({ requiredFeatures: timed ? ['timestamp-query'] : [] })
  const state = { ...REFERENCE }
  const ocean = createGpuOcean(device, state, 256)
  const draw = createDrawing(device, canvas, ocean)
  let yaw = 0
  let pitch = -0.06
  let stopped = false
  void device.lost.then((info) => {
    stopped = true
    reading.textContent = `The graphics device stopped (${info.reason}). Reload the page to start again.`
  })

  const wind = document.querySelector('input')!
  wind.addEventListener('input', () => (document.querySelector('output')!.textContent = `${wind.value} m/s`))
  wind.addEventListener('change', () => ocean.setState({ ...state, wind: (state.wind = Number(wind.value)) }))
  canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId))
  canvas.addEventListener('pointermove', (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    yaw += e.movementX * 0.0015
    pitch = Math.min(1.2, Math.max(-1.45, pitch + e.movementY * 0.0015))
  })

  const queries = timed ? device.createQuerySet({ type: 'timestamp', count: 2 }) : null
  const resolved = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
  const readable = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
  let reads = false
  let ms = 0

  function render(t: number, dt: number, eye = 3) {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio))
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
    const encoder = device.createCommandEncoder()
    ocean.step(encoder, t, dt, queries ? { querySet: queries, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } : undefined)
    draw(encoder, lookFrom([0, eye, 0], yaw, pitch, width, height), state.wind)
    const read = queries !== null && !reads
    if (read) {
      encoder.resolveQuerySet(queries, 0, 2, resolved, 0)
      encoder.copyBufferToBuffer(resolved, 0, readable, 0, 16)
    }
    device.queue.submit([encoder.finish()])
    if (read) {
      reads = true
      void readable.mapAsync(GPUMapMode.READ).then(() => {
        const [a, b] = new BigUint64Array(readable.getMappedRange())
        const now = Number(b - a) / 1e6
        ms = ms ? ms * 0.9 + now * 0.1 : now
        readable.unmap()
        reads = false
      }, () => undefined)
    }
  }

  let t = 20
  let previous = performance.now()
  let since = previous
  let frames = 0
  const pace = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.35 : 1
  function frame(now: number) {
    if (stopped) return
    requestAnimationFrame(frame)
    const dt = Math.min(0.1, Math.max(0, now - previous) / 1000) * pace
    previous = now
    t += dt
    render(t, dt, 4)
    frames++
    if (now - since > 1000) {
      reading.textContent = `${((frames * 1000) / (now - since)).toFixed(0)} frames a second. ${timed ? `Graphics time for the sea: ${ms.toFixed(2)} ms. ` : ''}Waves ${ocean.height.toFixed(1)} m high, 256 x 256 x 4, ${(ocean.memory / 1e6).toFixed(1)} MB.`
      frames = 0
      since = now
    }
  }
  requestAnimationFrame(frame)
  if (import.meta.env.DEV) {
    Object.assign(window, { __gpu: { device, render, look: (y: number, p: number) => { yaw = y; pitch = p; stopped = true } } })
  }
}
void begin()
