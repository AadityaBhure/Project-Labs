/*
 * Fishing from the boat: the rod in its holder at the stern, the hand that takes it, and all that is seen, heard and
 * said about it. Worked out in tackle.ts, drawn by draw.ts.
 */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Finished } from '../../../visuals/light-and-lens/shared/looks.ts'
import type { Skies } from '../../../sound/sounds-on-board/shared/ears.ts'
import { spaceOf } from '../../../sound/sounds-on-board/shared/rooms.ts'
import { deckHeight } from '../../weather-on-board/shared/shipped.ts'
import type { Bench, Gaze, Hands } from '../../walking-on-deck/shared/show.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import { deckAt, halfAt, LENGTH } from '../../walking-on-deck/shared/hull.ts'
import type { Also, Drawing } from './draw.ts'
import { createDrawing } from './draw.ts'
import type { Fish } from './fish.ts'
import { described, KINDS } from './fish.ts'
import { HOLDER, REEL } from './shapes.ts'
import { withRod } from './sounds.ts'
import type { Around, Hand } from './tackle.ts'
import { createTackle, LONG } from './tackle.ts'

const REACH = 1.95
/** What the other hand can still do. */
const SPARE_HAND = /^(door|hatch|switch|sofa|bow-sofa|bed|bow-seat|stern-bench)/
const add = (a: Vector, b: Vector, much = 1): Vector => [a[0] + b[0] * much, a[1] + b[1] * much, a[2] + b[2] * much]
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: Vector): Vector => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const mix = (a: Vector, b: Vector, t: number): Vector => add(a.map((v) => v * (1 - t)) as Vector, b, t)
/** What hangs below a rod, square to it. */
const below = (way: Vector, down: Vector) => unit(add(down, way, -dot(down, way)))

interface Caught {
  count: number
  /** The longest of each kind, cm. */
  best: Record<string, number>
}
function remembered(): Caught {
  try {
    const was = JSON.parse(localStorage.getItem('fishing') ?? '') as Caught
    if (typeof was.count === 'number' && was.best) return was
  } catch {
    // Nothing caught yet, or storage is blocked.
  }
  return { count: 0, best: {} }
}

/** A page where a fish can be kept and eaten. */
export interface Kitchen {
  /** Whether a hand is free for a fish. */
  readonly free: boolean
  keep(fish: Fish): void
  landed?(fish: Fish, longest: boolean): void
  /** Fish to be drawn elsewhere on board. */
  also(): Also[]
}

export function createFishing(weather: Skies, kitchen?: Kitchen) {
  const tackle = createTackle()
  const sounds = withRod(weather)
  const caught = remembered()
  let drawing: Drawing
  let bench: Bench
  let refresh = () => {}

  /** In the hand, not in its holder, and how far it has come from one to the other. */
  let taken = false
  let between = 0
  let gaze: Gaze = { eye: [0, 2, 0], ahead: [0, 0, 1], right: [-1, 0, 0], up: [0, 1, 0] }
  /** Where the rod points in the hand: a level way, how high, how far the wall behind it makes it higher. */
  let level: Vector = [0, 0, 1]
  let high = 1
  let raised = 0
  let jerk = 0
  /** Seconds that the hand has been drawn back, or since it let go. */
  let drawn: number | null = null
  let swing: { hard: number; since: number; gone: boolean } | null = null
  let reels = false
  let pressed = false
  let looked = false
  /** On board. */
  let pose = { butt: HOLDER.at, way: HOLDER.way, down: below(HOLDER.way, [0, -1, 0]) }
  let lamp = 0
  let said = { text: '', left: 0 }
  const told = new Set<string>()
  const say = (text: string, secs = 4) => (said = { text, left: secs })
  /** Things that need saying only once. */
  const once = (text: string, secs = 6) => {
    if (told.has(text)) return
    told.add(text)
    say(text, secs)
  }

  const out = (v: Vector): Vector => {
    const { turn: m } = bench.ship.pose
    return [0, 1, 2].map((r) => m[r] * v[0] + m[r + 3] * v[1] + m[r + 6] * v[2]) as Vector
  }
  const place = (v: Vector): Vector => add(out(v), bench.ship.pose.at as Vector)
  const aboard = (p: Vector): Vector => {
    const { turn: m, at } = bench.ship.pose
    const d = add(p, at as Vector, -1)
    return [0, 3, 6].map((c) => m[c] * d[0] + m[c + 1] * d[1] + m[c + 2] * d[2]) as Vector
  }
  const around = {
    water: (x: number, z: number) => bench.water(x, z),
    aboard(p: Vector) {
      const at = aboard(p)
      const [x, z] = [Math.abs(at[0]), at[2]]
      if (x > 1.9 || Math.abs(z) > 7.9) return null
      if (z > 7) return x < 1.25 && at[1] < 0.34 ? { at, top: 0.36 } : null
      const s = -z / (LENGTH / 2)
      if (x > halfAt(s, Math.min(at[1], deckAt(s)))) return null
      return { at, top: x < 1.12 && z > -2.46 && z < 1.64 ? 2.7 : x < 0.99 && z >= 1.64 && z < 5.46 ? 1.82 : deckHeight(at[0], z) }
    },
    out: place,
  } as Around
  const inTheOpen = () => spaceOf(gaze.eye) === 'out'

  function take() {
    taken = true
    reels = false
    drawn = swing = null
    level = unit([gaze.ahead[0], 0, gaze.ahead[2]])
    if (tackle.bites) strike()
    else if (tackle.doing === 'ready') once('Look out to sea. Hold to swing back, and let go to cast', 8)
  }
  function putBack(why = '') {
    if (!taken) return
    if (tackle.doing === 'landed') letGo()
    taken = reels = pressed = false
    drawn = swing = null
    if (why) say(why, 5)
    else if (tackle.doing === 'out') once('The rod waits in its holder. Its bell rings when something bites', 6)
    if (Math.hypot(...add(gaze.eye, HOLDER.at, -1)) > 3) {
      between = 0
      pose = { butt: HOLDER.at, way: HOLDER.way, down: below(HOLDER.way, [0, -1, 0]) }
      tackle.anew(place(add(HOLDER.at, HOLDER.way, LONG)))
    }
  }
  function strike() {
    jerk = 1
    tackle.strike(around)
    once('Hold to reel in. When it pulls hard, let go and let it run', 8)
  }
  function letGo() {
    // Over the side it is nearest to, or the way one looks if that is out to sea.
    const { ahead, eye } = gaze
    const flat = unit([ahead[0], 0, ahead[2]])
    const to = add(eye, flat, 2.6)
    const s = -to[2] / (LENGTH / 2)
    const free = Math.abs(to[2]) > LENGTH / 2 || Math.abs(to[0]) > halfAt(s, deckAt(s))
    tackle.release(out(free ? flat : eye[2] > 5.6 ? [0, 0, 1] : [Math.sign(eye[0]) || 1, 0, 0]))
    say('', 0)
  }
  function begin() {
    pressed = true
    if (tackle.doing === 'landed') return tackle.since > 0.8 && letGo()
    if (tackle.doing === 'ready') {
      if (!swing) drawn = 0
    } else if (tackle.bites) strike()
    else reels = true
  }
  function end() {
    pressed = reels = false
    if (drawn === null) return
    swing = { hard: Math.min(1, drawn / 1.1), since: 0, gone: false }
    drawn = null
  }

  /** How far along a line the rod in its holder is met. */
  function met(from: Vector, way: Vector): number | null {
    const [w, a] = [pose.way, add(from, pose.butt, -1)]
    const [b, c, d] = [dot(way, w), dot(way, a), dot(w, a)]
    const along = Math.min(1.5, Math.max(-0.02, (d - b * c) / (1 - b * b || 1e-6)))
    const far = b * along - c
    const off = Math.hypot(...add(add(a, way, far), w, -along))
    return far > 0 && far < REACH && off < 0.07 ? far : null
  }

  function hear() {
    for (const { sign, at, hard } of tackle.heard.splice(0)) {
      const here = aboard(at)
      if (sign === 'cast') sounds.cast(here, hard)
      else if (sign === 'plop') {
        sounds.plop(here, 0.25 * hard)
        drawing?.splash(at, 0.25 * hard + 0.1)
        if (!caught.count) once('Now wait. When the float goes under, click', 7)
      } else if (sign === 'nibble') {
        drawing?.splash(at, 0.08, false)
        if (!taken) sounds.bell(here, 0)
        if (!caught.count) once('Something is nibbling. Not yet', 3)
      } else if (sign === 'bite') {
        sounds.plop(here, 0.15)
        drawing?.splash(at, 0.2, false)
        if (taken) say('Now! Click', 2.8)
        else {
          sounds.bell(aboard(tackle.tip), 1)
          if (inTheOpen()) say('The bell. Something bites', 5)
        }
      } else if (sign === 'splash') {
        const heavy = tackle.fish?.heavy ?? tackle.freed[tackle.freed.length - 1]?.fish.heavy ?? 0.3
        drawing?.splash(at, hard)
        bench.sounds.splash(0.3 * hard, { name: 'fish', mass: heavy, at: here, speed: 2 + 2.5 * hard })
      } else if (sign === 'landed') {
        weather.landed?.()
        const one = tackle.fish!
        const { name } = KINDS[one.kind]
        const cm = Math.round(one.long * 100)
        const longest = cm > (caught.best[name] ?? 0) && caught.count > 0
        caught.count++
        caught.best[name] = Math.max(cm, caught.best[name] ?? 0)
        try {
          localStorage.setItem('fishing', JSON.stringify(caught))
        } catch {
          // Storage is blocked: remembered until the page closes.
        }
        say(`${described(one)}${longest ? ', your longest' : ''}. Click to let it go${kitchen?.free ? ', or press E to keep it for supper' : ''}`, 1e6)
        kitchen?.landed?.(one, longest)
        reels = false
        refresh()
      } else if (sign === 'broke') {
        jerk = -0.4
        say('The line broke. It was still too strong to reel in', 5)
      } else if (sign === 'off') say('It got away', 4)
      else if (sign === 'missed' && (taken || inTheOpen())) say('It let go of the hook', 3)
      else if (sign === 'aboard') say('That landed on the boat. Cast over open water', 5)
    }
  }

  function step(dt: number, now: Gaze) {
    const jumped = Math.hypot(...add(now.eye, gaze.eye, -1)) > 1.2
    gaze = now
    if (said.left > 0) said.left -= dt
    const { things, ship, body, walker } = bench
    if (dt <= 0) return
    if (taken && (things.person.doing === 'helm' || things.person.doing === 'scope' || things.person.doing === 'swim')) putBack()
    if (taken && !things.gliding && !inTheOpen()) putBack('The rod stays outside, in its holder at the stern')
    if (drawn !== null) drawn += dt

    // ---------------------------------------------------------------- where the hand holds it

    const { doing } = tackle
    if (swing) {
      swing.since += dt
      if (swing.since > 0.55) swing = null
    }
    const pull = drawn === null ? 0 : Math.min(1, drawn / 1.1)
    const flat = unit([gaze.ahead[0], 0, gaze.ahead[2]])
    const looks = Math.asin(Math.max(-1, Math.min(1, gaze.ahead[1])))
    const wanted = drawn !== null ? 1.15 + 1.25 * pull * (2 - pull)
      : swing ? 0.5
      : doing === 'ready' ? 0.72
      : doing === 'landed' ? 1.2
      : doing === 'hooked' ? 0.82 + (reels ? 0.12 : 0) + 0.25 * looks
      : 0.42 + (reels ? 0.1 : 0) + 0.3 * looks
    const quick = swing ? 21 : drawn !== null ? 9 : 5
    high += (wanted - high) * (1 - Math.exp(-dt * quick))
    level = unit(mix(level, flat, 1 - Math.exp(-dt * 11)))
    jerk *= Math.exp(-dt * 4.5)
    const side: Vector = [level[2], 0, -level[0]]
    const pointed = (up: number): Vector => unit(add(add([0, Math.sin(up), 0], level, Math.cos(up)), side, 0.07 * Math.cos(up)))
    const butt = add(add(add(gaze.eye, [-side[0], 0, -side[2]], 0.21), [0, -1, 0], 0.38 - 0.1 * pull), level, 0.46 - 0.3 * pull + 0.1 * (swing ? 1 : 0))
    // Tipped up where something stands in its way.
    let more = 0
    if (drawn === null && !swing) while (more < 0.9 && walker.sight(butt, pointed(Math.min(1.5, high + more))) < LONG) more += 0.18
    raised += (more - raised) * (1 - Math.exp(-dt * 7))
    const way = pointed(Math.max(high, Math.min(1.5, high + raised)) + 0.75 * jerk)

    between += Math.sign((taken ? 1 : 0) - between) * Math.min(Math.abs((taken ? 1 : 0) - between), dt / 0.42)
    const t = between * between * (3 - 2 * between)
    const to = unit(mix(HOLDER.way, way, t))
    pose = { butt: mix(HOLDER.at, butt, t), way: to, down: below(to, mix(below(HOLDER.way, [0, -1, 0]), below(way, [0.12 * side[0], -1, 0.12 * side[2]]), t)) }

    // ---------------------------------------------------------------- the line and what is on it

    const hand: Hand = {
      butt: place(pose.butt), way: out(pose.way), held: taken && between > 0.6, reels: reels && taken,
      show: place(add(add(gaze.eye, flat, 0.62 + 0.95 * (tackle.fish?.long ?? 0)), [0, 1, 0], 0.5 * (tackle.fish?.long ?? 0) - 0.03)), sea: out([0, 0, 1]),
    }
    if (jumped && taken) tackle.anew(add(hand.butt, hand.way, LONG))
    if (swing && !swing.gone && (high < 1.2 || swing.since > 0.2)) {
      swing.gone = true
      tackle.cast(out(level), swing.hard, { x: body.vx, z: body.vz })
    }
    Object.assign(around, { wind: bench.wind(), speed: Math.hypot(body.vx, body.vz), hours: things.going.hours, lamp: things.lights.deck })
    tackle.step(dt, around, hand)
    lamp = ship.lamps[1] * ship.lamps[3]
    if (doing === 'out' && around.speed > 1.9) once('No fish bites at this speed. Take the engines out of gear', 6)
    if (tackle.fish && tackle.fish.strain > 0.45 && doing === 'hooked') say('Let go, or the line breaks', 0.6)
    if (tackle.doing !== 'landed' && said.left > 1e3) said.left = 0

    sounds.reel(tackle.reel.runs, add(pose.butt, pose.way, REEL.at))
    hear()
    drawing?.step(dt, bench.water)
  }

  return {
    skies: sounds.skies,
    /** The rod is in the hands. */
    get holding() { return taken },
    looks(context: Context, base: Finished): Finished {
      drawing = createDrawing(context)
      const draw = base.draw!.bind(base)
      const controls = base.controls.bind(base)
      return Object.create(base, Object.getOwnPropertyDescriptors({
        draw(view, time, dt) {
          drawing.draw(view, bench.ship.hollow, tackle, { butt: place(pose.butt), way: out(pose.way), down: out(pose.down) }, { lamp, sea: bench.water, told: looked && !taken, also: kitchen?.also() })
          draw(view, time, dt)
        },
        controls(tools) {
          controls(tools)
          const line = Object.assign(document.createElement('p'), { className: 'help' })
          document.querySelector('form')!.append(line)
          refresh = () => {
            const [name, cm] = Object.entries(caught.best).sort((a, b) => b[1] - a[1])[0] ?? []
            line.textContent = caught.count ? `Fish caught and let go: ${caught.count}. The longest was a ${name!.toLowerCase()} of ${cm} cm.` : 'The fishing rod stands at the stern, next to the bench.'
          }
          refresh()
        },
      } satisfies Partial<Finished>)) as Finished
    },
    /** Makes the programs before the first picture. */
    prepare: () => drawing.prepare(),
    hands(with_: Bench, own: Hands): Hands {
      bench = with_
      const { things } = bench
      const { aim, press, release, pulls, throws, key, move, step: carry, keys } = own
      const usual = (name: string | undefined) => !!name && SPARE_HAND.test(name)
      Object.assign(own, {
        aim(...[from, way, other]: Parameters<Hands['aim']>) {
          const found = aim.call(own, from, way, other)
          looked = false
          if (own.busy || (own.closer ?? 0) > 2 || things.gliding || things.person.doing === 'scope') return found
          const text = said.left > 0 ? said.text : ''
          const spoken = text ? { name: 'said', label: text } : null
          if (taken) {
            const { doing } = tackle
            // The other hand opens doors, and one can sit down with a rod.
            if (found?.act && usual(found.name) && !pressed && (doing === 'ready' || doing === 'out') && !tackle.bites) return found
            return spoken
          }
          if (found?.name === 'held') return spoken && tackle.bites ? spoken : found
          const far = things.person.doing === 'helm' ? null : met(from, way)
          if (far !== null && far < (found?.far ?? Infinity) + 0.15) {
            looked = true
            const fighting = tackle.bites || tackle.doing === 'hooked'
            return { name: 'rod', part: 'none', far, label: fighting ? 'Take the rod, quickly' : 'Take the fishing rod', act: take }
          }
          return found ?? spoken
        },
        pulls: (target: Parameters<Hands['pulls']>[0]) => (taken ? !(target?.act && usual(target.name)) : pulls.call(own, target)),
        press(target: Parameters<Hands['press']>[0]) {
          if (!taken || (target?.act && usual(target.name))) return press.call(own, target)
          begin()
          return true
        },
        release() {
          end()
          release.call(own)
        },
        move(right: number, down: number) {
          if (!taken) return move.call(own, right, down)
          if (document.pointerLockElement) return false
          // The free pointer holds the reel and turns the head at once.
          things.person.yaw += right
          things.person.pitch = Math.min(1.45, Math.max(-1.45, things.person.pitch + down))
          return true
        },
        throws() {
          if (taken) putBack()
          else throws.call(own)
        },
        key(code: string, down: boolean) {
          if (taken && down && (code === 'KeyF' || (code === 'Space' && things.person.doing === 'walk'))) {
            putBack()
            return true
          }
          if (taken && down && code === 'KeyE' && kitchen?.free && tackle.doing === 'landed') {
            const one = tackle.keep()
            said.left = 0
            putBack()
            if (one) kitchen.keep(one)
            return true
          }
          return key.call(own, code, down)
        },
        step(...[dt, now]: Parameters<Hands['step']>) {
          carry.call(own, dt, now)
          step(dt, now)
        },
        keys: [...keys, ['Hold, with the rod', 'swing back and cast, or reel in'], ['F, with the rod', 'put it back in its holder']] as [string, string][],
      })
      if (import.meta.env.DEV) {
        Object.assign(window, {
          __fishing: {
            tackle, take, putBack, begin, end, caught, around, drawing: () => drawing,
            get pose() { return pose },
            get said() { return said },
            get taken() { return taken },
          },
        })
      }
      return own
    },
  }
}
