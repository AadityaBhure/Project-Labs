/* Draws the finished sea in one call: water, foam, breaking crests, spray and the sky behind them. */

import type { Boat } from './boat.ts'
import type { Roll } from './breakers.ts'
import { createBreakers } from './breakers.ts'
import type { FoamField } from './foam.ts'
import { createFoam } from './foam.ts'
import type { Context, createTimer } from './gl.ts'
import type { Settings } from './options.ts'
import type { Surface } from './surface.ts'
import type { Patch, View } from './water.ts'
import { createWater, foamCover } from './water.ts'

export interface Extras {
  /** Ripples around something moving. */
  patch?: Patch | null
  /** The boat, so the water can be lit around it. */
  boat?: Boat
  /** Solid things, drawn first. */
  before?(): void
  /** See-through things, drawn after the sky. */
  after?(): void
}

export function createWholeSea(context: Context, timer: ReturnType<typeof createTimer>, low: boolean) {
  const { gl } = context
  const water = createWater(context, low ? 'low' : 'high')
  let foam: ReturnType<typeof createFoam> | null = null
  let breakers: ReturnType<typeof createBreakers> | null = null
  let detail = low ? 512 : 1024

  /** The way most breaking waves travel: with the wind, unless swell is much the stronger. */
  function heading(surface: Surface, state: Settings): [number, number] {
    const swell = state.swellHeight ** 2
    const cross = state.crossHeight ** 2
    const wind = 3 * Math.max(0.05, surface.waveHeight ** 2 - swell - cross)
    const x = wind * Math.cos(state.windAngle) + swell * Math.cos(state.swellAngle) + cross * Math.cos(state.crossAngle)
    const z = wind * Math.sin(state.windAngle) + swell * Math.sin(state.swellAngle) + cross * Math.sin(state.crossAngle)
    const long = Math.hypot(x, z) || 1
    return [x / long, z / long]
  }

  /** Violent seas carry water metres sideways, so the mesh is centred on the water that is below the viewer now. */
  function middle(surface: Surface, view: View, t: number): [number, number] {
    const [x, , z] = view.eye
    const at = surface.rest?.(x, z, t)
    if (!at) return [x, z]
    const far = Math.hypot(at[0] - x, at[1] - z)
    const share = Math.min(1, Math.max(0, (far - 0.5) / 1.5))
    return [x + (at[0] - x) * share, z + (at[1] - z) * share]
  }

  const newFoam = () => createFoam(context, detail, 0.45)
  const newBreakers = () => createBreakers(context, detail > 512 ? { cells: 512, drops: 224 } : { cells: 256, drops: 112 })

  return {
    /** Starts everything this sea needs, ahead of the first picture. */
    prepare(surface: Surface) {
      water.prepare(surface)
      if (!surface.foams) return
      ;(foam ??= newFoam()).prepare(surface)
      ;(breakers ??= newBreakers()).prepare(surface)
    },
    get foam() {
      return foam
    },
    get breakers() {
      return breakers
    },
    /** Call when the sea changes. */
    unsettle() {
      foam?.unsettle()
      breakers?.unsettle()
    },
    /** Simpler foam and crests, and softer ripples far away; false if there is nothing left to simplify. */
    lighten(): boolean {
      if (!foam || detail <= 512) return false
      detail = 512
      foam.dispose()
      foam = null
      breakers?.dispose()
      breakers = null
      return true
    },
    /** Returns how many triangles the water took. */
    draw(surface: Surface, state: Settings, view: View, t: number, dt: number, { patch, boat, before, after }: Extras = {}): number {
      const look = { wind: state.wind, windAngle: state.windAngle, sharp: state.sharp, foam: state.foam, middle: middle(surface, view, t) }
      const blows: [number, number] = [Math.cos(state.windAngle) * state.wind, Math.sin(state.windAngle) * state.wind]
      const here: [number, number] = [view.eye[0], view.eye[2]]
      let field: FoamField | null = null
      let roll: Roll | null = null
      if (detail <= 512) surface.soften?.()
      if (surface.foams) {
        foam ??= newFoam()
        timer.measure('foam', () => (field = foam!.step(surface, dt, here, {
          cover: foamCover(look), life: state.foamLife, sharp: state.sharp,
          // The top of the sea moves at about 3% of the wind.
          drift: [blows[0] * 0.03, blows[1] * 0.03],
        })))
        breakers ??= newBreakers()
        timer.measure('breaking', () => (roll = breakers!.step(surface, dt, here, {
          // About a seventh of whitecap cover is water breaking now; the rest is what it leaves behind.
          cover: foamCover(look) * 0.15,
          heading: heading(surface, state), wind: blows, gravity: state.gravity, sharp: state.sharp, curl: state.curl, spray: state.spray,
        })))
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, context.frame ?? null)
      gl.viewport(0, 0, view.width, view.height)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      let triangles = 0
      timer.measure('drawing', () => {
        before?.()
        triangles = water.draw(surface, view, look, patch ?? null, field, boat?.pose, roll)
        water.drawSky(view)
        after?.()
        if (roll) breakers!.draw(view)
      })
      return triangles
    },
  }
}
