/* The page around a cloud test: the day and night page, with clouds in it and controls for them. */

import type { Extension } from '../../day-and-night/shared/viewer.ts'
import { show as showSky } from '../../day-and-night/shared/viewer.ts'
import { phone } from '../../../fluid-dynamics/sea/shared/viewer.ts'
import { createCloudySky } from './clouds.ts'
import type { CloudSettings, Way } from './kinds.ts'
import { DETAILS, SKIES } from './kinds.ts'
import { PATH, TESTS } from './tests.ts'

const metres = (km: number) => (km < 1 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(1)} km`)
const share = (v: number) => `${Math.round(v * 100)}%`
/** Places to stand, and how many metres above the water. */
const STANDS: [string, number][] = [['On deck, 3 m up', 3], ['Up the mast, 15 m', 15], ['High above, 60 m', 60]]
const KEYS = ['cover', 'grouped', 'base', 'spread', 'tall', 'lumpy', 'ragged', 'rays', 'high', 'highBase', 'kind'] as const

export function show(title: string, usual: Way): void {
  showSky(title, (context) => {
    const link = new URLSearchParams(location.hash.slice(1))
    const number = (name: string, most: number, otherwise: number) => {
      const text = link.get(name)
      const n = text === null || text === '' ? NaN : Number(text)
      return Number.isFinite(n) ? Math.min(most, Math.max(0, n)) : otherwise
    }
    let chosen = Math.round(number('clouds', SKIES.length, 1))
    let clouds: CloudSettings = { ...(SKIES[chosen] ?? SKIES[1]).clouds }
    if (chosen === SKIES.length) for (const key of KEYS) clouds[key] = number(key, 12, clouds[key])
    clouds.base = Math.max(0.3, clouds.base)
    clouds.tall = Math.max(0.2, clouds.tall)
    let way: Way = link.get('way') === 'flat' ? 'flat' : link.get('way') === 'volumetric' ? 'volumetric' : usual
    /** 0 leaves it to the page. */
    let wish = Math.round(number('detail', DETAILS.length, 0))
    let level = wish ? wish - 1 : phone ? 0 : 1
    /** Seconds in a row without a slow frame, and whether there ever was a slow spell. */
    let easy = 0
    let struggled = false
    let speed = number('drift', 40, 8)
    let stand = Math.round(number('stand', STANDS.length - 1, 0))
    let height = STANDS[stand][1]
    const made = createCloudySky(context, { clouds, way, detail: DETAILS[level] })
    let refresh: () => void = () => undefined

    const extension: Extension = {
      controls({ choice, slider, fold }) {
        const kinds = choice('Clouds', [...SKIES.map((s) => s.name), 'Your own'], (i) => {
          if (!SKIES[i]) return
          chosen = i
          clouds = { ...SKIES[i].clouds }
          made.change(clouds, true)
          write()
        })
        const about = document.createElement('p')
        about.className = 'help'
        kinds.parentElement!.after(about)
        const ways = choice('Drawn as', ['Flat', 'Volumetric'], (i) => {
          way = i ? 'volumetric' : 'flat'
          made.redraw(way, DETAILS[level])
          write()
        })
        const details = choice('Detail', ['Automatic', ...DETAILS.map((d) => d.name)], (i) => {
          wish = i
          level = i ? i - 1 : phone ? 0 : 1
          easy = 0
          struggled = false
          made.redraw(way, DETAILS[level])
          write()
        })
        const stands = choice('Stand', STANDS.map(([name]) => name), (i) => {
          stand = i
          height = STANDS[i][1]
          write()
        })
        const own = () => {
          chosen = SKIES.length
          made.change({ ...clouds })
          write()
        }
        const writers: (() => void)[] = []
        const setting = (key: (typeof KEYS)[number], label: string, least: number, most: number, step: number, text: () => string) => {
          const put = slider(label, most - least, step, (v) => {
            clouds[key] = v + least
            own()
          }, text)
          writers.push(() => put(clouds[key] - least))
        }
        fold('Shape the clouds', false, () => {
          setting('cover', 'Low cloud', 0, 1, 0.01, () => (clouds.cover < 0.01 ? 'none' : share(clouds.cover)))
          setting('grouped', 'From spread out to grouped', 0, 1, 0.05, () => (clouds.grouped < 0.1 ? 'the same everywhere' : clouds.grouped < 0.4 ? 'nearly even' : clouds.grouped < 0.75 ? 'in groups' : 'big gaps'))
          setting('lumpy', 'From sheet to heaps', 0, 1, 0.05, () => (clouds.lumpy < 0.25 ? 'a sheet' : clouds.lumpy < 0.5 ? 'rolls' : clouds.lumpy < 0.8 ? 'lumps' : 'heaps'))
          setting('ragged', 'From smooth to ragged', 0, 1, 0.05, () => (clouds.ragged < 0.05 ? 'all smooth' : clouds.ragged < 0.4 ? 'mostly smooth' : clouds.ragged < 0.65 ? 'mixed' : clouds.ragged < 0.95 ? 'mostly ragged' : 'all ragged'))
          setting('base', 'Underside of the lowest', 0.3, 4, 0.1, () => metres(clouds.base))
          setting('spread', 'Highest start above that', 0, 2.5, 0.1, () => (clouds.spread < 0.05 ? 'all level' : metres(clouds.spread)))
          setting('tall', 'How tall they grow', 0.2, 10, 0.1, () => metres(clouds.tall))
          setting('rays', 'Sunrays', 0, 1, 0.05, () => (clouds.rays < 0.05 ? 'none' : clouds.rays < 0.4 ? 'faint' : clouds.rays < 0.75 ? 'clear' : 'strong'))
          setting('high', 'High cloud', 0, 1, 0.01, () => (clouds.high < 0.01 ? 'none' : share(clouds.high)))
          setting('kind', 'Kind of high cloud', 0, 2, 0.05, () => (clouds.kind < 0.5 ? 'wisps' : clouds.kind < 1.5 ? 'a veil' : 'ripples'))
          setting('highBase', 'Height of high cloud', 4, 12, 0.5, () => metres(clouds.highBase))
          const put = slider('Wind up there', 40, 1, (v) => (speed = v), () => (speed ? `${speed} m/s` : 'none'))
          writers.push(() => put(speed))
        })
        function write() {
          kinds.selectedIndex = chosen
          about.textContent = SKIES[chosen]?.about ?? 'Your own clouds.'
          ways.selectedIndex = way === 'flat' ? 0 : 1
          details.selectedIndex = wish
          stands.selectedIndex = stand
          for (const w of writers) w()
        }
        kinds.options[SKIES.length].hidden = true
        refresh = write
        write()
      },
      height: () => height,
      frame(moved, dt, state, view) {
        made.step(moved, dt, [Math.cos(state.windAngle) * speed, Math.sin(state.windAngle) * speed], view)
      },
      link() {
        const parts: Record<string, string> = { clouds: String(chosen), way, detail: String(wish), drift: String(speed), stand: String(stand) }
        if (chosen === SKIES.length) for (const key of KEYS) parts[key] = String(Number(clouds[key].toFixed(2)))
        return parts
      },
      lighten(last) {
        // A detail the visitor picked is theirs to keep.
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
        `Clouds: ${way}, ${DETAILS[level].name.toLowerCase()} detail, ${made.size.join(' x ')} pixels, one in ${DETAILS[level].every ** 2} drawn anew in every frame`,
        `They hide ${share(made.hidden)} of the sky and let ${share(Math.min(1.5, made.dimmed))} of the light through.`,
      ],
    }
    if (import.meta.env.DEV) {
      Object.assign(window, {
        __clouds: {
          made,
          lift: (metres: number) => (height = metres),
          setDetail(at: number) {
            wish = at + 1
            level = at
            made.redraw(way, DETAILS[level])
          },
          set(sky: number | CloudSettings, as: Way, at: number) {
            wish = at + 1
            level = at
            way = as
            clouds = typeof sky === 'number' ? { ...SKIES[sky].clouds } : sky
            made.redraw(way, DETAILS[level])
            made.change(clouds, typeof sky === 'number')
          },
        },
      })
    }
    return Object.assign(made.sky, { extension })
  }, { tests: TESTS, path: PATH, start: 'Golden hour', sea: 1 })
}
