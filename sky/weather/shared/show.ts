/* The page around a weather test: the day and night page with clouds, and everything that changes with the weather. */

import type { Settings } from '../../../fluid-dynamics/sea/shared/options.ts'
import { DEFAULTS } from '../../../fluid-dynamics/sea/shared/options.ts'
import { phone } from '../../../fluid-dynamics/sea/shared/viewer.ts'
import { createCloudySky } from '../../clouds/shared/clouds.ts'
import type { Way } from '../../clouds/shared/kinds.ts'
import { DETAILS } from '../../clouds/shared/kinds.ts'
import type { Extension, Tools } from '../../day-and-night/shared/viewer.ts'
import { show as showSky } from '../../day-and-night/shared/viewer.ts'
import type { Kind } from './change.ts'
import { createChange } from './change.ts'
import { createDrops } from './drops.ts'
import { createLightning } from './lightning.ts'
import { PATH, TESTS } from './tests.ts'
import { createVeil } from './veil.ts'
import type { Weather } from './weathers.ts'
import { between, CLEAR, NEXT, WEATHERS } from './weathers.ts'

/** How long a change may take, in seconds. */
const LENGTHS: [number, string][] = [[20, '20 seconds'], [40, '40 seconds'], [90, 'a minute and a half'], [300, '5 minutes'], [900, '15 minutes'], [2700, '45 minutes']]
const seaOf = (w: Weather): Settings => ({ ...DEFAULTS, wind: w.wind, fetch: w.fetch, swellHeight: w.swell, swellPeriod: w.period })
const distance = (km: number) => (km >= CLEAR ? 'clear' : km >= 10 ? `${Math.round(km)} km` : km >= 1 ? `${km.toFixed(1)} km` : `${Math.round(km * 100) * 10} m`)
/** Names and limits for rain as weather services use them. */
const rainName = (mm: number) => (mm < 0.05 ? 'none' : mm < 2.5 ? 'light' : mm < 7.6 ? 'moderate' : 'heavy')
const BEAUFORT: [number, string][] = [[0.5, 'calm'], [1.6, 'light air'], [3.4, 'light breeze'], [5.5, 'gentle breeze'], [8, 'moderate breeze'], [10.8, 'fresh breeze'], [13.9, 'strong breeze'], [17.2, 'near gale'], [20.8, 'gale'], [24.5, 'strong gale'], [99, 'storm']]
const windName = (v: number) => BEAUFORT.find(([most]) => v < most)![1]
/** Sight goes by ratios, from 50 metres to clear. */
const SIGHTS = Math.log(CLEAR / 0.05)

export function show(title: string, kind: Kind): void {
  showSky(title, (context) => {
    const link = new URLSearchParams(location.hash.slice(1))
    const number = (name: string, most: number, otherwise: number) => {
      const text = link.get(name)
      const n = text === null || text === '' ? NaN : Number(text)
      return Number.isFinite(n) ? Math.min(most, Math.max(0, n)) : otherwise
    }
    const gentle = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let chosen = Math.round(number('weather', WEATHERS.length, 1))
    let first = WEATHERS[chosen] ?? WEATHERS[1]
    if (chosen === WEATHERS.length) {
      const usual = WEATHERS[Math.round(number('like', WEATHERS.length - 1, 1))]
      first = {
        ...usual, name: 'Your own',
        rain: number('rain', 60, usual.rain), sight: Math.max(0.05, number('sight', CLEAR, usual.sight)), wind: number('wind', 28, usual.wind), strikes: number('strikes', 30, usual.strikes),
        clouds: { ...usual.clouds, cover: number('cover', 1, usual.clouds.cover) },
      }
    }
    /** The ready-made weather that your own began as. */
    let like = chosen < WEATHERS.length ? chosen : Math.round(number('like', WEATHERS.length - 1, 1))
    let length = Math.round(number('takes', LENGTHS.length - 1, kind === 'fronts' ? 2 : 1))
    let alone = link.get('alone') === '1'
    /** Seconds until the weather changes by itself. */
    let rest = 12
    let way: Way = link.get('way') === 'flat' ? 'flat' : 'volumetric'
    /** 0 leaves it to the page. */
    let wish = Math.round(number('detail', DETAILS.length, 0))
    let level = wish ? wish - 1 : phone ? 0 : 1
    let easy = 0
    let struggled = false
    let tools: Tools | null = null
    let refresh: () => void = () => undefined

    const change = createChange(kind, first, { sea: (to, seconds) => tools?.turnSea(seaOf(to), seconds) })
    /** What changes by hand are heading for. */
    let aim: Weather | null = null
    let settle = 0
    let here = first
    let blows: [number, number] = [0, 0]
    let strong = 0

    const veil = createVeil(context)
    const lightning = createLightning(context, gentle)
    const drops = [createDrops(context, phone ? 5000 : 9000), createDrops(context, phone ? 5000 : 18_000)]
    const made = createCloudySky(context, { clouds: first.clouds, way, detail: DETAILS[level], turning: change.turning() }, veil.between)

    function begin(i: number) {
      chosen = like = i
      aim = null
      change.start(WEATHERS[i], LENGTHS[length][0])
      rest = 10 + 0.4 * LENGTHS[length][0]
    }

    const extension: Extension = {
      controls(given) {
        tools = given
        const { choice, slider, fold } = given
        const kinds = choice('Weather', [...WEATHERS.map((w) => w.name), 'Your own'], (i) => {
          if (WEATHERS[i]) begin(i)
          write()
        })
        kinds.options[WEATHERS.length].hidden = true
        const about = document.createElement('p')
        about.className = 'help'
        kinds.parentElement!.after(about)
        const changes = choice('Changes', ['When I choose', 'By itself'], (i) => {
          alone = i === 1
          rest = 3
        })
        const writeLength = slider('A change takes', LENGTHS.length - 1, 1, (v) => (length = v), () => LENGTHS[length][1])
        const writers: (() => void)[] = []
        const setting = (label: string, most: number, step: number, get: (w: Weather) => number, set: (w: Weather, v: number) => Weather, text: (w: Weather) => string) => {
          const put = slider(label, most, step, (v) => {
            chosen = WEATHERS.length
            aim = { ...set(aim ?? change.aim, v), name: 'Your own', about: 'Your own weather.' }
            settle = 0.5
            write()
          }, () => text(aim ?? change.aim))
          writers.push(() => put(get(aim ?? change.aim)))
        }
        fold('Make your own', false, () => {
          setting('Rain', 50, 0.5, (w) => w.rain, (w, rain) => ({ ...w, rain }), (w) => (w.rain < 0.05 ? 'none' : `${rainName(w.rain)}, ${w.rain.toFixed(w.rain < 10 ? 1 : 0)} mm an hour`))
          setting('Fog', 20, 0.25, (w) => 20 * (1 - Math.log(w.sight / 0.05) / SIGHTS), (w, v) => ({ ...w, sight: v < 0.2 ? CLEAR : 0.05 * Math.exp((1 - v / 20) * SIGHTS) }), (w) => (w.sight >= CLEAR ? 'none' : `see ${distance(w.sight)}`))
          setting('Wind', 28, 0.5, (w) => w.wind, (w, wind) => ({ ...w, wind: Math.max(0.5, wind) }), (w) => `${w.wind.toFixed(0)} m/s, ${windName(w.wind)}`)
          setting('Low cloud', 1, 0.01, (w) => w.clouds.cover, (w, cover) => ({ ...w, clouds: { ...w.clouds, cover } }), (w) => (w.clouds.cover < 0.01 ? 'none' : `${Math.round(w.clouds.cover * 100)}%`))
          setting('Lightning', 30, 1, (w) => w.strikes, (w, strikes) => ({ ...w, strikes }), (w) => (w.strikes < 0.5 ? 'none' : `${w.strikes.toFixed(0)} a minute`))
        })
        let ways: HTMLSelectElement | null = null
        let details: HTMLSelectElement | null = null
        fold('How clouds are drawn', false, () => {
          ways = choice('Drawn as', ['Flat', 'Volumetric'], (i) => {
            way = i ? 'volumetric' : 'flat'
            made.redraw(way, DETAILS[level])
          })
          details = choice('Detail', ['Automatic', ...DETAILS.map((d) => d.name)], (i) => {
            wish = i
            level = i ? i - 1 : phone ? 0 : 1
            easy = 0
            struggled = false
            made.redraw(way, DETAILS[level])
          })
        })
        function write() {
          kinds.selectedIndex = chosen
          about.textContent = change.aim.about && !aim ? change.aim.about : 'Your own weather.'
          changes.selectedIndex = alone ? 1 : 0
          writeLength(length)
          ways!.selectedIndex = way === 'flat' ? 0 : 1
          details!.selectedIndex = wish
          for (const w of writers) w()
        }
        refresh = write
        write()
        given.turnSea(seaOf(first), 0.1)
      },
      faces: [{ name: 'Look upwind', towards: () => [-blows[0] / (Math.hypot(...blows) || 1), 0.2, -blows[1] / (Math.hypot(...blows) || 1)] }],
      frame(moved, dt, state, view) {
        if (aim) {
          // What is changed by hand eases in; the sea follows once the hand rests.
          const next = between(change.aim, aim, 1 - Math.exp(-dt / 0.8))
          settle -= dt
          if (settle > -4) change.adjust(next)
          else {
            change.adjust(aim)
            aim = null
          }
          if (settle < 0 && settle + dt >= 0 && aim) tools?.turnSea(seaOf(aim), 4)
        }
        if (alone && change.done >= 1 && !aim && (rest -= dt) <= 0) {
          const ways = NEXT[like]
          begin(ways[Math.floor(Math.random() * ways.length)])
          refresh()
          tools?.save()
        }
        blows = [Math.cos(state.windAngle) * here.wind, Math.sin(state.windAngle) * here.wind]
        change.step(dt, blows)
        here = change.here()
        Object.assign(state, { wind: here.wind, swellHeight: here.swell, swellPeriod: here.period, fetch: here.fetch })
        veil.set({ from: change.from, to: change.to, wind: blows })
        const settled = change.done >= 1
        const flash = lightning.step(dt, Math.max(change.from.strikes, settled ? 0 : change.to.strikes), (x, z) => {
          const at = change.at(x, z)
          // No lightning before the clouds for it are there.
          return at.clouds.tall > 3 ? at.strikes : 0
        }, here.clouds.base)
        strong = flash.strong
        veil.light(flash)
        made.turnTo(change.turning(), here.clouds)
        // Wind up there is stronger than at the sea.
        made.step(moved, dt, [blows[0] * 1.3, blows[1] * 1.3], view)
      },
      draw(view, t, dt) {
        lightning.draw(view, strong)
        drops[level > 0 ? 1 : 0].draw(view, t, dt, veil.now.rain, blows)
      },
      describe() {
        const { rain, fog } = veil.now
        const sight = 3.912 / (0.0978 + fog + 0.149 * rain ** 0.67)
        const news = change.done < 1 ? `${change.from.name} is turning to ${change.to.name.toLowerCase()}, ${Math.round(change.done * 100)}% done. ` : ''
        return `${news}Wind ${here.wind.toFixed(0)} m/s, a ${windName(here.wind)}.${rain > 0.05 ? ` ${rainName(rain)[0].toUpperCase()}${rainName(rain).slice(1)} rain, ${rain < 10 ? rain.toFixed(1) : rain.toFixed(0)} mm an hour.` : ''}${sight < 20 ? ` You can see ${distance(sight)}.` : ''}`
      },
      link() {
        const parts: Record<string, string> = { weather: String(chosen), takes: String(length), way, detail: String(wish), ...(alone ? { alone: '1' } : {}) }
        if (chosen === WEATHERS.length) {
          const w = aim ?? change.aim
          Object.assign(parts, { like: String(like), rain: w.rain.toFixed(1), sight: w.sight.toFixed(2), wind: w.wind.toFixed(1), strikes: w.strikes.toFixed(0), cover: w.clouds.cover.toFixed(2) })
        }
        return parts
      },
      lighten(last) {
        if (wish) return false
        struggled = true
        if (level > 0) level--
        else if (last && way === 'volumetric') way = 'flat'
        else return false
        made.redraw(way, DETAILS[level])
        refresh()
        return true
      },
      easy() {
        if (wish || struggled || phone || level === DETAILS.length - 1 || ++easy < 4) return
        easy = 0
        level++
        made.redraw(way, DETAILS[level])
        refresh()
      },
      details: () => [
        `Clouds: ${way}, ${DETAILS[level].name.toLowerCase()} detail, ${made.size.join(' x ')} pixels`,
        `Rain and fog: a picture of ${veil.size.join(' x ')}`,
      ],
    }
    if (import.meta.env.DEV) {
      Object.assign(window, {
        __weather: {
          made, change, veil, lightning,
          /** Settles on a weather at once, for pictures. */
          set(i: number, as: Way = way, at = level) {
            wish = at + 1
            level = at
            way = as
            made.redraw(way, DETAILS[level])
            change.start(WEATHERS[i], 0.001)
            chosen = like = i
          },
          turn: (i: number, seconds: number) => change.start(WEATHERS[i], seconds),
        },
      })
    }
    return Object.assign(made.sky, { extension })
  }, { tests: TESTS, path: PATH, start: 'Golden hour', sea: 0, pace: 2, ownSea: true })
}
