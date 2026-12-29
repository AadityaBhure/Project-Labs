/*
 * A cane rod, a reel that turns freely, a line, a float and what bites under it.
 *
 * The line is a string of points that hang, blow in the wind and lie on the water. The rod bends as far as the line
 * pulls, and swings back. A fish pulls as hard as its size allows, grows tired, and rests in between. The reel gives
 * line once the pull is too strong for it. Needs no browser, so it can be tried in Node.
 */

import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Fish } from './fish.ts'
import { choose, KINDS, lightAt } from './fish.ts'

const G = 9.81
/** From the end of the grip to the tip, m. */
export const LONG = 2.7
export const POINTS = 26
/** Line that hangs from the tip before a cast, m; the hook's place below the float; and all the line on the reel. */
const HANGS = 0.75
export const DEEP = 1.1
const MOST = 110
/** Pull that bends the tip by a metre at first, N. */
const SOFT = 24
/** How far the tip can bend away, m. */
const BEND = 1.35

const add = (a: Vector, b: Vector, much = 1): Vector => [a[0] + b[0] * much, a[1] + b[1] * much, a[2] + b[2] * much]
const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const long = (a: Vector) => Math.hypot(a[0], a[1], a[2])
const unit = (a: Vector): Vector => {
  const l = long(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** Where all of this happens. Places are in the world unless they say otherwise. */
export interface Around {
  water(x: number, z: number): number
  /** The wind over the sea, m/s. */
  wind: { x: number; z: number }
  /** From the world to the boat, and what of the boat is there: null outside, or how high its top is. */
  aboard(p: Vector): { at: Vector; top: number } | null
  /** Back out into the world. */
  out(at: Vector): Vector
  /** How fast the boat goes, m/s. */
  speed: number
  hours: number
  lamp: boolean
}
/** What the person does with it. */
export interface Hand {
  /** The end of the grip and which way the rod points. */
  butt: Vector
  way: Vector
  /** Held, not standing in its holder. */
  held: boolean
  /** The hand turns the reel. */
  reels: boolean
  /** Where a caught fish is held up to be looked at, and which way is out to sea. */
  show: Vector
  sea: Vector
}
export type Doing = 'ready' | 'flying' | 'out' | 'hooked' | 'landed'
export type Sign = 'cast' | 'plop' | 'splash' | 'nibble' | 'bite' | 'missed' | 'hooked' | 'broke' | 'off' | 'landed' | 'aboard' | 'freed' | 'ready'
export interface Heard {
  sign: Sign
  at: Vector
  /** 0 to 1. */
  hard: number
}

export function createTackle(chance: () => number = Math.random) {
  let doing: Doing = 'ready'
  let since = 0
  /** Line that is out, m. */
  let line = HANGS
  /** How far the reel has turned, radians, and how fast the line leaves it, m/s: negative when it is wound in. */
  const reel = { turn: 0, runs: 0 }
  /** How far the tip is bent away from where it would be, and how fast that changes. */
  let bent: Vector = [0, 0, 0]
  let swings: Vector = [0, 0, 0]
  let tip: Vector = [0, 3, 0]
  let pull = 0
  const nodes: Vector[] = Array.from({ length: POINTS }, () => [0, 3, 0])
  const before: Vector[] = nodes.map((n) => [...n])
  let known = false
  let shown: Vector | null = null
  /** The end of the line: the float, or the fish once there is one. */
  let end: Vector = [0, 3, 0]
  let v: Vector = [0, 0, 0]
  /** The float as it is seen, which stands upright in the water. */
  const float = { at: [0, 3, 0] as Vector, up: [0, 1, 0] as Vector, sunk: 0, dips: 0 }
  let fish: (Fish & { way: Vector; beat: number; tired: number; runs: boolean; left: number; strain: number; slack: number; dash: number; out: boolean }) | null = null
  /** Fish that swim away again. */
  let freed: { fish: Fish; at: Vector; v: Vector; way: Vector; beat: number; age: number; wet: boolean }[] = []
  /** Seconds until something happens at the hook, and what is happening. */
  let bite = { left: 20, tugs: 0, under: 0 }
  /** How many fish have gathered under the boat, 0 to 1. */
  let gathered = 0.45
  const heard: Heard[] = []
  const tell = (sign: Sign, at: Vector, hard = 1) => heard.push({ sign, at: [...at], hard })
  const turn = (to: Doing) => {
    doing = to
    since = 0
  }

  function wait({ hours }: Around) {
    const [day, low, night] = lightAt(hours)
    const often = (0.55 * day + 1 * low + 0.65 * night) * (0.45 + 0.75 * gathered)
    // The first few seconds are always quiet.
    bite = { left: 5 - Math.log(1 - 0.95 * chance()) * (13 / often), tugs: 1 + Math.floor(chance() * 3), under: 0 }
  }
  function bring() {
    line = HANGS
    fish = shown = null
    turn('ready')
  }

  /** Lets go of the line at the end of the swing: `hard` from 0 to 1, along a level direction in the world. */
  function cast(way: Vector, hard: number, moving: { x: number; z: number }) {
    if (doing !== 'ready') return
    const fast = 6.5 + 11.5 * hard
    const rise = 0.62 - 0.08 * hard
    const [flat, up] = [Math.cos(rise) * fast, Math.sin(rise) * fast]
    const l = Math.hypot(way[0], way[2]) || 1
    v = [(way[0] / l) * flat + moving.x, up, (way[2] / l) * flat + moving.z]
    end = [...tip]
    // The tip springs forward as the weight leaves it.
    swings = add(swings, [way[0] / l, -0.3, way[2] / l], 5 * hard + 2)
    turn('flying')
    tell('cast', tip, 0.4 + 0.6 * hard)
  }
  /** A quick pull at the rod. */
  function strike(around: Around) {
    swings = add(swings, [0, 1, 0], 4)
    if (doing !== 'out') return
    if (bite.under > 0) {
      const got = choose(around, chance)
      const away = unit([end[0] - tip[0], 0, end[2] - tip[2]])
      fish = { ...got, way: away, beat: 0, tired: 0, runs: true, left: 1.2 + chance(), strain: 0, slack: 0, dash: 0, out: false }
      end = add(end, [0, -DEEP, 0])
      v = [away[0] * 0.8, -0.8, away[2] * 0.8]
      line = Math.max(line, long(minus(end, tip)))
      turn('hooked')
      tell('hooked', float.at)
    }
  }
  /** Lets a caught fish go again, over the side. */
  function release(sea: Vector) {
    if (doing !== 'landed' || !fish) return
    const { kind, long: size, heavy, seed, way, beat } = fish
    freed.push({ fish: { kind, long: size, heavy, seed }, at: [...end], v: add([v[0], 2.1, v[2]], sea, 3.4), way, beat, age: 0, wet: false })
    tell('freed', end)
    end = add(tip, [0, -HANGS, 0])
    v = [0, 0, 0]
    bring()
  }

  /** Off the hook and into the hand. */
  function keep(): Fish | null {
    if (doing !== 'landed' || !fish) return null
    const { kind, long: size, heavy, seed } = fish
    end = add(tip, [0, -HANGS, 0])
    v = [0, 0, 0]
    bring()
    return { kind, long: size, heavy, seed }
  }

  /** Never through the boat: along her side, or away from her stern. */
  function outside(around: Around, dt: number) {
    const on = around.aboard(end)
    if (!on) return
    const side = around.aboard(tip)?.at ?? on.at
    const p: Vector = [...on.at]
    if (side[2] > 6 && on.at[2] > 4) p[2] += 3 * dt
    else p[0] += (Math.sign(side[0]) || 1) * 3 * dt
    end = around.out(p)
  }
  function floats(dt: number, around: Around, hand: Hand) {
    const sea = around.water(end[0], end[2])
    // It goes with the water and a little with the wind.
    const slow = 1 - Math.exp(-dt * 1.4)
    v[0] += (around.wind.x * 0.018 - v[0]) * slow
    v[2] += (around.wind.z * 0.018 - v[2]) * slow
    if (bite.left > 0 && around.speed < 1.8 && line < MOST - 5) bite.left -= dt * (hand.reels ? 0.3 : 1)
    if (bite.left <= 0) {
      if (bite.under > 0) {
        bite.under -= dt
        if (bite.under <= 0) {
          tell('missed', float.at, 0.4)
          wait(around)
        }
      } else if (bite.tugs-- > 0) {
        float.dips += 1.1 + 0.7 * chance()
        bite.left = 0.5 + 1.1 * chance()
        tell('nibble', end, 0.4)
      } else {
        bite.under = hand.held ? 2.8 : 7
        bite.left = 0
        tell('bite', end)
      }
    }
    // Held under by a fish, it goes down a hand's breadth or two and moves about.
    const under = bite.under > 0 ? 0.3 + 0.1 * Math.sin(since * 9) : 0
    const skims = Math.min(0.03, 0.012 * Math.max(0, long(v) - 0.6))
    float.dips += ((under - float.sunk) * 95 - float.dips * 6.5) * dt
    float.sunk = Math.min(0.6, Math.max(-0.05, float.sunk + float.dips * dt))
    if (bite.under > 0) {
      const a = since * 2.3
      v[0] += Math.cos(a) * dt * 1.6
      v[2] += Math.sin(a * 1.3) * dt * 1.6
    }
    end[0] += v[0] * dt
    end[2] += v[2] * dt
    end[1] = sea - float.sunk + skims
    v[1] = 0
    outside(around, dt)

    const off = minus(end, tip)
    const far = long(off)
    if (hand.reels) {
      const fast = 0.9 + 0.09 * Math.min(12, far)
      const was = line
      line = Math.max(1.2, Math.min(line, far * 1.03 + 0.2) - fast * dt)
      reel.runs = (line - was) / Math.max(dt, 1e-4)
    } else if (far > line - 0.25) {
      // The reel turns so easily that a drifting boat takes line off it, up to a point.
      const gives = Math.min(1.1 * dt, Math.max(0, far + 0.3 - line), Math.max(0, 48 - line))
      line += gives
      reel.runs = gives / Math.max(dt, 1e-4)
    } else reel.runs = 0
    pull = 0.12
    if (far > line) {
      // Pulled along over the water.
      const flat = Math.hypot(off[0], off[2]) || 1
      const wanted = Math.sqrt(Math.max(0.01, line * line - off[1] * off[1]))
      const shift = (wanted - flat) / flat
      end[0] += off[0] * shift
      end[2] += off[2] * shift
      const along = (v[0] * off[0] + v[2] * off[2]) / flat
      if (along > 0) v = [v[0] - (along * off[0]) / flat, 0, v[2] - (along * off[2]) / flat]
      pull = 0.3 + Math.min(3, 0.9 * Math.abs(shift * flat) / Math.max(dt, 1e-3))
      if (around.speed > 1.8) bite.left = Math.max(bite.left, 6)
    }
    if (hand.reels && Math.hypot(end[0] - tip[0], end[2] - tip[2]) < 1.1) {
      bring()
      tell('ready', end, 0.3)
    }
  }

  function fights(dt: number, around: Around, hand: Hand) {
    const f = fish!
    const { pull: strong, fast, leaps } = KINDS[f.kind]
    const most = strong * f.heavy ** 0.72
    /** What the reel holds before it gives line, N. A hand on it holds more. */
    const gives = (5 + 9 * f.heavy ** 0.5) * (hand.reels ? 1.4 : 1)
    const sea = around.water(end[0], end[2])
    const deep = sea - end[1]
    const away = minus(end, tip)
    const flat = Math.hypot(away[0], away[2]) || 1

    f.left -= dt
    if (f.left <= 0) {
      f.runs = !f.runs && f.tired < 0.9
      f.left = f.runs ? 1.1 + 2.1 * chance() * (1 - 0.6 * f.tired) : 1 + 2.2 * chance() + 2 * f.tired
      // It changes its mind about where to go.
      f.dash = (chance() - 0.5) * 2.6
    }
    // The boat is the last thing it wants to be near.
    if (flat < 4 && f.tired < 0.55 && !f.runs) Object.assign(f, { runs: true, left: 1.6, dash: (chance() - 0.5) * 1.6 })
    const force = most * (f.runs ? 1 - 0.65 * f.tired : 0.22 * (1 - 0.7 * f.tired))
    const at = Math.atan2(away[2], away[0]) + f.dash
    const wants = f.tired > 0.72 ? 0.15 : f.runs ? 1.4 + 2 * f.heavy ** 0.3 : 0.9
    const steers: Vector = unit([Math.cos(at), Math.max(-0.7, Math.min(0.7, (deep - wants) * 0.7)), Math.sin(at)])

    const far = long(away)
    const towards = far ? (away.map((c) => -c / far) as Vector) : ([0, 1, 0] as Vector)
    // The rod and the line give way like a spring, soft at first.
    const x = Math.max(0, far - line)
    pull = x < BEND ? SOFT * x * (1 + 0.9 * x) : SOFT * BEND * (1 + 0.9 * BEND) + 160 * (x - BEND)
    const was = line
    if (pull > gives) {
      // The reel gives line, as fast as it is pulled.
      line = Math.min(MOST, line + Math.min(7 * dt, (pull - gives) / 45))
      if (hand.reels && f.runs) f.strain += (dt * Math.min(2, pull / gives)) / 1.25
    }
    if (hand.reels) {
      const winds = Math.max(0, 1 - pull / gives) ** 0.6 * 1.5 + (line > far + 0.3 ? 2.2 : 0)
      line = Math.max(1.5, line - winds * dt)
    }
    f.strain = Math.max(0, f.strain - dt * (hand.reels && f.runs ? 0.08 : 0.55))
    reel.runs = (line - was) / Math.max(dt, 1e-4)

    const mass = f.heavy * 1.25
    if (deep > -0.02) {
      const quick = long(v)
      const drag = (most / (fast * fast)) * (1 + quick / fast) * 0.6
      for (let i = 0; i < 3; i++) v[i] += ((steers[i] * force + towards[i] * Math.min(pull, 90) - v[i] * quick * drag) / mass - v[i] * 0.5) * dt
      if (deep < 0.5 && f.runs && f.tired < 0.7 && chance() < leaps * dt * 2.2) {
        // Out of the water in one leap.
        const ahead = unit([v[0], 0, v[2]])
        v = [ahead[0] * fast * 0.55, 3.1 + 1.5 * chance(), ahead[2] * fast * 0.55]
        f.out = true
        tell('splash', [end[0], sea, end[2]], 0.5 + 0.2 * f.heavy ** 0.4)
      }
    } else {
      v[1] -= G * dt
      for (let i = 0; i < 3; i++) v[i] += (towards[i] * Math.min(pull, 30) * 0.3 / mass) * dt
    }
    const quick = long(v)
    const top = fast * 1.7
    if (quick > top) v = v.map((c) => (c * top) / quick) as Vector
    end = add(end, v, dt)
    if (deep <= 0 && f.out && end[1] < around.water(end[0], end[2]) && v[1] < 0) {
      f.out = false
      v[1] *= 0.35
      tell('splash', end, 0.7 + 0.2 * f.heavy ** 0.4)
    } else if (deep > -0.02 && !f.out) end[1] = Math.min(end[1], around.water(end[0], end[2]) - 0.05)

    outside(around, dt)

    // It swims with its head to where it goes, however it is pulled.
    const heads = unit(add(steers, v, 0.5))
    f.way = unit(add(f.way, heads, dt * 7))
    f.beat += dt * (5 + 26 * (force / most) * (1.2 - 0.5 * f.tired))
    // Pulling against the line tires it, large ones more slowly.
    f.tired = Math.min(1, f.tired + (dt * (0.03 + 0.11 * Math.min(1.2, pull / most) + (f.runs ? 0.03 : 0))) / (0.62 + 0.95 * f.heavy ** 0.6))
    f.slack = pull < 0.4 && !hand.reels ? f.slack + dt : 0

    if (f.strain >= 1 || line >= MOST - 0.01) {
      tell('broke', tip)
      lose()
    } else if (f.slack > 14) {
      tell('off', end)
      lose()
    } else if (hand.held && f.tired > 0.62 && flat < 2.3 && far < 6.5 && hand.reels) {
      tell('splash', end, 0.5)
      turn('landed')
      tell('landed', end)
    }
  }
  function lose() {
    const f = fish!
    freed.push({ fish: f, at: [...end], v: [...v], way: f.way, beat: f.beat, age: 0, wet: true })
    end = add(tip, [0, -HANGS, 0])
    v = [0, 0, 0]
    known = false
    bring()
  }

  /** A caught fish hangs from the line where it can be seen. */
  function hangs(dt: number, hand: Hand) {
    const f = fish!
    const goes = 1 - Math.exp(-since * 1.8)
    // It goes along with the boat and with whoever holds it, and swings only a little.
    if (shown && long(minus(hand.show, shown)) < 1) end = add(end, minus(hand.show, shown), 0.9 * goes)
    shown = [...hand.show]
    for (let i = 0; i < 3; i++) v[i] += ((hand.show[i] - end[i]) * (10 + 16 * goes) - v[i] * (4.2 + 2.5 * goes)) * dt
    end = add(end, v, dt)
    line = long(minus(end, tip)) * 1.002
    pull = f.heavy * G * 0.8
    // It hangs by its mouth, and kicks now and then.
    const up = unit(add([0, 1, 0], v, 0.06))
    f.way = unit(add(f.way, up, dt * 6))
    f.beat += dt * (Math.sin(since * 1.7 + f.seed * 6) > 0.72 ? 30 : 2.5)
    reel.runs = 0
  }

  function flies(dt: number, around: Around) {
    const quick = long(v)
    for (let i = 0; i < 3; i++) v[i] += (([around.wind.x, 0, around.wind.z][i] * 0.12 - v[i] * 0.012 * quick) - (i === 1 ? G : 0)) * dt
    end = add(end, v, dt)
    const far = long(minus(end, tip))
    reel.runs = Math.max(0, (far + 0.35 - line) / Math.max(dt, 1e-4))
    line = Math.max(line, far + 0.35)
    pull = 0.2
    const on = around.aboard(end)
    if (on && on.at[1] < on.top) {
      tell('aboard', end)
      bring()
    } else if (end[1] < around.water(end[0], end[2])) {
      tell('plop', end, Math.min(1, quick / 16))
      float.sunk = 0.12
      float.dips = 1.6
      v = [v[0] * 0.12, 0, v[2] * 0.12]
      line = long(minus(end, tip)) + 0.6
      turn('out')
      wait(around)
    }
  }

  /** The points of the line between the tip and its end. */
  function strings(dt: number, around: Around) {
    const last = POINTS - 1
    if (!known) for (let i = 0; i < POINTS; i++) before[i] = nodes[i] = add(tip, minus(end, tip), i / last)
    known = true
    const piece = line / last
    const air = Math.exp(-dt * 3.4)
    const lies = doing === 'out'
    // The sea is asked at every fourth point.
    const seas: number[] = []
    if (lies) for (let i = 0; i <= last; i += 5) seas.push(around.water(nodes[i][0], nodes[i][2]))
    for (let i = 1; i < last; i++) {
      const [n, b] = [nodes[i], before[i]]
      const sea = lies ? seas[Math.floor(i / 5)] + (seas[Math.min(seas.length - 1, Math.floor(i / 5) + 1)] - seas[Math.floor(i / 5)]) * ((i % 5) / 5) : -1e9
      const wet = n[1] < sea + 0.02
      const blown = [around.wind.x * 0.75, 0, around.wind.z * 0.75]
      const next = n.map((c, a) => {
        const now = (c - b[a]) / dt
        const to = wet ? 0 : blown[a]
        return c + (to + (now - to) * (wet ? 0.8 : air) - (a === 1 && !wet ? G * dt : 0)) * dt
      }) as Vector
      if (next[1] < sea + 0.004) next[1] = sea + 0.004
      before[i] = n
      nodes[i] = next
    }
    nodes[0] = tip
    nodes[last] = end
    for (let round = 0; round < 14; round++) {
      for (let k = 0; k < last; k++) {
        // To and fro, so that neither end is favoured.
        const i = round & 1 ? last - 1 - k : k
        const off = minus(nodes[i + 1], nodes[i])
        const far = long(off)
        if (far <= piece || far < 1e-6) continue
        const [a, b] = [i === 0 ? 0 : 1, i + 1 === last ? 0 : 1]
        const much = (far - piece) / far / (a + b || 1)
        if (a) nodes[i] = add(nodes[i], off, much)
        if (b) nodes[i + 1] = add(nodes[i + 1], off, -much)
      }
    }
    for (let i = 1; i < last; i++) {
      const on = doing === 'hooked' || i % 3 ? null : around.aboard(nodes[i])
      if (on && on.at[1] < on.top) nodes[i] = around.out([on.at[0], on.top + 0.01, on.at[2]])
    }
  }
  /** A place on the line, so many metres before its end. */
  function along(back: number): { at: Vector; up: Vector } {
    let left = back
    for (let i = POINTS - 1; i > 0; i--) {
      const off = minus(nodes[i - 1], nodes[i])
      const far = long(off)
      if (far >= left || i === 1) return { at: add(nodes[i], off, Math.min(1, left / (far || 1))), up: unit(off) }
      left -= far
    }
    return { at: tip, up: [0, 1, 0] }
  }

  function step(whole: number, around: Around, hand: Hand) {
    if (whole <= 0) return
    // Coming alongside, fish stay with a boat that lies still, and engines drive them off.
    gathered += ((around.speed < 1 ? 1 : 0) - gathered) * (1 - Math.exp(-whole / (around.speed < 1 ? 150 : 12)))
    const parts = Math.ceil(whole / (1 / 90))
    const dt = whole / parts
    for (let n = 0; n < parts; n++) {
      since += dt
      const rest = add(hand.butt, hand.way, LONG)
      const towards = unit(minus(nodes[1], tip))
      // Only what pulls across the rod bends it.
      const across = add(towards, hand.way, -dot(towards, hand.way))
      const bends = BEND * (1 - Math.exp(-pull / (SOFT * BEND)))
      const to = across.map((c) => c * bends) as Vector
      swings = swings.map((s, i) => s + ((to[i] - bent[i]) * 210 - s * 9) * dt) as Vector
      bent = add(bent, swings, dt)
      const far = long(bent)
      if (far > BEND) bent = bent.map((c) => (c * BEND) / far) as Vector
      // A bent rod is no longer, so its tip also comes back a little.
      tip = add(add(rest, bent), hand.way, -0.32 * dot(bent, bent) / LONG * 1.6)
      if (doing === 'flying') flies(dt, around)
      else if (doing === 'out') floats(dt, around, hand)
      else if (doing === 'hooked') fights(dt, around, hand)
      else if (doing === 'landed') hangs(dt, hand)
      else {
        // It hangs from the tip and swings.
        line += (HANGS - line) * Math.min(1, dt * 5)
        const off = minus(end, tip)
        v = [v[0] + (around.wind.x * 0.25 - v[0] * 0.5) * dt, v[1] - G * dt, v[2] + (around.wind.z * 0.25 - v[2] * 0.5) * dt]
        const was = end
        end = add(end, v, dt)
        const now = minus(end, tip)
        const l = long(now)
        if (l > line) end = add(tip, now, line / l)
        v = minus(end, was).map((c) => Math.max(-9, Math.min(9, (c / dt) * (1 - 1.1 * dt)))) as Vector
        if (long(off) > 6) end = add(tip, [0, -line, 0])
        pull = 0.25
        reel.runs = 0
      }
      strings(dt, around)
      reel.turn = (reel.turn + (reel.runs * dt) / 0.045) % (2 * Math.PI)
    }

    if (doing === 'out') Object.assign(float, { at: [...end], up: unit([-v[0] * 0.25, 1, -v[2] * 0.25]) })
    else {
      float.sunk = float.dips = 0
      Object.assign(float, doing === 'hooked' || doing === 'landed' ? along(doing === 'landed' ? 0.42 : DEEP) : { at: [...end], up: unit(minus(tip, end)) })
    }

    for (const one of freed) {
      one.age += whole
      const deep = around.water(one.at[0], one.at[2]) - one.at[1]
      if (deep > 0) {
        if (!one.wet) tell('splash', one.at, 0.6 + 0.2 * one.fish.heavy ** 0.4)
        if (!one.wet) one.age = 0
        one.wet = true
        const goes = unit([one.v[0] || 0.1, -0.35, one.v[2]])
        one.v = one.v.map((c, i) => c + (goes[i] * KINDS[one.fish.kind].fast * 0.6 - c) * Math.min(1, whole * 2.2)) as Vector
        one.beat += whole * 22
      } else {
        one.v[1] -= G * whole
        one.beat += whole * 12
      }
      one.at = add(one.at, one.v, whole)
      one.way = unit(add(one.way, unit(one.v), whole * 7))
    }
    freed = freed.filter((o) => o.age < 4)
  }

  return {
    step, cast, strike, release, keep, nodes, reel, float, heard,
    get doing() { return doing },
    get since() { return since },
    get tip() { return tip },
    get bent() { return bent },
    get end() { return end },
    get line() { return line },
    get pull() { return pull },
    get fish() { return fish },
    get freed() { return freed },
    get gathered() { return gathered },
    /** A fish holds the float under. */
    get bites() { return doing === 'out' && bite.under > 0 },
    /** Nothing jumps when the rod is somewhere else at once. */
    anew(to: Vector) {
      known = false
      if (doing === 'ready') end = add(to, [0, -HANGS, 0])
      else line = Math.min(MOST - 1, Math.max(line, long(minus(end, to)) + 0.5))
      tip = [...to]
      v = [0, 0, 0]
    },
    /** For checks: something bites in so many seconds. */
    soon(seconds: number) { bite = { left: seconds, tugs: 1, under: 0 } },
  }
}
export type Tackle = ReturnType<typeof createTackle>
