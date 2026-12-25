/*
 * Things that slide, roll, topple and fall on a moving boat.
 *
 * All of it is worked out in the boat's own directions (right, up, back). On board a boat that rolls and heaves,
 * "down" leans over and grows heavier and lighter, and that is all that has to be told here: how the boat turns,
 * and which way and how hard things are pulled. Where things touch, small pushes are shared out again and again
 * until none sinks into another, and each push allows only so much friction (Catto, 2005).
 */

import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Shape, Touch } from './touching.ts'
import { along, cross, dot, long, minus, touching } from './touching.ts'

/** What something is made of, for how it slides, rolls, bounces and sounds. */
export type Feel = 'soft' | 'china' | 'fruit' | 'paper' | 'book' | 'rubber' | 'glassy' | 'metal' | 'wood' | 'deck' | 'person'

/** Grip, bounce, and how hard it is to keep rolling. Two that meet share their grip. */
const FEELS: Record<Feel, [grip: number, bounce: number, drag: number]> = {
  soft: [0.75, 0.05, 0.1], china: [0.36, 0.22, 0.012], fruit: [0.45, 0.35, 0.03], paper: [0.38, 0, 0], book: [0.45, 0.05, 0],
  rubber: [0.7, 0.2, 0.05], glassy: [0.3, 0.2, 0.01], metal: [0.32, 0.18, 0.012], wood: [0.42, 0.15, 0.06], deck: [0.7, 0.1, 0], person: [0.3, 0, 0],
}
const STEP = 1 / 120
const ROUNDS = 10
/** Overlap that is left alone, m. */
const SLOP = 0.0006

/** One piece of the rough shape as Blender wrote it, seen from the part's own place. */
export interface Piece {
  shape: 'box' | 'round' | 'ball'
  at: Vector
  half?: Vector | number
  axes?: [Vector, Vector, Vector]
  axis?: Vector
  radius?: number
}

/** Something fixed to the boat, or moved by someone: it pushes, and is not pushed back. */
export interface Fixed extends Shape {
  feel: Feel
  on: boolean
  /** How fast it moves. */
  v: Vector
  /** The most it can push with, N. */
  most: number
  low: Vector
  high: Vector
}

export type Quaternion = [number, number, number, number]
export interface Body {
  name: string
  index: number
  mass: number
  feel: Feel
  /** Its middle of mass, and where that is seen from the part's own place. */
  at: Vector
  heart: Vector
  q: Quaternion
  v: Vector
  w: Vector
  pieces: Shape[]
  asleep: boolean
  /** Not on board: nothing moves it here. */
  away: boolean
  home: { at: Vector; q: Quaternion }
  /** Carried with care, because of what is in it. */
  gentle: boolean
  /** Where a hand wants it. */
  hand: { at: Vector; q: Quaternion } | null
  /** Seconds that it has hardly moved, and since it last made a sound. */
  still: number
  quiet: number
  touched: number
  own: { shape: Shape; at: Vector }[]
  inertia: number[]
  /** The same, turned as the body is. */
  turned: number[]
  near: Fixed[]
  looked: Vector
  reach: number
  /** Which way was down when it fell asleep. */
  down: Vector
  /** How far down has leaned over, to each of eight sides, without moving it, and where that was. */
  stood: number[]
  since: Vector
  push: Vector
  twist: Vector
  one: number
}

/** How the boat moves under it all, in its own directions. */
export interface Ride {
  /** Weight per kilogram at the boat's middle: gravity less what the boat's own heaving takes from it. */
  down: Vector
  /** How it turns, and how that changes, in radians a second. */
  spin: Vector
  spinning: Vector
}

export interface Hit {
  body: Body
  /** What it met, if that can move too. */
  other?: string
  feel: Feel
  /** How fast they met, m/s. */
  hard: number
  at: Vector
}

/** One direction in which two things push each other: how it moves and turns them, worked out once. */
interface Row {
  way: Vector
  /** Turning by the push, and what that does to the turning of each. */
  tb: Vector
  ib: Vector
  ta: Vector
  ia: Vector
  mass: number
  sum: number
}
interface Contact extends Touch {
  a: Body | null
  b: Body
  fixed: Fixed | null
  key: number
  grip: number
  /** Speed wanted along the way they are pushed. */
  want: number
  bias: number
  /** The push itself, then two ways along the surface. */
  rows: [Row, Row, Row]
  /** How fast the fixed thing moves along each. */
  carried: Vector
  pushed: number
  most: number
}
const NONE: Vector = [0, 0, 0]

export const turn = ([x, y, z, w]: Quaternion, v: Vector): Vector => {
  const t = cross([x, y, z], v).map((c) => 2 * c) as Vector
  const u = cross([x, y, z], t)
  return [v[0] + w * t[0] + u[0], v[1] + w * t[1] + u[1], v[2] + w * t[2] + u[2]]
}
export const times = (a: Quaternion, b: Quaternion): Quaternion => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
export const around = (axis: Vector, angle: number): Quaternion => {
  const s = Math.sin(angle / 2)
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]
}
const by = (m: number[], v: Vector): Vector => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
function inverse(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m
  const [A, B, C] = [e * i - f * h, c * h - b * i, b * f - c * e]
  const n = a * A + d * B + g * C
  return [A, B, C, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((v) => v / n)
}
const add = (to: Vector, v: Vector, k: number) => {
  to[0] += v[0] * k
  to[1] += v[1] * k
  to[2] += v[2] * k
}

export function shapeOf(p: Piece): Shape {
  if (p.shape === 'ball') return { kind: 'ball', at: p.at, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [p.radius!, p.radius!, p.radius!], reach: p.radius! }
  if (p.shape === 'box') return { kind: 'box', at: p.at, axes: p.axes!, half: p.half as Vector, reach: long(p.half as Vector) }
  const one = cross(p.axis!, Math.abs(p.axis![1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])
  const x = one.map((v) => v / long(one)) as Vector
  return { kind: 'round', at: p.at, axes: [x, p.axis!, cross(x, p.axis!)], half: [p.radius!, p.half as number, p.radius!], reach: Math.hypot(p.radius!, p.half as number) }
}

export function createFixed(shape: Omit<Shape, 'reach'>, feel: Feel = 'deck'): Fixed {
  const it: Fixed = { ...shape, reach: long(shape.half), feel, on: true, v: [0, 0, 0], most: Infinity, low: [0, 0, 0], high: [0, 0, 0] }
  place(it, it.at)
  return it
}
/** Moves something fixed, and finds the box around it again. */
export function place(it: Fixed, at: Vector): void {
  it.at = at
  for (let i = 0; i < 3; i++) {
    const wide = it.kind === 'round' ? Math.abs(it.axes[1][i]) * it.half[1] + it.half[0] * Math.sqrt(Math.max(0, 1 - it.axes[1][i] ** 2)) : it.axes.reduce((sum, a, k) => sum + Math.abs(a[i]) * it.half[k], 0)
    it.low[i] = at[i] - wide
    it.high[i] = at[i] + wide
  }
}

export function createFalling(fixed: Fixed[], moving: Fixed[]) {
  const bodies: Body[] = []
  let contacts: Contact[] = []
  const hits: Hit[] = []
  let rubbing = 0
  let ear: Vector = [0, 0, 0]
  /** What of that was heard most, where, and how fast it went. */
  let loudest = { much: 0, name: '', at: [0, 0, 0] as Vector, speed: 0 }
  let left = 0

  function addBody(name: string, at: Vector, mass: number, feel: Feel, pieces: Piece[]): Body {
    const shapes = pieces.map(shapeOf)
    const sizes = shapes.map((s) => (s.kind === 'box' ? 8 * s.half[0] * s.half[1] * s.half[2] : s.kind === 'ball' ? 4.19 * s.half[0] ** 3 : 2 * Math.PI * s.half[0] ** 2 * s.half[1]))
    const all = sizes.reduce((a, b) => a + b)
    const heart = shapes.reduce((sum, s, i) => along(sum, s.at, sizes[i] / all), [0, 0, 0] as Vector)
    const m = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    shapes.forEach((s, i) => {
      const part = (mass * sizes[i]) / all
      const [x, y, z] = s.half.map((h) => h * h)
      const own = s.kind === 'ball' ? [0.4 * x, 0.4 * x, 0.4 * x] : s.kind === 'box' ? [(y + z) / 3, (x + z) / 3, (x + y) / 3] : [x / 4 + y / 3, x / 2, x / 4 + y / 3]
      const off = minus(s.at, heart)
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[3 * r + c] += part * (s.axes.reduce((sum, a, k) => sum + own[k] * a[r] * a[c], 0) + (r === c ? dot(off, off) : 0) - off[r] * off[c])
    })
    // Nothing turns so easily about one axis that the sums cannot keep up.
    const most = Math.max(m[0], m[4], m[8])
    for (const i of [0, 4, 8]) m[i] += 0.008 * most
    const body: Body = {
      name, index: bodies.length, mass, feel, heart, at: along(at, heart, 1), q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0], pieces: shapes.map((s) => ({ ...s })), asleep: true, away: false, home: { at: along(at, heart, 1), q: [0, 0, 0, 1] }, hand: null, gentle: false,
      still: 9, quiet: 0, touched: 0, own: shapes.map((s) => ({ shape: s, at: minus(s.at, heart) })), inertia: inverse(m), turned: [], near: [], looked: [1e9, 0, 0],
      reach: Math.max(...shapes.map((s) => long(minus(s.at, heart)) + s.reach)), down: [0, -9.81, 0], stood: new Array<number>(8).fill(0), since: along(at, heart, 1), push: [0, 0, 0], twist: [0, 0, 0], one: 1 / mass,
    }
    settle(body)
    bodies.push(body)
    return body
  }
  /** Brings the pieces to where the body is. */
  function settle(b: Body) {
    const axes = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vector[]).map((a) => turn(b.q, a))
    const to = (v: Vector): Vector => [axes[0][0] * v[0] + axes[1][0] * v[1] + axes[2][0] * v[2], axes[0][1] * v[0] + axes[1][1] * v[1] + axes[2][1] * v[2], axes[0][2] * v[0] + axes[1][2] * v[1] + axes[2][2] * v[2]]
    b.own.forEach(({ shape, at }, i) => {
      b.pieces[i].at = along(b.at, to(at), 1)
      b.pieces[i].axes = shape.axes.map(to) as Shape['axes']
    })
    const m = b.inertia
    const half = [0, 1, 2].map((r) => [0, 1, 2].map((c) => axes[0][r] * m[c] + axes[1][r] * m[3 + c] + axes[2][r] * m[6 + c]))
    b.turned = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => half[r][0] * axes[0][c] + half[r][1] * axes[1][c] + half[r][2] * axes[2][c]))
  }
  function wake(b: Body) {
    b.asleep = false
    b.still = 0
    b.stood.fill(0)
  }
  /** To which of eight sides down leans, and how far, as a slope. */
  const lean = (d: Vector): [number, number] => [Math.floor(((Math.atan2(d[2], d[0]) / Math.PI + 1) * 4 + 0.5) % 8), Math.hypot(d[0], d[2]) / Math.max(1, -d[1])]
  /** Wakes everything that may lean on it. */
  function stir(b: Body) {
    wake(b)
    for (const o of bodies) if (o.asleep && !o.away && long(minus(o.at, b.at)) < o.reach + b.reach + 0.01) stir(o)
  }

  const found: Touch[] = []
  const before = new Map<number, Contact[]>()
  function meet(a: Body | null, piece: Shape, f: Fixed | null, b: Body, mine: Shape, margin: number, h: number) {
    found.length = 0
    touching(piece, mine, margin, found)
    for (const t of found) {
      const awake = a && !a.asleep ? a : null
      const [ra, rb] = [awake ? minus(t.at, awake.at) : NONE, minus(t.at, b.at)]
      const one = cross(t.way, Math.abs(t.way[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0])
      const l = long(one)
      const x: Vector = [one[0] / l, one[1] / l, one[2] / l]
      const two = cross(t.way, x)
      const [fa, fb] = [FEELS[a ? a.feel : f!.feel], FEELS[b.feel]]
      const row = (d: Vector): Row => {
        const tb = cross(rb, d)
        const ib = by(b.turned, tb)
        let k = b.one + dot(tb, ib)
        let [ta, ia] = [NONE, NONE]
        if (awake) {
          ta = cross(ra, d)
          ia = by(awake.turned, ta)
          k += awake.one + dot(ta, ia)
        }
        return { way: d, tb, ib, ta, ia, mass: 1 / k, sum: 0 }
      }
      const rows: Contact['rows'] = [row(t.way), row(x), row(two)]
      const c: Contact = {
        ...t, a: awake, b, fixed: f, key: (a ? a.index : -1) * 1000 + b.index, grip: Math.sqrt(fa[0] * fb[0]), want: 0, bias: 0, rows,
        carried: f ? [dot(f.v, t.way), dot(f.v, x), dot(f.v, two)] : NONE, pushed: 0, most: (f?.most ?? Infinity) * h,
      }
      const close = rate(c, 0)
      c.want = t.gap > 0 ? -t.gap / h : 0
      if (close < -0.35 && close * h < -t.gap + 1e-4) {
        c.want = -close * Math.max(fa[1], fb[1]) * Math.min(fa[1] ? 1 : 0.5, 1)
        const known = b.touched > 0.05 && close > -0.7
        if (!known) {
          if (b.quiet <= 0) {
            hits.push({ body: b, other: a?.name, feel: a ? a.feel : f!.feel, hard: -close, at: t.at })
            b.quiet = 0.09
          }
          if (a && a.quiet <= 0) {
            hits.push({ body: a, other: b.name, feel: b.feel, hard: -close, at: t.at })
            a.quiet = 0.09
          }
        }
      }
      c.bias = Math.min(1.5, (0.2 * Math.max(0, -t.gap - SLOP)) / h)
      // Pushes of a moment ago are a good first guess.
      for (const old of before.get(c.key) ?? []) {
        if (old.key !== c.key || old.fixed !== f || dot(minus(old.at, t.at), minus(old.at, t.at)) > 2e-4 || dot(old.way, t.way) < 0.95) continue
        const [n, o, p] = old.rows
        rows[0].sum = n.sum
        rows[1].sum = dot(o.way, x) * o.sum + dot(p.way, x) * p.sum
        rows[2].sum = dot(o.way, two) * o.sum + dot(p.way, two) * p.sum
        old.key = NaN
        break
      }
      contacts.push(c)
    }
  }
  /** How fast the second moves past the first where they touch, along one of the three ways. */
  function rate(c: Contact, i: 0 | 1 | 2): number {
    const { way, tb, ta } = c.rows[i]
    const { v, w } = c.b
    let k = way[0] * v[0] + way[1] * v[1] + way[2] * v[2] + tb[0] * w[0] + tb[1] * w[1] + tb[2] * w[2] - c.carried[i]
    if (c.a) {
      const { v, w } = c.a
      k -= way[0] * v[0] + way[1] * v[1] + way[2] * v[2] + ta[0] * w[0] + ta[1] * w[1] + ta[2] * w[2]
    }
    return k
  }
  function push(c: Contact, { way, ib, ia }: Row, k: number) {
    add(c.b.v, way, k * c.b.one)
    add(c.b.w, ib, k)
    if (!c.a) return
    add(c.a.v, way, -k * c.a.one)
    add(c.a.w, ia, -k)
  }

  /** Whether a ball is clear of the box around something fixed. */
  function away(at: Vector, r: number, { low, high }: Fixed): boolean {
    return at[0] + r < low[0] || at[0] - r > high[0] || at[1] + r < low[1] || at[1] - r > high[1] || at[2] + r < low[2] || at[2] - r > high[2]
  }

  function small(h: number, ride: Ride) {
    const awake = bodies.filter((b) => !b.asleep && !b.away)
    for (const b of awake) {
      b.quiet -= h
      b.push = [0, 0, 0]
      b.twist = [0, 0, 0]
      if (b.hand) {
        // A hand is strong, but not without limit.
        const to = minus(b.hand.at, b.at)
        const far = long(to)
        const want = to.map((v) => (v * Math.min(16 * far, b.gentle ? 1.1 : 5)) / (far || 1)) as Vector
        const dv = minus(want, b.v)
        add(b.v, dv, Math.min(1, ((b.gentle ? 5 : 70 + 60 / b.mass) * h) / (long(dv) || 1)))
        const e = times(b.hand.q, [-b.q[0], -b.q[1], -b.q[2], b.q[3]])
        const s = e[3] < 0 ? -2 : 2
        const dw = minus([e[0] * s * 12, e[1] * s * 12, e[2] * s * 12], b.w)
        add(b.w, dw, Math.min(1, (400 * h) / (long(dw) || 1)))
        continue
      }
      const { down, spin, spinning } = ride
      const turning = cross(spin, b.at)
      const [fling, lag, swerve] = [cross(spin, turning), cross(spinning, b.at), cross(spin, b.v)]
      for (let i = 0; i < 3; i++) {
        b.v[i] = (b.v[i] + (down[i] - fling[i] - lag[i] - 2 * swerve[i]) * h) * (1 - 0.05 * h)
        b.w[i] = (b.w[i] - spinning[i] * h) * (1 - 0.3 * h)
      }
    }

    before.clear()
    for (const c of contacts) {
      const same = before.get(c.key)
      if (same) same.push(c)
      else before.set(c.key, [c])
    }
    contacts = []
    for (const b of awake) {
      const quick = 0.004 + (long(b.v) + long(b.w) * b.reach) * h
      if (long(minus(b.at, b.looked)) > 0.1) {
        b.looked = [...b.at]
        b.near = fixed.filter((f) => !away(b.at, b.reach + 0.22, f))
      }
      for (const list of [b.near, moving]) {
        for (const f of list) {
          if (!f.on || (f.feel === 'person' && b.hand)) continue
          if (away(b.at, b.reach + quick, f)) continue
          for (const p of b.pieces) meet(null, f, f, b, p, quick, h)
        }
      }
      for (const o of bodies) {
        if (o === b || o.away || (!o.asleep && o.name < b.name)) continue
        const [x, y, z] = [o.at[0] - b.at[0], o.at[1] - b.at[1], o.at[2] - b.at[2]]
        const r = b.reach + o.reach + quick
        if (x * x + y * y + z * z > r * r) continue
        const from = contacts.length
        for (const p of o.pieces) for (const m of b.pieces) meet(o, p, null, b, m, quick + (o.asleep ? 0 : (long(o.v) + long(o.w) * o.reach) * h), h)
        if (o.asleep && contacts.length > from && (long(b.v) + long(b.w) * b.reach > 0.12 || b.hand)) wake(o)
      }
    }

    for (const c of contacts) if (c.rows[0].sum) for (const row of c.rows) push(c, row, row.sum)
    for (let round = 0; round < ROUNDS; round++) {
      for (const c of contacts) {
        // The two ways along the surface first, then the push itself, which matters most.
        const [n, o, p] = c.rows
        const limit = c.grip * n.sum
        let [x, y] = [o.sum - rate(c, 1) * o.mass, p.sum - rate(c, 2) * p.mass]
        const l = Math.sqrt(x * x + y * y)
        if (l > limit) {
          x *= limit / l
          y *= limit / l
        }
        if (x !== o.sum) push(c, o, x - o.sum)
        if (y !== p.sum) push(c, p, y - p.sum)
        o.sum = x
        p.sum = y
        const sum = Math.min(c.most, Math.max(0, n.sum + (c.want - rate(c, 0)) * n.mass))
        if (sum !== n.sum) push(c, n, sum - n.sum)
        n.sum = sum
        if (!c.bias) continue
        // Overlap is taken away on the side, so that it adds no speed.
        const { a, b } = c
        let away = dot(b.push, n.way) + dot(b.twist, n.tb)
        if (a) away -= dot(a.push, n.way) + dot(a.twist, n.ta)
        const more = Math.max(0, c.pushed + (c.bias - away) * n.mass)
        const k = more - c.pushed
        c.pushed = more
        add(b.push, n.way, k * b.one)
        add(b.twist, n.ib, k)
        if (a) {
          add(a.push, n.way, -k * a.one)
          add(a.twist, n.ia, -k)
        }
      }
    }

    for (const b of awake) b.touched = Math.max(0, b.touched - h)
    for (const c of contacts) {
      if (c.rows[0].sum <= 0) continue
      c.b.touched = 0.1
      if (c.a) c.a.touched = 0.1
      if (!c.b.hand && !c.a?.hand && c.b.feel !== 'soft') {
        const off = minus(c.at, ear)
        const much = (c.rows[0].sum * Math.hypot(rate(c, 1), rate(c, 2))) / (1 + dot(off, off))
        rubbing += much
        if (much > loudest.much) loudest = { much, name: c.b.name, at: c.at, speed: long(c.b.v) }
      }
    }
    const [to, far] = lean(ride.down)
    for (const b of awake) {
      if (long(minus(b.at, b.since)) > 0.003) {
        b.since = [...b.at]
        b.stood.fill(0)
      } else b.stood[to] = Math.max(b.stood[to], far)
      const drag = FEELS[b.feel][2]
      if (b.touched && drag && !b.hand) {
        const w = long(b.w)
        const thin = Math.min(...b.pieces[0].half)
        b.w = b.w.map((v) => v * Math.max(0, 1 - (drag * 9.81 * h) / (thin * (w || 1)))) as Vector
      }
      const fast = long(b.v)
      if (fast > 14) b.v = b.v.map((v) => (v * 14) / fast) as Vector
      add(b.at, b.v, h)
      add(b.at, b.push, h)
      const [x, y, z] = along(b.w, b.twist, 1)
      const [qx, qy, qz, qw] = b.q
      const q: Quaternion = [qx + (h / 2) * (x * qw + y * qz - z * qy), qy + (h / 2) * (y * qw + z * qx - x * qz), qz + (h / 2) * (z * qw + x * qy - y * qx), qw - (h / 2) * (x * qx + y * qy + z * qz)]
      const n = Math.hypot(...q)
      b.q = q.map((v) => v / n) as Quaternion
      settle(b)
      b.still = fast < 0.018 && long(b.w) * b.reach < 0.03 && b.touched && !b.hand ? b.still + h : 0
      // Below every floor there is nothing: whatever still slipped through goes back.
      if (b.at[1] < -0.85 && Math.abs(b.at[0]) < 1.7 && Math.abs(b.at[2]) < 6.8) restore(b)
      if (b.still > 0.5) {
        b.asleep = true
        b.v = [0, 0, 0]
        b.w = [0, 0, 0]
        b.down = [...ride.down]
      }
    }
  }

  function restore(b: Body) {
    Object.assign(b, { at: [...b.home.at], q: [...b.home.q], v: [0, 0, 0], w: [0, 0, 0], away: false, asleep: false, still: 0, looked: [1e9, 0, 0], since: [...b.home.at] })
    b.stood.fill(0)
    settle(b)
  }

  return {
    bodies, add: addBody, wake, stir, settle, hits,
    get contacts() {
      return contacts.length
    },
    /** How much was rubbed along near someone's ears, in joules or so, since this was last asked. */
    rubbed(at: Vector) {
      ear = at
      const was = rubbing
      rubbing = 0
      return was
    },
    /** The last thing that was heard sliding or rolling most, and where. */
    get loudest() {
      const was = loudest
      loudest = { ...loudest, much: 0 }
      return was
    },
    step(dt: number, ride: Ride) {
      const [to, far] = lean(ride.down)
      for (const b of bodies) {
        // What rolls easily notices the boat leaning over sooner. What has stood it before stands it again.
        if (!b.asleep || b.away || far < b.stood[to] + 0.01 || long(minus(ride.down, b.down)) < (b.pieces[0].kind === 'box' ? 0.3 : 0.12)) continue
        b.asleep = false
        b.still = 0
      }
      // After a slow frame things fall a little slower, rather than making the next one slow as well.
      left = Math.min(0.06, left + dt)
      while (left > STEP / 2) {
        small(STEP, ride)
        left -= STEP
      }
    },
    /** Lets everything come to rest where it was put, and remembers that as its place. */
    rest() {
      const still: Ride = { down: [0, -9.81, 0], spin: [0, 0, 0], spinning: [0, 0, 0] }
      bodies.forEach(wake)
      for (let i = 0; i < 420 && bodies.some((b) => !b.asleep); i++) small(STEP, still)
      for (const b of bodies) {
        b.asleep = true
        b.v = [0, 0, 0]
        b.w = [0, 0, 0]
        b.home = { at: [...b.at], q: [...b.q] }
      }
      hits.length = 0
      rubbing = 0
    },
    /** Everything back where it belongs. */
    tidy() {
      for (const b of bodies) {
        if (b.hand) continue
        restore(b)
        Object.assign(b, { asleep: true, still: 9, down: [0, -9.81, 0] })
      }
      contacts = []
    },
  }
}
export type Falling = ReturnType<typeof createFalling>
