/*
 * A person on board: walking, stairs, walls and low ceilings.
 *
 * Everything here is in the boat's own directions (right, up, back), so the boat can pitch and roll under it
 * without upsetting anything. The boat is stood in for by plain boxes, made with it in Blender.
 */

import type { Box, Vector } from './model.ts'

const TALL = 1.65      // height of the eyes, m
const ROOM = 0.21      // half the width of a person
const FEET = 0.12
const STEP = 0.36      // highest step taken without climbing
const DUCKED = 1.22    // lowest that someone can get
const WALK = 1.5
const HURRY = 2.7
const GRAVITY = 9.81
/** Boxes roomier than what they stand for, which must not hide it. */
const ROOMY = new Set(['helm', 'hatch'])

export interface Solid extends Box {
  on: boolean
}

export interface Going {
  /** -1 to 1. */
  ahead: number
  right: number
  hurry: boolean
}

/** A place in a box's own directions. */
function into(box: Box, x: number, z: number): [number, number] {
  const c = Math.cos(box.turn)
  const s = Math.sin(box.turn)
  const dx = x - box.at[0]
  const dz = z - box.at[2]
  return [dx * c - dz * s, dx * s + dz * c]
}

/** Whether a circle on the floor touches a box from above. */
function over(box: Box, x: number, z: number, r: number): boolean {
  const [a, b] = into(box, x, z)
  const dx = Math.max(0, Math.abs(a) - box.half[0])
  const dz = Math.max(0, Math.abs(b) - box.half[2])
  return dx * dx + dz * dz < r * r
}

/** How far along a line a box is entered, or Infinity. `low` and `high` are corners in its own directions. */
export function enter(from: Vector, way: Vector, low: Vector, high: Vector): number {
  let near = 0
  let far = Infinity
  for (let i = 0; i < 3; i++) {
    if (Math.abs(way[i]) < 1e-9) {
      if (from[i] < low[i] || from[i] > high[i]) return Infinity
      continue
    }
    const a = (low[i] - from[i]) / way[i]
    const b = (high[i] - from[i]) / way[i]
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
  }
  return near <= far ? near : Infinity
}

/** The same for a box that may be turned. */
export function enterBox(from: Vector, way: Vector, box: Box, spare = 0): number {
  const [x, z] = into(box, from[0], from[2])
  const c = Math.cos(box.turn)
  const s = Math.sin(box.turn)
  const high = box.half.map((h) => h + spare) as Vector
  return enter([x, from[1] - box.at[1], z], [way[0] * c - way[2] * s, way[1], way[0] * s + way[2] * c], high.map((h) => -h) as Vector, high)
}

export function createWalker(boxes: Box[], start: Box) {
  const solids: Solid[] = boxes.filter((b) => b.kind === 'solid').map((b) => ({ ...b, on: true }))
  const at: Vector = [...start.at]
  /** Where the feet are shown, which is smoother than where they are. */
  let shown = at[1]
  let falling = 0
  let eyes = TALL
  /** Distance walked, for the sound of steps. */
  let walked = 0
  const speed: [number, number] = [0, 0]

  function floor(x: number, z: number, from: number): number {
    let top = -Infinity
    for (const s of solids) {
      const high = s.at[1] + s.half[1]
      if (s.on && !s.rail && !s.pane && high <= from + STEP && high > top && over(s, x, z, FEET)) top = high
    }
    return top
  }
  function ceiling(x: number, z: number, from: number): number {
    let low = Infinity
    for (const s of solids) {
      const under = s.at[1] - s.half[1]
      if (s.on && !s.rail && under > from + DUCKED && under < low && over(s, x, z, FEET)) low = under
    }
    return low
  }
  /** Moves someone out of everything they stand in. */
  function free(x: number, z: number, y: number): [number, number] {
    for (let round = 0; round < 4; round++) {
      let moved = false
      for (const s of solids) {
        if (!s.on || s.at[1] + s.half[1] <= y + STEP || s.at[1] - s.half[1] >= y + DUCKED) continue
        const [a, b] = into(s, x, z)
        const [ha, hb] = [s.half[0], s.half[2]]
        const ca = Math.min(ha, Math.max(-ha, a))
        const cb = Math.min(hb, Math.max(-hb, b))
        let [pa, pb] = [a - ca, b - cb]
        const away = Math.hypot(pa, pb)
        if (away >= ROOM) continue
        if (away > 1e-6) {
          const more = ROOM / away - 1
          pa *= more
          pb *= more
        } else if (ha - Math.abs(a) < hb - Math.abs(b)) [pa, pb] = [Math.sign(a || 1) * (ha - Math.abs(a) + ROOM), 0]
        else [pa, pb] = [0, Math.sign(b || 1) * (hb - Math.abs(b) + ROOM)]
        const c = Math.cos(s.turn)
        const n = Math.sin(s.turn)
        x += pa * c + pb * n
        z += -pa * n + pb * c
        moved = true
      }
      if (!moved) break
    }
    return [x, z]
  }

  return {
    at, solids,
    get walked() {
      return walked
    },
    /** Height of the feet as shown, and of the eyes above them. */
    get feet() {
      return shown
    },
    get eyes() {
      return eyes
    },
    /** How fast someone walks, compared with the usual. */
    pace: 1,
    solid: (name: string) => solids.find((s) => s.name === name)!,
    /** Whether someone stands in this box. */
    inside: (box: Box) => at[1] < box.at[1] + box.half[1] && at[1] + DUCKED > box.at[1] - box.half[1] && over(box, at[0], at[2], ROOM),
    put(x: number, y: number, z: number) {
      ;[at[0], at[1], at[2]] = [x, y, z]
      shown = y
      falling = 0
      speed.fill(0)
    },
    /** `yaw` is where they look, from the bow, to port. */
    step(dt: number, yaw: number, going: Going) {
      const long = Math.hypot(going.ahead, going.right)
      const pace = ((going.hurry ? HURRY : WALK) * this.pace * Math.min(1, long)) / (long || 1)
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
      const want = [(-s * going.ahead + c * going.right) * pace, (-c * going.ahead - s * going.right) * pace]
      // Nobody starts or stops at once.
      const soon = 1 - Math.exp(-dt * 11)
      speed[0] += (want[0] - speed[0]) * soon
      speed[1] += (want[1] - speed[1]) * soon
      const parts = Math.max(1, Math.ceil((Math.hypot(...speed) * dt) / 0.05))
      for (let i = 0; i < parts; i++) {
        const [x, z] = free(at[0] + (speed[0] * dt) / parts, at[2] + (speed[1] * dt) / parts, at[1])
        const ground = floor(x, z, at[1])
        // There is something underfoot everywhere people can go. If not, they stay where they are.
        if (ground === -Infinity) break
        // Squeezed between two things: better to stop than to be pushed through one of them.
        if (Math.hypot(x - at[0], z - at[2]) > 0.5) break
        walked += Math.hypot(x - at[0], z - at[2])
        at[0] = x
        at[2] = z
        if (ground >= at[1] - STEP) {
          at[1] = ground
          falling = 0
        }
      }
      const ground = floor(at[0], at[2], at[1])
      if (ground < at[1] && ground > -Infinity) {
        falling += GRAVITY * dt
        at[1] = Math.max(ground, at[1] - falling * dt)
        if (at[1] === ground) falling = 0
      }
      shown += (at[1] - shown) * (falling ? 1 : 1 - Math.exp(-dt * 13))
      const headroom = ceiling(at[0], at[2], at[1]) - at[1] - 0.13
      eyes += (Math.min(TALL, headroom) - eyes) * (1 - Math.exp(-dt * 12))
    },
    /** How far the eyes can see along a line before something solid, windows and railings apart. */
    sight(from: Vector, way: Vector): number {
      let nearest = Infinity
      for (const s of solids) if (s.on && !s.rail && !s.pane && !ROOMY.has(s.name)) nearest = Math.min(nearest, enterBox(from, way, s))
      return nearest
    },
  }
}

export type Walker = ReturnType<typeof createWalker>
