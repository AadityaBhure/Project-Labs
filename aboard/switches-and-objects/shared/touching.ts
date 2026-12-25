/*
 * Where two rough shapes touch. Everything that falls about is made of boxes, round things and balls, and what
 * it falls on is made of boxes. Two shapes are apart if some direction can be found along which they do not
 * overlap; if none is found, the one with the least overlap is the way to push them.
 */

import type { Vector } from '../../walking-on-deck/shared/model.ts'

export interface Shape {
  kind: 'box' | 'round' | 'ball'
  at: Vector
  /** Three directions at right angles. A round thing turns around the second. */
  axes: [Vector, Vector, Vector]
  /** Half sizes along them. A round thing has its radius in the first and third, a ball in all three. */
  half: Vector
  /** Radius of a ball around it all. */
  reach: number
}

export interface Touch {
  at: Vector
  /** From the first shape to the second. */
  way: Vector
  /** How far they are apart; less than nothing where they overlap. */
  gap: number
}

export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const along = (a: Vector, b: Vector, k: number): Vector => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const long = (a: Vector) => Math.sqrt(dot(a, a))

/** How far a shape reaches from its middle in a direction of length 1. */
function reaches(s: Shape, d: Vector): number {
  if (s.kind === 'ball') return s.half[0]
  const up = dot(s.axes[1], d)
  if (s.kind === 'round') return Math.abs(up) * s.half[1] + s.half[0] * Math.sqrt(Math.max(0, 1 - up * up))
  return Math.abs(dot(s.axes[0], d)) * s.half[0] + Math.abs(up) * s.half[1] + Math.abs(dot(s.axes[2], d)) * s.half[2]
}
/** The furthest point in a direction. */
function furthest(s: Shape, d: Vector): Vector {
  if (s.kind === 'ball') return along(s.at, d, s.half[0])
  const up = dot(s.axes[1], d)
  let p = along(s.at, s.axes[1], Math.sign(up) * s.half[1])
  if (s.kind === 'round') {
    const out = along(d, s.axes[1], -up)
    const l = long(out)
    return l > 1e-6 ? along(p, out, s.half[0] / l) : p
  }
  for (const a of [0, 2]) p = along(p, s.axes[a], Math.sign(dot(s.axes[a], d)) * s.half[a])
  return p
}
/** The corners of the side that faces a direction, in order: a flat side, or the line on which a round thing lies. */
function side(s: Shape, d: Vector): Vector[] {
  const up = dot(s.axes[1], d)
  if (s.kind === 'round') {
    const out = along(d, s.axes[1], -up)
    const l = long(out)
    if (Math.abs(up) < 0.7) {
      const p = along(s.at, out, s.half[0] / l)
      return [along(p, s.axes[1], s.half[1]), along(p, s.axes[1], -s.half[1])]
    }
    // Its flat end. The first corner is the lowest, so that a tilted cup stands on its very edge.
    const one = l > 1e-4 ? (out.map((v) => v / l) as Vector) : s.axes[0]
    const two = cross(s.axes[1], one)
    const middle = along(s.at, s.axes[1], Math.sign(up) * s.half[1])
    return RING.map(([c, n]) => along(along(middle, one, c * s.half[0]), two, n * s.half[0]))
  }
  let best = 0
  for (let a = 1; a < 3; a++) if (Math.abs(dot(s.axes[a], d)) > Math.abs(dot(s.axes[best], d))) best = a
  const [b, c] = [(best + 1) % 3, (best + 2) % 3]
  const middle = along(s.at, s.axes[best], Math.sign(dot(s.axes[best], d)) * s.half[best])
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => along(along(middle, s.axes[b], x * s.half[b]), s.axes[c], y * s.half[c]))
}
const RING = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)])

/** Cuts a line or a flat side down to what lies above another flat side. */
function cut(points: Vector[], edge: Vector[], way: Vector): Vector[] {
  const middle = edge.reduce((sum, p) => along(sum, p, 1 / edge.length), [0, 0, 0] as Vector)
  for (let i = 0; i < edge.length && points.length; i++) {
    const p = edge[i]
    let out = cross(minus(edge[(i + 1) % edge.length], p), way)
    if (dot(out, minus(middle, p)) > 0) out = [-out[0], -out[1], -out[2]]
    const kept: Vector[] = []
    const line = points.length === 2
    for (let k = 0; k < (line ? 1 : points.length); k++) {
      const [a, b] = [points[k], points[(k + 1) % points.length]]
      const [da, db] = [dot(minus(a, p), out), dot(minus(b, p), out)]
      if (da <= 0) kept.push(a)
      if (da * db < 0) kept.push(along(a, minus(b, a), da / (da - db)))
      if (line && db <= 0) kept.push(b)
    }
    points = kept
  }
  return points
}

/** Where two lines come nearest to each other. */
function nearest(p: Vector, u: Vector, q: Vector, v: Vector): [Vector, Vector] {
  const w = minus(p, q)
  const [b, d, e] = [dot(u, v), dot(u, w), dot(v, w)]
  const n = 1 - b * b
  if (n < 1e-6) return [p, q]
  return [along(p, u, (b * e - d) / n), along(q, v, (e - b * d) / n)]
}

/** The point of a shape nearest to a place, and how far that is from its surface (less than nothing inside). */
function closest(s: Shape, p: Vector): { way: Vector; gap: number } {
  const off = minus(p, s.at)
  if (s.kind === 'ball') {
    const l = long(off)
    return { way: l > 1e-9 ? (off.map((v) => v / l) as Vector) : [0, 1, 0], gap: l - s.half[0] }
  }
  let axes = s.axes
  let half = s.half
  if (s.kind === 'round') {
    // Seen along its own axis it is as good as flat.
    const out = along(off, s.axes[1], -dot(off, s.axes[1]))
    const l = long(out)
    axes = [l > 1e-9 ? (out.map((v) => v / l) as Vector) : s.axes[0], s.axes[1], s.axes[2]]
    half = [s.half[0], s.half[1], 1]
  }
  const local = axes.map((a, i) => (s.kind === 'round' && i === 2 ? 0 : dot(off, a)))
  const past = local.map((v, i) => Math.abs(v) - half[i])
  if (past.every((v) => v <= 0)) {
    let best = 0
    for (let i = 1; i < 3; i++) if (past[i] > past[best]) best = i
    const n = Math.sign(local[best]) || 1
    return { way: axes[best].map((v) => v * n) as Vector, gap: past[best] }
  }
  let way: Vector = [0, 0, 0]
  for (let i = 0; i < 3; i++) if (past[i] > 0) way = along(way, axes[i], past[i] * Math.sign(local[i]))
  const l = long(way)
  return { way: way.map((v) => v / l) as Vector, gap: l }
}

/** Adds where `a` and `b` touch, or will within `margin`. */
export function touching(a: Shape, b: Shape, margin: number, out: Touch[]): void {
  const [x, y, z] = [b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]]
  if (x * x + y * y + z * z > (a.reach + b.reach + margin) ** 2) return
  // A small thing near a big box is most often clear of one of its sides.
  if (a.kind === 'box') {
    for (let i = 0; i < 3; i++) {
      const n = a.axes[i]
      if (Math.abs(n[0] * x + n[1] * y + n[2] * z) > a.half[i] + b.reach + margin) return
    }
  }
  const off: Vector = [x, y, z]
  if (b.kind === 'ball') {
    const { way, gap } = closest(a, b.at)
    if (gap < b.half[0] + margin) out.push({ at: along(b.at, way, -b.half[0]), way, gap: gap - b.half[0] })
    return
  }
  if (a.kind === 'ball') {
    const { way, gap } = closest(b, a.at)
    if (gap < a.half[0] + margin) out.push({ at: along(a.at, way, -a.half[0]), way: [-way[0], -way[1], -way[2]], gap: gap - a.half[0] })
    return
  }

  let best = -Infinity
  let way: Vector = [0, 1, 0]
  let edges: [number, number] | null = null
  /** Whether there is room between them along this direction. A flat side is preferred to an edge. */
  const apart = (d: Vector, bias: number, pair: [number, number] | null): boolean => {
    const l = long(d)
    if (l < 1e-5) return false
    const n = [d[0] / l, d[1] / l, d[2] / l] as Vector
    const far = dot(n, off)
    const gap = Math.abs(far) - reaches(a, n) - reaches(b, n)
    if (gap > margin) return true
    if (gap - bias > best) {
      best = gap - bias
      way = far < 0 ? [-n[0], -n[1], -n[2]] : n
      edges = pair
    }
    return false
  }
  for (const s of [a, b]) for (let i = 0; i < 3; i++) if ((s.kind === 'box' || i === 1) && apart(s.axes[i], 0, null)) return
  for (const [s, o] of [[a, b], [b, a]]) {
    if (s.kind !== 'round') continue
    // The side of a round thing can meet a side, an edge or a corner: look from its axis to each.
    const spots = o.kind === 'round' ? [o.at] : CORNERS.map(([x, y, z]) => along(along(along(o.at, o.axes[0], x * o.half[0]), o.axes[1], y * o.half[1]), o.axes[2], z * o.half[2]))
    for (const p of spots) {
      const d = minus(p, s.at)
      if (apart(along(d, s.axes[1], -dot(d, s.axes[1])), 0.0006, null)) return
    }
  }
  for (let i = 0; i < 3; i++) {
    if (a.kind === 'round' && i !== 1) continue
    for (let k = 0; k < 3; k++) if ((b.kind === 'box' || k === 1) && apart(cross(a.axes[i], b.axes[k]), 0.0008, [i, k])) return
  }

  if (edges) {
    const [p, q] = nearest(furthest(a, way), a.axes[edges[0]], furthest(b, [-way[0], -way[1], -way[2]]), b.axes[edges[1]])
    out.push({ at: along(p, minus(q, p), 0.5), way, gap: dot(minus(q, p), way) })
    return
  }
  // The flatter of the two sides carries the other.
  const flat = (s: Shape) => (s.kind === 'round' ? Math.abs(dot(s.axes[1], way)) : Math.max(...s.axes.map((x) => Math.abs(dot(x, way)))))
  const swap = flat(b) > flat(a) + 0.002
  const [base, top] = swap ? [b, a] : [a, b]
  const up: Vector = swap ? [-way[0], -way[1], -way[2]] : way
  const bottom = side(base, up)
  let points = side(top, [-up[0], -up[1], -up[2]])
  if (bottom.length < 3) {
    // Two round things side by side: the line where they meet, as far as both reach.
    const ends = points.map((p) => Math.min(base.half[1], Math.max(-base.half[1], dot(minus(p, base.at), base.axes[1]))))
    points = points.length === 2 && Math.abs(dot(base.axes[1], top.axes[1])) > 0.98 ? ends.map((e) => along(along(base.at, base.axes[1], e), up, reaches(base, up))) : [furthest(top, [-up[0], -up[1], -up[2]])]
    for (const at of points) out.push({ at, way, gap: best + 0.0006 })
    return
  }
  const level = dot(bottom[0], up)
  const before = out.length
  // The plane of the flat side itself, which may lean a little from the way they are pushed.
  const face = cross(minus(bottom[1], bottom[0]), minus(bottom[2], bottom[0]))
  const l = long(face) * (Math.sign(dot(face, up)) || 1)
  const plane = [face[0] / l, face[1] / l, face[2] / l] as Vector
  for (const p of cut(points, bottom, plane)) {
    const gap = dot(minus(p, bottom[0]), plane)
    if (gap < margin) out.push({ at: along(p, plane, -gap / 2), way, gap })
  }
  if (out.length === before) {
    const p = furthest(top, [-up[0], -up[1], -up[2]])
    out.push({ at: p, way, gap: dot(p, up) - level })
  }
  // Four places are enough to stand on: the deepest, and those furthest from it and from each other.
  if (out.length - before > 4) out.splice(before, Infinity, ...fewest(out.slice(before), up))
}
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1])

function fewest(all: Touch[], up: Vector): Touch[] {
  const first = all.reduce((a, b) => (b.gap < a.gap - 1e-4 ? b : a))
  const far = (p: Vector) => (t: Touch) => dot(minus(t.at, p), minus(t.at, p))
  const most = (score: (t: Touch) => number) => all.reduce((a, b) => (score(b) > score(a) ? b : a))
  const second = most(far(first.at))
  const line = cross(minus(second.at, first.at), up)
  const across = (t: Touch) => dot(minus(t.at, first.at), line)
  return [...new Set([first, second, most(across), most((t) => -across(t))])]
}
