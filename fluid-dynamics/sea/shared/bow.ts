/*
 * The sheet of water the bow throws aside. Water climbs the hull to a height known from measurements,
 * leaves it as fast as the hull's sides widen, and falls clear. Each strip of the sheet is remembered
 * with the speed it left at and then simply flies, so the sheet curls over and drops back into the
 * sea by gravity alone, tearing into threads as it thins. Where it lands it stirs the water.
 */

import type { Boat } from './boat.ts'
import type { Context } from './gl.ts'
import { createProgram } from './gl.ts'
import { deck, DRAUGHT, half, halfAt, keel, LENGTH, STATIONS } from './hull.ts'
import { lightOf } from './light.ts'
import type { View } from './water.ts'

/** Places along the hull that throw water, from just aft of the widening to the stem. */
const ACROSS = 20
const FIRST = -0.05
const LAST = 0.985
/** Strips remembered, and the time between them. */
const ROWS = 30
const EVERY = 0.034
const FLOATS = 10

interface Strip {
  time: number
  /** For both sides and every place: where, velocity, strength. */
  data: Float32Array
  /** Seconds until each place's water is back in the sea. */
  flights: Float32Array
  /** Metres the boat had covered, so patterns stay with the water. */
  way: number
}

/** Where along the hull each place is, closer together towards the stem. */
const place = (i: number) => LAST - (LAST - FIRST) * ((ACROSS - 1 - i) / (ACROSS - 1)) ** 1.4

/** How fast the half width grows towards the stern at s, metres per metre. */
const widening = (s: number) => (half(s - 0.02) - half(s + 0.02)) / (0.02 * LENGTH)

/**
 * How high water climbs a moving bow, and how far behind the stem the crest is: Noblesse and others,
 * 2008, from towing-tank measurements of wedges. The formulas want a wedge, so ours is the one that
 * is as wide as the hull at the crest. Water cannot climb higher than its own speed carries it.
 */
export function bowWave(speed: number, gravity: number, entry = 1) {
  const slow = 1 + speed / Math.sqrt(gravity * DRAUGHT)
  const reach = (speed * speed) / gravity
  const crest = Math.max(0.25, (1.1 * reach) / slow)
  const wide = Math.min(1, half(entry - (2 * crest) / LENGTH) / crest)
  return { crest, height: Math.min((2.2 * reach * wide * Math.sqrt(1 + wide * wide)) / slow, reach / 2) }
}

export interface Bow {
  update(boat: Boat, t: number, dt: number, gravity: number, water: (x: number, z: number) => number): void
  /** How much water it is throwing, about 0 to 1.5. */
  readonly force: number
  /** Somewhere in the torn part of the sheet: place, then velocity. */
  loose(t: number): [number, number, number, number, number, number] | null
  draw(view: View, t: number): void
}

export function createBow(context: Context): Bow {
  const { gl } = context
  const light = lightOf(context)
  const strips: Strip[] = []
  const now: Strip = { time: 0, data: new Float32Array(2 * ACROSS * 7), flights: new Float32Array(2 * ACROSS), way: 0 }
  /** How far above the sea each strip leaves the hull. */
  const drops = new Float32Array(2 * ACROSS)
  const levels: number[] = new Array(ACROSS).fill(0)
  const vertices = new Float32Array(2 * ACROSS * ROWS * FLOATS)
  const indices: number[] = []
  for (let side = 0; side < 2; side++) {
    for (let j = 0; j < ROWS - 1; j++) {
      for (let i = 0; i < ACROSS - 1; i++) {
        const a = (side * ROWS + j) * ACROSS + i
        indices.push(a, a + 1, a + ACROSS, a + 1, a + ACROSS + 1, a + ACROSS)
      }
    }
  }
  const array = gl.createVertexArray()
  const buffer = gl.createBuffer()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW)
  ;[3, 3, 4].forEach((size, i) => {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, [0, 12, 24][i])
  })
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW)
  gl.bindVertexArray(null)

  const program = createProgram(gl, /* glsl */ `
layout(location = 0) in vec3 aPlace;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aKind;  // along the hull, along the way (m), share of its flight done, strength
uniform mat4 uView;
uniform vec3 uEye;
out vec3 vNormal;
out vec3 vWay;
out vec4 vKind;
void main() {
  vNormal = aNormal;
  vWay = aPlace - uEye;
  vKind = aKind;
  gl_Position = uView * vec4(aPlace, 1.0);
}`, /* glsl */ `
in vec3 vNormal;
in vec3 vWay;
in vec4 vKind;
out vec4 colour;
${light.glsl}
float grain(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
void main() {
  if (vKind.w < 0.01) discard;
  // Threads follow the flight, so the pattern is fine along the hull and long along the path.
  vec2 q = vec2(vKind.x * 9.0, vKind.y * 5.0);
  float web = 0.5 * grain(q) + 0.32 * grain(q * vec2(2.3, 2.7) + 11.0) + 0.18 * grain(q * vec2(5.1, 6.3) + 29.0);
  float age = vKind.z;
  // Thins as it spreads: whole at the hull, then holes, then threads.
  float whole = 0.45 + vKind.w * 0.95 - age * 0.62 - 0.9 * max(age - 1.0, 0.0);
  float cover = smoothstep(0.0, 0.16, whole - web * 0.95) * smoothstep(0.0, 0.25, vKind.w);
  float white = clamp(smoothstep(0.05, 0.75, age + 0.5 * (web - 0.5)) * 0.8 + smoothstep(0.35, 0.0, whole - web * 0.9) * 0.6, 0.0, 1.0);
  vec3 way = normalize(vWay);
  vec3 n = normalize(vNormal + 0.5 * vec3(web - 0.5, 0.0, grain(q + 47.0) - 0.5));
  if (dot(n, way) > 0.0) n = -n;
  float shone = reaching(vWay);
  float lit = max(dot(n, SUN), 0.0) * shone;
  float through = max(dot(-n, SUN), 0.0) * shone;
  float mirror = 0.02 + 0.98 * pow(1.0 - max(dot(n, -way), 0.0), 5.0);
  vec3 clear = mix(SKYLIGHT * vec3(0.03, 0.13, 0.15) + SUNLIGHT * vec3(0.02, 0.10, 0.09) * through, sky(reflect(way, n)), mirror);
  vec3 foam = (SKYLIGHT * vec3(0.40, 0.48, 0.56) + SUNLIGHT * (0.45 * lit + 0.28 * through)) * (0.72 + 0.4 * web);
  float solid = mix(0.72, 0.95, white);
  // It starts out as part of the sea, not as an edge.
  colour = vec4(finish(mix(clear, foam, white)), cover * solid * smoothstep(0.0, 0.12, age));
}`)

  let last = -1e6
  let force = 0
  let way = 0
  let gravity = 9.81

  /** Everything that leaves the hull at this moment. */
  function leave(boat: Boat, t: number, dt: number, water: (x: number, z: number) => number) {
    const { hull } = boat
    const speed = Math.max(0, hull.speed)
    const falling = Math.max(0, boat.impact - speed * 0.28)
    // A lifted bow meets the water further back, so everything starts from there.
    const depths = levels.map((_, i) => {
      const middle = boat.place(0, keel(place(i)), (place(i) * LENGTH) / 2)
      levels[i] = water(middle[0], middle[2])
      return levels[i] - middle[1]
    })
    let entry = FIRST
    for (let i = 0; i < ACROSS; i++) {
      if (depths[i] <= 0) continue
      const dry = i < ACROSS - 1 && depths[i + 1] <= 0 ? depths[i] / (depths[i] - depths[i + 1]) : 0
      entry = place(i) + dry * (place(Math.min(ACROSS - 1, i + 1)) - place(i))
    }
    const wave = bowWave(speed, gravity, entry)
    const thrown = (hull.thrown ??= new Float32Array(8))
    now.time = t
    now.way = way
    let sum = 0
    for (let side = 0; side < 2; side++) {
      const sign = side ? 1 : -1
      let [takenX, takenZ, volume] = [0, 0, 0]
      for (let i = 0; i < ACROSS; i++) {
        const s = place(i)
        const behind = ((entry - s) * LENGTH) / 2
        const bow = Math.max(0, (s - 0.2) / 0.8)
        const o = (side * ACROSS + i) * 7
        const station = Math.min(STATIONS - 1, Math.max(0, Math.round(((s + 1) / 2) * STATIONS - 0.5)))
        const own = hull.own?.[station * 3 + (side ? 2 : 0)] ?? 0
        // Where the sea meets this side of the hull, however it leans.
        let foot = boat.place(sign * half(s), 0, (s * LENGTH) / 2)
        let level = water(foot[0], foot[2]) + own
        let wide = 0
        for (let n = 0; n < 2; n++) {
          wide = halfAt(s, level - foot[1])
          foot = boat.place(sign * wide, 0, (s * LENGTH) / 2)
          level = water(foot[0], foot[2]) + own
        }
        // Only where this part of the hull is in the water and its top is not.
        const wet = behind < 0 || wide <= 0 ? 0 : Math.min(1, Math.max(0, (deck(s) + 0.3 - level + foot[1]) / 0.2))
        // Two parabolas: up to the crest, then slowly down. A slamming bow throws water higher still.
        const x = behind / wave.crest
        const profile = x < 1 ? 1 - (1 - x) ** 2 : Math.max(0, 1 - ((x - 1) / 3) ** 2)
        const slam = (bow * Math.min(1, x) * 0.6 * falling * falling) / gravity
        const high = Math.max(0, wave.height * profile + slam - Math.max(0, own)) * wet
        // It climbs the hull as far as there is hull; the rest of the height is flight.
        const free = Math.max(0, deck(s) - 0.05 - (level - foot[1]))
        const climb = Math.min(high * 0.97, free)
        const up = level - foot[1] + climb
        const edge = boat.place(sign * (halfAt(s, up) + 0.01), up, (s * LENGTH) / 2)
        const out = speed * widening(s) * 1.3 + 0.3 + falling * 0.6 * bow
        const forward = speed * 0.14
        now.data[o] = edge[0]
        now.data[o + 1] = edge[1] - 0.05
        now.data[o + 2] = edge[2]
        now.data[o + 3] = hull.dx * forward - hull.dz * sign * out
        now.data[o + 4] = Math.min(6, Math.sqrt(2 * gravity * (high - climb)))
        now.data[o + 5] = hull.dz * forward + hull.dx * sign * out
        drops[side * ACROSS + i] = climb
        // The after end fades, so the sheet has no straight edge there.
        const rim = Math.min(1, i / 4)
        const strength = Math.min(1.1, high / 0.12) * rim
        now.data[o + 6] = strength
        sum += strength
        // How thick the sheet is where it leaves is a guess: a twelfth of its height.
        const flow = (high / 12) * out * rim * ((place(Math.min(ACROSS - 1, i + 1)) - place(Math.max(0, i - 1))) * LENGTH) / 4
        takenX += edge[0] * flow
        takenZ += edge[2] * flow
        volume += flow
      }
      thrown.set(volume > 1e-4 ? [takenX / volume, takenZ / volume, 0.6, volume * dt] : [0, 0, 1, 0], side * 4)
    }
    now.flights = flights(now)
    force = (sum / ACROSS) * 1.2
  }

  /** Seconds each strip of water takes from leaving the hull to reaching the sea. */
  function flights(strip: Strip) {
    return Float32Array.from(drops, (climb, k) => {
      const up = strip.data[k * 7 + 4]
      return (up + Math.sqrt(up * up + 2 * gravity * climb)) / gravity
    })
  }

  const point = [0, 0, 0]
  function fly(strip: Strip, k: number, t: number) {
    const o = k * 7
    const age = t - strip.time
    // Thin water is held back by the air.
    const held = (1 - Math.exp(-0.9 * age)) / 0.9
    point[0] = strip.data[o] + strip.data[o + 3] * held
    point[1] = strip.data[o + 1] + strip.data[o + 4] * age - 0.5 * gravity * age * age
    point[2] = strip.data[o + 2] + strip.data[o + 5] * held
  }

  /** Tells the wake where the sheet comes down, so foam is left there. */
  function land(boat: Boat, t: number) {
    const falls = (boat.hull.falls ??= new Float32Array(8))
    for (let side = 0; side < 2; side++) {
      let [x, z, sum, most] = [0, 0, 0, 0]
      for (let i = 0; i < ACROSS; i++) {
        const k = side * ACROSS + i
        const strip = strips.find((s) => t - s.time >= s.flights[k])
        if (!strip) continue
        fly(strip, k, t)
        const weight = strip.data[k * 7 + 6]
        x += point[0] * weight
        z += point[2] * weight
        sum += weight
        most = Math.max(most, weight)
      }
      falls.set(sum > 0.5 ? [x / sum, z / sum, 0.55 + 0.35 * most, Math.min(0.8, most * 0.75)] : [0, 0, 0, 0], side * 4)
    }
  }

  return {
    get force() {
      return force
    },
    update(boat, t, dt, g, water) {
      gravity = g
      if (t < now.time || t - now.time > 0.5) strips.length = 0
      way += Math.max(0, boat.hull.speed) * dt
      leave(boat, t, dt, water)
      if (t - last >= EVERY || t < last) {
        last = t
        strips.unshift({ ...now, data: now.data.slice() })
        if (strips.length > ROWS - 1) strips.pop()
      }
      land(boat, t)
    },
    loose(t) {
      if (strips.length < 12) return null
      const strip = strips[Math.floor(3 + Math.random() * Math.min(12, strips.length - 4))]
      const k = Math.floor(Math.random() * 2 * ACROSS)
      if (Math.random() > strip.data[k * 7 + 6]) return null
      fly(strip, k, t)
      const age = t - strip.time
      const slow = Math.exp(-0.9 * age)
      const o = k * 7
      return [point[0], point[1], point[2], strip.data[o + 3] * slow, strip.data[o + 4] - gravity * age, strip.data[o + 5] * slow]
    },
    draw(view, t) {
      if (strips.length < 3) return
      const row = (j: number) => (j === 0 ? now : strips[Math.min(j - 1, strips.length - 1)])
      for (let side = 0; side < 2; side++) {
        for (let j = 0; j < ROWS; j++) {
          const strip = row(j)
          for (let i = 0; i < ACROSS; i++) {
            const o = ((side * ROWS + j) * ACROSS + i) * FLOATS
            fly(strip, side * ACROSS + i, t)
            vertices.set(point, o)
            vertices[o + 6] = ((LAST - place(i)) * LENGTH) / 2 + side * 40
            vertices[o + 7] = strip.way
            vertices[o + 8] = (t - strip.time) / (0.08 + strip.flights[side * ACROSS + i])
            vertices[o + 9] = j < ROWS - 1 ? strip.data[(side * ACROSS + i) * 7 + 6] : 0
          }
        }
        for (let j = 0; j < ROWS; j++) {
          for (let i = 0; i < ACROSS; i++) {
            const at = (a: number, b: number) => ((side * ROWS + Math.min(ROWS - 1, Math.max(0, a))) * ACROSS + Math.min(ACROSS - 1, Math.max(0, b))) * FLOATS
            const [p, q, r, u] = [at(j, i + 1), at(j, i - 1), at(j + 1, i), at(j - 1, i)]
            const ax = vertices[p] - vertices[q], ay = vertices[p + 1] - vertices[q + 1], az = vertices[p + 2] - vertices[q + 2]
            const bx = vertices[r] - vertices[u], by = vertices[r + 1] - vertices[u + 1], bz = vertices[r + 2] - vertices[u + 2]
            const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
            const long = Math.hypot(n[0], n[1], n[2]) || 1
            const o = at(j, i)
            for (let c = 0; c < 3; c++) vertices[o + 3 + c] = n[c] / long
          }
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices)
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      program.use()
      light.bind(program)
      gl.uniformMatrix4fv(program.at('uView'), false, view.viewProjection)
      gl.uniform3fv(program.at('uEye'), view.eye)
      gl.bindVertexArray(array)
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0)
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
