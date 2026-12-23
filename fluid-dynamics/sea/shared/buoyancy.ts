/*
 * How a hull moves in waves, from forces alone. The hull is cut into 27 upright columns. Each one is
 * pushed up by the weight of the water it displaces, resists moving through the water, and is pushed
 * along by the slope of the sea. Heaving, pitching, rolling, surfing and broaching all come from that.
 */

import { GRAVITY } from './spectrum.ts'

const WATER = 1025

export interface Column {
  /** Position on the hull: to the right, forward. */
  right: number
  forward: number
  bottom: number
  top: number
  area: number
}

export interface Floating {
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
  /** Share of the resting volume now under water. */
  wet: number
  /** Forward speed. */
  speed: number
}

export interface Drive {
  /** -1 to 1. */
  throttle: number
  /** Turning wanted, radians a second; positive to the left. */
  steer: number
}

export interface Shape {
  columns: Column[]
  length: number
  beam: number
  /** Speed at full throttle in flat water, m/s. */
  topSpeed: number
  /** Height of the centre of gravity above the waterline. */
  weightAt: number
}

export type Water = (x: number, z: number, t: number) => number

export function createFloating(shape: Shape, start: { x: number; z: number; heading: number }) {
  const { columns, length, beam } = shape
  // At rest it displaces exactly its own weight, with its weight above the middle of that volume.
  const volumes = columns.map((c) => c.area * Math.max(0, -c.bottom))
  const volume = volumes.reduce((a, b) => a + b, 0)
  const mass = WATER * volume
  const middle = columns.reduce((sum, c, i) => sum + c.forward * volumes[i], 0) / volume
  // Water that has to move along with the hull makes it act heavier than it is.
  const heave = mass * 1.8
  const pitchInertia = mass * (0.25 * length) ** 2 * 1.7
  const rollInertia = mass * (0.38 * beam) ** 2 * 1.3
  const push = 1.3 * mass
  const resist = push / shape.topSpeed ** 2

  const body: Floating = { x: start.x, y: 0, z: start.z, heading: start.heading, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, wet: 1, speed: 0 }
  let pitchRate = 0
  let rollRate = 0
  let yawRate = 0
  const level = new Float64Array(columns.length)
  const rising = new Float64Array(columns.length)
  const raised = new Float64Array(columns.length)
  /** How deep the keel is at each cross-section, in the water it moves aside. */
  const depths = new Float32Array(columns.length / 3)
  /** How the boat has settled into its own waves: lift, and slope along the hull. */
  let sunk = 0
  let trim = 0

  return {
    body, mass, depths,
    /** `own` is how far the boat's own waves lift the water at each column. */
    step(water: Water, t: number, dt: number, drive: Drive, gravity = GRAVITY, own?: Float32Array) {
      const fx = -Math.sin(body.heading)
      const fz = -Math.cos(body.heading)
      // Height, rise and slope of the sea under each column.
      let mean = 0
      let along = 0
      let across = 0
      let ff = 0
      let rr = 0
      columns.forEach((c, i) => {
        const x = body.x + fx * c.forward - fz * c.right
        const z = body.z + fz * c.forward + fx * c.right
        level[i] = water(x, z, t)
        rising[i] = dt > 0 ? (level[i] - water(x, z, t - dt)) / dt : 0
        mean += level[i] / columns.length
      })
      columns.forEach((c, i) => {
        along += c.forward * (level[i] - mean)
        across += c.right * (level[i] - mean)
        ff += c.forward ** 2
        rr += c.right ** 2
      })
      along /= ff
      across /= rr
      // A wave's push fades with depth, to about 0.8 averaged over this hull. Those waves travel with the boat, so they shift where it floats but do not shake it. The
      // push they give backwards is already part of the hull's resistance.
      const settle = 1 - Math.exp(-dt / 0.15)
      if (own) columns.forEach((_, i) => (level[i] += raised[i] += (own[i] * 0.8 - raised[i]) * settle))

      if (own) {
        const slowly = 1 - Math.exp(-dt / 2)
        const lifted = raised.reduce((a, b) => a + b, 0) / raised.length
        sunk += (lifted - sunk) * slowly
        trim += (columns.reduce((sum, c, i) => sum + c.forward * raised[i], 0) / ff - trim) * slowly
      }

      const parts = 6
      const h = dt / parts
      for (let n = 0; n < parts; n++) {
        const sp = Math.sin(body.pitch)
        const cp = Math.cos(body.pitch)
        const sr = Math.sin(body.roll)
        const cr = Math.cos(body.roll)
        let lift = 0
        let pitchTorque = 0
        let rollTorque = 0
        let under = 0
        columns.forEach((c, i) => {
          const ahead = c.forward - middle
          const bottom = body.y + ahead * sp - c.right * cp * sr + c.bottom * cp * cr
          const depth = Math.min(c.top - c.bottom, Math.max(0, level[i] - bottom))
          if (depth <= 0) return
          const lever = c.bottom + depth / 2 - shape.weightAt
          const front = ahead * cp - lever * sp
          const side = c.right * cr + lever * sr
          const speed = body.vy + pitchRate * front - rollRate * side - rising[i]
          const force = WATER * c.area * (gravity * depth - speed * (1.5 + 0.5 * Math.abs(speed)) * Math.min(1, depth / 0.3))
          lift += force
          pitchTorque += force * front
          rollTorque -= force * side
          under += c.area * depth
        })
        body.wet = under / volume
        const grip = Math.min(1, body.wet)

        body.vy += (lift / heave - (gravity * mass) / heave) * h
        body.y += body.vy * h
        pitchRate += (pitchTorque / pitchInertia) * h
        body.pitch += pitchRate * h
        rollRate += (rollTorque / rollInertia - rollRate * 0.35) * h
        body.roll += rollRate * h

        // Along and across the hull. The sea's slope pushes it downhill, which is what surfing is.
        const ax = -Math.sin(body.heading)
        const az = -Math.cos(body.heading)
        let ahead = body.vx * ax + body.vz * az
        let sideways = -body.vx * az + body.vz * ax
        ahead += ((push * drive.throttle * grip - resist * grip * ahead * Math.abs(ahead) - mass * gravity * along * body.wet) / (mass * 1.07)) * h
        sideways += ((-mass * gravity * across * body.wet) / (mass * 1.8) - sideways * (0.9 + 0.8 * Math.abs(sideways)) * grip) * h
        yawRate += (drive.steer * Math.min(1, Math.abs(ahead) / 3) * Math.sign(ahead || 1) - yawRate) * 1.6 * grip * h
        // Turning throws the weight outwards.
        rollRate += ((yawRate * ahead * (0.15 + shape.weightAt) * mass) / rollInertia) * h
        body.heading += yawRate * h
        body.vx = ax * ahead - az * sideways
        body.vz = az * ahead + ax * sideways
        body.speed = ahead
        body.x += body.vx * h
        body.z += body.vz * h
      }
      const sp = Math.sin(body.pitch)
      const lean = Math.cos(body.pitch) * Math.cos(body.roll)
      // Quick ripples of its own making are left out, or the hull would push them ever higher.
      for (let i = 0; i < depths.length; i++) {
        const c = columns[i * 3 + 1]
        depths[i] = Math.min(c.top - c.bottom, Math.max(0, level[i * 3 + 1] - raised[i * 3 + 1] + sunk + trim * c.forward - body.y - (c.forward - middle) * sp - c.bottom * lean))
      }
      return body
    },
  }
}
