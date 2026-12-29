/*
 * The things on board that can be used, and what the person is doing: walking, sitting, steering or looking
 * through the telescope. Each thing says in a few words what will happen before it is pressed.
 */

import type { Box, Model, Vector } from './model.ts'
import type { Ship } from './ship.ts'
import type { Sounds } from './sounds.ts'
import type { Walker } from './walker.ts'
import { enter, enterBox } from './walker.ts'

const REACH = 1.9
const SITTING = 0.74
const STANDING = 1.65

export interface Target {
  name: string
  /** Written at the bottom, out of the way of what is held up. */
  low?: boolean
  /** What a press does, or what is there to read. */
  label: string
  act?(): void
  /** How far off it is, m, whether it is a part of the boat, and whether that is small. */
  far?: number
  part?: string
  small?: boolean
}

export interface Drive {
  /** Both engines, which start one after the other. */
  engine: boolean
  /** Seconds since they were switched on. */
  since: number
  /** Both levers together, -1 (full astern) to 1 (full ahead). */
  throttle: number
  /** One engine ahead and one astern, to turn on the spot: 1 turns to port, -1 to starboard. */
  twist: number
  /** How far the starboard lever is ahead of the port one, halved, if they were moved one by one. */
  apart: number
  /** -1 to 1, positive to port. */
  wheel: number
  /** The heading that the autopilot holds, if it is on. */
  course: number | null
  /** Port and starboard: seconds of cranking before each engine runs. */
  cranks: [number, number]
}
/** Where the two levers stand, port first. */
export function levers({ throttle, twist, apart }: Drive): [number, number] {
  const [both, more] = [throttle * (1 - Math.abs(twist)), apart * (1 - Math.abs(twist))]
  const [port, starboard] = twist > 0 ? [both - 0.6 * twist, both + 0.42 * twist] : [both - 0.42 * twist, both + 0.6 * twist]
  return [Math.max(-1, port - more), Math.min(1, starboard + more)]
}
/** How loud the radio is at each mark of its knob, and between them. */
export function loudness(mark: number): number {
  const marks = [0.12, 0.28, 0.55]
  const i = Math.min(1, Math.max(0, Math.floor(mark)))
  return marks[i] + (marks[i + 1] - marks[i]) * (mark - i)
}
export const running = ({ engine, since, cranks }: Drive): [boolean, boolean] => [engine && since > cranks[0], engine && since > cranks[1]]

/** What the boat is doing, for dials and labels. */
export interface Going {
  heading: number
  knots: number
  /** Hours by the clock on board. */
  hours: number
  /** Revolutions a minute, port and starboard. */
  rpm: [number, number]
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
/** Degrees by the compass, from a heading that counts to port from north. */
export const bearing = (heading: number) => (((Math.round((-heading * 180) / Math.PI) % 360) + 360) % 360)
const SEATS: Record<string, string> = {
  sofa: 'Sit on the sofa', 'bow-sofa': 'Sit down', bed: 'Sit on the bed', 'bow-seat': 'Sit at the bow', 'stern-bench': 'Sit on the bench',
}
/** Which way out of the way of a part's edges someone may miss it and still mean it. */
const SPARE = 0.025
/** Parts drawn on their own that belong to another thing, or are only there to be looked at. */
const BELONGS: Record<string, string | null> = {
  'glass-port': 'door-port', 'glass-starboard': 'door-starboard', 'glass-hatch': 'hatch', 'throttle-2': 'throttle', 'needle-engine-2': null,
  'needle-speed': null, 'needle-engine': null, hour: null, minute: null, 'lid-port': null, 'lid-starboard': null, flag: null,
}
const PUT = new Set(['table', 'shelf', 'counter', 'desk'])
/** How far the wheel turns from the middle to hard over, radians. */
export const TURNS = 2.5 * Math.PI
/** The wipers (the-boat/blender/house.py): how long their arms are, how far these swing to each side, and which way the glass faces. */
export const WIPER = { long: 0.52, most: Math.asin(0.235 / 0.52), out: [0, 0.2654, -0.9642] as Vector, up: [0, 0.9642, 0.2654] as Vector }
const FACE: Vector = [0, 0.8321, 0.5547]

export function createThings(model: Pick<Model, 'parts' | 'boxes'>, ship: Pick<Ship, 'move' | 'hidden' | 'matrices' | 'paint'>, walker: Walker, sounds: Sounds) {
  const parts = model.parts.filter((p) => p.name.startsWith('part-')).map((part) => {
    const name = part.name.slice(5)
    return { part, target: name in BELONGS ? BELONGS[name] : name.startsWith('wiper') ? null : name }
  }).filter((p): p is { part: Model['parts'][number]; target: string } => p.target !== null)
  const uses = model.boxes.filter((b) => b.kind === 'use')
  const spots = new Map(model.boxes.filter((b) => b.kind === 'spot').map((b) => [b.name, b]))
  const spot = (name: string): Box => spots.get(name)!

  const drive: Drive = { engine: false, since: 0, throttle: 0, twist: 0, apart: 0, wheel: 0, course: null, cranks: [0.9, 2.3] }
  const going: Going = { heading: 0, knots: 0, hours: 12, rpm: [0, 0] }
  /** How far open things are, 0 to 1, and how far they should be. Free ones are moved by something else. */
  const open = new Map<string, { now: number; to: number; free?: boolean }>(
    ['door-port', 'door-starboard', 'hatch', 'cupboard-1', 'cupboard-2', 'drawer'].map((n) => [n, { now: 0, to: 0 }]),
  )
  const lights = { cabin: false, deck: false, nav: false }
  /** How far the wiper motor has turned: once for each time to and fro. And how many seconds it has stood still. */
  const wiper = { on: false, turn: 0, still: 1e4 }
  let stroke = -1
  const wipes = model.parts.filter((p) => p.name.startsWith('part-wiper-')).map((p) => p.name)
  const radio = { on: false, loud: 1 }
  /** Things that someone else takes care of. */
  const skip = new Set<string>()
  /** What a page adds: other things that can be used, or other words for these, and knobs that are turned by hand. */
  const added = new Map<string, (at: Vector) => Omit<Target, 'name'> | null>()
  const knobs = new Map<string, (by: number) => void>()
  const kettle = { heat: 0, on: false }
  /** The coffee pot: how far it is, 0 to 1, and whether it stands on the fire. */
  const moka = { heat: 0, on: false }
  const mug = { at: [...model.parts.find((p) => p.name === 'part-mug')!.at] as Vector, held: false, tea: 0, what: 'tea' as 'tea' | 'coffee' }
  /** The simple boat has one lever and one needle for both engines. */
  const twin = model.parts.some((p) => p.name === 'part-throttle-2')

  type Doing = 'walk' | 'seat' | 'helm' | 'scope' | 'swim'
  const person = { doing: 'walk' as Doing, where: '', yaw: 0, pitch: -0.05, closer: 1 }
  /** Eyes move smoothly from where they were when someone sits, stands or climbs. */
  let glide: { from: Vector; done: number; secs: number } | null = null
  let eye: Vector = [0, 0, 0]
  /** The eyes of someone in the water, on board's own terms. The page that lets people swim says where they are. */
  const swims = { eye: [0, 0, 0] as Vector }
  /** Where switches and levers are seen to be. */
  const shown = new Map<string, number>()

  function glideFrom(secs: number) {
    glide = { from: [...eye], done: 0, secs }
  }
  function leave() {
    if (person.doing === 'walk' || person.doing === 'swim') return
    glideFrom(0.55)
    const back = person.doing === 'seat' ? spot(`${person.where}-stand`) : person.doing === 'helm' ? spot(person.where) : spot('telescope')
    walker.put(...back.at)
    person.doing = 'walk'
    person.closer = 1
    ship.hidden.delete('part-telescope')
  }
  function take(doing: Doing, where: string) {
    leave()
    glideFrom(0.6)
    person.doing = doing
    person.where = where
    if (doing !== 'seat') walker.put(...spot(where).at)
    if (doing === 'scope') {
      person.closer = 8
      ship.hidden.add('part-telescope')
    }
  }
  function climb(to: string) {
    leave()
    glideFrom(1.5)
    walker.put(...spot(to).at)
  }
  function toggle(name: string) {
    const it = open.get(name)!
    it.to = 1 - it.to
    if (it.free) return
    sounds[name.startsWith('door') || name === 'drawer' ? 'slide' : 'thud']()
  }

  /** What a thing does now. */
  function describe(name: string, at: Vector): Target | null {
    const say = (label: string, act?: () => void): Target => ({ name, label, act })
    const own = added.get(name)?.(at)
    if (own) return { name, ...own }
    const it = open.get(name)
    if (it) {
      const what = { 'door-port': 'the door', 'door-starboard': 'the door', hatch: 'the hatch', drawer: 'the drawer' }[name] ?? 'the cupboard'
      if (it.to && name.startsWith('door') && walker.inside(walker.solid(name))) return say('Step out of the doorway to shut the door')
      return say(`${it.to ? 'Shut' : 'Open'} ${what}`, () => toggle(name))
    }
    if (name in SEATS) return person.doing === 'seat' && person.where === name ? null : say(SEATS[name], () => take('seat', name))
    if (mug.held && PUT.has(name)) {
      return say('Put the mug down', () => {
        mug.held = false
        mug.at = [at[0], uses.find((u) => u.name === name)!.at[1] + uses.find((u) => u.name === name)!.half[1] - 0.01, at[2]]
        sounds.clink()
      })
    }
    switch (name) {
      case 'wheel':
      case 'wheel-out': {
        const where = name === 'wheel' ? 'helm' : 'helm-out'
        return person.doing === 'helm' && person.where === where ? say('Let go of the wheel', leave) : say('Take the wheel', () => take('helm', where))
      }
      case 'engine':
        return say(`${drive.engine ? 'Stop' : 'Start'} the engines`, () => {
          drive.engine = !drive.engine
          Object.assign(drive, { since: 0, throttle: 0, twist: 0, apart: 0, course: null })
          sounds.click({ kind: 'key', at })
          if (drive.engine) drive.cranks.forEach((until, i) => sounds.crank(i ? drive.cranks[0] + 0.5 : 0.15, until))
        })
      case 'throttle':
        if (!drive.engine) return say('The engines are off')
        return say(drive.throttle || drive.apart ? 'Bring the levers back' : 'Push the levers forward', () => {
          drive.throttle = drive.throttle || drive.apart ? 0 : 0.4
          drive.apart = 0
          sounds.click({ kind: 'lever', at })
        })
      case 'horn':
        return say('Sound the horn', sounds.horn)
      case 'switch-cabin':
      case 'switch-deck':
      case 'switch-nav': {
        const which = name.slice(7) as keyof typeof lights
        return say(`Turn the ${{ cabin: 'cabin lights', deck: 'deck lights', nav: 'side lights' }[which]} ${lights[which] ? 'off' : 'on'}`, () => {
          lights[which] = !lights[which]
          sounds.click({ kind: 'switch', at })
        })
      }
      case 'switch-wiper':
        return say(`Turn the wipers ${wiper.on ? 'off' : 'on'}`, () => {
          wiper.on = !wiper.on
          sounds.click({ kind: 'switch', at })
        })
      case 'radio':
        return say(`Turn the radio ${radio.on ? 'off' : 'on'}`, () => {
          radio.on = !radio.on
          sounds.click({ kind: 'knob', at })
        })
      case 'volume':
        return say(radio.loud > 1.9 ? 'Turn it down' : 'Turn it up', () => {
          radio.loud = (Math.round(radio.loud) + 1) % 3
          sounds.click({ kind: 'knob', at })
        })
      case 'kettle':
        if (kettle.on && kettle.heat < 1) return say('The kettle is heating')
        if (kettle.heat >= 1) return say(mug.tea ? 'The kettle has boiled' : 'The kettle has boiled. Look at the mug to make tea')
        return say('Put the kettle on', () => {
          kettle.on = true
          sounds.clink()
        })
      case 'mug':
        if (kettle.heat >= 1 && !mug.tea) {
          return say('Make tea', () => {
            mug.tea = 5
            kettle.heat = 0
            kettle.on = false
            sounds.clink()
          })
        }
        return say(mug.tea ? 'Pick up your tea' : 'Pick up the mug', () => {
          mug.held = true
          sounds.clink()
        })
      case 'telescope':
        return say('Look through the telescope', () => take('scope', 'telescope'))
      case 'ladder':
        return walker.at[1] > 1 ? say('Climb down to the platform', () => climb('ladder-foot')) : say('Climb up on deck', () => climb('ladder-top'))
      case 'clock': {
        const h = Math.floor(going.hours) % 24
        return say(`It is ${String(h).padStart(2, '0')}:${String(Math.floor((going.hours % 1) * 60)).padStart(2, '0')}`)
      }
      case 'compass': {
        const b = bearing(going.heading)
        return say(`Heading ${b}°, ${POINTS[Math.round(b / 45) % 8]}`)
      }
    }
    return null
  }

  /** What is looked at along a line, if it is near enough and nothing is in the way. */
  function aim(from: Vector, way: Vector): Target | null {
    if (person.doing === 'scope' || glide) return null
    const blocked = walker.sight(from, way) + 0.12
    const found: { score: number; far: number; name: string; part?: string; small: boolean }[] = []
    const consider = (far: number, name: string, small: boolean, part?: string) => {
      // Small things win from what they stand on, and a wheel is mostly air: what is behind it can be reached.
      if (far < REACH && far < blocked) found.push({ score: far + (small ? -0.25 : name.startsWith('wheel') ? 0.3 : 0), far, name, part, small })
    }
    for (const { part, target } of parts) {
      if ((target === 'mug' && mug.held) || skip.has(target)) continue
      const m = ship.matrices.get(part.name)!
      const off = [from[0] - m[12], from[1] - m[13], from[2] - m[14]]
      const back = (v: number[]) => [0, 4, 8].map((c) => m[c] * v[0] + m[c + 1] * v[1] + m[c + 2] * v[2]) as Vector
      const small = part.high.every((h, i) => h - part.low[i] < 0.3)
      consider(enter(back(off), back(way), part.low.map((v) => v - SPARE) as Vector, part.high.map((v) => v + SPARE) as Vector), target, small, part.name.includes('glass') ? `part-${target}` : part.name)
    }
    for (const box of uses) consider(enterBox(from, way, box), box.name, false)
    found.sort((a, b) => a.score - b.score)
    for (const { name, far, part, small } of found) {
      const target = describe(name, from.map((v, i) => v + way[i] * far) as Vector)
      if (target) return { ...target, far, part, small }
    }
    if (mug.held && mug.tea) {
      return {
        name: 'mug', label: 'Have a sip of tea', act: () => {
          mug.tea--
          sounds.clink()
        },
      }
    }
    return null
  }

  function step(dt: number, wind: number) {
    for (const [name, it] of open) {
      if (!it.free) it.now += Math.sign(it.to - it.now) * Math.min(Math.abs(it.to - it.now), dt / (name.startsWith('door') ? 0.55 : 0.7))
      const e = it.free ? it.now : it.now * it.now * (3 - 2 * it.now)
      if (name.startsWith('door')) {
        const side = name.slice(5)
        const shift: Vector = [0, 0, 0.74 * e]
        ship.move(`part-${name}`, { shift })
        ship.move(`part-glass-${side}`, { shift })
        ship.move(`part-lid-${side}`, { axis: [0, 0, 1], angle: (side === 'port' ? -1.75 : 1.75) * e })
        // Nobody is shut in: a door in motion lets people through.
        walker.solid(name).on = it.to === 0 && it.now < 0.4
        walker.solid(`lid-${side}`).on = it.to === 0 && it.now < 0.4
      } else if (name === 'hatch') {
        ship.move('part-hatch', { axis: [1, 0, 0], angle: -1.8 * e })
        ship.move('part-glass-hatch', { axis: [1, 0, 0], angle: -1.8 * e })
      } else if (name === 'drawer') ship.move('part-drawer', { shift: [0, 0, -0.4 * e] })
      else ship.move(`part-${name}`, { axis: [0, 1, 0], angle: -1.7 * e })
    }
    if (kettle.on && kettle.heat < 1) kettle.heat = Math.min(1, kettle.heat + dt / 14)
    if (drive.engine) drive.since += dt

    ship.move('part-wheel', { axis: [0, 0, 1], angle: drive.wheel * TURNS })
    ship.move('part-wheel-out', { axis: [0, 0, 1], angle: drive.wheel * TURNS })
    const [port, starboard] = levers(drive)
    // Nothing jumps from one place to another: a finger or a hand takes a moment.
    const soon = 1 - Math.exp(-dt / 0.045)
    const eased = (what: string, to: number) => {
      const was = shown.get(what) ?? to
      const now = Math.abs(to - was) < 1e-3 ? to : was + (to - was) * soon
      shown.set(what, now)
      return now
    }
    ship.move('part-throttle', { axis: [1, 0, 0], angle: -0.75 * eased('port', twin ? port : drive.throttle) })
    if (twin) ship.move('part-throttle-2', { axis: [1, 0, 0], angle: -0.75 * eased('starboard', starboard) })
    const engine = eased('engine', drive.engine ? 1 : 0)
    ship.move('part-engine', { shift: FACE.map((v) => -0.01 * v * engine) as Vector })
    for (const which of ['cabin', 'deck', 'nav'] as const) ship.move(`part-switch-${which}`, { axis: [1, 0, 0], angle: -0.8 * eased(which, lights[which] ? 1 : 0) })
    if (wipes.length) {
      ship.move('part-switch-wiper', { axis: [1, 0, 0], angle: -0.8 * eased('wiper', wiper.on ? 1 : 0) })
      // Switched off, they go on until they lie at the side.
      const round = 2 * Math.PI
      const next = wiper.turn + dt * 4.2
      const home = Math.ceil(wiper.turn / round - 1e-6) * round
      wiper.still = wiper.on || wiper.turn < home - 1e-6 ? 0 : wiper.still + dt
      wiper.turn = wiper.on ? next : Math.min(next, home)
      const going = wiper.still ? -1 : Math.floor(wiper.turn / Math.PI + 1e-6) % 2
      if (going !== stroke && going >= 0) sounds.wipe(Math.PI / 4.2)
      stroke = going
      const angle = WIPER.most * Math.cos(wiper.turn)
      for (const name of wipes) ship.move(name, { axis: WIPER.out, angle })
      const [aside, lift] = [-WIPER.long * Math.sin(angle), WIPER.long * (1 - Math.cos(angle))]
      ship.move('part-wiper', { shift: WIPER.up.map((v, i) => v * lift + (i ? 0 : aside)) as Vector })
    }
    ship.move('part-volume', { axis: [0, 0, 1], angle: 0.9 - eased('volume', radio.loud) * 0.9 })
    ship.move('part-radio', { shift: [0, 0, 0.009 * eased('radio', radio.on ? 1 : 0)] })
    ship.move('part-needle-speed', { axis: FACE, angle: 2.1 - Math.min(1, Math.abs(going.knots) / 12) * 4.2 })
    const dial = (rpm: number) => 2.1 - (rpm / 2400) * 3.8
    ship.move('part-needle-engine', { axis: FACE, angle: dial(going.rpm[0]) })
    if (twin) ship.move('part-needle-engine-2', { axis: FACE, angle: dial(going.rpm[1]) })
    ship.move('part-compass', { axis: [0, 1, 0], angle: -going.heading })
    ship.move('part-minute', { axis: [0, 0, 1], angle: (going.hours % 1) * 2 * Math.PI })
    ship.move('part-hour', { axis: [0, 0, 1], angle: ((going.hours % 12) / 12) * 2 * Math.PI })
    ship.move('part-flag', { axis: [0, 1, 0], angle: wind })

    if (glide && (glide.done += dt / glide.secs) >= 1) glide = null
    const seat = spots.get(person.where)
    const [sy, cy, sp, cp] = [Math.sin(person.yaw), Math.cos(person.yaw), Math.sin(person.pitch), Math.cos(person.pitch)]
    let to: Vector
    if (person.doing === 'walk') to = [walker.at[0], walker.feet + walker.eyes, walker.at[2]]
    else if (person.doing === 'scope') {
      // The eyepiece swings round as the telescope turns.
      const at = model.parts.find((p) => p.name === 'part-telescope')!.at
      to = [at[0] + sy * cp * 0.55, at[1] - sp * 0.55, at[2] + cy * cp * 0.55]
    } else if (person.doing === 'swim') to = swims.eye
    else to = [seat!.at[0], seat!.at[1] + (person.doing === 'seat' ? SITTING : STANDING), seat!.at[2]]
    const e = glide ? glide.done * glide.done * (3 - 2 * glide.done) : 1
    eye = glide ? to.map((v, i) => glide!.from[i] + (v - glide!.from[i]) * e) as Vector : to

    const home = model.parts.find((p) => p.name === 'part-mug')!.at
    if (mug.held) {
      // In the right hand, low enough not to be in the way.
      const off = [0.2, -0.27, -0.42]
      const at: Vector = [eye[0] + cy * off[0] + sy * off[2], eye[1] + off[1] + 0.12 * Math.min(0, sp), eye[2] - sy * off[0] + cy * off[2]]
      ship.move('part-mug', { shift: at.map((v, i) => v - home[i]) as Vector, axis: [0, 1, 0], angle: person.yaw })
    } else ship.move('part-mug', { shift: mug.at.map((v, i) => v - home[i]) as Vector })
    ship.paint('drink', !mug.tea ? [0.74, 0.74, 0.7] : mug.what === 'coffee' ? [0.032, 0.013, 0.005] : [0.2, 0.085, 0.025])
  }

  person.yaw = spot('start').turn
  return {
    person, swims, drive, going, lights, wiper, radio, kettle, moka, open, aim, step, leave, mug, skip, added, knobs,
    /** Sits down there at once, however far off it is. */
    sit: (name: string) => take('seat', name),
    /** Goes back to where everyone starts. */
    restart() {
      leave()
      person.doing = 'walk'
      walker.put(...spot('start').at)
      person.yaw = spot('start').turn
      person.pitch = -0.05
    },
    get eye() {
      return eye
    },
    get gliding() {
      return glide !== null
    },
  }
}
export type Things = ReturnType<typeof createThings>
