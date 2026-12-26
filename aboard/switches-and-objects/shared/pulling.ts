/*
 * Doors, drawers, levers and wheels that are pulled with the mouse. A press holds on to the spot that was looked
 * at; from then on the mouse moves that spot the way it can go. To the side and up are as seen on the screen, and
 * drawing the mouse back also draws things nearer. Doors that are neither shut nor hooked open swing by themselves
 * as the boat leans.
 */

import type { Bench, Gaze } from '../../walking-on-deck/shared/show.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import { levers, TURNS } from '../../walking-on-deck/shared/things.ts'
import type { Ride } from './falling.ts'
import { around, turn } from './falling.ts'
import { cross, dot, long, minus } from './touching.ts'

interface Way {
  /** Where it goes from shut to open: a shift, or a turn about an axis through its own place. */
  shift?: Vector
  axis?: Vector
  angle?: number
  /** What it takes to move it, m/s2. */
  stiff: number
}
const WAYS: Record<string, Way> = {
  'door-port': { shift: [0, 0, 0.74], stiff: 0.75 }, 'door-starboard': { shift: [0, 0, 0.74], stiff: 0.75 }, drawer: { shift: [0, 0, -0.4], stiff: 1.6 },
  hatch: { axis: [1, 0, 0], angle: -1.8, stiff: 0.5 }, 'cupboard-1': { axis: [0, 1, 0], angle: -1.7, stiff: 0.22 }, 'cupboard-2': { axis: [0, 1, 0], angle: -1.7, stiff: 0.22 },
}
const LEVER: Way = { axis: [1, 0, 0], angle: -0.75, stiff: 0 }
/** Nearer to shut or open than this, the catch holds. */
const CATCH = 0.02

export function createPulling({ model, walker, things, sounds }: Bench) {
  const { open, drive, radio, knobs } = things
  /** How fast each moves, and whether it is on its way after a press. */
  const free = new Map([...open].map(([name, it]) => [name, { it, v: 0, going: false, way: WAYS[name], part: model.parts.find((p) => p.name === `part-${name}`)! }]))
  for (const { it } of free.values()) it.free = true

  let pulled: { name: string; part: string; at: Vector; spot: Vector; far: number; moved: number; want: number; since: number } | null = null
  let gaze: Gaze | null = null

  /** How a spot on something moves as it opens. */
  function moves(way: Way, spot: Vector, now: number): Vector {
    if (way.shift) return way.shift
    return cross(way.axis!, turn(around(way.axis!, way.angle! * now), spot)).map((v) => v * way.angle!) as Vector
  }
  const lever = (part: string) => levers({ ...drive, twist: 0 })[part.endsWith('2') ? 1 : 0]
  function setLever(part: string, to: number) {
    const both = levers({ ...drive, twist: 0 })
    const at = part.endsWith('2') ? 1 : 0
    const was = both[at]
    // The middle, out of gear, can be felt.
    both[at] = Math.abs(to) < 0.07 ? 0 : Math.min(1, Math.max(-1, to))
    if ((was === 0) !== (both[at] === 0)) sounds.click({ kind: 'lever', at: pulled?.at })
    drive.throttle = (both[0] + both[1]) / 2
    drive.apart = (both[1] - both[0]) / 2
  }
  const pulls = (name: string) => free.has(name) || name === 'throttle' || name.startsWith('wheel') || name === 'volume' || knobs.has(name)

  return {
    pulls,
    get name() {
      return pulled?.name ?? null
    },
    /** Takes hold of something, at the spot that is looked at. */
    hold(name: string, part: string, from: Vector, way: Vector, far: number) {
      const own = model.parts.find((p) => p.name === (free.has(name) ? `part-${name}` : part))!
      const at = from.map((v, i) => v + way[i] * far) as Vector
      const f = free.get(name)
      const now = f ? f.it.now : name === 'throttle' ? lever(part) : 0
      const w = f?.way ?? LEVER
      let spot = minus(at, own.at)
      if (w.shift) spot = [0, 0, 0]
      else if (!name.startsWith('wheel')) spot = turn(around(w.axis!, -w.angle! * now), spot)
      pulled = { name, part, at: own.at, spot, far, moved: 0, want: now, since: 0 }
    },
    /** Lets go. True if it was only a press. */
    release(): boolean {
      const was = pulled
      pulled = null
      return was !== null && was.moved < 0.025 && was.since < 0.4
    },
    /** A press opens or shuts something by itself. */
    send(name: string) {
      const f = free.get(name)
      if (f) f.going = true
    },
    move(right: number, down: number) {
      if (!pulled || !gaze) return
      const p = pulled
      p.moved += Math.hypot(right, down)
      // Not before it is clear that this is more than a press.
      if (p.moved < 0.025) return
      if (knobs.has(p.name)) return knobs.get(p.name)!(right - down)
      if (p.name === 'volume') {
        const was = Math.round(radio.loud * 5)
        radio.loud = Math.min(2, Math.max(0, radio.loud + 3 * (right - down)))
        if (Math.round(radio.loud * 5) !== was) sounds.click({ kind: 'knob', at: p.at })
        return
      }
      const f = free.get(p.name)
      const wheel = p.name.startsWith('wheel')
      const goes = wheel ? (cross([0, 0, 1], p.spot).map((v) => v * TURNS) as Vector) : moves(f?.way ?? LEVER, p.spot, f ? f.it.now : lever(p.part))
      const [x, y] = [dot(goes, gaze.right), dot(goes, gaze.up) + dot(goes, gaze.ahead)]
      const most = dot(goes, goes)
      const by = (p.far * (right * x - down * y)) / Math.max(x * x + y * y, 0.2 * most)
      if (wheel) {
        drive.course = null
        drive.wheel = Math.min(1, Math.max(-1, drive.wheel + 1.6 * by))
      } else p.want = Math.min(1, Math.max(f ? 0 : -1, p.want + by))
      if (p.name === 'throttle') setLever(p.part, p.want)
    },
    step(dt: number, now: Gaze, ride: Ride) {
      gaze = now
      if (pulled) {
        pulled.since += dt
        // Out of reach.
        if (long(minus(pulled.at, now.eye)) > 2.7) pulled = null
      }
      for (const [name, f] of free) {
        const { it, way, part } = f
        const door = name.startsWith('door')
        const was = it.now
        const blocked = door && walker.inside(walker.solid(name))
        if (pulled?.name === name && pulled.moved >= 0.025) {
          f.going = false
          f.v = Math.max(-4, Math.min(4, (pulled.want - it.now) * 16))
          it.to = it.now > 0.5 ? 1 : 0
        } else if (f.going) {
          const far = it.to - it.now
          const want = Math.sign(far) * Math.min(door || name === 'drawer' ? 2.2 : 1.9, Math.abs(far) * 9 + 0.15)
          f.v += (want - f.v) * (1 - Math.exp(-dt * 14))
          if (Math.abs(far) < 0.012) {
            f.going = false
            it.now = it.to
            f.v = 0
          }
        } else if (it.now > CATCH && it.now < 1 - CATCH || Math.abs(f.v) > 0.2) {
          // Its own weight, as the boat leans, less what holds it back.
          const middle = part.low.map((v, i) => (v + part.high[i]) / 2) as Vector
          const goes = moves(way, middle, it.now)
          const heavy = (dot(ride.down, goes) / dot(goes, goes)) * (way.shift ? 1 : 0.75)
          const rub = way.stiff / long(goes)
          if (Math.abs(f.v) < 1e-3 && Math.abs(heavy) < rub * 1.2) f.v = 0
          else {
            f.v += heavy * dt
            f.v -= Math.sign(f.v) * Math.min(Math.abs(f.v), rub * dt)
          }
        } else f.v = 0
        it.now += f.v * dt
        // Nobody is shut in.
        if (blocked && it.now < 0.45 && it.now < was) {
          it.now = Math.max(it.now, Math.min(was, 0.45))
          f.v = 0
          if (f.going) it.to = 1
        }
        if (it.now <= 0 || it.now >= 1) {
          const hard = Math.abs(f.v) * long(moves(way, part.high, it.now))
          it.now = Math.min(1, Math.max(0, it.now))
          if (hard > 0.12 && was !== it.now) sounds.strike(name === 'hatch' ? 'book' : 'wood', Math.min(1, 0.25 + hard * 0.5), { name, on: 'side', at: part.at, speed: hard })
          f.v = hard > 0.7 && pulled?.name !== name && !f.going ? -0.22 * f.v : 0
          f.going = false
        }
        if (!f.going && !pulled) it.to = it.now > 0.5 ? 1 : 0
        // Runners and hinges are heard a little while something moves.
        if (door && was !== it.now && Math.floor(was * 5) !== Math.floor(it.now * 5)) sounds.slide()
      }
    },
    /** How far out the drawer is, m, and each door aft, and how fast. */
    out: (name: string): [number, number] => {
      const { it, v, way } = free.get(name)!
      return [it.now * way.shift![2], v * way.shift![2]]
    },
    shut: (name: string) => free.get(name)!.it.now < 0.08,
  }
}
export type Pulling = ReturnType<typeof createPulling>
