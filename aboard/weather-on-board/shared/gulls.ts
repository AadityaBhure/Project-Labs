/*
 * How gulls fly around the boat. Each one only wants to be somewhere; how it gets there follows from flight: it moves
 * through the air, not over the sea, cannot fly slower than its wings carry it, and turns by leaning. So it circles
 * in still air and hangs beside the boat in a wind, without being told to. Needs no browser.
 */

import type { Vector } from '../../walking-on-deck/shared/model.ts'

const GRAVITY = 9.81
/** Slowest and fastest through the air, m/s. A herring gull likes about 10 (Pennycuick, 1987). */
const [SLOW, FAST] = [6.5, 15]
/** Height a gliding gull loses, m/s, and wingbeats a second. */
const SINKS = 0.7
const BEATS = 3
export const FLOCK = 6

export interface Around {
  /** The boat: place, speed over the sea, heading. */
  x: number
  z: number
  vx: number
  vz: number
  heading: number
  wind: [number, number]
  /** Height of the sun, -1 to 1, and rain, mm an hour. */
  sun: number
  rain: number
  water(x: number, z: number): number
}

type Doing = 'fly' | 'land' | 'sit' | 'away'

export interface Gull {
  at: Vector
  /** The way it faces, as the boat's heading; how far it leans and lifts its bill, radians. */
  heading: number
  bank: number
  pitch: number
  /** Where the wings are in their beat, and how far they swing, 0 to 1. */
  beat: number
  swing: number
  /** Wings laid on its back, 0 to 1. */
  folded: number
  /** Where the head turns while it swims. */
  looks: number
  doing: Doing
  seed: number
}

interface Mind extends Gull {
  /** Through the air, and up, m/s. */
  speed: number
  rises: number
  /** Where it wants to be, from the boat: which side, how far, how high, and how fast it goes round. */
  want: { angle: number; far: number; up: number; round: number }
  rest: number
  /** A place on the sea to swim on. */
  spot: [number, number]
}

const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const near = (from: number, to: number, share: number) => from + (to - from) * share

export function createGulls(chance: () => number = Math.random) {
  const between = (a: number, b: number) => a + (b - a) * chance()
  const birds: Mind[] = []
  /** Seconds until they come or go, whether they are here, and how long they still hope for fish. */
  let next = 14
  let here = false
  let hopes = 0
  let quiet = 12
  const cries: Gull[] = []

  function want(b: Mind) {
    const close = hopes > 0
    b.want = {
      // Behind the boat, when there is something to get.
      angle: close ? between(-0.9, 0.9) : between(-Math.PI, Math.PI),
      far: close ? between(9, 17) : between(14, 50),
      up: close ? between(3.5, 7) : between(3.5, 15),
      round: chance() < 0.45 ? 0 : between(0.12, 0.3) * (chance() < 0.5 ? -1 : 1),
    }
    b.rest = between(7, 18)
  }

  function come(a: Around) {
    const from = between(-Math.PI, Math.PI)
    const some = 3 + Math.floor(chance() * (FLOCK - 2))
    while (birds.length < some) {
      const [angle, far] = [from + between(-0.25, 0.25), between(150, 230)]
      const b: Mind = {
        at: [a.x + Math.sin(angle) * far, between(6, 22), a.z + Math.cos(angle) * far],
        heading: angle, bank: 0, pitch: 0, beat: between(0, 6), swing: 1, folded: 0, looks: 0, doing: 'fly', seed: chance(),
        speed: 11, rises: 0, want: { angle: 0, far: 20, up: 8, round: 0 }, rest: 0, spot: [0, 0],
      }
      want(b)
      birds.push(b)
    }
    here = true
    next = between(200, 380)
  }

  function leave() {
    here = false
    const angle = between(-Math.PI, Math.PI)
    for (const b of birds) Object.assign(b, { doing: 'away', want: { angle: angle + between(-0.15, 0.15), far: 900, up: between(12, 30), round: 0 } })
    next = between(90, 240)
  }

  /** Where the outside of the boat is from here: the way out, and how far. */
  function clear(b: Mind, a: Around, soon = 0): [number, number, number] {
    const [s, c] = [Math.sin(a.heading), Math.cos(a.heading)]
    const [dx, dz] = [
      b.at[0] - a.x + (-Math.sin(b.heading) * b.speed + a.wind[0] - a.vx) * soon,
      b.at[2] - a.z + (-Math.cos(b.heading) * b.speed + a.wind[1] - a.vz) * soon,
    ]
    const along = Math.max(-7, Math.min(7, dx * s + dz * c))
    const [ox, oz] = [dx - s * along, dz - c * along]
    const far = Math.hypot(ox, oz) || 1e-3
    return [ox / far, oz / far, far]
  }

  function swim(b: Mind, a: Around, dt: number) {
    const [x, , z] = b.at
    b.at[0] += a.wind[0] * 0.02 * dt
    b.at[2] += a.wind[1] * 0.02 * dt
    b.at[1] = near(b.at[1], a.water(x, z) + 0.03, 1 - Math.exp(-dt * 9))
    // It sits with its bill to the wind.
    const into = Math.atan2(a.wind[0], a.wind[1])
    b.heading += Math.max(-0.5, Math.min(0.5, turnTo(b.heading, into + Math.sin(b.rest * 0.13 + b.seed * 9) * 0.8))) * dt
    b.looks = near(b.looks, Math.sin(Math.floor(b.rest * 0.4) * 7.7 + b.seed * 20) * 0.9, 1 - Math.exp(-dt * 6))
    b.folded = near(b.folded, 1, 1 - Math.exp(-dt * 2.6))
    b.swing = near(b.swing, 0, 1 - Math.exp(-dt * 4))
    b.bank = near(b.bank, 0, 1 - Math.exp(-dt * 5))
    b.pitch = near(b.pitch, 0, 1 - Math.exp(-dt * 5))
    if (b.rest > 0 && clear(b, a)[2] > 9 && here) return
    b.doing = here ? 'fly' : 'away'
    b.speed = 4
    b.rises = 1.4
    want(b)
    if (!here) Object.assign(b.want, { far: 900, up: 20 })
  }

  function fly(b: Mind, a: Around, dt: number) {
    const strong = Math.hypot(...a.wind)
    const level = a.water(b.at[0], b.at[2])
    b.want.angle += b.want.round * dt
    let goal: Vector
    if (b.doing === 'land') goal = [b.spot[0], level + Math.min(9, Math.max(0, 0.16 * Math.hypot(b.spot[0] - b.at[0], b.spot[1] - b.at[2]) - 1.1)), b.spot[1]]
    else {
      const angle = b.want.angle + (hopes > 0 ? a.heading : 0)
      goal = [a.x + Math.sin(angle) * b.want.far, b.want.up, a.z + Math.cos(angle) * b.want.far]
    }
    const [ox, oz, off] = clear(b, a)
    const [sx, sz, soon] = clear(b, a, 0.8)
    // Speed over the sea that would bring it there.
    const moves = b.doing === 'land' ? [0, 0] : [a.vx, a.vz]
    let [gx, gz] = [goal[0] - b.at[0], goal[2] - b.at[2]].map((v) => v * 0.35)
    const long = Math.hypot(gx, gz)
    if (long > 12) [gx, gz] = [(gx / long) * 12, (gz / long) * 12]
    const shy = Math.max(0, 1 - (Math.min(off, soon) - 4.5) / 6)
    if (b.at[1] < 11) [gx, gz] = [gx + (ox + sx) * shy * 9, gz + (oz + sz) * shy * 9]
    const [ax, az] = [gx + moves[0] - a.wind[0], gz + moves[1] - a.wind[1]]
    const wanted = Math.max(b.doing === 'land' ? 5 : SLOW + 1, Math.min(FAST, Math.hypot(ax, az)))
    b.speed += Math.max(-2.5, Math.min(2.5, wanted - b.speed)) * dt

    // It turns by leaning, and never at once.
    const err = turnTo(b.heading, Math.atan2(-ax, -az))
    const lean = Math.max(-0.95, Math.min(0.95, err * 1.3))
    b.bank += Math.max(-1.8, Math.min(1.8, (lean - b.bank) * 3)) * dt
    b.heading += ((GRAVITY * Math.tan(b.bank)) / Math.max(5, b.speed)) * dt

    // Wind over the waves, and over the boat, carries it.
    const carried = SINKS * Math.min(1.2, strong / 9) * (b.at[1] < 14 ? 1 : 0.5)
    let up = Math.max(-2.2, Math.min(1.8, (goal[1] - b.at[1]) * 0.45))
    if (b.doing !== 'land' && b.at[1] - level < 1.6) up = Math.max(up, 1.6 - (b.at[1] - level))
    if (Math.min(off, soon) < 6 && b.at[1] < 10) up = Math.max(up, 1.6)
    const work = Math.max(0, up + SINKS - carried) + 0.5 * Math.max(0, wanted - b.speed) + Math.max(0, SLOW - b.speed) + 0.4 * Math.abs(b.bank)
    // A few beats, then a glide, unless it has to climb hard.
    const bout = Math.sin(b.beat * 0.23 + b.seed * 6) + 0.4 * Math.sin(b.rest * 1.1 + b.seed * 11)
    const swing = work > 1.1 ? 1 : work > 0.35 && bout > 0.35 - work ? 0.75 : 0
    b.swing = near(b.swing, swing, 1 - Math.exp(-dt * 4))
    b.beat += dt * 2 * Math.PI * BEATS * (0.86 + 0.2 * b.swing + 0.08 * b.seed)
    b.rises = near(b.rises, b.swing > 0.3 ? up : Math.min(up, carried - SINKS + 0.2), 1 - Math.exp(-dt * 1.8))
    b.folded = near(b.folded, 0, 1 - Math.exp(-dt * 7))
    b.looks = near(b.looks, 0, 1 - Math.exp(-dt * 3))
    b.pitch = near(b.pitch, Math.atan2(b.rises, b.speed) * 0.8 + 0.05 + (b.doing === 'land' && b.at[1] - level < 1.5 ? 0.45 : 0), 1 - Math.exp(-dt * 4))

    b.at[0] += (-Math.sin(b.heading) * b.speed + a.wind[0]) * dt
    b.at[1] += b.rises * dt
    b.at[2] += (-Math.cos(b.heading) * b.speed + a.wind[1]) * dt
    // Whatever it wants, it does not fly through her.
    if (b.at[1] < 9 && off < 4) {
      b.at[0] += ox * (4 - off) * Math.min(1, dt * 12)
      b.at[2] += oz * (4 - off) * Math.min(1, dt * 12)
    }
    b.at[1] = Math.max(b.at[1], level + 0.04)

    if (b.doing === 'land') {
      if (b.at[1] - level < 0.12) Object.assign(b, { doing: 'sit', rest: between(35, 130) })
      else if (b.rest < -25 || off < 9) {
        b.doing = 'fly'
        want(b)
      }
    } else if (b.doing === 'fly' && b.rest <= 0) {
      // Only on a sea that is not too wild, and not with the boat coming.
      const angle = Math.atan2(a.x - b.at[0], a.z - b.at[2]) + Math.PI + between(-0.8, 0.8)
      const far = between(18, 55)
      if (strong < 9 && hopes <= 0 && chance() < 0.17 && Math.hypot(a.vx, a.vz) < 2) Object.assign(b, { doing: 'land', spot: [a.x + Math.sin(angle) * far, a.z + Math.cos(angle) * far], rest: 0 })
      else want(b)
    }
  }

  return {
    birds: birds as readonly Gull[],
    /** Those that called since this was last emptied. */
    cries,
    get here() {
      return here
    },
    /** There is fish on board. */
    fish() {
      hopes = 75
      if (!here) next = Math.min(next, 6)
      else next = Math.max(next, 90)
      for (const b of birds) if (b.doing === 'fly') b.rest = Math.min(b.rest, between(0, 4))
    },
    step(a: Around, dt: number) {
      dt = Math.min(dt, 0.1)
      if (dt <= 0) return
      const fair = a.sun > -0.03 && a.rain < 4 && Math.hypot(...a.wind) < 17
      next -= dt
      hopes = Math.max(0, hopes - dt)
      if (here && (!fair || next <= 0)) leave()
      else if (!here && fair && next <= 0) come(a)
      else if (!here && !fair) next = Math.max(next, 15)
      for (let i = birds.length - 1; i >= 0; i--) {
        const b = birds[i]
        b.rest -= dt
        if (b.doing === 'sit') swim(b, a, dt)
        else fly(b, a, dt)
        if (b.doing === 'away' && Math.hypot(b.at[0] - a.x, b.at[2] - a.z) > 420) birds.splice(i, 1)
      }
      if (!birds.length || (quiet -= dt) > 0) return
      quiet = hopes > 0 ? between(4, 12) : between(18, 50)
      const loud = birds.filter((b) => Math.hypot(b.at[0] - a.x, b.at[2] - a.z) < 120)
      if (loud.length) cries.push(loud[Math.floor(chance() * loud.length)])
    },
  }
}
