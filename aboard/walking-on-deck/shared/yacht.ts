/*
 * How the yacht moves: afloat on the waves, driven by two engines, steered by one rudder, pushed by the wind.
 *
 * Every movement comes from forces. Water pressure on the hull is added up over narrow upright strips. Drag and
 * lift on the hull follow a model measured on a fishing vessel of much the same shape, which holds from full
 * speed down to turning on the spot (Yoshimura, Nakao and Ishibashi, 2009). Each propeller is turned by its own
 * engine through a gearbox, and its thrust depends on how fast the water already moves through it.
 *
 * Inside, `v` is to starboard and `r` turns to starboard, as in books on ships. Headings count to port.
 */

import { GRAVITY } from '../../../fluid-dynamics/sea/shared/spectrum.ts'
import { STATIONS } from '../../../fluid-dynamics/sea/shared/hull.ts'
import { HULL, deckAt, halfAt, keelAt } from './hull.ts'

const WATER = 1025
const AIR = 1.225
const { length: LONG, beam: BEAM } = HULL
/** Length at the waterline and mean depth, which the measured numbers are scaled by. */
const L = 12.6
const D = 1.1

/** Fishery research ship, table 2 of the paper. */
const MEASURED = { surge: 0.118, Yv: -0.4973, Yr: 0.0021, Nv: -0.1696, Nr: -0.0689, drag: 1.201, crossY: 1.355, crossN: 0.858 }

/** Two 120 hp diesels with 2 to 1 gearboxes. The propellers are chosen to take that power at full speed. */
export const ENGINE = { idle: 650, most: 2500, ratio: 2, torque: 380 }
const PROP = { size: 0.58, apart: 0.72, at: -5.1, deep: -0.85, inertia: 7 }
const RUDDER = { area: 0.8, at: -6.45, deep: -0.8, most: (35 * Math.PI) / 180, lift: 2.2 }
/** Share of the slope of the waves that tilts her: the push of a wave fades with depth. */
const FELT = 0.7
/** What the wind meets: from ahead and from the side, square metres, and where the middle of that is. */
const WIND = { front: 8.5, side: 25, ahead: 0.35, up: 1.15 }

/** Farther than any sea here leans her or lifts an end. Only seas that people mix themselves get this far, and nobody on board should be turned over. */
const [HEELS, TIPS] = [0.72, 0.6]
/** What brings her back from there, radians a second, every second. */
const rights = (angle: number, rate: number, most: number) => (Math.abs(angle) < most ? 0 : -40 * (angle - Math.sign(angle) * most) - 5 * rate)

export type Water = (x: number, z: number, t: number) => number
/** The sea as the yacht feels it. */
export interface Sea {
  height: Water
  /** Where the water now at a place would rest. Its change tells how fast the water moves to and fro. */
  rest?(x: number, z: number, t: number): [number, number]
}
/** Wind over the water at ten metres' height, and where it blows to, m/s. */
export interface Wind {
  x: number
  z: number
}
export interface Orders {
  /** Port and starboard, each -1 (full astern) to 1 (full ahead). */
  levers: [number, number]
  /** Port and starboard. */
  running: [boolean, boolean]
  /** -1 to 1, positive to port. */
  wheel: number
}
export interface Engine {
  /** Revolutions a minute. */
  rpm: number
  /** -1 astern, 0 out of gear, 1 ahead. */
  gear: number
  /** Share of the pull it can give that is now used. */
  load: number
  /** Newtons, forward. */
  thrust: number
}

export interface Yacht {
  x: number
  y: number
  z: number
  heading: number
  pitch: number
  roll: number
  /** World velocity, m/s. */
  vx: number
  vy: number
  vz: number
  /** Through the water, forward and to starboard, m/s. */
  speed: number
  sideways: number
  /** Turning, radians a second, positive to port. */
  turning: number
  /** Share of the resting volume now under water. */
  wet: number
  /** How hard the bow is hitting the water, 0 to 1. */
  slam: number
  /** Shaking and lurching that someone on board would feel, m/s2. */
  jolt: number
}

/** Thrust and torque of a three-bladed propeller, for any mix of turning and moving, from its open-water curves. */
function propeller(turns: number, inflow: number): { thrust: number; torque: number } {
  const n = Math.abs(turns)
  const way = Math.sign(turns) || 1
  // The curves are for blades moving forward. Astern they work back to front, and less well.
  const flow = Math.max(-1.1 * n * PROP.size, Math.min(1.1 * n * PROP.size, inflow * way))
  const [n2, nv, vv] = [n * n, (n * flow) / PROP.size, (flow * Math.abs(flow)) / PROP.size ** 2]
  const well = way > 0 ? 1 : 0.68
  // A propeller that is held still drags like a plate.
  const held = Math.max(0, 1 - (n * PROP.size) / Math.max(0.2, Math.abs(inflow))) * 60 * inflow * Math.abs(inflow)
  const thrust = WATER * PROP.size ** 4 * (0.33 * n2 - 0.33 * nv - 0.08 * vv) * way * well - held
  const torque = WATER * PROP.size ** 5 * Math.max(0, 0.035 * n2 - 0.0255 * nv - 0.018 * vv)
  return { thrust, torque: Math.max(torque, WATER * PROP.size ** 5 * 0.004 * n2) }
}

export function createYacht(start: { x: number; z: number; heading: number }) {
  // The hull in strips: nine lengths, each eight across.
  const ACROSS = 8
  const strips = Array.from({ length: STATIONS }, (_, i) => -1 + (2 * (i + 0.5)) / STATIONS).flatMap((s, station) => {
    const wide = halfAt(s, 0.05)
    return Array.from({ length: ACROSS }, (__, j) => {
      const right = ((2 * (j + 0.5)) / ACROSS - 1) * wide
      // How deep the hull goes this far from its middle.
      let bottom = 0.05
      for (let y = 0.05; y >= keelAt(s); y -= 0.01) if (halfAt(s, y) >= Math.abs(right)) bottom = y
      // The house and the cabin aft keep water out too, when she lies far over.
      const house = Math.abs(right) < 1 && s > -0.76 && s < 0.34 ? 0.7 : 0
      return { station, right, forward: (s * LONG) / 2, bottom, top: deckAt(s) + house, area: ((LONG / STATIONS) * 2 * wide) / ACROSS }
    })
  })
  const volumes = strips.map((c) => c.area * Math.max(0, -c.bottom))
  const volume = volumes.reduce((a, b) => a + b, 0)
  const mass = WATER * volume
  const middle = strips.reduce((sum, c, i) => sum + c.forward * volumes[i], 0) / volume
  const plane = strips.reduce((sum, c) => sum + c.area, 0)
  const weightAt = HULL.weightAt

  // Water that has to move along with the hull makes it act heavier than it is.
  const [surge, sway, heave] = [mass * 1.06, mass * 1.75, mass * 1.8]
  const yawInertia = mass * (0.25 * LONG) ** 2 * 1.65
  const pitchInertia = mass * (0.25 * LONG) ** 2 * 1.7
  const rollInertia = mass * (0.39 * BEAM) ** 2 * 1.25
  const scale = 0.5 * WATER * L * D
  /** Slows heaving and pitching: the waves that these send out. */
  const spread = 0.3 * 2 * Math.sqrt(WATER * GRAVITY * plane * heave) / plane

  const stations = Array.from({ length: STATIONS }, (_, i) => strips[i * ACROSS].forward)
  const outer = stations.map((_, i) => Math.abs(strips[i * ACROSS].right))
  const share = stations.map((_, i) => volumes.slice(i * ACROSS, (i + 1) * ACROSS).reduce((a, b) => a + b, 0) / volume)

  const body: Yacht = { x: start.x, y: 0, z: start.z, heading: start.heading, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, speed: 0, sideways: 0, turning: 0, wet: 1, slam: 0, jolt: 0 }
  const engines: [Engine, Engine] = [{ rpm: 0, gear: 0, load: 0, thrust: 0 }, { rpm: 0, gear: 0, load: 0, thrust: 0 }]
  const shafts = [0, 0]  // turns a second, ahead
  const wait = [0, 0]    // seconds until the next gear takes hold
  let [u, v, r, pitchRate, rollRate, rudder] = [0, 0, 0, 0, 0, 0]
  let started = false

  // The water at each station: port, middle, starboard.
  const level = new Float64Array(STATIONS * 3)
  const were = new Float64Array(STATIONS * 3)
  const rising = new Float64Array(STATIONS * 3)
  const slopeAhead = new Float64Array(STATIONS)
  const slopeRight = new Float64Array(STATIONS)
  /** How the water itself moves, forward and to starboard: at the stern, amidships and at the bow. */
  const moves = [[0, 0], [0, 0], [0, 0]]
  const depths = new Float32Array(STATIONS)
  const air = { x: 0, z: 0, gust: 0, veer: 0, seed: 7 }

  /** Something that pulls at her from outside, such as an anchor: newtons in the world, and where it is made fast, ahead and up. */
  const tow = { force: [0, 0, 0] as [number, number, number], ahead: 0, up: 0 }

  const chance = () => (air.seed = (air.seed * 16807) % 2147483647) / 2147483647 - 0.5

  const found = [0, 0, 0]
  /** Reads the sea where the hull is now. */
  function read(sea: Sea, t: number, dt: number) {
    const [fx, fz] = [-Math.sin(body.heading), -Math.cos(body.heading)]
    were.set(level)
    for (let i = 0; i < STATIONS; i++) {
      for (let side = -1; side <= 1; side++) {
        const right = side * outer[i]
        found[side + 1] = sea.height(body.x + fx * stations[i] - fz * right, body.z + fz * stations[i] + fx * right, t)
      }
      // Under the surface short waves are weaker, so across her width she feels less of their slope.
      for (let k = 0; k < 3; k++) level[i * 3 + k] = found[1] + (found[k] - found[1]) * FELT
    }
    for (let i = 0; i < STATIONS; i++) {
      const [a, b] = [Math.max(0, i - 1), Math.min(STATIONS - 1, i + 1)]
      slopeAhead[i] = (level[b * 3 + 1] - level[a * 3 + 1]) / (stations[b] - stations[a])
      slopeRight[i] = (level[i * 3 + 2] - level[i * 3]) / (2 * outer[i])
      for (let k = 0; k < 3; k++) {
        const side = (k - 1) * outer[i]
        // The hull has moved on since the last look, so part of the change is only the slope passed over.
        const passed = (u - r * side) * slopeAhead[i] + (v + r * stations[i]) * slopeRight[i]
        rising[i * 3 + k] = dt > 0 && started ? Math.max(-6, Math.min(6, (level[i * 3 + k] - were[i * 3 + k]) / dt - passed)) : 0
      }
    }
    if (sea.rest && dt > 0) {
      ;[-0.32, 0, 0.32].forEach((s, i) => {
        const [x, z] = [body.x + fx * s * LONG, body.z + fz * s * LONG]
        const [was, now] = [sea.rest!(x, z, t - dt), sea.rest!(x, z, t)]
        // Water moves less further down; this is the mean over the depth of the hull.
        const [wx, wz] = [((was[0] - now[0]) / dt) * 0.85, ((was[1] - now[1]) / dt) * 0.85]
        moves[i][0] = Math.max(-5, Math.min(5, wx * fx + wz * fz))
        moves[i][1] = Math.max(-5, Math.min(5, -wx * fz + wz * fx))
      })
    }
    started = true
  }

  /** Wind comes in gusts of some seconds, and shifts a little as it does. */
  function blow(wind: Wind, dt: number) {
    const keep = Math.exp(-dt / 5)
    const kick = Math.sqrt(12 * (1 - keep * keep))
    air.gust = air.gust * keep + 0.14 * kick * chance()
    air.veer = air.veer * keep + 0.09 * kick * chance()
    const [c, s] = [Math.cos(air.veer), Math.sin(air.veer)]
    // Lower down than ten metres it blows less.
    const strong = 0.82 * Math.max(0, 1 + air.gust)
    air.x = (wind.x * c - wind.z * s) * strong
    air.z = (wind.x * s + wind.z * c) * strong
  }

  /** How hard the propellers push, compared with the real ones. */
  let power = 1
  const wash: [number, number] = [0, 0]
  function run(i: 0 | 1, orders: Orders, inflow: number, h: number) {
    const engine = engines[i]
    const lever = orders.levers[i]
    const wanted = !orders.running[i] || Math.abs(lever) < 0.05 ? 0 : Math.sign(lever)
    if (wanted !== engine.gear) {
      // Out of gear at once; into the other only when the engine has slowed and a moment has passed.
      if (engine.gear) wait[i] = 0.7
      engine.gear = 0
      wait[i] = Math.max(0, wait[i] - h)
      if (!wait[i] && engine.rpm < 950) engine.gear = wanted
    }
    const target = !orders.running[i] ? 0 : wanted && engine.gear === wanted ? ENGINE.idle + (ENGINE.most - ENGINE.idle) * Math.max(0, (Math.abs(lever) - 0.1) / 0.9) : ENGINE.idle
    const { thrust, torque } = propeller(shafts[i], inflow)
    if (engine.gear) {
      // The governor gives what is needed to hold the revolutions, up to what the engine has.
      const revs = Math.abs(shafts[i]) * 60 * ENGINE.ratio
      const most = ENGINE.torque * (revs < 1500 ? 0.62 + 0.38 * (revs / 1500) : 1 - 0.12 * ((revs - 1500) / 1000) - Math.max(0, revs - ENGINE.most) / 150)
      const pull = Math.max(-40, Math.min(most, (target - revs) * 4 + (torque / ENGINE.ratio) * 0.9))
      const turning = ((pull * ENGINE.ratio * 0.96 - torque) / PROP.inertia) * h / (2 * Math.PI)
      shafts[i] = engine.gear * Math.max(0, Math.abs(shafts[i]) + (Math.sign(shafts[i] || engine.gear) === engine.gear ? turning : -h * 12))
      engine.rpm += (Math.abs(shafts[i]) * 60 * ENGINE.ratio - engine.rpm) * (1 - Math.exp(-h / 0.08))
      engine.load = Math.max(0, pull / ENGINE.torque)
    } else {
      shafts[i] *= Math.exp(-h / 0.35)
      engine.rpm += (target - engine.rpm) * (1 - Math.exp(-h / (target ? 0.45 : 0.6)))
      engine.load = orders.running[i] ? 0.06 : 0
    }
    engine.thrust = thrust * power
    const met = Math.max(0, inflow * Math.sign(thrust))
    wash[i] = Math.sign(thrust) * (Math.sqrt(met ** 2 + (8 * Math.abs(thrust)) / (WATER * Math.PI * PROP.size ** 2)) - met)
    return thrust * power
  }

  return {
    body, mass, depths, engines,
    /** How much faster than the water around it each propeller sends its water off, m/s: astern, or ahead if below 0. */
    wash,
    /** Where the propellers are. */
    propellers: PROP,
    /** The water at each place along the hull, stern first: to port, in the middle and to starboard. Its height, and how fast it rises, m/s. */
    water: { level, rising, ahead: stations as readonly number[], half: outer as readonly number[] },
    /** The rudder's angle, radians, positive to port. */
    get rudder() {
      return rudder
    },
    /** The wind over the deck's height, in the world, m/s. */
    air, tow,
    set power(to: number) {
      power = to
    },
    step(sea: Sea, t: number, dt: number, orders: Orders, wind: Wind, gravity = GRAVITY) {
      if (dt <= 0) return body
      read(sea, t, dt)
      blow(wind, dt)
      const parts = Math.max(1, Math.ceil(dt * 120))
      const h = dt / parts
      let [hit, shook] = [0, 0]
      for (let n = 0; n < parts; n++) {
        // The rudder follows the wheel through its chains.
        const turned = orders.wheel * RUDDER.most
        rudder += Math.sign(turned - rudder) * Math.min(Math.abs(turned - rudder), 0.35 * h)

        // ---------------------------------------------------------------- up and down, pitching and rolling
        const [sp, cp, sr, cr] = [Math.sin(body.pitch), Math.cos(body.pitch), Math.sin(body.roll), Math.cos(body.roll)]
        let [lift, pitchTorque, rollTorque, under, bow] = [0, 0, 0, 0, 0]
        const wetAt = new Float64Array(STATIONS)
        for (let i = 0; i < strips.length; i++) {
          const c = strips[i]
          const ahead = c.forward - middle
          const share_ = c.right / outer[c.station]  // -1 to 1 across the station
          const k = c.station * 3
          const across = (of: Float64Array) => (share_ < 0 ? of[k + 1] + (of[k + 1] - of[k]) * share_ : of[k + 1] + (of[k + 2] - of[k + 1]) * share_)
          const bottom = body.y + ahead * sp - c.right * cp * sr + c.bottom * cp * cr
          const depth = Math.min(c.top - c.bottom, Math.max(0, across(level) - bottom))
          if (depth <= 0) continue
          const lever = c.bottom + depth / 2 - weightAt
          const front = ahead * cp - lever * sp
          const side = c.right * cr + lever * sr
          // Rolling makes few waves, so its own damping is below.
          const falls = body.vy + pitchRate * front - rising[k + 1]
          const push = WATER * gravity * depth * c.area
          const slow = falls * (spread + 0.35 * WATER * Math.abs(falls)) * Math.min(1, depth / 0.3) * c.area
          lift += push - slow
          pitchTorque += (push - slow) * front
          rollTorque -= push * side
          under += c.area * depth
          wetAt[c.station] += c.area * depth
          if (c.station >= STATIONS - 2 && depth < c.top - c.bottom) bow = Math.max(bow, -falls)
        }
        body.wet = under / volume
        const grip = Math.min(1, body.wet)
        hit = Math.max(hit, Math.min(1, Math.max(0, bow - 1.3) / 2.2))

        // ---------------------------------------------------------------- along, across and turning
        let [X, Y, N, K] = [0, 0, 0, 0]
        /** A push to starboard at some place: how far ahead, and how high. */
        const shove = (force: number, ahead: number, up: number) => {
          Y += force
          N += force * (ahead - middle)
          K += force * (up - weightAt)
        }
        // Each part of the hull is carried by the slope of the water it is in.
        const eased = 1.75
        for (let i = 0; i < STATIONS; i++) {
          const held = WATER * gravity * wetAt[i]
          X -= held * slopeAhead[i] * 1.06
          // It turns with the slope of the water too, and that is already in the pressure on the strips.
          Y -= held * slopeRight[i] * eased
          N -= held * slopeRight[i] * eased * (stations[i] - middle)
        }
        // Speed through the water, which itself moves to and fro in the waves.
        const water = moves[1]
        const [ur, vr] = [u - water[0], v - water[1]]
        const turnsWater = (moves[2][1] - moves[0][1]) / (0.64 * LONG)
        const rr = r - turnsWater

        // Drag: skin friction, and the waves she makes, which grow so steeply that they set her top speed.
        const froude = Math.abs(ur) / Math.sqrt(gravity * L)
        const friction = 0.5 * WATER * 43 * 0.0038 * ur * Math.abs(ur)
        const waves = mass * gravity * (0.0125 * (froude / 0.35) ** 4 + 0.33 * Math.max(0, froude - 0.34) ** 1.15) * Math.sign(ur)
        // Her flat stern goes first when she backs.
        X -= (friction + waves + 25 * ur) * (ur < 0 ? 2.4 : 1) * grip
        X += scale * MEASURED.surge * L * vr * rr * 0.6 * grip
        shove(scale * (MEASURED.Yv * vr * Math.abs(ur) + MEASURED.Yr * L * rr * ur) * grip, middle, -0.5)
        N += scale * L * (MEASURED.Nv * vr * ur + MEASURED.Nr * L * rr * Math.abs(ur)) * grip
        // Water that has to flow across under the hull.
        let [sideY, sideN] = [0, 0]
        for (let i = 0; i < STATIONS; i++) {
          const at = -0.5 + (i + 0.5) / STATIONS
          const [a, b] = [vr + MEASURED.crossY * rr * at * L, vr + MEASURED.crossN * rr * at * L]
          sideY -= (Math.abs(a) * a) / STATIONS
          sideN -= (Math.abs(b) * b * at) / STATIONS
        }
        shove(scale * MEASURED.drag * sideY * grip, middle, -0.55)
        N += scale * L * MEASURED.drag * sideN * grip

        // Two propellers, side by side. The hull drags some water along, so they meet it a little slower.
        const under_ = Math.min(1, Math.max(0, (wetAt[1] / (share[1] * volume)) * 1.6 - 0.4))
        let wash = 0
        for (const i of [0, 1] as const) {
          const side = i ? PROP.apart : -PROP.apart
          const inflow = (ur - rr * side) * 0.93
          const thrust = run(i, orders, inflow, h) * under_
          const felt = thrust * (thrust > 0 ? 0.9 : 0.8)
          X += felt
          N -= felt * side
          pitchTorque += felt * (weightAt - PROP.deep)
          // Going astern, the water it throws against the hull pushes the stern sideways, each to its own side.
          if (shafts[i] < 0) shove((i ? 1 : -1) * thrust * 0.12, PROP.at, PROP.deep)
          if (thrust > 0) wash += (Math.sqrt(Math.max(0, inflow) ** 2 + (8 * thrust) / (WATER * Math.PI * PROP.size ** 2)) - Math.max(0, inflow)) / 2
        }
        // One rudder between them, so only the edge of their wash reaches it.
        const flow = ur * 0.95 + wash * 0.16
        const slip = vr + rr * (RUDDER.at - middle)
        // Water that slips past the stern sideways meets the rudder at an angle too, which keeps her straight.
        const drift = Math.atan2(0.75 * slip, Math.max(0.3, Math.abs(flow)))
        const angle = Math.max(-0.65, Math.min(0.65, drift - Math.sign(flow) * rudder))
        const press = 0.5 * WATER * RUDDER.area * RUDDER.lift * (flow * flow + (0.75 * slip) ** 2) * Math.sin(angle) * (flow >= 0 ? 1 : 0.55) * under_
        // The hull just ahead of it feels part of the same push.
        shove(-press * Math.cos(rudder) * 1.25, RUDDER.at, RUDDER.deep)
        X -= Math.sign(flow) * Math.abs(press * Math.sin(rudder)) * 0.85

        // The wind, as it is felt on board.
        const [ax, az] = [-Math.sin(body.heading), -Math.cos(body.heading)]
        const wa = air.x * ax + air.z * az - u
        const ws = -air.x * az + air.z * ax - v
        const blows = Math.hypot(wa, ws)
        X += 0.5 * AIR * 0.65 * WIND.front * blows * wa
        const lean = 0.5 * AIR * 0.85 * WIND.side * blows * ws
        // From ahead it presses on the front of what it meets, from astern on the back (Blendermann).
        const from = Math.atan2(Math.abs(ws), -wa)
        shove(lean, WIND.ahead - 0.18 * (from - Math.PI / 2) * LONG, WIND.up)

        if (tow.force[0] || tow.force[1] || tow.force[2]) {
          const [fx, fy, fz] = tow.force
          X += fx * ax + fz * az
          shove(-fx * az + fz * ax, tow.ahead, tow.up)
          lift += fy
          pitchTorque += fy * (tow.ahead - middle)
        }

        // At speed she sinks into the trough of her own waves and lifts her bow.
        const squat = Math.min(1, Math.max(0, (froude - 0.28) / 0.2)) ** 2 * grip
        lift -= squat * 0.09 * WATER * gravity * plane
        pitchTorque += squat * 0.055 * mass * gravity * 9.5
        // Rolling: little to stop it at rest, more as the hull and keel cut through the water.
        const rolls = 2 * Math.sqrt(rollInertia * mass * gravity * 0.7)
        rollTorque -= rollRate * rolls * (0.08 + 0.05 * Math.min(2, Math.abs(ur) / 2.5) + 0.3 * Math.abs(rollRate)) * grip

        const before = body.vy
        body.vy += (lift / heave - (gravity * mass) / heave) * h
        shook = Math.max(shook, Math.abs(body.vy - before) / h)
        body.y += body.vy * h
        pitchRate += (pitchTorque / pitchInertia + rights(body.pitch, pitchRate, TIPS)) * h
        body.pitch += pitchRate * h
        const [du, dv] = [(X + mass * v * r) / surge, (Y - mass * u * r) / sway]
        // Her weight wants to go straight on while the water turns her, so she leans.
        rollRate += ((rollTorque + K) / rollInertia + rights(body.roll, rollRate, HEELS)) * h
        body.roll += rollRate * h
        u += du * h
        v += dv * h
        r += (N / yawInertia) * h

        body.heading -= r * h
        body.vx = ax * u - az * v
        body.vz = az * u + ax * v
        body.x += body.vx * h
        body.z += body.vz * h
        body.speed = ur
        body.sideways = vr
        body.turning = -r
      }
      body.slam = Math.max(hit, body.slam * Math.exp(-dt * 4))
      body.jolt += (shook - body.jolt) * (1 - Math.exp(-dt * 6))
      const [sp, lean] = [Math.sin(body.pitch), Math.cos(body.pitch) * Math.cos(body.roll)]
      for (let i = 0; i < STATIONS; i++) {
        const keel = keelAt(-1 + (2 * (i + 0.5)) / STATIONS)
        depths[i] = Math.min(deckAt(0) - keel, Math.max(0, level[i * 3 + 1] - body.y - (stations[i] - middle) * sp - keel * 0.95 * lean))
      }
      return body
    },
  }
}
