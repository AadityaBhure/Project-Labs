/*
 * Spray. Where hull and sea run into each other, the water has nowhere to go but up and out. How much, and how high,
 * follows from how fast they meet, which the yacht's own motion knows at nine places along each side. Drops, clumps
 * and mist then fly by themselves: they fall, the wind takes them, and what lands on board wets it and runs over the
 * deck. Where the sea climbs above the rail, it comes over as solid water.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { Pose, View } from '../../../fluid-dynamics/sea/shared/water.ts'
import { deckAt, halfAt, keelAt, LENGTH } from '../../walking-on-deck/shared/hull.ts'
import type { createYacht } from '../../walking-on-deck/shared/yacht.ts'
import type { Shipped } from './shipped.ts'
import { deckHeight } from './shipped.ts'

type Afloat = Pick<ReturnType<typeof createYacht>, 'body' | 'water' | 'air'>
const G = 9.81
const FLOATS = 12
/** Slower than this they meet without a splash, m/s. */
const GENTLE = 2.1
const [DROP, CLUMP, MIST] = [0, 1, 2]
/** How many of each kind, out of one. */
const SHARE = [0.5, 0.42]
/** How soon air slows each kind, per second, and how long it can be seen, seconds. */
const DRAG = [0.55, 0.5, 2.1]
const LIFE = [2.4, 2.2, 1.9]

export function createThrown(context: Context, capacity: number, shipped: Shipped) {
  const { gl } = context
  const data = new Float32Array(capacity * FLOATS)
  const [age, kind, size] = [new Float32Array(capacity).fill(1e3), new Uint8Array(capacity), new Float32Array(capacity)]
  const [at, speed] = [new Float32Array(capacity * 3), new Float32Array(capacity * 3)]
  const seeds = Float32Array.from({ length: capacity }, () => Math.random() * 100)
  let next = 0
  let shown = 0
  const owed = new Float32Array(18)
  /** How long ago a breaking crest struck each place, seconds, and how hard, m/s. */
  const [struck, blow] = [new Float32Array(18).fill(9), new Float32Array(18)]
  const was = { pitch: 0, roll: 0, known: false }
  /** How hard spray strikes the deck and the front windows now, each about 0 to 1, for the ear. */
  const beats = { deck: 0, glass: 0, sea: 0 }
  const slaps: { at: [number, number, number]; hard: number }[] = []

  let program: Program | null = null
  let array: WebGLVertexArrayObject | null = null
  const buffer = gl.createBuffer()
  function start(): Program {
    const light = lightOf(context)
    if (!array) {
      array = gl.createVertexArray()
      gl.bindVertexArray(array)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
      for (let i = 0; i < 3; i++) {
        gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16)
        gl.vertexAttribDivisor(i, 1)
      }
      gl.bindVertexArray(null)
    }
    return (program ??= createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aPlace;   // where, size
layout(location = 1) in vec4 aSpeed;   // how fast, kind
layout(location = 2) in vec4 aMore;    // age as a share of its life, seed
uniform mat4 uView;
uniform vec3 uEye;
uniform vec3 uLens;    // height over width, zoom, half the height in pixels
out vec2 vAt;
flat out vec4 vKind;   // kind, age, seed, strength
out vec3 vWay;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec3 p = aPlace.xyz;
  vWay = p - uEye;
  float size = aPlace.w, strength = 1.0;
  vec4 a = uView * vec4(p, 1.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vKind = vec4(aSpeed.w, aMore.x, aMore.y, 0.0);
  if (a.w < 0.15) return;
  if (aSpeed.w < 0.5) {
    // A drop is a short streak, as an eye sees it.
    vec4 b = uView * vec4(p - aSpeed.xyz * 0.016, 1.0);
    if (b.w < 0.15) return;
    vec2 way = (a.xy / a.w - b.xy / b.w) * vec2(1.0 / uLens.x, 1.0);
    way = length(way) > 1e-5 ? normalize(way) : vec2(0.0, 1.0);
    float drawn = max(size, 0.8 * a.w / (uLens.y * uLens.z));
    vec4 at = mix(b, a, vAt.y * 0.5 + 0.5);
    at.xy += (vec2(-way.y, way.x) * vAt.x + way * vAt.y) * drawn * uLens.y * vec2(uLens.x, 1.0);
    gl_Position = at;
    strength = min(1.0, 1.4 * size / drawn);
  } else {
    // Stretched along its way while it is quick.
    vec4 b = uView * vec4(p + aSpeed.xyz * 0.01, 1.0);
    vec2 way = (b.xy / max(b.w, 0.1) - a.xy / a.w) * vec2(1.0 / uLens.x, 1.0);
    float quick = min(0.6, length(aSpeed.xyz) * 0.07);
    way = length(way) > 1e-6 ? normalize(way) : vec2(0.0, 1.0);
    vec2 off = (way * vAt.y * (1.0 + quick) + vec2(-way.y, way.x) * vAt.x * (1.0 - 0.3 * quick)) * size;
    a.xy += off * uLens.y * vec2(uLens.x, 1.0);
    gl_Position = a;
  }
  // What is right at the eye would fill the whole picture.
  vKind.w = strength * smoothstep(0.25, 0.9 + 1.5 * size, a.w);
}`, /* glsl */ `
in vec2 vAt;
flat in vec4 vKind;
in vec3 vWay;
uniform vec3 uEye;
uniform vec4 uLit;     // the middle of the boat, and how bright the lamps on deck look
out vec4 colour;
${light.glsl}
float drift(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
void main() {
  float r = dot(vAt, vAt), cover, shade = 1.0;
  float ahead = max(dot(normalize(vWay), SUN), 0.0);
  if (vKind.x < 0.5) cover = (1.0 - vAt.x * vAt.x) * smoothstep(1.0, 0.5, abs(vAt.y)) * 0.75;
  else {
    if (r > 1.0) discard;
    // Drawn out along its way.
    vec2 q = vAt * vec2(2.6, 1.5) + vKind.z;
    if (vKind.x < 1.5) {
      // Water that is being torn apart: thick at first, then threads, then only drops.
      float body = 0.42 * drift(q) + 0.33 * drift(q * 2.7 + 7.0) + 0.25 * drift(q * 6.3 - 3.0);
      float fine = drift(q * 17.0 + 11.0);
      float thick = body + 0.16 * (fine - 0.5) - (0.26 + 0.34 * vKind.y + 0.32 * r);
      cover = 0.62 * smoothstep(0.0, 0.30, thick) + 0.55 * smoothstep(0.76, 0.9, fine) * smoothstep(-0.16, 0.04, thick);
      cover *= smoothstep(1.0, 0.5, r) * smoothstep(1.0, 0.6, vKind.y);
      // Lumps catch light on top and are greyer below and where they are thick.
      float below = 0.42 * drift(q + vec2(0.0, 0.32)) + 0.33 * drift(q * 2.7 + vec2(7.0, 7.5)) + 0.25 * fine;
      shade = clamp(0.88 + 1.1 * (body - below) - 0.35 * max(thick, 0.0), 0.55, 1.12);
    } else cover = 0.13 * (1.0 - r) * (1.0 - r) * (0.5 + drift(q)) * smoothstep(0.0, 0.12, vKind.y) * (1.0 - vKind.y);
  }
  cover *= vKind.w;
  if (cover < 0.004) discard;
  vec3 c = vec3(0.72, 0.78, 0.82) * shade * (0.55 * SKYLIGHT + 0.45 * SUNSHINE * reaching(vec3(0.0)) * (1.0 + 1.6 * pow(ahead, 6.0)));
  vec3 off = vWay + uEye - uLit.xyz;
  c += vec3(1.0, 0.84, 0.62) * uLit.w * 0.55 / (1.0 + 0.09 * dot(off, off));
  colour = vec4(finish(c), min(cover, 1.0));
}`))
  }

  function throwOne(which: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, big: number) {
    const i = next
    next = (next + 1) % capacity
    shown = Math.max(shown, i + 1)
    kind[i] = which
    size[i] = big
    age[i] = 0
    at.set([x, y, z], i * 3)
    speed.set([vx, vy, vz], i * 3)
  }
  const rough = () => Math.random() - 0.5
  /** 0 to 1, changing smoothly along the hull and in time: water goes up in fingers, not as an even wall. */
  const finger = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const at = (a: number, b: number) => {
      const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
      return s - Math.floor(s)
    }
    const [u, v] = [(x - i) ** 2 * (3 - 2 * (x - i)), (y - j) ** 2 * (3 - 2 * (y - j))]
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  }
  let seconds = 0

  return {
    beats, slaps,
    /** How much spray waves throw up along her side, compared with the usual. */
    much: 1,
    prepare: () => void start(),
    /** Something falls into the sea and throws up water: where in the world, how hard, 0 to 1, and what carries it along. */
    burst([x, y, z]: [number, number, number], hard: number, [mx, , mz]: [number, number, number]) {
      const few = Math.min(1, capacity / 4000)
      const one = (which: number, out: number, up: number, big: number) => {
        const a = Math.random() * 2 * Math.PI
        const [c, s] = [Math.cos(a), Math.sin(a)]
        const off = 0.12 + 0.35 * hard
        throwOne(which, x + c * off, y + 0.04, z + s * off, mx + c * out, up, mz + s * out, big)
      }
      const swift = Math.sqrt(hard)
      for (let i = 0; i < 160 * hard * few; i++) one(DROP, swift * (0.4 + 2.2 * Math.random()), swift * (1.2 + 3.6 * Math.random()), 0.002 + 0.006 * Math.random() ** 2)
      // A crown of water, then mist.
      if (hard > 0.2) {
        for (let i = 0; i < 46 * hard * few; i++) one(CLUMP, swift * (0.7 + 1.5 * Math.random()), swift * (1.5 + 2.2 * Math.random()), 0.07 + 0.1 * Math.random())
        for (let i = 0; i < 12 * hard * few; i++) one(MIST, 0.8 * Math.random(), 0.6 + 1.4 * Math.random(), 0.25 + 0.2 * Math.random())
      }
    },
    /** `pose` turns places on board into places in the world. */
    step(dt: number, { body, water, air }: Afloat, pose: Pose) {
      if (dt <= 0) return
      const m = pose.turn
      const [pitching, rolling] = was.known ? [(body.pitch - was.pitch) / dt, (body.roll - was.roll) / dt] : [0, 0]
      seconds = (seconds + dt) % 3600
      Object.assign(was, { pitch: body.pitch, roll: body.roll, known: true })
      const fade = Math.exp(-dt / 0.16)
      beats.deck *= fade
      beats.glass *= fade
      beats.sea *= Math.exp(-dt / 0.3)

      // ---------------------------------------------------------- where the sea strikes her
      const long = LENGTH / 9
      // Short breaking crests are too small to move the yacht, so its own motion does not know them. They strike the
      // side that faces the wind, as often as this wind makes white water (Monahan, 1980).
      const wind = Math.hypot(air.x, air.z)
      const white = Math.min(0.12, 3.84e-6 * wind ** 3.41)
      const [windX, windZ] = [(m[0] * air.x + m[2] * air.z) / (wind || 1), (m[6] * air.x + m[8] * air.z) / (wind || 1)]
      for (let j = 0; j < 18; j++) {
        struck[j] += dt
        const [k, side] = [j >> 1, j & 1 ? 1 : -1]
        const turned = 1.1 * Math.max(0, -1 + (2 * (k + 0.5)) / 9) ** 1.5
        const faces = Math.max(0, -side * Math.cos(turned) * windX + Math.sin(turned) * windZ, k < 2 ? -0.7 * windZ : 0)
        if (struck[j] < 1.2 || Math.random() > white * faces * 0.55 * dt) continue
        const hard = 0.2 * wind * (0.75 + 0.8 * Math.random() ** 1.5)
        if (slaps.length < 4) slaps.push({ at: [side * water.half[k], 0.4, -water.ahead[k]], hard: hard / 6 })
        for (const [near, share, late] of [[0, 1, 0], [-2, 0.75, 0.12], [2, 0.8, 0.09]]) {
          const n = j + near
          if (n < 0 || n > 17) continue
          struck[n] = -late * Math.random()
          blow[n] = hard * share
        }
      }
      for (let k = 0; k < 9; k++) {
        for (const side of [-1, 1]) {
          const s = -1 + (2 * (k + 0.5)) / 9
          const right = side * water.half[k]
          const level = water.level[k * 3 + 1 + side]
          const j = k * 2 + (side > 0 ? 1 : 0)
          // How fast the water climbs her side: she drops and it rises, the faster where she flares and drives into it.
          const falls = body.vy + pitching * water.ahead[k] - rolling * right
          const meets = Math.max(
            (water.rising[k * 3 + 1 + side] - falls) * (1 + 0.05 * Math.max(0, body.speed) * Math.max(0, s)),
            struck[j] > 0 && struck[j] < 0.4 ? blow[j] * Math.sin((Math.PI * struck[j]) / 0.4) : 0,
          )
          if (meets < GENTLE) continue
          const f = water.ahead[k]
          const deckY = m[1] * right + m[4] * deckAt(s) - m[7] * f + pose.at[1]
          const keelY = m[4] * keelAt(s) - m[7] * f + pose.at[1]
          if (level < keelY || level > deckY + 0.5) continue
          const hard = meets - GENTLE
          beats.sea = Math.max(beats.sea, Math.min(1, hard / 3))
          // It climbs as high as its speed takes it. What gets above the rail comes aboard.
          const over = level + (meets * meets) / (2 * G) - (deckY + 0.07)
          if (over > 0) {
            const flow = 0.045 * over * Math.sqrt(2 * G * over) * long * dt * this.much
            const z = -f + rough() * long
            shipped.add(side * Math.max(0.05, halfAt(-z / (LENGTH / 2), 1.2) - 0.16), z, flow, 1, 0.3)
            beats.deck = Math.max(beats.deck, Math.min(1, over * 1.6))
          }
          owed[j] = Math.min(60, owed[j] + dt * hard * hard * 150 * (capacity / 4000) * this.much)
          while (owed[j] >= 1) {
            owed[j]--
            const z = -(f + rough() * long)
            const along = -z / (LENGTH / 2)
            if (along > 0.995) continue
            const localY = (level - pose.at[1] - m[7] * z) / m[4]
            const x = side * (halfAt(along, Math.max(-0.2, Math.min(deckAt(along), localY - (m[1] * right) / m[4]))) + 0.06)
            const y = localY - (m[1] * x) / m[4]
            const high = finger(z * 3.4 + side * 40, seconds * 2.6) * 0.65 + finger(z * 9 + side * 40, seconds * 5) * 0.35
            const lift = meets * (0.55 + 1.25 * high ** 1.5 + 0.3 * Math.random())
            const aside = meets * (0.1 + 0.32 * (1 - high) + 0.2 * Math.random()) * side
            const ahead = -0.18 * meets * Math.random() * Math.max(0, along)
            const dice = Math.random()
            const which = dice < SHARE[0] ? DROP : dice < SHARE[0] + SHARE[1] ? CLUMP : MIST
            const big = which === DROP ? 0.003 + 0.007 * Math.random() ** 2 : which === CLUMP ? 0.07 + 0.03 * Math.min(4, hard) + 0.1 * Math.random() : 0.3 + 0.3 * Math.random()
            throwOne(
              which,
              pose.at[0] + m[0] * x + m[3] * y + m[6] * z, pose.at[1] + m[1] * x + m[4] * y + m[7] * z, pose.at[2] + m[2] * x + m[5] * y + m[8] * z,
              body.vx * 0.75 + m[0] * aside + m[6] * ahead + rough() * 0.9, lift + rough() * 0.8, body.vz * 0.75 + m[2] * aside + m[8] * ahead + rough() * 0.9, big,
            )
          }
        }
      }

      // ---------------------------------------------------------- each on its way
      let last = 0
      for (let i = 0; i < shown; i++) {
        const which = kind[i]
        if (age[i] >= LIFE[which]) continue
        age[i] += dt
        const o = i * 3
        const slow = Math.exp(-DRAG[which] * dt)
        // Lower down the wind is weaker.
        speed[o] = air.x * 0.85 + (speed[o] - air.x * 0.85) * slow
        speed[o + 2] = air.z * 0.85 + (speed[o + 2] - air.z * 0.85) * slow
        speed[o + 1] = which === MIST ? -0.5 + (speed[o + 1] + 0.5) * slow - 2.2 * dt : (speed[o + 1] - G * dt) * Math.exp(-0.12 * dt)
        for (let c = 0; c < 3; c++) at[o + c] += speed[o + c] * dt
        if (which !== DROP) size[i] += dt * (which === MIST ? 0.55 : 0.24)
        last = i + 1
        // On board?
        const [wx, wy, wz] = [at[o] - pose.at[0], at[o + 1] - pose.at[1], at[o + 2] - pose.at[2]]
        const x = m[0] * wx + m[1] * wy + m[2] * wz
        const z = m[6] * wx + m[7] * wy + m[8] * wz
        if (Math.abs(x) > 1.9 || Math.abs(z) > 7) continue
        const y = m[3] * wx + m[4] * wy + m[5] * wz
        const s = -z / (LENGTH / 2)
        const inside = Math.abs(x) < halfAt(s, deckAt(s))
        const wall = Math.abs(x) < 1.12 && z > -2.46 && z < 1.64
        const top = wall ? 2.68 : Math.abs(x) < 0.99 && z >= 1.64 && z < 5.46 ? 1.8 : inside ? deckHeight(x, z) : -9
        if (y > top) continue
        if (!wall && y < top - 0.45) {
          // The hull has run over it.
          if (y > keelAt(s) && Math.abs(x) < halfAt(s, y)) age[i] = 1e3
          continue
        }
        const water_ = which === CLUMP ? 0.011 * size[i] * size[i] : which === DROP ? 3e-6 : 1e-5
        age[i] = 1e3
        // The front of the wheelhouse is wetted through the squares before it.
        const front = wall && z < -1.9 && y < 2.6
        if (front) {
          shipped.add(x, -2.56, water_, 0.7, 0.2 + size[i])
          beats.glass = Math.min(1.2, beats.glass + water_ * 260)
        } else {
          shipped.add(wall && y < 2.5 ? Math.sign(x) * 1.2 : x, z, water_, 0.9, 0.12 + size[i])
          beats.deck = Math.min(1.2, beats.deck + water_ * 130)
        }
        if (which === CLUMP) {
          // It bursts where it lands.
          for (let n = 0; n < 2; n++) throwOne(DROP, at[o], at[o + 1] + 0.05, at[o + 2], body.vx + rough() * 2.4, 0.6 + 1.6 * Math.random(), body.vz + rough() * 2.4, 0.002 + 0.003 * Math.random())
        }
      }
      shown = last
    },
    draw(view: View, pose: Pose, lamps: number) {
      if (!shown) return
      const light = lightOf(context)
      const p = start()
      const m = pose.turn
      const onBoard = (x: number, y: number, z: number) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]
      const eye = onBoard(view.eye[0] - pose.at[0], view.eye[1] - pose.at[1], view.eye[2] - pose.at[2])
      const beside = Math.abs(eye[2]) > LENGTH / 2 || Math.abs(eye[0]) > halfAt(-eye[2] / (LENGTH / 2), Math.max(-0.2, eye[1])) + 0.05
      const under = (!beside && eye[1] < deckHeight(eye[0], eye[2]) - 0.1) || (Math.abs(eye[0]) < 0.96 && eye[1] < 1.8 && eye[2] > 1.6 && eye[2] < 5.45)
      const housed = under || (Math.abs(eye[0]) < 1.1 && eye[1] < 2.7 && eye[2] > -2.46 && eye[2] < 1.6)
      let n = 0
      for (let i = 0; i < shown; i++) {
        const which = kind[i]
        if (age[i] >= LIFE[which]) continue
        const [o, q] = [n * FLOATS, i * 3]
        for (let c = 0; c < 3; c++) {
          data[o + c] = at[q + c]
          data[o + 4 + c] = speed[q + c]
        }
        data[o + 3] = size[i]
        if (housed && which !== DROP) {
          // Seen from inside, nothing may stick through a wall.
          const [x, y, z] = onBoard(at[q] - pose.at[0], at[q + 1] - pose.at[1], at[q + 2] - pose.at[2])
          let off = Math.hypot(Math.max(0, Math.abs(x) - 1.12), Math.max(0, y - 2.7), Math.max(0, -2.5 - z, z - 1.64))
          const s = -z / (LENGTH / 2)
          if (under && Math.abs(s) < 1) off = Math.min(off, y < deckAt(s) ? Math.abs(x) - halfAt(s, y) : Math.max(y - deckAt(s), Math.abs(x) - 0.99))
          data[o + 3] = Math.min(size[i], Math.max(0.005, off * 0.62))
        }
        data[o + 7] = which
        data[o + 8] = age[i] / LIFE[which]
        data[o + 9] = seeds[i]
        n++
      }
      if (!n) return
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FLOATS)
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      p.use()
      light.bind(p)
      gl.uniformMatrix4fv(p.at('uView'), false, view.viewProjection)
      gl.uniform3fv(p.at('uEye'), view.eye)
      gl.uniform3f(p.at('uLens'), view.height / view.width, 1 / Math.tan(view.halfAngle), view.height / 2)
      gl.uniform4f(p.at('uLit'), pose.at[0], pose.at[1] + 2, pose.at[2], lamps)
      gl.bindVertexArray(array)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
