/* The page around both tests: a clear night over the sea, things to find in it, and a telescope to find them with. */

import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Heavens, Vector } from '../../day-and-night/shared/heavens.ts'
import { dot, heavens, next } from '../../day-and-night/shared/heavens.ts'
import type { Extension, Tools } from '../../day-and-night/shared/viewer.ts'
import { show as showSky } from '../../day-and-night/shared/viewer.ts'
import type { Catalogue } from './catalogue.ts'
import { loadCatalogue } from './catalogue.ts'
import type { ClearSky } from './clear-sky.ts'
import { createClearSky } from './clear-sky.ts'
import { createLights, gain } from './lights.ts'
import './night-sky.css'
import type { JupiterNow, Wanderer } from './planets.ts'
import { days, jupiterNow, MOONS, planet, PLANETS, turned, turnedBack } from './planets.ts'
import { PATH, TESTS } from './tests.ts'
import type { Comings, Thing } from './things.ts'
import { bearing, clock, comings, famous, MOON, planetThing, standing, starThing } from './things.ts'

export type Way = 'names' | 'telescope'
const DEGREE = Math.PI / 180
/** Share of the window's height that the round picture in the telescope fills, unless the window is narrow. */
const ROUND = 0.84
const roundIn = (w: number, h: number) => Math.min(ROUND, (0.94 * w) / h)
/** Magnification for one step closer: the picture looks 52 degrees wide, as in a common eyepiece. */
const POWER = 52 / (48.1 * ROUND)
const LEAST = 20
const MOST = 1000
const FONT = "'Archivo Variable', system-ui, sans-serif"

const angle = (a: Vector, b: Vector) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))))
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase()

export function show(title: string, way: Way): void {
  showSky(title, (context) => {
    const sky = createClearSky(context)
    return Object.assign(sky, { extension: extend(sky, createLights(context, sky), way) })
  }, { tests: TESTS, path: PATH, start: 'Milky Way', sea: 0, pace: 1 })
}

function extend(sky: ClearSky, lights: ReturnType<typeof createLights>, way: Way): Extension {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const over = document.createElement('canvas')
  over.className = 'over'
  over.setAttribute('aria-hidden', 'true')
  const card = document.createElement('section')
  card.className = 'card'
  card.hidden = true
  card.setAttribute('aria-live', 'polite')
  const ink = over.getContext('2d')!

  let tools!: Tools
  let stars: Catalogue | null = null
  let stories: Thing[] = famous(null)
  let wanderers: Wanderer[] = []
  let jupiter: JupiterNow = jupiterNow(0)
  /** What the card tells about, and what the arrow leads to. */
  let chosen: Thing | null = null
  let leading = false
  let using = false
  let lines = true
  let view: View | null = null
  let coming: Comings | null = null
  /** The place among the stars that the telescope follows. */
  let aim: Vector | null = null
  let turning: { from: Vector; to: () => Vector; at: number; long: number; near: number; goal: number; back: number } | null = null
  let zoom: number | null = null
  let last = { yaw: NaN, pitch: NaN, closer: NaN }
  let planned = 0

  const things = (): Thing[] => [MOON, ...PLANETS.map((id) => planetThing(id, tools.clock.time)), ...stories]
  const here = (thing: Thing): Vector => (thing.at ? turned(sky.turn, thing.at) : sky.now.moon)
  const ahead = (yaw: number, pitch: number): Vector => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]
  const power = (closer: number) => closer * POWER
  const eyepiece = () => way === 'telescope' && using

  // Finding ---------------------------------------------------------------------------------------

  function choose(thing: Thing | null, lead: boolean) {
    chosen = thing
    leading = lead && thing !== null
    coming = thing && comings(thing, tools.clock.time, tools.clock.place)
    planned = tools.clock.time
    writeCard()
    tools.save()
  }

  function goTo(thing: Thing) {
    const from = ahead(tools.gaze.yaw, tools.gaze.pitch)
    const to = () => here(thing)
    const apart = angle(from, to())
    const goal = way === 'telescope' || thing.wide < 5 ? Math.min(MOST, Math.max(LEAST, thing.power)) / POWER : 1.6
    if (way === 'telescope' && !using) use(true)
    zoom = null
    aim = null
    const near = Math.log(tools.gaze.closer)
    const wide = Math.log(3)
    turning = {
      from, to, at: 0, long: still ? 0.01 : Math.min(4.5, 1.6 + apart * 1.1), near, goal: Math.log(goal),
      // Step back on the way, so the sky does not rush past.
      back: apart > 0.1 ? Math.max(0, (near + Math.log(goal)) / 2 - wide) : 0,
    }
  }

  function use(on: boolean) {
    using = on
    telescope.textContent = on ? (way === 'telescope' ? 'Put the telescope down' : 'Look at the whole sky') : way === 'telescope' ? 'Look through the telescope' : 'Look closer'
    telescope.setAttribute('aria-pressed', String(on))
    turning = null
    zoom = Math.log(on ? (way === 'telescope' ? LEAST / POWER : 6) : 1)
    tools.gaze.most = MOST / POWER
    aim = on ? turnedBack(sky.turn, ahead(tools.gaze.yaw, tools.gaze.pitch)) : null
    if (powerBox) powerBox.hidden = !eyepiece()
  }

  /** The most likely thing meant by a place in the sky. `reach` is in radians. */
  function nearest(towards: Vector, reach: number): Thing | null {
    let best: { score: number; thing: () => Thing } | null = null
    const offer = (off: number, magnitude: number, thing: () => Thing) => {
      if (off > reach) return
      const score = (off / reach) * 4 + magnitude * 0.45
      if (!best || score < best.score) best = { score, thing }
    }
    for (const thing of things()) {
      const off = angle(here(thing), towards)
      // Wide things are hit anywhere on them, but give way to a star right under the pointer.
      const wide = (thing.wide * DEGREE) / 2
      offer(Math.max(0, off - wide * 0.7) + Math.min(off, wide) * 0.2 * (reach / Math.max(reach, wide)), (thing.magnitude ?? -5) - 1, () => thing)
    }
    if (stars) {
      const among = turnedBack(sky.turn, towards)
      const edge = Math.cos(reach)
      const faintest = 6 + gain(tools.gaze.closer)
      for (let i = 0; i < stars.count; i++) {
        const magnitude = stars.data[i * 5 + 3]
        if (magnitude > faintest) break
        const near = stars.data[i * 5] * among[0] + stars.data[i * 5 + 1] * among[1] + stars.data[i * 5 + 2] * among[2]
        if (near > edge) {
          const star = i
          offer(Math.acos(Math.min(1, near)), magnitude, () => storyOf(star))
        }
      }
    }
    return (best as { thing: () => Thing } | null)?.thing() ?? null
  }
  const storyOf = (star: number): Thing => {
    const own = starThing(stars!, star)
    return stories.find((s) => s.id === own.id || (s.at && own.at && s.at[0] === own.at[0] && s.at[1] === own.at[1])) ?? own
  }

  function search(text: string): Thing[] {
    const wanted = plain(text.trim())
    if (!wanted) return []
    const found: { thing: Thing; rank: number }[] = []
    const rank = (name: string) => {
      const n = plain(name)
      return n === wanted ? 0 : n.startsWith(wanted) ? 1 : n.split(/[\s,]+/).some((w) => w.startsWith(wanted)) ? 2 : 9
    }
    for (const thing of things()) found.push({ thing, rank: rank(thing.name) - 0.5 })
    const known = new Set(found.map((f) => f.thing.name))
    for (const n of stars?.named ?? []) {
      const best = Math.min(n.name ? rank(n.name) : 9, 9)
      if (best < 9 && !known.has(n.name)) found.push({ thing: starThing(stars!, n.star), rank: best + stars!.magnitude(n.star) / 20 })
    }
    for (const c of stars?.constellations ?? []) {
      const best = Math.min(rank(c.name), rank(c.english))
      if (best < 9) found.push({ rank: best - 0.2, thing: constellationThing(c.id) })
    }
    if (found.every((f) => f.rank >= 8)) {
      // Not a name, so perhaps a letter and a constellation, as in Alpha Lyrae.
      for (const n of stars?.named ?? []) {
        const thing = starThing(stars!, n.star)
        if (plain(`${thing.name} ${thing.kind}`).includes(wanted)) found.push({ thing, rank: 3 })
        if (found.length > 60) break
      }
    }
    return found.filter((f) => f.rank < 8).sort((a, b) => a.rank - b.rank).slice(0, 6).map((f) => f.thing)
  }
  function constellationThing(id: string): Thing {
    const c = stars!.constellations.find((x) => x.id === id)!
    const bright = stars!.named.find((n) => n.constellation === c)
    const name = bright && (bright.name || starThing(stars!, bright.star).name)
    return {
      id: `constellation-${c.id}`, name: c.name, kind: c.english === c.name ? 'Constellation' : `Constellation, the ${c.english}`,
      about: name ? `Its brightest star is ${name}.` : 'A faint one, without bright stars.',
      at: c.at[0], wide: 20, magnitude: 6, far: 'Its stars are at many distances', power: LEAST, worth: 0,
    }
  }

  // What was found --------------------------------------------------------------------------------

  function writeCard() {
    card.hidden = !chosen
    if (!chosen) return
    const thing = chosen
    const { clock: at } = tools
    const { height, towards } = standing(thing, at.time, at.place)
    const home = thing.at && stars && !thing.id.startsWith('constellation') ? stars.constellationAt(thing.at) : null
    const facts: [string, string][] = [
      ['Distance', thing.far],
      ...(thing.magnitude === null ? [] : [['Brightness', `Magnitude ${thing.magnitude.toFixed(1).replace('-', '−')}, ${thing.magnitude < 1 ? 'easy to see' : thing.magnitude < 4 ? 'seen by eye' : thing.magnitude < 6 ? 'seen by eye on a dark night' : 'needs binoculars'}`] as [string, string]]),
      ...(home ? [['In', home.english === home.name ? home.name : `${home.name}, the ${home.english}`] as [string, string]] : []),
      ['Now', height > 0 ? `${height.toFixed(0)}° up in the ${bearing(towards)}` : 'Below the horizon'],
      ...(height <= 0 || !coming?.sets ? [] : [['Sets', clock(coming.sets, at.place)] as [string, string]]),
      ...(height > 0 || !coming?.rises ? [] : [['Rises', clock(coming.rises, at.place)] as [string, string]]),
      ...(!coming?.sets && !coming?.rises ? [['Today', height > 0 ? 'It never sets here' : 'It never rises here'] as [string, string]] : []),
    ]
    const h2 = document.createElement('h2')
    h2.textContent = thing.name
    const line = (text: string) => Object.assign(document.createElement('p'), { textContent: text })
    const dl = document.createElement('dl')
    for (const [name, value] of facts) dl.append(Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: value }))
    const buttons = document.createElement('div')
    buttons.className = 'buttons'
    const button = (text: string, act: () => void) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text })
      b.addEventListener('click', act)
      buttons.append(b)
    }
    if (height > 0) button(way === 'telescope' ? 'Turn it there for me' : 'Take me there', () => goTo(thing))
    else if (coming?.rises) button('Wait until it is up', () => {
      // A while after it rises, clear of the haze, and in the dark if that comes the same night.
      const from = coming!.rises!
      const { place } = tools.clock
      const good = (t: number) => standing(thing, t, place).height > 15 && heavens(t, place).sunTrue < -12
      tools.clock.go((good(from) ? from : next(from, good, 600_000, 86_400_000)) ?? from + 3_600_000)
      later(() => choose(thing, true))
    })
    button('Close', () => {
      choose(null, false)
      findBox.focus()
    })
    const had = card.contains(document.activeElement) ? [...card.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1
    card.replaceChildren(h2, line(thing.kind), line(thing.about), dl, buttons)
    if (had >= 0) (buttons.children[Math.min(had, buttons.children.length - 1)] as HTMLElement).focus()
  }
  const later = (act: () => void) => requestAnimationFrame(() => requestAnimationFrame(act))

  // Controls --------------------------------------------------------------------------------------

  const findBox = Object.assign(document.createElement('input'), { type: 'search', autocomplete: 'off', spellcheck: false, placeholder: 'Saturn, Sirius, Orion' })
  const results = document.createElement('ul')
  results.className = 'found'
  const tonight = document.createElement('p')
  tonight.className = 'help'
  const best = document.createElement('ul')
  best.className = 'found'
  const telescope = Object.assign(document.createElement('button'), { type: 'button' })
  let powerBox: HTMLElement | null = null
  let writePower: ((at: number) => void) | null = null

  function offer(list: HTMLUListElement, found: Thing[], empty = '') {
    const key = found.map((t) => t.id).join() + empty
    if (list.dataset.key === key) return
    list.dataset.key = key
    list.replaceChildren(...found.map((thing) => {
      const item = document.createElement('li')
      const b = Object.assign(document.createElement('button'), { type: 'button' })
      const { height } = standing(thing, tools.clock.time, tools.clock.place)
      b.append(Object.assign(document.createElement('span'), { textContent: thing.name }), Object.assign(document.createElement('span'), { textContent: height > 0 ? thing.kind.split(',')[0] : 'not up now' }))
      b.addEventListener('click', () => choose(thing, true))
      item.append(b)
      return item
    }))
    if (!found.length && empty) list.append(Object.assign(document.createElement('li'), { textContent: empty, className: 'help' }))
  }
  function offerBest() {
    const { time, place } = tools.clock
    const dark = heavens(time, place).sunTrue < -6
    tonight.textContent = dark ? 'Up now, and worth a look' : 'The sun is up. Choose a night moment below, or find the moon.'
    offer(best, dark ? things().map((thing) => ({ thing, height: standing(thing, time, place).height })).filter((t) => t.height > 12)
      .sort((a, b) => b.thing.worth - a.thing.worth).slice(0, 6).map((t) => t.thing) : [])
  }

  function controls(given: Tools) {
    tools = given
    const panel = document.querySelector('.panel')!
    document.querySelector('canvas')!.after(over)
    panel.before(card)
    const linkTo = tools.link.get('see')
    sky.photo = tools.link.get('as') === 'photo'
    lines = tools.link.get('names') !== 'off'
    tools.gaze.most = MOST / POWER
    tools.fold('Find something', true, () => {
      const box = tools.form.lastElementChild!
      const label = Object.assign(document.createElement('label'), { className: 'find' })
      label.append(Object.assign(document.createElement('span'), { textContent: 'A planet, star or constellation' }), findBox)
      findBox.addEventListener('input', () => offer(results, search(findBox.value), findBox.value.trim() ? 'Nothing by that name.' : ''))
      findBox.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') results.querySelector('button')?.click()
      })
      box.append(label, results, tonight, best)
      const row = Object.assign(document.createElement('div'), { className: 'buttons scope' })
      row.append(telescope)
      box.append(row)
      telescope.addEventListener('click', () => {
        use(!using)
        tools.save()
      })
      if (way === 'telescope') {
        writePower = tools.slider('Magnification', 1, 0.01, (v) => {
          turning = null
          zoom = Math.log((LEAST * (MOST / LEAST) ** v) / POWER)
        }, () => `${Math.round(zoom === null ? power(tools.gaze.closer) : power(Math.exp(zoom)))} times`)
        powerBox = box.lastElementChild as HTMLElement
      }
      if (way === 'names') {
        const choice = tools.choice('Names and lines', ['Shown', 'Hidden'], (i) => (lines = i === 0))
        choice.selectedIndex = lines ? 0 : 1
      }
      const as = tools.choice('The sky as', ['Eyes see it', 'A long photograph'], (i) => (sky.photo = i === 1))
      as.selectedIndex = sky.photo ? 1 : 0
    })
    use(false)
    zoom = null
    loadCatalogue().then((list) => {
      stars = list
      lights.use(list)
      stories = famous(list)
      best.dataset.key = ''
      offerBest()
      if (!linkTo) return
      const thing = things().find((t) => t.id === linkTo) ?? list.named.map((n) => n.star).filter((s) => `star-${list.number(s)}` === linkTo).map((s) => starThing(list, s))[0]
      if (thing) later(() => {
        choose(thing, true)
        if (here(thing)[1] > 0) goTo(thing)
      })
    }).catch(() => {
      tonight.textContent = 'The list of stars could not be loaded. Reload the page to try again.'
    })
    pointing()
  }

  /** A click, as apart from a drag, asks what is there. */
  function pointing() {
    const canvas = document.querySelector('canvas')!
    let from: { x: number; y: number } | null = null
    canvas.addEventListener('pointerdown', (e) => (from = { x: e.clientX, y: e.clientY }))
    canvas.addEventListener('pointerup', (e) => {
      if (!from || !view || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 5) return
      const high = Math.tan(view.halfAngle)
      const [w, h] = [canvas.clientWidth, canvas.clientHeight]
      const [x, y] = [((e.clientX / w) * 2 - 1) * high * (w / h), (1 - (e.clientY / h) * 2) * high]
      if (eyepiece() && Math.hypot(x, y) > high * roundIn(w, h)) return
      const { right, up, front } = frameOf(view)
      const long = Math.hypot(x, y, 1)
      const towards = front.map((v, i) => (v + right[i] * x + up[i] * y) / long) as Vector
      if (towards[1] < 0) return
      // About 22 pixels around the pointer.
      choose(nearest(towards, (22 * 2 * view.halfAngle) / h), false)
    })
  }

  // Each frame ------------------------------------------------------------------------------------

  function frameOf({ yaw, pitch }: { yaw: number; pitch: number }) {
    const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
    return { right: [cy, 0, -sy] as Vector, up: [sy * sp, cp, cy * sp] as Vector, front: ahead(yaw, pitch) }
  }
  function face(to: Vector) {
    tools.gaze.pitch = Math.asin(Math.min(1, Math.max(-1, to[1])))
    if (Math.hypot(to[0], to[2]) > 1e-6) tools.gaze.yaw = Math.atan2(-to[0], -to[2])
  }

  function look(now: Heavens, dt: number) {
    const { gaze } = tools
    sky.time = tools.clock.time
    if (!sky.now) sky.update(now, 0.5, 0.001)
    const pulled = gaze.yaw !== last.yaw || gaze.pitch !== last.pitch
    if (gaze.closer !== last.closer && !Number.isNaN(last.closer)) zoom = null
    if (pulled && !Number.isNaN(last.yaw)) turning = aim = null
    if (turning) {
      turning.at = Math.min(1, turning.at + Math.max(dt, 0.001) / turning.long)
      const s = turning.at * turning.at * (3 - 2 * turning.at)
      const to = turning.to()
      const apart = angle(turning.from, to)
      const [a, b] = apart < 1e-6 ? [0, 1] : [Math.sin((1 - s) * apart) / Math.sin(apart), Math.sin(s * apart) / Math.sin(apart)]
      face(turning.from.map((v, i) => v * a + to[i] * b) as Vector)
      gaze.closer = Math.exp(turning.near + (turning.goal - turning.near) * s - turning.back * Math.sin(Math.PI * s))
      if (turning.at === 1) {
        aim = turnedBack(sky.turn, to)
        turning = null
      }
    } else {
      if (zoom !== null) {
        const now = Math.log(gaze.closer)
        const step = still ? 1 : Math.min(1, dt * 5)
        gaze.closer = Math.exp(Math.abs(zoom - now) < 0.002 ? zoom : now + (zoom - now) * step)
        if (gaze.closer === Math.exp(zoom)) zoom = null
      }
      if (gaze.closer > 4) {
        // A motor keeps up with the turning sky. It follows the moon by itself, once that is in the middle.
        if (!aim) aim = turnedBack(sky.turn, ahead(gaze.yaw, gaze.pitch))
        else if (chosen && !chosen.at && !pulled && angle(here(chosen), turned(sky.turn, aim)) < 0.004) aim = turnedBack(sky.turn, here(chosen))
        face(turned(sky.turn, aim))
      } else aim = null
    }
    if (eyepiece() && !turning && zoom === null) gaze.closer = Math.max(LEAST / POWER, gaze.closer)
    gaze.pitch = Math.min(1.5706, Math.max(-1.45, gaze.pitch))
    last = { yaw: gaze.yaw, pitch: gaze.pitch, closer: gaze.closer }
  }

  let told = 0
  function frame(_moved: number, _dt: number, _state: unknown, now: View) {
    view = now
    const d = days(tools.clock.time)
    wanderers = PLANETS.map((id) => planet(id, d))
    jupiter = jupiterNow(d)
    const at = performance.now()
    if (at - told > 500) {
      told = at
      offerBest()
      if (chosen) {
        const past = (coming?.rises && coming.rises < tools.clock.time) || (coming?.sets && coming.sets < tools.clock.time)
        if (past || Math.abs(tools.clock.time - planned) > 20_000_000) {
          coming = comings(chosen, tools.clock.time, tools.clock.place)
          planned = tools.clock.time
        }
        if (chosen.id === 'jupiter' || PLANETS.some((id) => id === chosen!.id)) chosen = planetThing(chosen.id as Wanderer['id'], tools.clock.time)
        writeCard()
      }
      if (eyepiece() && !turning) {
        writePower?.(Math.log(power(tools.gaze.closer) / LEAST) / Math.log(MOST / LEAST))
        // Whatever sits in the middle tells about itself.
        if (!leading) {
          const middle = nearest(ahead(now.yaw, now.pitch), now.halfAngle * ROUND * 0.22)
          if (middle && middle.id !== chosen?.id) choose(middle, false)
        }
      }
    }
  }

  function overlay(now: View) {
    const canvas = document.querySelector('canvas')!
    const [w, h] = [canvas.clientWidth, canvas.clientHeight]
    const dots = Math.min(2, window.devicePixelRatio)
    if (over.width !== Math.round(w * dots) || over.height !== Math.round(h * dots)) Object.assign(over, { width: Math.round(w * dots), height: Math.round(h * dots) })
    ink.setTransform(dots, 0, 0, dots, 0, 0)
    ink.clearRect(0, 0, w, h)
    const { right, up, front } = frameOf(now)
    const scale = h / 2 / Math.tan(now.halfAngle)
    /** Where a direction lands on the screen, or null when it is behind or under the sea. */
    const spot = (v: Vector): [number, number] | null => {
      const deep = dot(v, front)
      return deep < 0.05 || v[1] < 0 ? null : [w / 2 + (dot(v, right) / deep) * scale, h / 2 - (dot(v, up) / deep) * scale]
    }
    // Names fade with the stars themselves when the sky is light.
    const dark = Math.min(1, Math.max(0, 0.6 - Math.log10(Math.max(sky.lux, 1e-4)) * 0.5))
    const hole = (h / 2) * roundIn(w, h)
    ink.textAlign = 'left'
    ink.textBaseline = 'middle'

    if (way === 'names' && lines && stars && dark > 0) names(w, h, spot, now, dark)
    if (eyepiece()) {
      ink.fillStyle = '#04070a'
      ink.beginPath()
      ink.rect(0, 0, w, h)
      ink.arc(w / 2, h / 2, hole, 0, Math.PI * 2, true)
      ink.fill()
      const edge = ink.createRadialGradient(w / 2, h / 2, hole * 0.94, w / 2, h / 2, hole + 1)
      edge.addColorStop(0, 'rgb(4 7 10 / 0%)')
      edge.addColorStop(1, 'rgb(4 7 10 / 100%)')
      ink.fillStyle = edge
      ink.beginPath()
      ink.arc(w / 2, h / 2, hole + 1, 0, Math.PI * 2)
      ink.fill()
      jupiterNames(now, spot, hole, w, h)
    }
    if (chosen && here(chosen)[1] > 0) {
      const to = here(chosen)
      const apart = angle(to, front)
      const at = spot(to)
      const reach = eyepiece() ? hole * 0.9 : Math.min(w, h) * 0.4
      ink.strokeStyle = ink.fillStyle = '#f08cac'
      ink.lineWidth = 1.5
      if (at && Math.hypot(at[0] - w / 2, at[1] - h / 2) < reach) {
        const wide = Math.max(14, Math.min(hole * 0.7, ((chosen.wide * DEGREE) / 2) * scale + 8))
        if (chosen.wide < 15 && (leading || way === 'names')) {
          ink.globalAlpha = leading ? 1 : 0.6
          ink.beginPath()
          ink.arc(at[0], at[1], wide, 0, Math.PI * 2)
          ink.stroke()
          ink.globalAlpha = 1
        }
        if (Math.hypot(at[0] - w / 2, at[1] - h / 2) < Math.max(20, reach * 0.16) && !turning) leading = false
      } else if (leading && !turning) {
        // An arrow at the edge, with how far there is still to go.
        const turn = Math.atan2(-dot(to, up), dot(to, right))
        const [x, y] = [w / 2 + Math.cos(turn) * reach, h / 2 + Math.sin(turn) * reach]
        ink.save()
        ink.translate(x, y)
        ink.rotate(turn)
        ink.beginPath()
        ink.moveTo(14, 0)
        ink.lineTo(-6, -9)
        ink.lineTo(-6, 9)
        ink.closePath()
        ink.fill()
        ink.restore()
        const degrees = apart / DEGREE
        ink.font = `650 15px ${FONT}`
        ink.textAlign = 'center'
        ink.fillStyle = '#eef3f2'
        ink.fillText(`${chosen.name}, ${degrees < 10 ? degrees.toFixed(1) : degrees.toFixed(0)}°`, Math.min(w - 90, Math.max(90, x - Math.cos(turn) * 74)), y - Math.sin(turn) * 26)
        ink.textAlign = 'left'
      }
    }
  }

  function jupiterNames(now: View, spot: (v: Vector) => [number, number] | null, hole: number, w: number, h: number) {
    if (chosen?.id !== 'jupiter' || leading) return
    const jove = wanderers.find((p) => p.id === 'jupiter')!
    const pixel = (2 * now.halfAngle) / now.height
    if (jove.radius / pixel < 2) return
    const long = (v: Vector): Vector => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l] }
    const along = dot(jove.pole, jove.at)
    const north = long(jove.pole.map((v, i) => v - along * jove.at[i]) as Vector)
    const west: Vector = [north[2] * jove.at[1] - north[1] * jove.at[2], north[0] * jove.at[2] - north[2] * jove.at[0], north[1] * jove.at[0] - north[0] * jove.at[1]]
    ink.font = `500 13px ${FONT}`
    ink.fillStyle = 'rgb(195 208 210 / 80%)'
    ink.textAlign = 'center'
    let written: [number, number][] = [spot(turned(sky.turn, jove.at)) ?? [0, 0]]
    jupiter.moons.forEach((m, i) => {
      if (m.hidden) return
      const at = spot(turned(sky.turn, long(jove.at.map((v, k) => v + (west[k] * m.west + north[k] * m.north) * jove.radius) as Vector)))
      if (at && Math.hypot(at[0] - w / 2, at[1] - h / 2) < hole * 0.92) {
        // Moons close together would write over each other.
        const side = written.some(([x, y]) => Math.abs(x - at[0]) < 60 && Math.abs(y - at[1]) < 30) ? 44 : 0
        ink.fillText(MOONS[i], at[0] + side, at[1] + (side ? 0 : 16))
        written = [...written, at]
      }
    })
    ink.textAlign = 'left'
  }

  function names(w: number, h: number, spot: (v: Vector) => [number, number] | null, now: View, dark: number) {
    const { closer } = tools.gaze
    const taken: [number, number, number, number][] = []
    const write = (text: string, x: number, y: number, middle = false) => {
      const wide = ink.measureText(text).width
      const left = middle ? x - wide / 2 : x
      if (left > w || left + wide < 0 || y < 0 || y > h) return
      if (taken.some(([a, b, c, d]) => left < c && left + wide > a && y - 9 < d && y + 9 > b)) return
      taken.push([left - 4, y - 9, left + wide + 4, y + 9])
      ink.fillText(text, left, y)
    }
    const onScreen = ([x, y]: [number, number]) => x > -40 && x < w + 40 && y > -20 && y < h + 20
    ink.lineWidth = 1
    ink.strokeStyle = `rgb(160 190 205 / ${(34 * dark * Math.min(1, 6 / closer)).toFixed(0)}%)`
    ink.beginPath()
    for (const c of stars!.constellations) for (const line of c.lines) {
      let before: [number, number] | null = null
      for (const v of line) {
        const at = spot(turned(sky.turn, v))
        if (at && before && (onScreen(at) || onScreen(before))) {
          // Leave a little room around each star.
          const long = Math.hypot(at[0] - before[0], at[1] - before[1])
          const gap = Math.min(0.4, 6 / Math.max(1, long))
          ink.moveTo(before[0] + (at[0] - before[0]) * gap, before[1] + (at[1] - before[1]) * gap)
          ink.lineTo(at[0] - (at[0] - before[0]) * gap, at[1] - (at[1] - before[1]) * gap)
        }
        before = at
      }
    }
    ink.stroke()
    ink.font = `650 14px ${FONT}`
    ink.fillStyle = `rgb(255 236 200 / ${(95 * dark).toFixed(0)}%)`
    for (const thing of things()) {
      const planet = !thing.at || PLANETS.some((id) => id === thing.id)
      if (!planet && (thing.wide === 0 || thing.worth < (closer > 2 ? 0 : 6))) continue
      const at = spot(here(thing))
      if (!at || !onScreen(at)) continue
      ink.fillStyle = planet ? `rgb(255 236 200 / ${(95 * dark).toFixed(0)}%)` : `rgb(178 214 226 / ${(85 * dark).toFixed(0)}%)`
      write(thing.name, at[0] + Math.min(h * 0.3, ((thing.wide * DEGREE) / 2) * (h / 2 / Math.tan(now.halfAngle))) + 9, at[1])
    }
    ink.font = `500 13px ${FONT}`
    ink.fillStyle = `rgb(226 236 236 / ${(80 * dark).toFixed(0)}%)`
    const faintest = 2 + 1.9 * Math.log2(closer)
    let written = 0
    for (const n of stars!.named) {
      if (stars!.magnitude(n.star) > faintest || written > 70) break
      if (!n.name) continue
      const at = spot(turned(sky.turn, stars!.at(n.star)))
      if (!at || !onScreen(at)) continue
      write(n.name, at[0] + 9, at[1])
      written++
    }
    if (closer < 8) {
      ink.font = `italic 500 14px ${FONT}`
      ink.fillStyle = `rgb(150 182 198 / ${(75 * dark).toFixed(0)}%)`
      for (const c of stars!.constellations) {
        if (c.rank > (closer > 1.6 ? 3 : 2)) continue
        for (const v of c.at) {
          const at = spot(turned(sky.turn, v))
          if (at) write(c.name, at[0], at[1], true)
        }
      }
    }
  }

  return {
    ownStars: true,
    controls, look, frame,
    draw(now, t) {
      lights.draw(now, wanderers, jupiter, still ? 0 : t, now.height / Math.max(1, document.querySelector('canvas')!.clientHeight), tools.gaze.closer)
      overlay(now)
      if (import.meta.env.DEV) Object.assign(window, { __night: { choose, goTo, use, things, search, nearest, here, sky, lights, wanderers, jupiter, stars, state: () => ({ chosen: chosen?.id, leading, turning: !!turning, power: power(tools.gaze.closer) }), tools } })
    },
    describe: () => '',
    link: () => ({ ...(chosen ? { see: chosen.id } : {}), ...(sky.photo ? { as: 'photo' } : {}), ...(way === 'names' && !lines ? { names: 'off' } : {}) }),
    lighten: () => false,
    easy: () => undefined,
    details: () => [
      `Stars: ${stars ? stars.count.toLocaleString('en') : 'loading'} real ones${lights.faintCount && tools.gaze.closer > 14 ? `, ${lights.faintCount.toLocaleString('en')} made-up faint ones in this part` : ''}`,
    ],
  }
}
