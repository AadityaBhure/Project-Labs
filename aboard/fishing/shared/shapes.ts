/*
 * The rod, its reel and holder, the float and the fish, as triangles. Each is made here from a few numbers, so there
 * is nothing to load. A corner is nine numbers: place, the way it faces, a place on the picture, and what it is made of.
 */

import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Kind, Outline } from './fish.ts'
import { LONG } from './tackle.ts'

export const NUMBERS = 9
/** What things are made of. `draw.ts` knows how each of them looks. */
export const STUFF = { cane: 0, silk: 1, cork: 2, brass: 3, walnut: 4, line: 5, red: 6, white: 7, green: 8, skin: 9, fin: 10, eye: 11, spool: 12, flesh: 13, hide: 14 }

/** Where the reel sits along the rod, and how far below it its axle is. */
export const REEL = { at: 0.225, below: 0.062, round: 0.046 }
/** Rings that lead the line: how far along, and how far the line runs below the rod there. */
const RINGS: [at: number, below: number, round: number][] = [[0.62, 0.021, 0.0085], [0.98, 0.016, 0.0065], [1.3, 0.013, 0.0055], [1.58, 0.011, 0.0046], [1.83, 0.0095, 0.004], [2.05, 0.0085, 0.0035], [2.25, 0.0075, 0.003], [2.43, 0.0065, 0.0027], [2.58, 0.0055, 0.0024]]
const FERRULE = 1.36
const thick = (z: number) => 0.0062 - 0.0052 * Math.min(1, z / LONG) ** 0.8

const add = (a: Vector, b: Vector, much = 1): Vector => [a[0] + b[0] * much, a[1] + b[1] * much, a[2] + b[2] * much]
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vector): Vector => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

export interface Shape {
  corners: Float32Array
  triangles: Uint16Array
}
function builder() {
  const corners: number[] = []
  const triangles: number[] = []
  const count = () => corners.length / NUMBERS
  /** A sheet of so many squares, from a rule for each corner. */
  function sheet(across: number, along: number, stuff: number, rule: (u: number, v: number) => { at: Vector; out?: Vector; made?: [number, number] }) {
    const first = count()
    const spots: Vector[] = []
    for (let j = 0; j <= along; j++) {
      for (let i = 0; i <= across; i++) {
        const { at, out, made } = rule(i / across, j / along)
        spots.push(at)
        corners.push(...at, ...(out ?? [0, 0, 0]), ...(made ?? [i / across, j / along]), stuff)
      }
    }
    for (let j = 0; j < along; j++) {
      for (let i = 0; i < across; i++) {
        const k = first + j * (across + 1) + i
        triangles.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1)
      }
    }
    return { first, spots, wide: across + 1 }
  }
  /** Something turned on a lathe: how round it is at each step along its axis. */
  function lathe(from: Vector, axis: Vector, steps: [along: number, round: number][], stuff: number | ((at: number) => number), sides = 20, flat = false) {
    const z = unit(axis)
    const x = unit(cross(Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], z))
    const y = cross(z, x)
    for (let j = 0; j + 1 < steps.length; j++) {
      const [[a0, r0], [a1, r1]] = [steps[j], steps[j + 1]]
      if (a0 === a1 && r0 === r1) continue
      const slope = Math.atan2(r0 - r1, a1 - a0)
      const made = typeof stuff === 'number' ? stuff : stuff((a0 + a1) / 2)
      const put = (angle: number, lean: number): Vector => add([x[0] * Math.cos(angle) + y[0] * Math.sin(angle), x[1] * Math.cos(angle) + y[1] * Math.sin(angle), x[2] * Math.cos(angle) + y[2] * Math.sin(angle)].map((c) => c * Math.cos(lean)) as Vector, z, Math.sin(lean))
      if (flat) {
        for (let i = 0; i < sides; i++) {
          const [b0, b1] = [(i / sides) * 2 * Math.PI, ((i + 1) / sides) * 2 * Math.PI]
          sheet(1, 1, made, (u, v) => ({ at: add(add(from, z, v ? a1 : a0), put(u ? b1 : b0, 0), v ? r1 : r0), out: put((b0 + b1) / 2, slope), made: [i / sides + u / sides, v ? a1 : a0] }))
        }
        continue
      }
      // Round where neighbours lean nearly alike, sharp where they do not.
      const near = (k: number) => {
        if (k < 0 || k + 2 > steps.length) return slope
        const other = Math.atan2(steps[k][1] - steps[k + 1][1], steps[k + 1][0] - steps[k][0])
        return Math.abs(other - slope) < 0.75 ? (other + slope) / 2 : slope
      }
      const [s0, s1] = [near(j - 1), near(j + 1)]
      sheet(sides, 1, made, (u, v) => ({ at: add(add(from, z, v ? a1 : a0), put(u * 2 * Math.PI, 0), v ? r1 : r0), out: put(u * 2 * Math.PI, v ? s1 : s0), made: [u, v ? a1 : a0] }))
    }
  }
  /** A thin wire or tube along points. */
  function wire(points: Vector[], round: number, stuff: number, sides = 6, closed = false) {
    const many = points.length
    sheet(sides, closed ? many : many - 1, stuff, (u, v) => {
      const i = Math.round(v * (closed ? many : many - 1))
      const at = points[i % many]
      const way = unit(add(points[closed ? (i + 1) % many : Math.min(many - 1, i + 1)], points[closed ? (i - 1 + many) % many : Math.max(0, i - 1)], -1))
      const x = unit(cross(Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], way))
      const y = cross(way, x)
      const a = u * 2 * Math.PI
      const out = add(x.map((c) => c * Math.cos(a)) as Vector, y, Math.sin(a))
      return { at: add(at, out, round), out, made: [u, v] }
    })
  }
  const loop = (at: Vector, round: number, wide: number, stuff: number) => wire(Array.from({ length: 16 }, (_, i): Vector => [at[0] + Math.cos((i / 8) * Math.PI) * round, at[1] + Math.sin((i / 8) * Math.PI) * round, at[2]]), wide, stuff, 6, true)
  const box = (low: Vector, high: Vector, stuff: number) => {
    for (let a = 0; a < 3; a++) {
      for (const side of [0, 1]) {
        const [b, c] = [(a + 1) % 3, (a + 2) % 3]
        const out: Vector = [0, 0, 0]
        out[a] = side ? 1 : -1
        sheet(1, 1, stuff, (u, v) => {
          const at: Vector = [0, 0, 0]
          at[a] = side ? high[a] : low[a]
          at[b] = u ? high[b] : low[b]
          at[c] = v ? high[c] : low[c]
          return { at, out }
        })
      }
    }
  }
  return { sheet, lathe, wire, loop, box, done: (): Shape => ({ corners: new Float32Array(corners), triangles: new Uint16Array(triangles) }) }
}

/** The rod points along z, with its reel below it. */
export function rod(): Shape {
  const b = builder()
  const z: Vector = [0, 0, 1]
  // Six strips of cane glued together: six flat sides, in two pieces.
  const steps = Array.from({ length: 27 }, (_, i): [number, number] => [0.4 + (i / 26) * (LONG - 0.4), 0])
  b.lathe([0, 0, 0], z, steps.map(([a]) => [a, thick(a)]), STUFF.cane, 6, true)
  // The grip: rings of cork, a brass cap at the end, and the seat for the reel.
  b.lathe([0, 0, 0], z, [[-0.004, 0], [-0.004, 0.0105], [0.001, 0.0142], [0.014, 0.0146], [0.018, 0.0138]], STUFF.brass)
  b.lathe([0, 0, 0], z, [[0.018, 0.0135], [0.05, 0.0146], [0.1, 0.0138], [0.165, 0.0128]], STUFF.cork)
  b.lathe([0, 0, 0], z, [[0.165, 0.0125], [0.285, 0.0125]], STUFF.walnut)
  for (const at of [0.176, 0.262]) b.lathe([0, 0, 0], z, [[at, 0.0126], [at, 0.0147], [at + 0.004, 0.0152], [at + 0.009, 0.0147], [at + 0.009, 0.0126]], STUFF.brass)
  b.lathe([0, 0, 0], z, [[0.285, 0.0128], [0.3, 0.0136], [0.345, 0.0146], [0.385, 0.0128], [0.405, 0.0088]], STUFF.cork)
  b.lathe([0, 0, 0], z, [[0.405, 0.0092], [0.411, 0.0094], [0.418, thick(0.418) + 0.0004]], STUFF.brass)
  // The foot of the reel and the arm down to its axle.
  b.box([-0.004, -0.0165, REEL.at - 0.045], [0.004, -0.0125, REEL.at + 0.045], STUFF.brass)
  b.box([-0.0175, -REEL.below - 0.004, REEL.at - 0.006], [-0.0145, -0.0125, REEL.at + 0.006], STUFF.brass)
  b.box([-0.0175, -0.0165, REEL.at - 0.006], [0.004, -0.0125, REEL.at + 0.006], STUFF.brass)
  // Rings, each bound on with silk.
  const bind = (from: number, to: number) => b.lathe([0, 0, 0], z, [[from, thick(from)], [from + 0.0015, thick(from) + 0.0007], [to - 0.0015, thick(to) + 0.0007], [to, thick(to)]], STUFF.silk, 10)
  for (const [at, below, round] of RINGS) {
    b.loop([0, -below, at], round, 0.0006, STUFF.brass)
    for (const side of [-1, 1]) {
      const foot = 0.011 + round
      b.wire([[0, -below + round, at], [0, -thick(at) - 0.0008, at + side * foot * 0.7], [0, -thick(at) - 0.0003, at + side * (foot + 0.012)]], 0.0007, STUFF.brass, 5)
      bind(at + (side > 0 ? foot * 0.7 : -foot * 0.7 - 0.016), at + (side > 0 ? foot * 0.7 + 0.016 : -foot * 0.7))
    }
  }
  b.lathe([0, 0, 0], z, [[FERRULE - 0.032, thick(FERRULE) + 0.0003], [FERRULE - 0.03, thick(FERRULE) + 0.0011], [FERRULE + 0.018, thick(FERRULE) + 0.0011], [FERRULE + 0.021, thick(FERRULE) + 0.0017], [FERRULE + 0.026, thick(FERRULE) + 0.0017], [FERRULE + 0.028, thick(FERRULE) + 0.0002]], STUFF.brass, 14)
  bind(FERRULE - 0.05, FERRULE - 0.032)
  bind(FERRULE + 0.028, FERRULE + 0.046)
  bind(0.42, 0.45)
  bind(2.655, LONG - 0.008)
  b.loop([0, -0.0028, LONG], 0.0026, 0.0007, STUFF.brass)
  // A small bell for whoever is not looking.
  b.lathe([0, 0.006, 2.4], [0, 1, 0.12], [[-0.005, 0.003], [0, 0.003], [0.004, 0.0032], [0.006, 0.0085], [0.012, 0.0115], [0.018, 0.0125], [0.023, 0.0155]], STUFF.brass, 16)
  // The line, from the reel through every ring to the tip.
  const runs: Vector[] = [[0, -REEL.below + REEL.round * 0.86, REEL.at + 0.012], ...RINGS.map(([at, below]): Vector => [0, -below, at]), [0, -0.003, LONG]]
  b.wire(runs, 0.0004, STUFF.line, 5)
  return b.done()
}
/** What turns: a wooden drum on a brass axle, with two handles. Its axle lies along x, through the middle. */
export function drum(): Shape {
  const b = builder()
  const [x, r]: [Vector, number] = [[1, 0, 0], REEL.round]
  b.lathe([0, 0, 0], x, [[-0.0125, 0], [-0.0125, r - 0.002], [-0.0105, r], [-0.0075, r], [-0.006, r - 0.0045]], STUFF.walnut, 40)
  b.lathe([0, 0, 0], x, [[-0.006, r - 0.006], [0.0045, r - 0.006]], STUFF.spool, 40)
  b.lathe([0, 0, 0], x, [[0.0045, r - 0.0045], [0.006, r], [0.0105, r], [0.0125, r - 0.002], [0.0125, 0.031], [0.0118, 0.0295], [0.0118, 0.012], [0.0125, 0.0105]], STUFF.walnut, 40)
  b.lathe([0, 0, 0], x, [[0.0125, 0.0105], [0.0145, 0.01], [0.0148, 0.005], [0.0172, 0.0045], [0.0172, 0]], STUFF.brass, 24)
  b.lathe([0, 0, 0], x, [[0.0122, r - 0.0065], [0.0131, r - 0.006], [0.0131, r - 0.004], [0.0122, r - 0.0035]], STUFF.brass, 40)
  for (const side of [-1, 1]) {
    b.lathe([0, side * (r - 0.0135), 0], x, [[0.0125, 0.0046], [0.0142, 0.0044], [0.0142, 0.0028], [0.016, 0.0036], [0.021, 0.0052], [0.027, 0.0056], [0.031, 0.0044], [0.032, 0]], (at) => (at < 0.0155 ? STUFF.brass : STUFF.walnut), 16)
    for (const turn of [0.9, 2.2]) b.lathe([0, side * 0.0205 * Math.cos(turn), side * 0.0205 * Math.sin(turn)], x, [[0.0118, 0.0021], [0.0126, 0.0018], [0.0128, 0]], STUFF.brass, 10)
  }
  return b.done()
}

/** The holder on the stern rail, in the boat's own directions: a brass tube and two arms to a post. */
export const HOLDER = { at: [0.09, 1.66, 7.0] as Vector, way: unit([-0.06, 0.94, 0.62]) }
export function holder(): Shape {
  const b = builder()
  const { at, way } = HOLDER
  b.lathe(at, way, [[-0.03, 0.0], [-0.03, 0.0165], [-0.026, 0.0185], [0.125, 0.0185], [0.13, 0.0215], [0.138, 0.0225], [0.143, 0.0205], [0.143, 0.0165], [0.0, 0.0165]], STUFF.brass, 24)
  for (const along of [0.015, 0.095]) {
    const from = add(at, way, along)
    b.lathe(from, way, [[-0.007, 0.0187], [-0.007, 0.0208], [0.007, 0.0208], [0.007, 0.0187]], STUFF.brass, 24)
    b.wire([add(from, [0.018, 0, -0.008]), [0.18, from[1], 6.95]], 0.0048, STUFF.brass, 10)
    b.lathe([0.18, from[1] - 0.012, 6.93], [0, 1, 0], [[0, 0.0148], [0, 0.0185], [0.024, 0.0185], [0.024, 0.0148]], STUFF.brass, 18)
  }
  return b.done()
}

/** The float stands along y, and the water comes to its middle at y = 0. */
export function float(): Shape {
  const b = builder()
  const colours = (at: number) => (at > 0.012 ? STUFF.red : at > -0.004 ? STUFF.white : STUFF.green)
  b.lathe([0, 0, 0], [0, 1, 0], [[-0.15, 0], [-0.15, 0.0022], [-0.07, 0.0026], [-0.06, 0.007], [-0.045, 0.0165], [-0.025, 0.0245], [-0.004, 0.0275], [0.012, 0.0265], [0.028, 0.0205], [0.042, 0.0115], [0.05, 0.0058], [0.056, 0.0042], [0.125, 0.0036], [0.128, 0]], colours, 24)
  b.lathe([0, 0, 0], [0, 1, 0], [[0.092, 0.0039], [0.092, 0.0043], [0.106, 0.0043], [0.106, 0.0039]], STUFF.white, 12)
  b.loop([0, -0.1545, 0], 0.004, 0.0008, STUFF.brass)
  return b.done()
}

/** Half a fish without its bones, one long: the flesh up, the skin down. Its picture runs across and along. */
export function fillet(): Shape {
  const b = builder()
  const half = (v: number) => 0.185 * Math.min(1, (v / 0.09) ** 0.5) * (1 - 0.62 * v ** 2.2) * Math.min(1, ((1 - v) / 0.05) ** 0.5)
  const thick = (u: number, v: number) => 0.115 * (1 - 0.6 * v) * Math.min(1, half(v) / 0.1) * (1 - Math.abs(2 * u - 1) ** 3.2) * (0.86 + 0.14 * Math.cos((2 * u - 1) * 5))
  const top = (u: number, v: number): Vector => [(2 * u - 1) * half(v) + 0.02 * Math.sin(v * 3), 0.012 + thick(u, v), v - 0.5]
  b.sheet(18, 26, STUFF.flesh, (u, v) => {
    const e = 0.01
    const [p, q] = [add(top(Math.min(1, u + e), v), top(Math.max(0, u - e), v), -1), add(top(u, Math.min(1, v + e)), top(u, Math.max(0, v - e)), -1)]
    const n = unit(cross(q, p))
    return { at: top(u, v), out: Number.isFinite(n[1]) && n[1] > 0.05 ? n : [0, 1, 0], made: [u, v] }
  })
  b.sheet(18, 26, STUFF.hide, (u, v) => {
    const [x, , z] = top(u, v)
    return { at: [x, 0.012 * Math.abs(2 * u - 1) ** 4, z], out: [0, -1, 0], made: [u, v] }
  })
  return b.done()
}

/** Smooth between the numbers of an outline. */
function curve(outline: Outline, along: number): [up: number, down: number, wide: number] {
  let i = 0
  while (i < outline.length - 2 && outline[i + 1][0] < along) i++
  const [a, b] = [outline[i], outline[i + 1]]
  const [before, after] = [outline[Math.max(0, i - 1)], outline[Math.min(outline.length - 1, i + 2)]]
  const t = Math.min(1, Math.max(0, (along - a[0]) / (b[0] - a[0])))
  return [1, 2, 3].map((k) => {
    const [s0, s1] = [(b[k] - before[k]) / (b[0] - before[0]), (after[k] - a[k]) / (after[0] - a[0])].map((s) => s * (b[0] - a[0]))
    const v = (2 * t ** 3 - 3 * t ** 2 + 1) * a[k] + (t ** 3 - 2 * t ** 2 + t) * s0 + (-2 * t ** 3 + 3 * t ** 2) * b[k] + (t ** 3 - t ** 2) * s1
    return Math.max(0.002, v)
  }) as [number, number, number]
}
/**
 * A fish one long, with its nose at z = 0 and its tail towards z = 1, its back up. On its skin the picture runs from
 * nose to tail, and from -1 at the belly to 1 on the back; on a fin from root to edge.
 */
export function fish({ body, fins, tail, eye }: Kind): Shape {
  const b = builder()
  const END = 0.95
  const [rounds, rings] = [26, 44]
  const at = (u: number, v: number): Vector => {
    const along = END * v ** 1.25
    const [up, down, wide] = curve(body, along)
    const a = u * 2 * Math.PI - Math.PI / 2
    const [c, s] = [Math.cos(a), Math.sin(a)]
    // Fuller than an oval along the sides.
    return [wide * Math.sign(c) * Math.abs(c) ** 0.86, (s > 0 ? up : down) * s, along]
  }
  b.sheet(rounds, rings, STUFF.skin, (u, v) => {
    const e = 0.004
    const [p, q] = [add(at(u + e, v), at(u - e, v), -1), add(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e)), -1)]
    const n = unit(cross(p, q))
    const here = at(u, v)
    const [up, down] = curve(body, here[2])
    return { at: here, out: v < 0.004 ? [0, 0, -1] : n, made: [here[2], here[1] / (here[1] > 0 ? up : down)] }
  })
  // The nose is closed with a small cap.
  const [up, down, wide] = curve(body, 0)
  b.sheet(12, 1, STUFF.skin, (u, v) => ({ at: [Math.cos(u * 2 * Math.PI) * wide * v, Math.sin(u * 2 * Math.PI) * v * (Math.sin(u * 2 * Math.PI) > 0 ? up : down), -0.002 * (1 - v)], out: [0, 0, -1], made: [0, 0.2] }))
  for (const f of fins) {
    const many = f.high.length - 1
    const high = (u: number) => {
      const i = Math.min(many - 1, Math.floor(u * many))
      const t = u * many - i
      return f.high[i] + (f.high[i + 1] - f.high[i]) * t * t * (3 - 2 * t)
    }
    const most = Math.max(...f.high)
    for (const side of f.side === 2 ? [-1, 1] : [1]) {
      b.sheet(18, 5, STUFF.fin, (u, v) => {
        const along = f.from + (f.to - f.from) * u
        const [top, low] = curve(body, along)
        const h = high(u) * v
        const back = f.swept * (v * (high(u) / most)) ** 1.2
        if (f.side === 2) {
          // Side fins stand out from behind the gills; wings stand out further.
          const out = most > 0.4 ? 0.88 : 0.42
          const root = curve(body, f.from + (f.to - f.from) * 0.5)
          const y = most > 0.4 ? root[0] * 0.45 : -root[1] * 0.25
          return { at: [side * (root[2] * 0.86 + h * out), y - (u - 0.5) * 0.03 + h * (most > 0.4 ? 0.16 : -0.12), along + back + h * (most > 0.4 ? 0.35 : 0.8)], out: unit([side * 0.5, 0.85, -0.2]), made: [v, u] }
        }
        return { at: [0, f.side > 0 ? top * 0.9 + h : -low * 0.9 - h, along + back], out: [1, 0, 0], made: [v, u] }
      })
    }
  }
  const [spread, long, cut] = tail
  const root = curve(body, END)[0]
  b.sheet(22, 8, STUFF.fin, (u, v) => {
    const s = u * 2 - 1
    const edge = 1 - cut * (1 - Math.abs(s) ** 1.15)
    const t = v ** 0.9
    return { at: [0, s * (root * 0.9 + (spread - root * 0.9) * t ** 1.05 * (0.35 + 0.65 * Math.abs(s) ** 0.2)), END - 0.022 + (long * edge + 0.02) * t], out: [1, 0, 0], made: [v, u] }
  })
  const [, back, above] = eye
  const size = eye[0] * 1.35
  const broad = curve(body, back)[2]
  for (const side of [-1, 1]) {
    const lies = broad * (1 - (above / curve(body, back)[0]) ** 2) ** 0.45
    b.lathe([side * (lies - size * 0.12), above, back], [side, 0.12, -0.1], [[0, size * 0.5], [size * 0.1, size * 0.47], [size * 0.19, size * 0.33], [size * 0.235, size * 0.18], [size * 0.25, 0]], STUFF.eye, 18)
  }
  const shape = b.done()
  // On an eye the picture runs outwards from its middle.
  for (let i = 0; i < shape.corners.length; i += NUMBERS) {
    if (shape.corners[i + 8] !== STUFF.eye) continue
    const off = Math.hypot(shape.corners[i + 1] - above, shape.corners[i + 2] - back)
    shape.corners[i + 6] = off / (size * 0.5)
  }
  return shape
}
