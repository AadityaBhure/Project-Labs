/*
 * Someone who goes over the side: the fall, floating and swimming in the waves, and climbing back on board. The head
 * always stays above the water. Nothing here needs a browser.
 */

import { deckAt, halfAt, LENGTH } from '../../walking-on-deck/shared/hull.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'

const G = 9.81
/** The platform at the stern (the-boat/blender/deck.py): half its width, how far aft it reaches, and its top. */
export const PLATFORM = { half: 1.1, from: 7, to: 7.8, top: 0.34 }
/** Where someone stands on it, and how high the eyes then are. */
const STANDS: Vector = [0.5, 1.99, 7.45]
/** How far the eyes keep from anything solid. */
const ROOM = 0.42
/** The lowest that the eyes come above the water, m. */
const LOWEST = 0.23
const SWIM = 1
const HURRY = 1.6
/** Seconds between two strokes. */
const STROKE = 1.7
/** From how far off the platform can be reached. */
export const REACH = 1.4
const CLIMB = 3

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const soft = (t: number) => t * t * (3 - 2 * t)

/** The boat as the swimmer meets it. */
export interface Hull {
  /** Places and directions on board, and in the world. */
  place(at: Vector): Vector
  aboard(at: Vector): Vector
  out(way: Vector): Vector
  /** How fast a place on board moves through the world, m/s. */
  moves(at: Vector): Vector
}
export interface Sea {
  height(x: number, z: number): number
  /** How the water itself moves to and fro, m/s. */
  flows(x: number, z: number): [number, number]
}
export interface Strokes {
  ahead: number
  right: number
  hurry: boolean
}
export type Doing = 'aboard' | 'over' | 'falling' | 'swimming' | 'climbing'
export interface Sign {
  sign: 'plunge' | 'stroke' | 'out' | 'aboard'
  at: Vector
  hard: number
}

/** How far a place at this height is from being clear of the boat, and the shortest way out: aside, or past an end. */
function inside([x, y, z]: Vector, room: number): { by: number; way: Vector } | null {
  const wide = Math.abs(x)
  const side = Math.sign(x) || 1
  let best: { by: number; way: Vector } | null = null
  const consider = (half: number, from: number, to: number) => {
    const [aside, aft, fore] = [half + room - wide, to + room - z, z - from + room]
    if (aside <= 0 || aft <= 0 || fore <= 0) return
    const by = Math.min(aside, aft, fore)
    if (by > (best?.by ?? 0)) best = { by, way: by === aside ? [side, 0, 0] : by === aft ? [0, 0, 1] : [0, 0, -1] }
  }
  const s = Math.max(-1, Math.min(1, -z / (LENGTH / 2)))
  consider(halfAt(s, Math.max(-0.1, Math.min(deckAt(s), y))), -LENGTH / 2, LENGTH / 2)
  consider(PLATFORM.half, PLATFORM.from, PLATFORM.to)
  return best
}

/** How far someone has to go this way to be clear of the boat, or null if it is too far. */
export function overTheSide(eye: Vector, way: Vector): number | null {
  for (let far = 0.75; far < 2.3; far += 0.05) {
    if (!inside([eye[0] + way[0] * far, 0.4, eye[2] + way[2] * far], 0.3)) return far
  }
  return null
}
/** How far it is from here to the platform, over the water. */
export const toPlatform = ([x, , z]: Vector) => Math.hypot(Math.max(0, Math.abs(x) - PLATFORM.half), Math.max(0, z - PLATFORM.to, PLATFORM.from - z))

export function createSwimmer() {
  let doing: Doing = 'aboard'
  /** The eyes: in the world, or on board while the boat carries them. */
  let at: Vector = [0, 0, 0]
  let v: Vector = [0, 0, 0]
  let since = 0
  let from: Vector = [0, 0, 0]
  let to: Vector = [0, 0, 0]
  let secs = 1
  /** The eyes above the water: how high, and how fast that changes. */
  let high = 0
  let rises = 0
  let stroke = 0
  let path: Vector[] = []
  const heard: Sign[] = []

  /** A smooth way through all of the places. */
  function along(t: number): Vector {
    const n = path.length - 1
    const i = Math.min(n - 1, Math.floor(t * n))
    const u = t * n - i
    const [a, b, c, d] = [path[Math.max(0, i - 1)], path[i], path[i + 1], path[Math.min(n, i + 2)]]
    return [0, 1, 2].map((k) => b[k] + 0.5 * u * (c[k] - a[k] + u * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + u * (3 * (b[k] - c[k]) + d[k] - a[k])))) as Vector
  }

  function plunges(hull: Hull, level: number) {
    doing = 'swimming'
    heard.push({ sign: 'plunge', at: hull.aboard([at[0], level, at[2]]), hard: Math.min(1.2, Math.max(0.4, -v[1] / 6)) })
    since = stroke = 0
    high = Math.max(LOWEST, at[1] - level)
    rises = 0.4 * v[1]
  }
  /** A place on board, but never under the water. */
  function above(eye: Vector, hull: Hull, sea: Sea): Vector {
    const there = hull.place(eye)
    const least = sea.height(there[0], there[2]) + LOWEST
    return there[1] < least ? hull.aboard([there[0], least, there[2]]) : eye
  }

  return {
    heard,
    get doing() { return doing },
    get since() { return since },
    /** How fast the eyes move through the world, m/s. */
    get v() { return v },
    get at() { return at },
    /** Over the side, from where the eyes are on board. `far` is where it is clear. */
    goes(eye: Vector, way: Vector, far: number, thrown: boolean) {
      doing = 'over'
      since = 0
      secs = thrown ? 0.45 : 0.85
      from = [...eye]
      to = [eye[0] + way[0] * far, eye[1] + (thrown ? -0.1 : 0.15), eye[2] + way[2] * far]
    },
    climbs(hull: Hull) {
      doing = 'climbing'
      since = 0
      const eye = hull.aboard(at)
      const x = Math.max(-0.75, Math.min(0.75, eye[0]))
      const aside = eye[2] < PLATFORM.to && Math.abs(eye[0]) > PLATFORM.half
      // Arms on the edge, chest over it, a knee on it, and up.
      const edge: Vector = aside ? [Math.sign(eye[0]) * (PLATFORM.half + 0.16), 0.72, Math.max(7.3, eye[2])] : [x, 0.72, PLATFORM.to + 0.16]
      path = [eye, edge, [mix(edge[0], x, 0.8), 1.02, 7.5], [mix(x, STANDS[0], 0.6), 1.4, 7.46], STANDS]
      heard.push({ sign: 'out', at: edge, hard: 1 })
    },
    /** Back on board without climbing, as when someone starts again. */
    rest() {
      doing = 'aboard'
      heard.length = 0
    },
    /** Returns where the eyes are, on board. `yaw` is where they look, in the world. */
    step(dt: number, yaw: number, going: Strokes, hull: Hull, sea: Sea, wind: number): Vector {
      since += dt
      if (doing === 'over') {
        const t = Math.min(1, since / secs)
        // Up to the rail, over it, and off.
        const eye: Vector = [mix(from[0], to[0], t * t * (1.6 - 0.6 * t)), mix(from[1], to[1], soft(t)) + 0.3 * Math.sin(Math.PI * t), mix(from[2], to[2], t * t * (1.6 - 0.6 * t))]
        at = hull.place(eye)
        const level = sea.height(at[0], at[2])
        // In a storm the sea may come up to meet them.
        if (t === 1 || at[1] < level + LOWEST) {
          doing = 'falling'
          const [carried, off] = [hull.moves(eye), hull.out([to[0] - from[0], 0, to[2] - from[2]])]
          v = carried.map((c, i) => c + (0.9 * off[i]) / Math.hypot(...off)) as Vector
          v[1] += 0.2
          if (at[1] < level + LOWEST) plunges(hull, level)
        }
        return above(eye, hull, sea)
      }
      if (doing === 'climbing') {
        const t = Math.min(1, since / CLIMB)
        const eye = above(along(t * (1.35 - 0.35 * t * t * t)), hull, sea)
        at = hull.place(eye)
        if (t === 1) {
          doing = 'aboard'
          heard.push({ sign: 'aboard', at: eye, hard: 1 })
        }
        return eye
      }
      const level = sea.height(at[0], at[2])
      if (doing === 'falling') {
        v[1] -= G * dt
        at = at.map((c, i) => c + v[i] * dt) as Vector
        const there = sea.height(at[0], at[2])
        if (at[1] < there + LOWEST + 0.1) plunges(hull, there)
      } else {
        // ---------------------------------------------------------------- swimming, carried by the water
        const long = Math.hypot(going.ahead, going.right)
        const pace = ((going.hurry ? HURRY : SWIM) * Math.min(1, long)) / (long || 1)
        const before = stroke
        if (long) stroke += dt / (going.hurry ? STROKE * 0.72 : STROKE)
        if (long && Math.floor(stroke + 0.75) > Math.floor(before + 0.75)) heard.push({ sign: 'stroke', at: [0, 0, 0], hard: going.hurry ? 1 : 0.6 })
        // A pull with the arms, then a glide.
        const pulls = 1 + 0.28 * Math.sin(2 * Math.PI * stroke)
        const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
        // At the platform a hand holds on to its edge, unless they swim.
        const beside = hull.aboard(at)
        const holds = !long && toPlatform(beside) < REACH
        const [mx, , mz] = holds ? hull.moves(beside) : [0, 0, 0]
        const flow = holds ? [mx, mz] : sea.flows(at[0], at[2])
        const want = [(-s * going.ahead + c * going.right) * pace * pulls + flow[0], (-c * going.ahead - s * going.right) * pace * pulls + flow[1]]
        const soon = 1 - Math.exp(-dt / 0.55)
        v = [v[0] + (want[0] - v[0]) * soon, 0, v[2] + (want[1] - v[2]) * soon]
        at = [at[0] + v[0] * dt, at[1], at[2] + v[2] * dt]

        // Ripples too small for the boat to feel still reach the chin, so in a wind the head is held higher.
        const floats = 0.27 + Math.min(0.17, 0.011 * wind) + (long ? 0.035 * Math.sin(2 * Math.PI * stroke + 0.6) : 0.018 * Math.sin(since * 1.9))
        rises += ((floats - high) * 15 - rises * 3.4) * dt
        high += rises * dt
        if (high < LOWEST) {
          high = LOWEST
          rises = Math.max(0, rises)
        }
      }
      // The boat is in the way. Its side slides past, and the sea under it lifts both.
      const eye = hull.aboard(at)
      const hit = inside(eye, doing === 'falling' ? 0.25 : ROOM)
      if (hit) {
        const by = Math.min(hit.by, (hit.by > 0.6 ? 8 : 2.5) * dt)
        const push = hull.out(hit.way)
        at = [at[0] + push[0] * by, at[1], at[2] + push[2] * by]
      }
      if (doing === 'swimming') {
        const now = sea.height(at[0], at[2])
        v[1] = dt > 0 ? (now - level) / dt : 0
        at[1] = now + high
      }
      return hull.aboard(at)
    },
  }
}

// ---------------------------------------------------------------- losing one's balance

/** How far the deck may lean, or seem to lean, before someone at the rail goes over it: standing never, walking, and in a hurry. */
export const LEANS = { walking: 0.48, hurrying: 0.35 }
/**
 * Whether someone who moves along the rail loses their balance. `lean` is how steeply their weight pulls towards the
 * rail: sideways over down, as they feel it. It has to last more than half a second, so a jolt alone throws nobody, and
 * whoever stops at once is safe.
 */
export function createBalance() {
  let lost = 0
  return {
    /** 0 to 1: how close it is. */
    get near() { return Math.min(1, lost) },
    step(dt: number, lean: number, pace: number): boolean {
      const most = pace > 2 ? LEANS.hurrying : pace > 0.6 ? LEANS.walking : Infinity
      lost = lean > most ? lost + dt / 0.65 : Math.max(0, lost - dt / 0.25)
      if (lost < 1) return false
      lost = 0
      return true
    },
  }
}

// ---------------------------------------------------------------- the boat comes back

export interface Course {
  /** The heading to hold, both levers, and one ahead with one astern to turn on the spot: 1 turns to port. */
  course: number | null
  throttle: number
  twist: number
}
const STAYS: Course = { course: null, throttle: 0, twist: 0 }
/** How far from the swimmer she passes, on the side that the wind comes from: then she drifts towards them. */
const PASSES = 7
const around = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/**
 * The autopilot steers back to whoever is in the water: she turns on the spot, comes slowly, stops to windward, and
 * takes the engines out of gear before the propellers are near.
 */
export function createReturn() {
  let phase: 'no' | 'turns' | 'comes' | 'stops' = 'no'
  let side: [number, number] = [0, 0]
  let took = 0
  /** Seconds spent turning on the spot. A strong wind on her side can be too much for that; then she turns under way. */
  let turning = 0
  return {
    get phase() { return phase },
    get took() { return took },
    call(boat: { x: number; z: number }, who: [number, number], wind: { x: number; z: number }) {
      const [dx, dz] = [who[0] - boat.x, who[1] - boat.z]
      const far = Math.hypot(dx, dz) || 1
      side = [-dz / far, dx / far]
      if (side[0] * wind.x + side[1] * wind.z > 0) side = [-side[0], -side[1]]
      phase = 'turns'
      took = turning = 0
    },
    stop: () => (phase = 'no'),
    step(dt: number, boat: { x: number; z: number; heading: number; speed: number }, who: [number, number]): Course {
      if (phase === 'no') return STAYS
      took += dt
      const [px, pz] = [who[0] + side[0] * PASSES - boat.x, who[1] + side[1] * PASSES - boat.z]
      const far = Math.hypot(px, pz)
      const course = Math.atan2(-px, -pz)
      const off = around(course - boat.heading)
      // The propellers are five metres aft of the middle.
      const [sx, sz] = [boat.x + Math.sin(boat.heading) * 5, boat.z + Math.cos(boat.heading) * 5]
      if (Math.hypot(who[0] - sx, who[1] - sz) < 4.5) {
        phase = 'no'
        return STAYS
      }
      if (phase === 'turns') {
        turning += dt
        if (Math.abs(off) < 0.3 || turning > 14) phase = 'comes'
        else return { course: null, throttle: 0, twist: Math.sign(off) * Math.min(1, Math.abs(off) * 1.4) }
      }
      if (phase === 'comes') {
        // Slowing down takes its way.
        if (far < 5 + boat.speed ** 2 * 1.3 || (far < 16 && Math.abs(off) > 1.2)) phase = 'stops'
        else if (Math.abs(off) > 1.4 && turning < 14) phase = 'turns'
        else return { course, throttle: Math.max(Math.abs(off) > 0.5 ? 0.7 : 0.14, Math.min(0.6, (far - 8) / 60)), twist: 0 }
      }
      if (boat.speed > 0.5) return { course: null, throttle: -0.4, twist: 0 }
      phase = 'no'
      return STAYS
    },
  }
}
