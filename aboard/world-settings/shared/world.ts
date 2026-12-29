/*
 * One place to change the world from: the hour and how fast it passes, the weather, the swell and the magic, and whole
 * worlds to go back to. It wraps the finished weather and magic, and lies over the looks of all that happens on board.
 */

import './world.css'
import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { heavens, shipHours } from '../../../sky/day-and-night/shared/heavens.ts'
import { find, midnight, MOMENTS, PLACES } from '../../../sky/day-and-night/shared/moments.ts'
import { WEATHERS } from '../../../sky/weather/shared/weathers.ts'
import type { Place } from '../../../sky/day-and-night/shared/heavens.ts'
import type { Skies } from '../../../sound/sounds-on-board/shared/ears.ts'
import type { Finished } from '../../../visuals/light-and-lens/shared/looks.ts'
import type { createMagic } from '../../../visuals/mystical/shared/magic.ts'
import type { Things } from '../../walking-on-deck/shared/things.ts'
import type { Ears, Tools } from '../../walking-on-deck/shared/show.ts'
import type { createWeather } from '../../weather-on-board/shared/weather.ts'
import type { Direct } from './advanced.ts'
import { createAdvanced } from './advanced.ts'
import { createClock, DAY, FASTEST, PACES } from './clock.ts'
import type { Changes } from './fine.ts'
import { ALL, of } from './fine.ts'
import type { World } from './worlds.ts'
import { keep, kept, MOST, READY, SWELLS } from './worlds.ts'

const HOUR = 3_600_000
/** Where on Earth. Someone may sail her north or south. */
const place: Place = { ...PLACES[0] }
/** These stay in sight; everything else goes under More. */
const OFTEN = ['Weather', 'Changes']
/** Seconds that the weather takes to become that of another world. */
const TURNS = 14

const clockFace = (hours: number) => `${String(Math.floor(hours) % 24).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}`
/** How fast time passes, in words. */
function speed(pace: number): string {
  const known = PACES.find(([p]) => p === pace)
  if (known) return known[1].toLowerCase()
  const minutes = DAY / 60_000 / pace
  return minutes >= 90 ? `a day in ${Math.round(minutes / 60)} hours` : minutes >= 1.5 ? `a day in ${Math.round(minutes)} minutes` : 'a day in a minute'
}
const percent = (part: number) => `${Math.round(part * 100)}%`

/** Two sets of sounds in one sky. */
export const together = (first: Skies, second: Skies): Skies => Object.create(first, {
  open: { value: ((...all) => [first, second].forEach((s) => s.open(...all))) satisfies Skies['open'] },
  step: { value: ((...all) => [first, second].forEach((s) => s.step(...all))) satisfies Skies['step'] },
}) as Skies

export function createWorld(weather: ReturnType<typeof createWeather>, magic: ReturnType<typeof createMagic>) {
  const clock = createClock(READY[0].pace)
  let time = Date.now()
  let things: Things | null = null
  let swell = READY[0].swell
  let mine = kept()
  /** The lamps of a world that was chosen before the boat was there. */
  let lamps: World['lamps'] | null = READY[0].lamps
  let refresh = () => {}
  let folded: Tools | null = null
  let fine: Changes = {}
  let ears: Ears | null = null
  let finish: Finished | null = null
  let power = 1
  const own = { place, wide: 0.76, lamps: 1, stars: 1, pace: 1 }

  const tuning = () => ({ clouds: of(fine, 'clouds'), air: of(fine, 'air'), sea: of(fine, 'sea'), spray: fine['boat.spray'] ?? 1 })
  /** Sends what was changed to where it belongs. The weather is told apart, since it turns slowly. */
  function apply(what: string) {
    if (what === 'magic') magic.taste(of(fine, 'magic'))
    else if (what === 'look') finish?.taste(of(fine, 'look', true))
    else if (what === 'sound') ears?.mix(of(fine, 'sound'))
    else if (what === 'quality') finish?.quality(fine['quality.share'], fine['quality.level'])
    else if (what === 'boat') power = fine['boat.power'] ?? 1
    else if (what === 'own') {
      const { latitude, ...rest } = of(fine, 'own', true)
      Object.assign(own, rest)
      place.latitude = latitude
    }
  }

  const note = Object.assign(document.createElement('p'), { className: 'world__note', hidden: true })
  note.setAttribute('role', 'status')
  let left = 0
  function say(text: string) {
    if (!note.isConnected) document.body.append(note)
    note.textContent = text
    note.hidden = false
    left = 2.5
  }

  function light() {
    if (!lamps || !things) return
    ;[things.lights.cabin, things.lights.deck, things.lights.nav] = lamps
    lamps = null
  }
  function enter(world: World) {
    // What the device can draw is no part of a world.
    fine = { ...world.fine, ...Object.fromEntries(Object.entries(fine).filter(([key]) => key.startsWith('quality.'))) }
    for (const what of ['magic', 'look', 'sound', 'boat', 'own']) apply(what)
    clock.pace = world.pace
    clock.goTo(typeof world.at === 'number' ? world.at : find(MOMENTS.find((m) => m.name === world.at)!, Date.now(), place))
    swell = world.swell
    weather.set({ weather: WEATHERS.findIndex((w) => w.name === world.weather), alone: world.alone, swell: SWELLS[swell][0], tuning: tuning() }, TURNS)
    magic.set(world.magic)
    lamps = world.lamps
    light()
    refresh()
  }
  const now = (name: string): World => ({
    name, at: Math.round(time), pace: clock.pace, weather: WEATHERS[weather.now.weather].name, alone: weather.now.alone, swell, magic: magic.wanted,
    lamps: things ? [things.lights.cabin, things.lights.deck, things.lights.nav] : READY[0].lamps,
    fine: Object.fromEntries(Object.entries(fine).filter(([key]) => !key.startsWith('quality.'))),
  })
  function pause() {
    const was = clock.pace
    clock.pace = was ? 0 : before
    if (was) before = was
    say(was ? 'Time stands still' : `Time goes on: ${speed(clock.pace)}`)
    refresh()
  }
  let before = READY[0].pace

  /** What nobody has touched, as it is at this moment. */
  function live(key: string): number {
    const [what, name] = key.split('.')
    const { here, swell: rolls } = weather.now
    if (what === 'clouds') return here.clouds[name as keyof typeof here.clouds]
    if (key === 'air.swell') return rolls[0]
    if (key === 'air.period') return rolls[1]
    if (what === 'air') return here[name as 'wind']
    if (key === 'quality.share') return finish?.drawn ?? 1
    if (key === 'quality.level') return finish?.level ?? 1
    return ALL.get(key)!.usual!
  }
  const shipDay = () => new Date(time + (place.longitude / 15) * HOUR)
  const dayOfYear = () => Math.floor((shipDay().getTime() - Date.UTC(shipDay().getUTCFullYear(), 0, 1)) / DAY) + 1

  function controls(tools: Tools, base: Finished) {
    const chosen = tools.choice('World', [], 0, (i) => {
      const world = [...READY, ...mine][i - 1]
      if (world) enter(world)
      about.textContent = ''
      forget.hidden = i - 1 < READY.length
      at = i
    })
    let at = 1
    const form = chosen.form!
    form.addEventListener('submit', (e) => e.preventDefault())
    function list() {
      // The first line is for a world that someone changed and has not kept.
      chosen.replaceChildren(Object.assign(new Option('Changed by you'), { disabled: true, hidden: true }))
      const group = (label: string, worlds: World[]) => {
        if (!worlds.length) return
        const box = Object.assign(document.createElement('optgroup'), { label })
        box.append(...worlds.map((w) => new Option(w.name)))
        chosen.append(box)
      }
      group('Ready-made', READY)
      group('Yours', mine)
      chosen.selectedIndex = at
      forget.hidden = at - 1 < READY.length
    }
    /** Something was changed by hand, so it is no longer the world that was chosen. */
    function changed() {
      chosen.selectedIndex = at = 0
      forget.hidden = true
      refresh()
    }

    const row = document.createElement('div')
    row.className = 'world__keep'
    const name = Object.assign(document.createElement('input'), { type: 'text', maxLength: 40, placeholder: 'Name' })
    name.setAttribute('aria-label', 'Name for this world')
    const button = (text: string, act: () => void) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text })
      b.addEventListener('click', () => {
        act()
        b.blur()
      })
      return b
    }
    const about = Object.assign(document.createElement('p'), { className: 'help' })
    about.setAttribute('role', 'status')
    function store() {
      const world = now(name.value.trim() || `${clockFace(shipHours(time, place.longitude))}, ${weather.name.toLowerCase()}`)
      const same = mine.findIndex((w) => w.name === world.name)
      if (same < 0 && mine.length >= MOST) return void (about.textContent = `There is room for ${MOST} worlds. Delete one first.`)
      const next = same < 0 ? [...mine, world] : mine.map((w, i) => (i === same ? world : w))
      if (!keep(next)) return void (about.textContent = 'This browser does not let the page keep anything.')
      mine = next
      at = 1 + READY.length + (same < 0 ? mine.length - 1 : same)
      name.value = ''
      about.textContent = `Saved as “${world.name}”, in this browser only.`
      list()
    }
    const forget = button('Delete', () => {
      const gone = mine[at - 1 - READY.length]
      if (!gone || !keep(mine.filter((w) => w !== gone))) return
      mine = mine.filter((w) => w !== gone)
      at = 0
      about.textContent = `“${gone.name}” is deleted.`
      list()
    })
    name.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return
      store()
      name.blur()
    })
    row.append(name, button('Save', store), forget)
    chosen.parentElement!.after(row, about)
    list()

    function slider(label: string, most: number, act: (value: number) => void) {
      const box = document.createElement('label')
      box.innerHTML = '<span></span><output></output><input type="range" min="0" step="any">'
      box.firstElementChild!.textContent = label
      const [input, output] = [box.querySelector('input')!, box.querySelector('output')!]
      input.max = String(most)
      input.addEventListener('input', () => act(Number(input.value)))
      // Or the walking keys would go on moving it.
      input.addEventListener('change', () => input.blur())
      form.append(box)
      return { input, output }
    }
    const hour = slider('Time', 23.99, (h) => {
      clock.goTo(midnight(time, place.longitude) + h * HOUR, true)
      changed()
    })
    const pace = tools.choice('Time passes', PACES.map(([, text]) => text), 0, (i) => {
      clock.pace = PACES[i][0]
      changed()
    })
    // For a speed that was set under Advanced.
    pace.add(Object.assign(new Option('At your own speed'), { disabled: true, hidden: true }))
    const jump = tools.choice('Go to', ['Choose a moment', ...MOMENTS.map((m) => m.name)], 0, (i) => {
      if (i) clock.goTo(find(MOMENTS[i - 1], time, place))
      jump.selectedIndex = 0
      changed()
    })

    const more = document.createElement('details')
    more.innerHTML = '<summary>More</summary>'
    folded = {
      choice(...all) {
        const select = tools.choice(...all)
        more.append(select.parentElement!)
        return select
      },
      tick(...all) {
        const input = tools.tick(...all)
        more.append(input.parentElement!)
        return input
      },
    }
    base.controls({
      choice: (label, names, i, act) => (OFTEN.includes(label) ? tools.choice(label, names, i, (to) => {
        act(to)
        changed()
      }) : folded!.choice(label, names, i, act)),
      tick: (...all) => folded!.tick(...all),
    })
    // Where things are on board is good to know, but it is no setting. Only what is said of the weather stays in sight.
    const said = [...form.querySelectorAll(':scope > .help')].filter((p) => p !== about && p.previousElementSibling?.querySelector('span')?.textContent !== 'Weather')
    const waves = tools.choice('Swell', SWELLS.map(([, text]) => text), swell, (i) => {
      swell = i
      delete fine['air.swell']
      delete fine['air.period']
      weather.set({ swell: SWELLS[i][0], tuning: tuning() })
      changed()
    })
    const spell = slider('Magic', 1, (part) => {
      magic.set(part)
      changed()
    })
    const day = Object.assign(document.createElement('p'), { className: 'help', textContent: 'Magic shows after sunset.' })
    more.append(...said)
    const direct: Direct[] = [
      {
        label: 'Speed of time', min: 0, max: 100, step: 1,
        get: () => (clock.pace ? 1 + (99 * Math.log(Math.max(1, clock.pace))) / Math.log(FASTEST) : 0),
        set(p) {
          clock.pace = p < 1 ? 0 : FASTEST ** ((p - 1) / 99)
          changed()
        },
        show: () => speed(clock.pace),
      },
      {
        label: 'Day of the year', min: 1, max: 365, step: 1, get: dayOfYear,
        set(p) {
          const to = time + (p - dayOfYear()) * DAY
          clock.goTo(to, true)
          time = to
          changed()
        },
        show: () => `${shipDay().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}, moon ${percent(heavens(time, place).lit)}`,
      },
    ]
    put = (key, value, done = true) => {
        // Weather takes its time, so it is told only where the slider ends up.
        if (ALL.get(key)!.slow && !done) return
        fine = { ...fine }
        if (value === undefined) delete fine[key]
        else fine[key] = value
        const [what] = key.split('.')
        if (['clouds', 'air', 'sea'].includes(what) || key === 'boat.spray') weather.set({ tuning: tuning() })
        else apply(what)
        if (what === 'quality') refresh()
        else changed()
    }
    const advanced = createAdvanced({
      changes: () => fine, live, direct, set: put,
      reset() {
        fine = {}
        for (const what of ['magic', 'look', 'sound', 'boat', 'own', 'quality']) apply(what)
        weather.set({ tuning: tuning() })
        changed()
      },
    })
    form.append(day, more, advanced.box)

    refresh = () => {
      if (document.activeElement !== spell.input) spell.input.value = String(magic.wanted)
      spell.output.textContent = percent(magic.wanted)
      const known = PACES.findIndex(([p]) => p === clock.pace)
      pace.selectedIndex = known < 0 ? PACES.length : known
      advanced.write()
      waves.selectedIndex = swell
    }
    let shown = ''
    let since = 0
    tick = () => {
      if (performance.now() - since > 250) {
        since = performance.now()
        advanced.write()
      }
      const h = shipHours(time, place.longitude)
      const text = clockFace(h)
      if (text === shown) return
      shown = hour.output.textContent = text
      if (document.activeElement !== hour.input) hour.input.value = String(h)
      day.hidden = !magic.wanted || magic.much > 0.02
    }
    refresh()
  }
  let tick = () => {}
  let put: (key: string, value: number | undefined, done?: boolean) => void = () => {}

  return {
    looks(_context: Context, base: Finished): Finished {
      return Object.create(base, Object.getOwnPropertyDescriptors({
        times: ['Golden hour'],
        own,
        clock(from, dt) {
          time = clock.step(from, dt)
          return time
        },
        prepare(moment) {
          things = moment.things
          finish = base
          moment.afloat.power = power
          light()
          const { cover, sight } = weather.now
          magic.air(cover, sight)
          base.prepare(moment)
          if (left > 0 && (left -= moment.dt) <= 0) note.hidden = true
          tick()
        },
        controls: (tools) => controls(tools, base),
        key(code) {
          if (code === 'KeyP') pause()
          else if (code === 'KeyV') {
            magic.set(magic.wanted ? 0 : magic.last)
            say(magic.wanted ? `Magic ${percent(magic.wanted)}${magic.much < 0.02 ? ', after sunset' : ''}` : 'No magic')
            refresh()
          } else return base.key?.(code) ?? false
          return true
        },
        keys: [['P', 'stops time, and lets it go on'], ['V', 'with and without magic']],
        details: () => [...base.details(), `Ship’s time ${clockFace(shipHours(time, place.longitude))}, ${percent(magic.much)} magic`],
        ...(import.meta.env.DEV ? { world: { clock, enter, now, get fine() { return fine }, put: (key: string, value?: number) => put(key, value), live, magic, weather, READY, get time() { return time } } } : {}),
      } satisfies Partial<Finished> & Record<string, unknown>)) as Finished
    },
    /** The rest of the page's controls, folded away with the others. */
    fold: (tools: Tools): Tools => folded ?? tools,
    /** The sounds on board, whose loudness can be set one by one. */
    hears(to: Ears) {
      ears = to
      apply('sound')
    },
  }
}
