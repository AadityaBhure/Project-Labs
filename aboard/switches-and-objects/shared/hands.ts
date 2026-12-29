/*
 * Two hands on board: everything loose can be picked up, turned over, set down and thrown, and lies, slides, rolls
 * and falls by its own weight when nobody holds it. This brings together the falling of things (falling.ts), what
 * they lie on (places.ts), what can be pulled (pulling.ts) and the light where they come to rest (probes.ts).
 */

import type { Bench, Gaze, Hands } from '../../walking-on-deck/shared/show.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Target } from '../../walking-on-deck/shared/things.ts'
import { enter } from '../../walking-on-deck/shared/walker.ts'
import { deckAt, halfAt, LENGTH } from '../../walking-on-deck/shared/hull.ts'
import type { DetailedModel } from '../../the-boat/shared/model.ts'
import type { Body, Feel, Fixed, Piece, Quaternion, Ride } from './falling.ts'
import { around, createFalling, createFixed, place, times, turn } from './falling.ts'
import { createPlaces, drawer } from './places.ts'
import type { Probes } from './probes.ts'
import { createPulling } from './pulling.ts'
import type { Shape } from './touching.ts'
import { along, cross, dot, long, minus } from './touching.ts'

const REACH = 1.95
/** What to call each kind of thing, by the start of its name. */
const NAMES: [string, string][] = [
  ['loose-cushion', 'the cushion'], ['loose-pillow', 'the pillow'], ['loose-lemon', 'the lemon'], ['loose-bowl', 'the bowl'], ['loose-magazine', 'the magazine'], ['loose-book', 'the book'],
  ['loose-binoculars', 'the binoculars'], ['loose-jar', 'the jar'], ['loose-bottle', 'the bottle'], ['loose-amber', 'the brown bottle'], ['loose-cup', 'the cup'], ['loose-pencil', 'the pencil'],
  ['loose-candle', 'the candle'], ['loose-phone', 'the phone'], ['loose-speaker', 'the speaker'], ['part-kettle', 'the kettle'], ['part-mug', 'the mug'],
  ['loose-pan', 'the frying pan'], ['loose-moka', 'the coffee pot'], ['loose-tray', 'the card tray'], ['loose-logbook', 'the logbook'],
]
const called = (name: string) => NAMES.find(([start]) => name.startsWith(start))?.[1] ?? 'it'
/** What stays on the water. The rest goes under. */
const FLOATS = /cushion|pillow|lemon|bottle|amber|pencil|candle|magazine|speaker|tray|logbook/
/** What the other hand can still do. */
const SPARE_HAND = /^(door|hatch|cupboard|drawer|switch|radio|volume|tuner|engine|horn|throttle)/
/** The cooker: where to look to light it, and where the kettle has to stand. */
const FIRE_AT: Vector = [-0.74, 0.3, -2.87]
const COOKER = { low: [-0.98, -0.12, -3.14] as Vector, high: [-0.45, 0.335, -2.58] as Vector }
const FIRE = { low: [-0.96, 0.25, -3.12] as Vector, high: [-0.48, 0.55, -2.6] as Vector }
/** How far glasses are held from the eyes, m. */
const GLASSES = 0.115
/** Tipped further than this, a mug spills. */
const UPRIGHT = Math.cos((62 * Math.PI) / 180)

const back = ([x, y, z, w]: Quaternion): Quaternion => [-x, -y, -z, w]
const unit = (v: Vector): Vector => {
  const l = long(v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
/** The turn that brings one direction to another. */
function towards(a: Vector, b: Vector): Quaternion {
  const c = cross(a, b)
  const w = 1 + dot(a, b)
  if (w < 1e-4) return [1, 0, 0, 0]
  const l = Math.hypot(...c, w)
  return [c[0] / l, c[1] / l, c[2] / l, w / l]
}
/** The boat's own turning, as four numbers. */
function quaternion(m: Float32Array): Quaternion {
  const w = Math.sqrt(Math.max(0, 1 + m[0] + m[4] + m[8])) / 2
  if (w > 0.1) return [(m[5] - m[7]) / (4 * w), (m[6] - m[2]) / (4 * w), (m[1] - m[3]) / (4 * w), w]
  const y = Math.sqrt(Math.max(0, 1 - m[0] + m[4] - m[8])) / 2
  return [(m[3] + m[1]) / (4 * y), y, (m[7] + m[5]) / (4 * y), (m[6] - m[2]) / (4 * y)]
}
/** How far along a line a shape is met. */
function strike(s: Shape, from: Vector, way: Vector, spare: number): number {
  const off = minus(from, s.at)
  const [o, w] = [s.axes.map((a) => dot(off, a)) as Vector, s.axes.map((a) => dot(way, a)) as Vector]
  const high = s.half.map((h) => h + spare) as Vector
  return enter(o, w, high.map((h) => -h) as Vector, high)
}

/** Something that went over the side. It is in the world now, not on board. */
interface Adrift {
  body: Body
  at: Vector
  v: Vector
  q: Quaternion
  w: Vector
  wet: boolean
  floats: boolean
}

/** Something with a screen, held up in front of the eyes to be used. */
export interface Gadget {
  /** Its part. The screen faces up when it lies flat, and the top of it points forward. */
  name: string
  up: boolean
  /** Held on its side. */
  wide: boolean
  /** Whether it can be turned on its side. */
  turns?: boolean
  /** How it is held, if not flat before the eyes. */
  lies?(gaze: Gaze): { at: Vector; q: Quaternion }
  /** Drawn so much smaller and nearer to the eyes, which looks the same but does not reach into a wall. */
  small?: number
  /** How far it has come up, 0 to 1. */
  lift?: number
  /** How far from the eyes, m. */
  far: number
  /** The finger moved by so many radians, to the right and down as seen. */
  slide(right: number, down: number): void
  /** The finger is at this place on it, m from its middle, to the right and up as it lies. */
  touch(right: number, up: number): boolean
  press(): void
  release(): void
  wheel(up: number): void
  /** The rest of what is in reach, with nothing held. */
  label: string
}

/** What a page can ask about a loose thing. */
export interface Lying {
  at: Vector
  q: Quaternion
  held: boolean
  /** Over the side. */
  away: boolean
}
export type AbleHands = Hands & { lying(name: string): Lying; cooks(name: string): boolean; readonly fire: boolean; readonly holds: string | null; drop(): void }

export function createHands(bench: Bench, probes: Probes, gadgets: Gadget[] = []): AbleHands {
  const { model, ship, walker, things, sounds, body: boat } = bench
  const { person, kettle, moka, mug } = things
  const parts = new Map(model.parts.map((p) => [p.name, p]))

  const fixed = createPlaces(model.boxes)
  const slides = drawer()
  const homes = slides.map((s) => [...s.at] as Vector)
  const doors = (['port', 'starboard'] as const).map((side) => {
    const s = walker.solid(`door-${side}`)
    const it = createFixed({ kind: 'box', at: s.at, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: s.half.map((h) => Math.max(h, 0.015)) as Vector }, 'wood')
    return { side, it, home: [...s.at] as Vector }
  })
  const lid = walker.solid('hatch')
  const cover = createFixed({ kind: 'box', at: lid.at, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: lid.half }, 'deck')
  /** Whoever walks here pushes things along with their legs, though not hard. */
  const legs: Fixed = createFixed({ kind: 'round', at: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0.17, 0.75, 0.17] }, 'person')
  legs.most = 45
  const falling = createFalling(fixed, [...slides, ...doors.map((d) => d.it), cover, legs])
  for (const p of (model as DetailedModel).parts) if (p.body) falling.add(p.name, p.at, p.body.mass, p.body.feel as Feel, p.body.pieces as Piece[])
  falling.rest()
  const at = (name: string) => falling.bodies.find((b) => b.name === name)!
  const [pot, cup, coffee] = [at('part-kettle'), at('part-mug'), at('loose-moka')]
  cup.gentle = at('loose-bowl').gentle = true
  things.skip.add('kettle').add('mug')
  const pulling = createPulling(bench)

  /** `there` once it has come to the hand. */
  let held: { body: Body; far: number; q: Quaternion; there: boolean } | null = null
  let gaze: Gaze = { eye: [0, 2, 0], ahead: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0] }
  let fire = false
  let turning = false
  let watching = false
  let horn = false
  /** What a press holds on to, and the line along which it was found. */
  let pressed: Target | null = null
  let line: [Vector, Vector] = [[0, 0, 0], [0, 0, -1]]
  let adrift: Adrift[] = []
  const ride: Ride = { down: [0, -9.81, 0], spin: [0, 0, 0], spinning: [0, 0, 0] }
  let was: { turn: Float32Array; v: Vector } | null = null
  let cost = 0
  /** How close things are looked at. */
  let leaning = 0
  /** The free pointer missed what is held up. */
  let missed = false

  const gadgetOf = (name: string | undefined) => gadgets.find((g) => g.name === name)
  /** What is held up now. */
  const using = () => (held && gadgets.length ? gadgets.find((g) => g.up && g.name === held!.body.name) : undefined)
  /** Held up, a gadget faces the eyes. */
  function raised(gadget: Gadget): { at: Vector; q: Quaternion } {
    if (gadget.lies) return gadget.lies(gaze)
    const { eye, ahead, right, up } = gaze
    const [x, z] = gadget.wide ? [up, right] : [right, up.map((v) => -v) as Vector]
    const y = ahead.map((v) => -v) as Vector
    return { at: along(eye, ahead, gadget.far), q: quaternion(new Float32Array([...x, ...y, ...z])) }
  }
  const facing = (): Quaternion => around([0, 1, 0], person.yaw)

  function pick(b: Body) {
    falling.stir(b)
    // Hands take things the right way up.
    const upright = b.feel === 'fruit' ? b.q : times(towards(turn(b.q, [0, 1, 0]), [0, 1, 0]), b.q)
    const gadget = gadgetOf(b.name)
    if (gadget) gadget.up = true
    held = { body: b, far: Math.min(0.85, Math.max(0.42, 0.36 + b.reach)), q: times(back(facing()), upright), there: false }
    sounds.strike(b.feel, 0.12, { name: b.name, at: b.at, on: 'hand', speed: 0.3 })
  }
  function drop(way?: Vector, hard = 0) {
    if (!held) return
    const b = held.body
    b.hand = null
    watching = turning = false
    const gadget = gadgetOf(b.name)
    if (gadget) gadget.up = false
    ship.hidden.delete(b.name)
    const fast = long(b.v)
    if (fast > 2.5) b.v = b.v.map((v) => (v * 2.5) / fast) as Vector
    if (way) {
      b.v = b.v.map((v, i) => v + way[i] * hard) as Vector
      b.w = b.w.map((v) => v + (Math.random() - 0.5) * 7) as Vector
    }
    held = null
  }
  const isTea = (b: Body) => b === cup && mug.tea > 0
  const stands = (b: Body) => !b.away && over(b.at, FIRE) && turn(b.q, [0, 1, 0])[1] > 0.9 && held?.body !== b
  /** Into the mug, from what is held. */
  function fill(what: 'tea' | 'coffee', from: { heat: number }, left: number) {
    Object.assign(mug, { tea: 5, what })
    from.heat = left
    sounds.pour({ at: cup.at })
  }
  const over = (p: Vector, { low, high }: { low: Vector; high: Vector }) => p.every((v, i) => v > low[i] && v < high[i])

  /** The nearest thing that stands in the way of a line. */
  function clear(from: Vector, way: Vector): number {
    let near = Infinity
    for (const f of fixed) near = Math.min(near, strike(f, from, way, 0))
    return near
  }

  function aim(from: Vector, way: Vector, other: Target | null): Target | null {
    line = [from, way]
    const gadget = using()
    if (gadget) {
      // The free pointer points; a pointer that was caught moves the finger instead.
      if (!document.pointerLockElement) {
        const { at, q } = raised(gadget)
        const facing = turn(q, [0, 1, 0])
        const t = dot(minus(at, from), facing) / (dot(way, facing) || 1)
        const spot = turn(back(q), minus(along(from, way, t), at))
        missed = !gadget.touch(spot[0], -spot[2])
      } else missed = false
      return null
    }
    if (person.doing === 'scope' || things.gliding || watching) return watching ? null : other
    const spare = other && SPARE_HAND.test(other.name) ? other : null
    if (held) {
      const b = held.body
      if (spare && !pulling.name) return spare
      const tea = b === pot && kettle.heat > 0.55
      if ((tea || (b === coffee && moka.heat >= 1)) && !mug.tea) {
        const far = Math.min(...cup.pieces.map((p) => strike(p, from, way, 0.05)))
        if (far < REACH) return { name: 'pour', part: cup.name, label: `Pour the ${tea ? 'tea' : 'coffee'}`, act: () => (tea ? fill('tea', kettle, kettle.heat - 0.3) : fill('coffee', moka, 0)) }
      }
      const label = b === cup && mug.tea ? `Your ${mug.what}. E to take a sip, click to put it down` : b.name === 'loose-binoculars' ? 'E to look through the binoculars, click to put them down' : gadgetOf(b.name)?.label ?? `Let go of ${called(b.name)}`
      return { name: 'held', label, act: () => drop() }
    }
    const block = clear(from, way) + 0.05
    let best: { body: Body; far: number } | null = null
    for (const b of falling.bodies) {
      if (b.away) continue
      const off = minus(b.at, from)
      const l = dot(off, way)
      if (l < -b.reach || l > REACH + b.reach || dot(off, off) - l * l > (b.reach + 0.03) ** 2) continue
      for (const p of b.pieces) {
        const far = strike(p, from, way, 0.012)
        if (far < REACH && far < block && far < (best?.far ?? Infinity)) best = { body: b, far }
      }
    }
    if (best && !(other?.small && other.far! < best.far)) {
      const b = best.body
      const label = isTea(b) ? `Pick up your ${mug.what}` : `Pick up ${called(b.name)}${b === coffee && moka.heat ? (moka.heat < 1 ? '. The coffee is not ready yet' : '. The coffee is ready') : ''}`
      return { name: 'loose', part: b.name, label, far: best.far, act: () => pick(b) }
    }
    const cooker = enter(from, way, COOKER.low, COOKER.high)
    if (cooker < REACH && cooker < block && !(other?.small && other.far! < cooker)) {
      return {
        name: 'cooker', label: fire ? 'Turn the cooker off' : 'Light the cooker', act: () => {
          fire = !fire
          sounds.click({ kind: 'knob', name: 'cooker', at: FIRE_AT })
          if (fire) sounds.sip({ name: 'cooker', at: FIRE_AT })
        },
      }
    }
    return other
  }

  function overboard(b: Body) {
    const m = ship.pose.turn
    const out = (v: Vector): Vector => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]
    const own = out(along(b.v, cross(ride.spin, b.at), 1))
    b.away = true
    adrift.push({
      body: b, at: along(ship.pose.at as Vector, out(b.at), 1), v: along([boat.vx, boat.vy, boat.vz], own, 1), q: times(quaternion(m), b.q), w: out(b.w),
      wet: false, floats: FLOATS.test(b.name),
    })
  }
  /** Out in the world: through the air, then on the water or under it. */
  function drift(dt: number, near: (p: Vector) => number) {
    const m = ship.pose.turn
    const inwards = (v: Vector): Vector => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
    const turned = back(quaternion(m))
    const wind = bench.wind()
    adrift = adrift.filter((a) => {
      const sea = bench.water(a.at[0], a.at[2])
      const deep = sea - a.at[1]
      if (deep > 0 && !a.wet) {
        a.wet = true
        sounds.splash(Math.min(1, 0.25 + a.body.mass * 0.5) * near(a.body.at), { name: a.body.name, mass: a.body.mass, at: a.body.at, speed: long(a.v) })
      }
      if (deep > 0) {
        // Half under, a floating thing is in balance.
        const lift = a.floats ? 9.81 * Math.min(2.4, 1 + deep / Math.max(0.03, 0.5 * a.body.reach)) : 7.6
        const slow = Math.exp(-dt * 3.2)
        const pace = [wind.x * 0.02, 0, wind.z * 0.02]
        a.v[1] += (lift - 9.81) * dt
        a.v = a.v.map((v, i) => pace[i] + (v - pace[i]) * slow) as Vector
        // Flat things lie flat on the water, and bottles on their side.
        const { shape } = a.body.own[0]
        const thin = shape.kind === 'round' ? 1 : shape.half.indexOf(Math.min(...shape.half))
        const axis = turn(a.q, shape.axes[thin])
        const to: Vector = shape.kind === 'round' ? unit([axis[0], 0, axis[2]]) : [0, Math.sign(axis[1]) || 1, 0]
        const right = shape.kind === 'ball' ? 0 : 9
        a.w = along(a.w, cross(axis, to), right * dt).map((w) => w * Math.exp(-dt * 1.8)) as Vector
      } else a.v[1] -= 9.81 * dt
      a.at = along(a.at, a.v, dt)
      const spin = long(a.w)
      if (spin > 1e-3) a.q = times(around(unit(a.w), spin * dt), a.q)
      a.body.at = inwards(minus(a.at, ship.pose.at as Vector))
      a.body.q = times(turned, a.q)
      if (deep < 4 && long(a.body.at) < 160) return true
      ship.hidden.add(a.body.name)
      return false
    })
  }

  /** How the boat moves, from where she was a moment ago. */
  function feel(dt: number) {
    const m = ship.pose.turn
    const v: Vector = [boat.vx, boat.vy, boat.vz]
    if (was && dt > 0) {
      const p = was.turn
      const r = (i: number, j: number) => p[3 * i] * m[3 * j] + p[3 * i + 1] * m[3 * j + 1] + p[3 * i + 2] * m[3 * j + 2]
      const spin = [(r(2, 1) - r(1, 2)) / (2 * dt), (r(0, 2) - r(2, 0)) / (2 * dt), (r(1, 0) - r(0, 1)) / (2 * dt)] as Vector
      const soon = 1 - Math.exp(-dt / 0.05)
      const pull = v.map((n, i) => (i === 1 ? -9.81 : 0) - Math.max(-11, Math.min(11, (n - was!.v[i]) / dt))) as Vector
      const down: Vector = [0, 3, 6].map((c) => m[c] * pull[0] + m[c + 1] * pull[1] + m[c + 2] * pull[2]) as Vector
      for (let i = 0; i < 3; i++) {
        const more = Math.max(-4, Math.min(4, (spin[i] - ride.spin[i]) / dt))
        ride.spinning[i] += (more - ride.spinning[i]) * soon
        ride.spin[i] = spin[i]
        ride.down[i] += (down[i] - ride.down[i]) * soon
      }
    }
    was = { turn: m.slice(), v }
  }

  function step(dt: number, now: Gaze) {
    gaze = now
    const from = performance.now()
    feel(dt)
    pulling.step(dt, gaze, ride)
    const near = (p: Vector) => {
      const off = minus(p, gaze.eye)
      return 1 / (1 + 0.5 * dot(off, off))
    }

    // ---------------------------------------------------------------- what moves by hand or foot

    const [out, fast] = pulling.out('drawer')
    slides.forEach((s, i) => {
      place(s, [homes[i][0], homes[i][1], homes[i][2] + out])
      s.v = [0, 0, fast]
    })
    for (const { side, it, home } of doors) {
      const [far, speed] = pulling.out(`door-${side}`)
      place(it, [home[0], home[1], home[2] + far])
      it.v = [0, 0, speed]
    }
    cover.on = pulling.shut('hatch')
    legs.on = person.doing === 'walk' && !things.gliding
    const stand: Vector = [walker.at[0], walker.feet + 0.78, walker.at[2]]
    const step = minus(stand, legs.at)
    legs.v = dt > 0 && long(step) < 0.4 ? (step.map((v) => v / dt) as Vector) : [0, 0, 0]
    legs.v[1] = 0
    place(legs, stand)

    const up = using()
    for (const g of gadgets) {
      const [was, to] = [g.lift ?? 0, g === up ? 1 : 0]
      g.lift = was + Math.sign(to - was) * Math.min(Math.abs(to - was), dt / 0.28)
    }
    leaning += ((things.knobs.size && pulling.name && (things.knobs.has(pulling.name) || pulling.name === 'volume') ? 1 : 0) - leaning) * (1 - Math.exp(-dt / 0.16))
    if (held) {
      const { body: b, far } = held
      if (person.doing === 'scope' || b.away) drop()
      else {
        // Not through walls: nearer, if something is in the way.
        const room = Math.max(0.3, Math.min(far, clear(gaze.eye, gaze.ahead) - 0.6 * b.reach))
        const low = watching ? 0 : -0.13
        const to = gaze.eye.map((v, i) => v + gaze.ahead[i] * (watching ? GLASSES : room) + gaze.up[i] * low + gaze.right[i] * (watching ? 0 : 0.07)) as Vector
        b.hand = { at: to, q: times(facing(), held.q) }
        falling.wake(b)
        const off = long(minus(b.at, to))
        held.there ||= off < 0.2
        // Caught behind something.
        if (off > (held.there ? 1.1 : 2.4)) drop()
      }
    }

    falling.step(dt, ride)

    // ---------------------------------------------------------------- over the side

    for (const b of falling.bodies) {
      if (b.away || b.hand) continue
      const [x, y, f] = [Math.abs(b.at[0]), b.at[1], -b.at[2]]
      const s = Math.max(-1, Math.min(1, f / (LENGTH / 2)))
      const outside = f < -7.02 ? x > 1.25 || f < -7.95 : x > halfAt(s, Math.min(y, deckAt(s))) + 0.14 || f > 7.1
      if (outside) overboard(b)
    }
    drift(dt, near)

    // ---------------------------------------------------------------- where everything is drawn, and in what light

    for (const b of falling.bodies) {
      if (b.away && ship.hidden.has(b.name)) continue
      const m = ship.matrices.get(b.name)!
      let { at, q } = b
      const gadget = gadgetOf(b.name)
      const lift = gadget?.lift ?? 0
      let size = 1
      if (gadget && lift > 0) {
        // In front of the eyes it is as steady as they are.
        const to = raised(gadget)
        const e = lift * lift * (3 - 2 * lift)
        const sign = q.reduce((sum, v, i) => sum + v * to.q[i], 0) < 0 ? -1 : 1
        at = at.map((v, i) => v + (to.at[i] - v) * e) as Vector
        q = q.map((v, i) => v + (sign * to.q[i] - v) * e) as Quaternion
        const n = Math.hypot(...q)
        q = q.map((v) => v / n) as Quaternion
        size = 1 - e * (1 - (gadget.small ?? 1))
        at = along(gaze.eye, minus(at, gaze.eye), size)
      }
      const [x, y, z] = ([[size, 0, 0], [0, size, 0], [0, 0, size]] as Vector[]).map((a) => turn(q, a))
      const h = b.heart
      m.set([...x, 0, ...y, 0, ...z, 0, at[0] - x[0] * h[0] - y[0] * h[1] - z[0] * h[2], at[1] - x[1] * h[0] - y[1] * h[1] - z[1] * h[2], at[2] - x[2] * h[0] - y[2] * h[1] - z[2] * h[2], 1])
      const moved = Math.min(1, Math.max(0, (long(minus(along(b.at, h, -1), parts.get(b.name)!.at)) - 0.1) / 0.25))
      if (!moved) ship.elsewhere?.delete(b.name)
      else {
        let light = ship.elsewhere?.get(b.name)
        if (!light) ship.elsewhere?.set(b.name, (light = new Float32Array(12)))
        probes.at(b.at, light!)
        light![3] = moved
      }
    }

    // ---------------------------------------------------------------- the kettle, the tea and what is heard

    kettle.on = fire && stands(pot)
    moka.on = fire && stands(coffee)
    moka.heat = moka.on ? Math.min(1, moka.heat + dt / 22) : moka.heat < 1 ? Math.max(0, moka.heat - dt / 120) : coffee.away || turn(coffee.q, [0, 1, 0])[1] < 0.2 ? 0 : 1
    if (!kettle.on) kettle.heat = Math.max(0, kettle.heat - dt / 240)
    if (mug.tea && (cup.away || turn(cup.q, [0, 1, 0])[1] < UPRIGHT)) {
      mug.tea = 0
      sounds.splash(0.12 * near(cup.at), { name: 'tea', at: cup.at })
    }
    const hits = falling.hits.splice(0).map((h) => ({ ...h, loud: Math.min(1, h.hard / 3.2) * Math.min(1.1, 0.45 + 0.5 * h.body.mass ** 0.4) * near(h.at) * (h.feel === 'soft' ? 0.35 : 1) }))
    hits.sort((a, b) => b.loud - a.loud)
    for (const h of hits.slice(0, 3)) if (h.loud > 0.01) sounds.strike(h.body.feel, h.loud, { name: h.body.name, on: h.other ?? h.feel, at: h.at, speed: h.hard, mass: h.body.mass })
    sounds.level('rub', Math.min(0.07, dt > 0 ? (falling.rubbed(gaze.eye) / Math.max(1, dt * 120)) * 3 : 0), undefined, falling.loudest)
    sounds.level('flame', fire ? 1 : 0)
    cost += (performance.now() - from - cost) * 0.02
  }

  return {
    aim, step,
    pulls: (target) => !!using() || !!target && !held && (pulling.pulls(target.name) || target.name === 'horn'),
    press(target) {
      if (watching) return true
      const gadget = using()
      if (gadget) {
        if (missed) gadget.up = false
        else gadget.press()
        return true
      }
      if (!target?.act && target?.name !== 'throttle') return false
      if (target.name === 'horn') {
        horn = true
        sounds.blow(true)
        return true
      }
      if (!pulling.pulls(target.name) || target.far === undefined) return false
      pulling.hold(target.name, target.part ?? `part-${target.name}`, ...line, target.far)
      pressed = target
      return true
    },
    release() {
      for (const g of gadgets) g.release()
      if (horn) sounds.blow(false)
      horn = false
      const target = pressed
      pressed = null
      if (pulling.release() && target?.act) {
        target.act()
        pulling.send(target.name)
      }
    },
    move(right, down) {
      const gadget = using()
      if (gadget) {
        if (document.pointerLockElement) gadget.slide(right, down)
        return true
      }
      if (held && turning) {
        // As if the hand rolled it: about the axis up the screen, and the one across it.
        const upright: Vector = [0, 1, 0]
        held.q = times(times(around(upright, right * 2.2), around([1, 0, 0], down * 2.2)), held.q)
        const n = Math.hypot(...held.q)
        held.q = held.q.map((v) => v / n) as Quaternion
        return true
      }
      if (!pulling.name) return false
      pulling.move(right, down)
      return true
    },
    wheel(up) {
      if (!held) return false
      const gadget = using()
      if (gadget) {
        gadget.wheel(up)
        return true
      }
      held.far = Math.min(1.25, Math.max(0.34, held.far + up * 0.07))
      return true
    },
    throws() {
      if (!held || watching) return
      const hard = Math.min(8, 6.2 / Math.sqrt(0.25 + held.body.mass))
      drop(unit(along(gaze.ahead, gaze.up, 0.16)), hard)
    },
    key(code, down) {
      const gadget = gadgetOf(held?.body.name)
      if (down && gadget) {
        if (code === 'KeyE' || (code === 'Space' && gadget.up)) {
          gadget.up = !gadget.up
          return true
        }
        if (code === 'KeyR' && gadget.up) {
          if (gadget.turns) gadget.wide = !gadget.wide
          return true
        }
      }
      if (code === 'KeyR') {
        turning = down && held !== null
        return held !== null
      }
      if (!down || !held) return false
      if (code === 'KeyF') {
        this.throws()
        return true
      }
      if (code === 'KeyE' && isTea(held.body)) {
        mug.tea--
        sounds.sip()
        return true
      }
      if ((code === 'KeyE' || (code === 'Space' && watching)) && held.body.name === 'loose-binoculars') {
        watching = !watching
        if (watching) ship.hidden.add(held.body.name)
        else ship.hidden.delete(held.body.name)
        return true
      }
      return false
    },
    get steers() {
      return pulling.name?.startsWith('wheel') ?? false
    },
    get closer() {
      if (watching) return 7
      // As far as a page without glasses sees: a little closer for a screen, and more for small print.
      const lift = Math.max(0, ...gadgets.map((g) => g.lift ?? 0))
      const more = Math.max(0.3 * lift * lift * (3 - 2 * lift), 0.85 * leaning)
      return more > 1e-3 ? 0.76 + more : null
    },
    get busy() {
      return !!using()
    },
    lying(name) {
      const b = at(name)
      return { at: b.at, q: b.q, held: held?.body === b, away: b.away }
    },
    /** Whether it stands on the lit cooker. */
    cooks: (name) => fire && stands(at(name)),
    get fire() { return fire },
    get holds() { return held?.body.name ?? null },
    buttons: [['Put everything back', () => {
      drop()
      for (const a of adrift) a.body.away = false
      adrift = []
      for (const b of falling.bodies) ship.hidden.delete(b.name)
      falling.tidy()
      mug.tea = 0
      kettle.heat = moka.heat = 0
      fire = false
    }]],
    keys: [['Hold and drag', 'pull doors, drawers, levers and the wheel'], ['F or right button', 'throw what you hold'], ['R and mouse', 'turn it over'], ['Mouse wheel', 'nearer or farther']],
    drop: () => drop(),
    details: () => [`Loose things: ${falling.bodies.length}, ${falling.bodies.filter((b) => !b.asleep && !b.away).length} moving, ${falling.contacts} places where they touch, ${cost.toFixed(2)} ms of the processor`],
    ...(import.meta.env.DEV ? { falling, ride, pulling, pick, raised, inHand: () => held, overboard: () => adrift } : {}),
  }
}
