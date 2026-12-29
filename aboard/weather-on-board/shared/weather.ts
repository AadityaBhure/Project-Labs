/* The weather of Sky, brought to the boat: clouds, rain, fog, wind, sea and lightning, and what rain does on board. */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Settings } from '../../../fluid-dynamics/sea/shared/options.ts'
import { DEFAULTS } from '../../../fluid-dynamics/sea/shared/options.ts'
import { phone } from '../../../fluid-dynamics/sea/shared/viewer.ts'
import { createChange } from '../../../sky/weather/shared/change.ts'
import { createDrops } from '../../../sky/weather/shared/drops.ts'
import { createLightning } from '../../../sky/weather/shared/lightning.ts'
import { createVeil } from '../../../sky/weather/shared/veil.ts'
import type { CloudSettings } from '../../../sky/clouds/shared/kinds.ts'
import type { Weather } from '../../../sky/weather/shared/weathers.ts'
import { NEXT, WEATHERS } from '../../../sky/weather/shared/weathers.ts'
import type { Finished } from '../../../visuals/light-and-lens/shared/looks.ts'
import { createLooks } from '../../../visuals/light-and-lens/shared/looks.ts'
import type { createDetailedShip, Extra } from '../../the-boat/shared/ship.ts'
import type { Looks } from '../../walking-on-deck/shared/show.ts'
import { createBirds } from './birds.ts'
import { createDrips } from './drips.ts'
import type { Gull } from './gulls.ts'
import { createGulls } from './gulls.ts'
import { createShipped } from './shipped.ts'
import { createSkies } from './skies.ts'
import { createThrown } from './thrown.ts'
import { createWet } from './wet.ts'

/** How long a change may take, in seconds. */
const LENGTHS: [number, string][] = [[20, '20 seconds'], [40, '40 seconds'], [90, 'a minute and a half'], [300, '5 minutes'], [900, '15 minutes']]
const named = (name: string) => WEATHERS.findIndex((w) => w.name.toLowerCase().replace(/ /g, '-') === name)
/** Swell from far away, which comes whatever the wind does here: its height in metres and seconds between waves. */
export type Swell = [number, number]
/** What someone set by hand, which stays whatever weather comes. What is left out comes with the weather. */
export interface Tuning {
  clouds: Partial<CloudSettings>
  air: Partial<Pick<Weather, 'rain' | 'showery' | 'sight' | 'fogTop' | 'wind' | 'swell' | 'period' | 'fetch' | 'strikes'>>
  /** What no weather changes here: where wind and waves go, a second swell, foam, depth and gravity. */
  sea: Partial<Settings>
  /** Spray that waves throw up along her side, compared with the usual. */
  spray: number
}
const UNTUNED: Tuning = { clouds: {}, air: {}, sea: {}, spray: 1 }
/** What the picture and the boat read from the sea in every frame. */
const EASED = ['align', 'windAngle', 'swellAngle', 'crossHeight', 'crossPeriod', 'crossAngle', 'depth', 'gravity', 'sharp', 'foam', 'foamLife', 'curl', 'spray'] as const
/** What may be set from outside; what is left out stays as it is. */
export interface Steering {
  /** Its place in `WEATHERS`. */
  weather?: number
  /** Whether it changes by itself. */
  alone?: boolean
  /** Null leaves it to the weather. */
  swell?: Swell | null
  tuning?: Tuning
}

/** `first` is the weather to begin with. A link may name another one, such as #fresh-breeze. */
export function createWeather(first = 'steady-rain') {
  const FIRST = named(location.hash.slice(1)) < 0 ? named(first) : named(location.hash.slice(1))
  const skies = createSkies()
  let wet: ReturnType<typeof createWet>
  let prepare = () => {}
  let sprays: ReturnType<typeof createThrown>
  let puddles: ReturnType<typeof createShipped>
  let name = WEATHERS[FIRST].name
  let steer: (to: Steering, seconds?: number) => void = () => undefined
  let tell = () => ({ weather: FIRST, alone: false, cover: 0, sight: 40, here: WEATHERS[FIRST], swell: [WEATHERS[FIRST].swell, WEATHERS[FIRST].period] as Swell })

  function looks(context: Context): Finished {
    const gentle = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let turnSea: (to: Settings, seconds: number) => void = () => undefined
    let far: Swell | null = null
    /** The swell as it is now, once someone has chosen another. */
    let rolls: Swell | null = null
    let tuned = UNTUNED
    let count = 0
    const swellOf = (w: Weather): Swell => [tuned.air.swell ?? far?.[0] ?? w.swell, tuned.air.period ?? far?.[1] ?? w.period]
    const seaOf = (w: Weather): Settings => {
      const [swellHeight, swellPeriod] = swellOf(w)
      return { ...DEFAULTS, wind: w.wind, fetch: w.fetch, swellHeight, swellPeriod, ...tuned.sea }
    }
    /** A weather with what was set by hand. Each has a name of its own, or a change between two would count as turning back. */
    function fit(w: Weather): Weather {
      if (!Object.keys(tuned.clouds).length && !Object.keys(tuned.air).length && !count) return w
      return { ...w, ...tuned.air, clouds: { ...w.clouds, ...tuned.clouds }, name: `${w.name} ${++count}` }
    }
    const change = createChange('everywhere', WEATHERS[FIRST], { sea: (to, seconds) => turnSea(seaOf(to), seconds) })
    const veil = createVeil(context)
    const lightning = createLightning(context, gentle, (strike) => skies.struck(strike))
    const shipped = createShipped()
    const thrown = createThrown(context, phone ? 1200 : 4000, shipped)
    ;[sprays, puddles] = [thrown, shipped]
    wet = createWet(context, shipped)
    const drops = createDrops(context, phone ? 5000 : 18_000, wet.shelter)
    const drips = createDrips(context)
    const birds = createBirds(context)
    const gulls = createGulls()
    skies.landed = gulls.fish
    prepare = () => [birds, drops, drips, lightning, thrown].forEach((it) => it.prepare())
    let chosen = FIRST
    let length = 1
    let alone = false
    /** Seconds until the weather changes by itself. */
    let rest = 0
    let here = change.here()
    let blows: [number, number] = [0, 0]
    let felt: [number, number] = [0, 0]
    let pose: Parameters<typeof drips.draw>[1] | null = null
    let strong = 0
    let lamps = 0
    /** Seconds in which rain means that it rained before the visitor came. */
    let early = 3
    let refresh = () => {}

    /** Where a gull is from the boat, in her own directions. */
    function seen({ at }: Gull): [number, number, number] {
      if (!pose) return [0, 10, 40]
      const [x, y, z] = at.map((v, i) => v - pose!.at[i])
      return [0, 3, 6].map((i) => pose!.turn[i] * x + pose!.turn[i + 1] * y + pose!.turn[i + 2] * z) as [number, number, number]
    }
    function begin(i: number, seconds = LENGTHS[length][0]) {
      chosen = i
      name = WEATHERS[i].name
      change.start(fit(WEATHERS[i]), seconds)
      rest = 20 + 0.6 * LENGTHS[length][0]
      refresh()
    }
    tell = () => ({ weather: chosen, alone, cover: here.clouds.cover, sight: here.sight, here, swell: rolls ?? swellOf(here) })
    steer = (to, seconds) => {
      if (to.alone !== undefined) alone = to.alone
      let [shape, sea] = [false, false]
      if (to.tuning) {
        const own = ({ clouds, air }: Tuning) => JSON.stringify([clouds, air])
        shape = own(to.tuning) !== own(tuned)
        sea = JSON.stringify(to.tuning.sea) !== JSON.stringify(tuned.sea)
        tuned = to.tuning
        thrown.much = tuned.spray
      }
      if (to.swell !== undefined && String(to.swell) !== String(far)) {
        rolls ??= [here.swell, here.period]
        far = to.swell
        sea = true
      }
      // If the weather changes as well, that turns the sea.
      if (to.weather !== undefined && to.weather !== chosen) begin(to.weather, seconds)
      else if (shape) change.start(fit(WEATHERS[chosen]), change.done >= 1 ? 3 : 9)
      else if (sea) turnSea(seaOf(change.aim), to.tuning ? 4 : 12)
      refresh()
    }

    const base = createLooks(context, {
      clouds: WEATHERS[FIRST].clouds,
      turning: change.turning(),
      between: veil.between,
      step(clouds, { view, dt, state, ship, body, afloat, things, sun, water, turnSea: turn }) {
        turnSea = turn
        if (alone && change.done >= 1 && (rest -= dt) <= 0) {
          const ways = NEXT[chosen]
          begin(ways[Math.floor(Math.random() * ways.length)])
        }
        blows = [Math.cos(state.windAngle) * here.wind, Math.sin(state.windAngle) * here.wind]
        change.step(dt, blows)
        here = change.here()
        Object.assign(state, { wind: here.wind, swellHeight: here.swell, swellPeriod: here.period, fetch: here.fetch })
        if (rolls) {
          const goal = swellOf(here)
          rolls = rolls.map((v, i) => v + Math.sign(goal[i] - v) * Math.min(Math.abs(goal[i] - v), 0.4 * dt)) as Swell
          Object.assign(state, { swellHeight: rolls[0], swellPeriod: rolls[1] })
        }
        const soon = 1 - Math.exp(-dt / 0.8)
        for (const key of EASED) {
          const off = (tuned.sea[key] ?? DEFAULTS[key]) - state[key]
          // Directions turn the shorter way round.
          if (off) state[key] += key.endsWith('Angle') ? Math.atan2(Math.sin(off), Math.cos(off)) * soon : off * soon
        }
        veil.set({ from: change.from, to: change.to, wind: blows })
        const flash = lightning.step(dt, Math.max(change.from.strikes, change.done >= 1 ? 0 : change.to.strikes), (x, z) => {
          const at = change.at(x, z)
          // No lightning before the clouds for it are there.
          return at.clouds.tall > 3 ? at.strikes : 0
        }, here.clouds.base)
        strong = flash.strong
        veil.light(flash)
        clouds.turnTo(change.turning(), here.clouds)
        // Wind up there is stronger than at the sea.
        clouds.step(dt, dt, [blows[0] * 1.3, blows[1] * 1.3], view)

        const rain = veil.now.rain
        if (early > 0) {
          early -= dt
          if (rain > 0.05) wet.settle(rain)
        }
        pose = ship.pose
        const m = pose.turn
        const [x, z] = [blows[0] - body.vx, blows[1] - body.vz]
        felt = [m[0] * x + m[2] * z, m[6] * x + m[8] * z]
        gulls.step({ x: body.x, z: body.z, vx: body.vx, vz: body.vz, heading: body.heading, wind: blows, sun, rain, water }, dt)
        // Without sound nobody listens to them either.
        for (const gull of gulls.cries.splice(0)) skies.calls.push(() => seen(gull))
        skies.calls.splice(2)
        thrown.step(dt, afloat, pose)
        shipped.step(dt, [m[1], m[4], m[7]], 0.0035 + 0.0006 * Math.hypot(...blows))
        wet.step(dt, { rain, wind: blows }, [body.vx, body.vz], things.wiper)
        lamps = ship.lamps[1] * ship.lamps[3]
        const { deck, glass, sea } = thrown.beats
        // Without sound nobody empties the list.
        skies.slaps.push(...thrown.slaps.splice(0))
        skies.slaps.splice(4)
        skies.tell({ rain, running: wet.running, wind: Math.hypot(...felt), deck, glass, sea })
      },
    })

    if (import.meta.env.DEV) {
      Object.assign(window, {
        __weather: {
          change, veil, lightning, gulls, wet, skies, blows: () => blows, shipped, thrown,
          set(i: number) {
            chosen = i
            early = 3
            change.start(WEATHERS[i], 0.001)
          },
          settle: (mm: number) => wet.settle(mm),
          turn: (i: number, seconds: number) => change.start(WEATHERS[i], seconds),
        },
      })
    }

    const own: Partial<Looks> & { extra: Extra } = {
      extra: { ...base.extra, wet: { glsl: wet.glsl, bind: wet.bind } },
      sea: seaOf(WEATHERS[FIRST]),
      draw(view, t, dt) {
        birds.draw(view, gulls.birds)
        lightning.draw(view, strong)
        drops.draw(view, t, dt, veil.now.rain, blows)
        if (!pose) return
        drips.draw(view, pose, t, wet.running, felt)
        thrown.draw(view, pose, lamps)
      },
      controls(tools) {
        const kinds = tools.choice('Weather', WEATHERS.map((w) => w.name), chosen, (i) => begin(i))
        const about = Object.assign(document.createElement('p'), { className: 'help' })
        kinds.parentElement!.after(about)
        refresh = () => {
          kinds.selectedIndex = chosen
          about.textContent = WEATHERS[chosen].about
          changes.selectedIndex = alone ? 1 : 0
        }
        const changes = tools.choice('Changes', ['When I choose', 'By itself'], 0, (i) => {
          alone = i === 1
          rest = 3
        })
        refresh()
        tools.choice('A change takes', LENGTHS.map(([, name]) => name), length, (i) => (length = i))
        base.controls(tools)
      },
      details: () => [...base.details(), `Rain ${veil.now.rain.toFixed(1)} mm an hour, wind ${here.wind.toFixed(0)} m/s, deck ${Math.round(wet.soaked * 100)}% wet, ${Math.round(shipped.sum.water * 1000)} litres of sea on it`],
    }
    // The finish reads its own values, so what it offers stays as it is and the weather lies over it.
    return Object.create(base, Object.getOwnPropertyDescriptors(own)) as Finished
  }

  return {
    looks,
    skies,
    /** What it is, or is becoming. */
    get name() { return name },
    /** Another weather or swell, in so many seconds. */
    set: (to: Steering, seconds?: number) => steer(to, seconds),
    /** What is chosen, how much of the sky is covered, and how far one sees, in km. */
    get now() { return tell() },
    /** Something falls into the sea, at a place in the world. */
    splash: (...what: Parameters<typeof sprays.burst>) => sprays.burst(...what),
    /** Someone wet drips on the deck: so many litres. */
    drips: (x: number, z: number, litres: number) => puddles.add(x, z, litres / 1000, 0, 0.22),
    /** Tells the rain what it falls on. */
    shelter(ship: ReturnType<typeof createDetailedShip>) {
      wet.ship = ship
      // Or the page would stand still at the first drop and the first flash.
      prepare()
    },
  }
}
