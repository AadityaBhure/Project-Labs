/* The boat at sea under real clouds, with the finishing stage around it. */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Light } from '../../../fluid-dynamics/sea/shared/light.ts'
import { phone } from '../../../fluid-dynamics/sea/shared/viewer.ts'
import type { Extra } from '../../../aboard/the-boat/shared/ship.ts'
import type { Looks } from '../../../aboard/walking-on-deck/shared/show.ts'
import type { Between } from '../../../sky/clouds/shared/clouds.ts'
import { createCloudySky } from '../../../sky/clouds/shared/clouds.ts'
import type { CloudSettings, Turning } from '../../../sky/clouds/shared/kinds.ts'
import { DETAILS, SKIES } from '../../../sky/clouds/shared/kinds.ts'
import type { Compare, Effect, Over } from './studio.ts'
import { createStudio, EFFECTS, undeveloped } from './studio.ts'
import { DANCING, SOFT_MIRROR } from './water-light.ts'

/** Pixels drawn along one of the page's, from full quality down to the least. */
const SHARES = [1, 0.8, 0.67, 0.5]
const COMPARES: [Compare, string][] = [['after', 'Finished'], ['half', 'Before, left, and finished'], ['before', 'Before']]

/** The boat has names of its own for some things that the clouds also name. */
const RENAMED: Record<string, string> = { uShade: 'uCloudShade', uEyes: 'uCloudEyes' }
function renamed(light: Light): Light {
  const names = Object.keys(RENAMED)
  return {
    glsl: light.glsl.replace(new RegExp(`\\b(${names.join('|')})\\b`, 'g'), (name) => RENAMED[name]),
    bind: (p) => light.bind({ ...p, at: (name) => p.at(RENAMED[name] ?? name) }),
  }
}

/** Weather, which brings its own clouds, moves them in every frame, and puts something in the air under them. */
export interface Under {
  clouds: CloudSettings
  turning: Turning
  between: Between
  step(clouds: ReturnType<typeof createCloudySky>, moment: Parameters<Looks['prepare']>[0]): void
}

export interface Finished extends Looks {
  extra: Extra
  /** Which share of the page's pixels are drawn, along one side. */
  readonly drawn: number
  /** Keeps the exposure as it is, from 0 to 1, for someone who watches a screen, and leaves so much of the glare. */
  steady(how: number, glow: number): void
  /** Draws something over the developed picture. */
  over(draw: Over): void
  /** How someone likes the picture, in shares of the usual. */
  taste(to: Partial<ReturnType<typeof createStudio>['taste']>): void
  /** Pixels drawn along one of the page's, and how fine clouds are, 0 to 3. Without one the page finds what the device can do. */
  quality(share?: number, level?: number): void
  /** How fine clouds are now, 0 to 3. */
  readonly level: number
  /** Contrast, colour, exposure and how much of each step. */
  grade(to: Partial<ReturnType<typeof createStudio>['look']>): void
}

/** `sky` is the one of `SKIES` to begin with. */
export function createLooks(context: Context, under?: Under, sky = 1): Finished {
  const { gl } = context
  let level = phone ? 0 : 1
  const clouds = createCloudySky(context, { clouds: under?.clouds ?? { ...SKIES[sky].clouds }, way: 'volumetric', detail: DETAILS[level], turning: under?.turning }, under?.between)
  const light = undeveloped(renamed(clouds.sky.light))
  const starlight = clouds.sky.starlight && undeveloped(renamed(clouds.sky.starlight))
  const on = Object.fromEntries(Object.keys(EFFECTS).map((k) => [k, true])) as Record<Effect, boolean>
  const studio = createStudio(context, light, on)
  let small = phone ? 2 : 0
  studio.share = SHARES[small]

  /** What the shaders of the boat and of the water around it are told. */
  const told = { t: 0, lift: 0 }
  const extra: Extra = {
    glsl: DANCING,
    mirrored: SOFT_MIRROR,
    bind(p: Program) {
      const side = studio.split
      gl.uniform4f(p.at('uDance'), told.t % 600, told.lift, on.dancing ? 1 : 0, side)
      gl.uniform1f(p.at('uSoft'), on.mirror ? side : 1e6)
    },
  }

  // The same sky, through a light that keeps everything.
  const whole = Object.create(clouds.sky, { light: { value: light }, starlight: { value: starlight } }) as typeof clouds.sky
  let compared: HTMLSelectElement | null = null
  let [struggled, easy] = [false, 0]
  let fixed: { share?: number; level?: number } = {}
  const share = () => (studio.share = fixed.share ?? SHARES[small])
  function compare(to: Compare) {
    studio.compare = to
    if (compared) compared.selectedIndex = COMPARES.findIndex(([c]) => c === to)
  }

  return {
    sky: whole,
    extra,
    get drawn() {
      return studio.share
    },
    get level() {
      return level
    },
    steady: (how, glow) => void Object.assign(studio, { steady: how, glow }),
    over: (draw) => (studio.over = draw),
    taste: (to) => void Object.assign(studio.taste, to),
    quality(wide, fine) {
      fixed = { share: wide, level: fine }
      share()
      if (fine !== undefined && fine !== level) clouds.redraw('volumetric', DETAILS[(level = fine)])
    },
    grade: (to) => void Object.assign(studio.look, to),
    open: (w, h) => studio.open(w, h),
    prepare(moment) {
      const { view, dt, t, state, ship, measure } = moment
      Object.assign(told, { t, lift: ship.pose.at[1] })
      if (under) return measure('clouds', () => under.step(clouds, moment))
      const pace = 8
      measure('clouds', () => clouds.step(dt, Math.max(dt, 1e-3), [Math.cos(state.windAngle) * pace, Math.sin(state.windAngle) * pace], view))
    },
    finish({ view, dt, ship }) {
      studio.finish(view, ship.hollow, dt)
    },
    controls({ choice, tick }) {
      if (!under) choice('Clouds', SKIES.map((s) => s.name), sky, (i) => {
        sky = i
        clouds.change({ ...SKIES[i].clouds }, true)
        studio.refresh()
      })
      compared = choice('Show', COMPARES.map(([, name]) => name), 0, (i) => compare(COMPARES[i][0]))
      for (const [effect, name] of Object.entries(EFFECTS) as [Effect, string][]) tick(name, on[effect], (to) => (on[effect] = to))
    },
    key(code) {
      if (code !== 'KeyV') return false
      const at = COMPARES.findIndex(([c]) => c === studio.compare)
      compare(COMPARES[(at + 1) % COMPARES.length][0])
      return true
    },
    keys: [['V', 'before, after, or both']],
    lighten() {
      struggled = true
      if (level > 0 && fixed.level === undefined) clouds.redraw('volumetric', DETAILS[--level])
      else if (small < SHARES.length - 1 && fixed.share === undefined) {
        small++
        share()
      } else return false
      return true
    },
    easy() {
      // Clouds in finer detail, where there is time for it.
      if (struggled || phone || level >= 2 || fixed.level !== undefined || ++easy < 4) return
      easy = 0
      clouds.redraw('volumetric', DETAILS[++level])
    },
    details: () => [`Drawn at ${studio.size.join(' x ')}, clouds in ${DETAILS[level].name.toLowerCase()} detail`],
    ...(import.meta.env.DEV ? { studio, clouds, set: (name: Effect, to: boolean) => (on[name] = to), compare, share: (to: number) => (studio.share = to) } : {}),
  }
}
