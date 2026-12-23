import { createContext } from '../shared/gl.ts'
import type { Context } from '../shared/gl.ts'
import { createOcean } from '../shared/ocean.ts'
import { measuredSlope, REFERENCE } from '../shared/spectrum.ts'
import { createSummed } from '../shared/summed.ts'
import type { Surface } from '../shared/surface.ts'
import { createWake } from '../shared/wake.ts'
import { createWater, lookFrom } from '../shared/water.ts'
import { createGpuOcean } from '../spectrum-webgpu/gpu-ocean.ts'

const button = document.querySelector<HTMLButtonElement>('#start')!
const status = document.querySelector('#status')!
const table = document.querySelector('table')!
const rows = document.querySelector('tbody')!
const rest = () => new Promise((resolve) => setTimeout(resolve, 60))
const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]

interface Result {
  name: string
  simulate: number
  draw: number | null
  slope: number | null
  memory: number
}

function add(r: Result) {
  const row = rows.insertRow()
  const cells = [
    r.simulate < 0.005 ? 'none' : r.simulate.toFixed(2),
    r.draw?.toFixed(2) ?? '',
    r.slope === null ? '' : `${Math.round((100 * r.slope) / measuredSlope(REFERENCE.wind))}%`,
    r.memory < 1e5 ? 'none' : `${(r.memory / 1e6).toFixed(1)} MB`,
  ]
  row.innerHTML = '<th scope="row"></th>'
  row.cells[0].textContent = r.name
  for (const text of cells) row.insertCell().textContent = text
}

/** Runs work in batches, waiting for the graphics card after each; milliseconds for one run. */
function time({ gl }: Context, work: (i: number) => void): number {
  const pixel = new Uint8Array(4)
  const finish = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  }
  let batch = 4
  const run = () => {
    const start = performance.now()
    for (let i = 0; i < batch; i++) work(i)
    finish()
    return performance.now() - start
  }
  run()
  while (run() < 12 && batch < 256) batch *= 2
  return middle(Array.from({ length: 7 }, run)) / batch
}

async function run(): Promise<Result[]> {
  const results: Result[] = []
  const say = (r: Result) => {
    results.push(r)
    add(r)
  }
  const canvas = new OffscreenCanvas(1920, 1080) as unknown as HTMLCanvasElement
  const context = createContext(canvas)
  if (!context) throw new Error('This browser does not offer WebGL2 with floating-point textures.')
  const { gl } = context
  const water = createWater(context, 'high')
  const view = lookFrom([0, 4, 0], 0, -0.1, 1920, 1080)

  const seas: [string, () => Surface][] = [
    ...[16, 32, 64, 128].map((n): [string, () => Surface] => [`Summed waves, ${n}`, () => createSummed(context, REFERENCE, n)]),
    ['Spectral, 128 grid x 4', () => createOcean(context, REFERENCE, { resolution: 128 })],
    ['Spectral, 256 grid x 3', () => createOcean(context, REFERENCE, { resolution: 256, sizes: [1499, 211, 31] })],
    ['Spectral, 256 grid x 4', () => createOcean(context, REFERENCE, { resolution: 256 })],
    ['Spectral, 512 grid x 4', () => createOcean(context, REFERENCE, { resolution: 512 })],
  ]
  for (const [name, make] of seas) {
    status.textContent = `Timing ${name}`
    await rest()
    const sea = make()
    const simulate = time(context, (i) => sea.step(20 + i / 60, 1 / 60))
    const draw = time(context, () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, 1920, 1080)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      water.draw(sea, view, { wind: REFERENCE.wind, windAngle: REFERENCE.windAngle, sharp: 1, foam: 1 }, null)
      water.drawSky(view)
    })
    say({ name, simulate, draw, slope: sea.resolvedSlope, memory: sea.memory })
    sea.dispose()
  }
  const hull = { x: 0, z: 0, dx: 1, dz: 0, length: 7.5, beam: 2.6, speed: 5, slam: 0 }
  for (const [name, kind, N] of [['Wake, wave equation, 512 grid', 'simple', 512], ['Wake, true physics, 256 grid', 'real', 256], ['Wake, true physics, 512 grid', 'real', 512]] as const) {
    status.textContent = `Timing ${name}`
    await rest()
    const wake = createWake(context, kind, N, 128)
    say({ name, simulate: time(context, (i) => wake.step(1 / 60, hull, [i / 12, 0])), draw: null, slope: null, memory: wake.memory })
    wake.dispose()
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext()

  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (adapter) {
    const device = await adapter.requestDevice()
    for (const N of [256, 512]) {
      const name = `Spectral on WebGPU, ${N} grid x 4`
      status.textContent = `Timing ${name}`
      await rest()
      const sea = createGpuOcean(device, REFERENCE, N)
      const batch = async (count: number) => {
        const start = performance.now()
        for (let i = 0; i < count; i++) {
          const encoder = device.createCommandEncoder()
          sea.step(encoder, 20 + i / 60, 1 / 60)
          device.queue.submit([encoder.finish()])
        }
        await device.queue.onSubmittedWorkDone()
        return performance.now() - start
      }
      await batch(8)
      let count = 8
      while ((await batch(count)) < 12 && count < 256) count *= 2
      const times: number[] = []
      for (let i = 0; i < 7; i++) times.push((await batch(count)) / count)
      say({ name, simulate: middle(times), draw: null, slope: sea.slope, memory: sea.memory })
      sea.dispose()
    }
    device.destroy()
  } else say({ name: 'Spectral on WebGPU: not offered here', simulate: 0, draw: null, slope: null, memory: 0 })
  return results
}

button.addEventListener('click', async () => {
  button.disabled = true
  rows.replaceChildren()
  table.hidden = false
  try {
    const results = await run()
    status.textContent = 'Done.'
    if (import.meta.env.DEV) Object.assign(window, { __results: results })
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'The benchmark stopped.'
  }
  button.disabled = false
})
