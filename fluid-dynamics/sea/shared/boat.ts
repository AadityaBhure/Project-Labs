/* A small decked boat: it floats on the real water height, and arrow keys or WASD steer it. */

import type { Context } from './gl.ts'
import { createProgram } from './gl.ts'
import { SKY } from './light.ts'
import type { Surface } from './surface.ts'
import type { Hull } from './wake.ts'
import type { View } from './water.ts'

const LENGTH = 7.5
const BEAM = 2.6
const DRAUGHT = 0.55

/** Half width and heights of the hull at s, from -1 (stern) to 1 (bow). */
const half = (s: number) => (BEAM / 2) * (s > -0.2 ? Math.sqrt(Math.max(0, 1 - ((s + 0.2) / 1.2) ** 2.6)) : 1 - 0.18 * ((-0.2 - s) / 0.8) ** 2)
const deck = (s: number) => 0.62 + 0.42 * Math.max(0, s) ** 2
const keel = (s: number) => -DRAUGHT + (DRAUGHT + 0.25) * Math.max(0, (s - 0.45) / 0.55) ** 2

type Point = [number, number, number]

function buildMesh(): Float32Array {
  const out: number[] = []
  const quad = (a: Point, b: Point, c: Point, d: Point, colour: Point) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    let l = Math.hypot(...n)
    if (l < 1e-6) {
      const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
      l = Math.hypot(...n) || 1
    }
    for (const p of [a, b, c, a, c, d]) out.push(...p, n[0] / l, n[1] / l, n[2] / l, ...colour)
  }
  const red: Point = [0.34, 0.075, 0.05]
  const white: Point = [0.62, 0.6, 0.55]
  const wood: Point = [0.3, 0.2, 0.12]
  const steps = 22
  const at = (i: number) => -1 + (2 * i) / steps
  // x sideways, y up, -z towards the bow
  const ring = (s: number): Point[] => {
    const z = (-s * LENGTH) / 2
    const w = half(s)
    return [[0, keel(s), z], [w * 0.62, keel(s) * 0.8 + 0.05, z], [w * 0.93, 0.05, z], [w, 0.22, z], [w * 1.04, deck(s), z]]
  }
  for (let i = 0; i < steps; i++) {
    const a = ring(at(i))
    const b = ring(at(i + 1))
    for (let j = 0; j < a.length - 1; j++) {
      const colour = j < 2 ? red : white
      quad(a[j], a[j + 1], b[j + 1], b[j], colour)
      const m = (p: Point): Point => [-p[0], p[1], p[2]]
      quad(m(a[j + 1]), m(a[j]), m(b[j]), m(b[j + 1]), colour)
    }
    const p = a[a.length - 1]
    const q = b[b.length - 1]
    quad([-p[0], p[1], p[2]], [-q[0], q[1], q[2]], q, p, wood)
  }
  const stern = ring(-1)
  for (let j = 0; j < stern.length - 1; j++) {
    const [p, q] = [stern[j], stern[j + 1]]
    quad([-p[0], p[1], p[2]], [-q[0], q[1], q[2]], q, p, j < 2 ? red : white)
  }
  const box = (x: number, y0: number, y1: number, z0: number, z1: number, top: number, colour: Point) => {
    const p = (sx: number, z: number, up: boolean): Point => [sx * x * (up ? top : 1), up ? y1 : y0, z]
    quad(p(-1, z0, false), p(-1, z0, true), p(1, z0, true), p(1, z0, false), colour)
    quad(p(1, z1, false), p(1, z1, true), p(-1, z1, true), p(-1, z1, false), colour)
    quad(p(1, z0, false), p(1, z0, true), p(1, z1, true), p(1, z1, false), colour)
    quad(p(-1, z1, false), p(-1, z1, true), p(-1, z0, true), p(-1, z0, false), colour)
    quad(p(-1, z0, true), p(-1, z1, true), p(1, z1, true), p(1, z0, true), colour)
  }
  box(0.8, 0.6, 2.15, -0.9, 1.3, 0.9, white)
  box(0.74, 1.5, 1.95, -0.96, 1.36, 0.92, [0.02, 0.035, 0.045])
  box(0.88, 2.15, 2.25, -1.15, 1.5, 0.97, red)
  return new Float32Array(out)
}

export interface Boat {
  hull: Hull
  heading: number
  /** World height of the middle. */
  y: number
  pitch: number
  roll: number
  auto: boolean
  update(surface: Surface, t: number, dt: number): void
  /** World position of a point on the boat: right, up, forward. */
  place(right: number, up: number, forward: number): [number, number, number]
  /** Speed at which the bow is meeting the water, m/s. */
  impact: number
  draw(view: View): void
}

export function createBoat(context: Context, options: { speed: number; keys: boolean }): Boat {
  const { gl } = context
  const mesh = buildMesh()
  const array = gl.createVertexArray()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW)
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12)
  }
  gl.bindVertexArray(null)
  const program = createProgram(gl, /* glsl */ `
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColour;
uniform mat4 uView;
uniform mat3 uTurn;
uniform vec3 uAt;
out vec3 vNormal;
out vec3 vColour;
out vec3 vWorld;
void main() {
  vNormal = uTurn * aNormal;
  vColour = aColour;
  vWorld = uTurn * aAt + uAt;
  gl_Position = uView * vec4(vWorld, 1.0);
}`, /* glsl */ `
in vec3 vNormal;
in vec3 vColour;
in vec3 vWorld;
uniform vec3 uEye;
out vec4 colour;
${SKY}
void main() {
  vec3 v = normalize(uEye - vWorld);
  vec3 n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  float up = 0.5 + 0.5 * n.y;
  vec3 light = SUNLIGHT * 1.9 * max(dot(n, SUN), 0.0) + mix(vec3(0.08, 0.13, 0.15), vec3(0.42, 0.5, 0.6), up);
  float shine = 0.04 + 0.5 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  colour = vec4(finish(vColour * light + sky(reflect(-v, n)) * shine), 1.0);
}`)

  const keys = new Set<string>()
  const known: Record<string, string> = { ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd', w: 'w', a: 'a', s: 's', d: 'd' }
  const hull: Hull = { x: 0, z: 0, dx: 0, dz: -1, length: LENGTH, beam: BEAM, draught: 0.36, speed: options.speed, slam: 0 }
  let turning = 0
  let rise = 0
  let pitchRate = 0
  let rollRate = 0
  let started = false
  let turn = new Float32Array(9)

  const boat: Boat = {
    hull, heading: 0, y: 0, pitch: 0, roll: 0, auto: true, impact: 0,
    place(right, up, forward) {
      const p = [right, up, -forward]
      return [0, 1, 2].map((r) => turn[r] * p[0] + turn[r + 3] * p[1] + turn[r + 6] * p[2] + [hull.x, boat.y, hull.z][r]) as [number, number, number]
    },
    update(surface, t, dt) {
      const ahead = keys.has('w') ? 7 : keys.has('s') ? -1.5 : boat.auto ? options.speed : 0
      const side = keys.has('a') ? 0.38 : keys.has('d') ? -0.38 : boat.auto ? 0.045 : 0
      const eased = (rate: number) => 1 - Math.exp(-dt * rate)
      hull.speed += (ahead - hull.speed) * eased(0.6)
      turning += (side * Math.min(1, Math.abs(hull.speed) / 3) - turning) * eased(1.5)
      boat.heading += turning * dt
      hull.dx = -Math.sin(boat.heading)
      hull.dz = -Math.cos(boat.heading)
      hull.x += hull.dx * hull.speed * dt
      hull.z += hull.dz * hull.speed * dt

      // Water height at eight points under the hull gives its push and its tilt.
      const at = (along: number, across: number) =>
        surface.height(hull.x + hull.dx * along - hull.dz * across, hull.z + hull.dz * along + hull.dx * across, t)
      const bow = (at(2.9, 0.4) + at(2.9, -0.4)) / 2
      const stern = (at(-3, 0.8) + at(-3, -0.8)) / 2
      const right = (at(1, 1.1) + at(-1.5, 1.1)) / 2
      const left = (at(1, -1.1) + at(-1.5, -1.1)) / 2
      const level = (bow + stern + right + left) / 4 - 0.14
      const wantPitch = Math.atan((bow - stern) / 5.9) + Math.min(0.06, hull.speed * 0.007)
      // Leans into the turn a little.
      const wantRoll = Math.atan((left - right) / 2.2) * 0.75 + turning * hull.speed * 0.05
      if (!started) {
        boat.y = level
        boat.pitch = wantPitch
        started = true
      }
      const bowBefore = boat.place(0, -0.1, LENGTH / 2 - 0.5)[1]
      for (let i = 0; i < 4; i++) {
        const h = dt / 4
        rise += ((level - boat.y) * 19 - rise * 4.2) * h
        boat.y += rise * h
        pitchRate += ((wantPitch - boat.pitch) * 14 - pitchRate * 3.6) * h
        boat.pitch += pitchRate * h
        rollRate += ((wantRoll - boat.roll) * 10 - rollRate * 2.4) * h
        boat.roll += rollRate * h
      }

      const [cy, sy, cp, sp, cr, sr] = [Math.cos(boat.heading), Math.sin(boat.heading), Math.cos(boat.pitch), Math.sin(boat.pitch), Math.cos(boat.roll), Math.sin(boat.roll)]
      // Columns of turn-heading x lift-bow x lean-right.
      turn = new Float32Array([
        cy * cr - sy * sp * sr, -cp * sr, -sy * cr - cy * sp * sr,
        cy * sr + sy * sp * cr, cp * cr, -sy * sr + cy * sp * cr,
        sy * cp, -sp, cy * cp,
      ])
      const tip = boat.place(0, -0.1, LENGTH / 2 - 0.5)
      const water = surface.height(tip[0], tip[2], t)
      const risen = dt > 0 ? (water - surface.height(tip[0], tip[2], t - dt)) / dt : 0
      const falling = dt > 0 ? risen - (tip[1] - bowBefore) / dt : 0
      const wet = tip[1] < water + 0.15
      boat.impact = wet ? Math.max(0, falling + hull.speed * 0.28) : 0
      const slam = Math.min(1, Math.max(0, (boat.impact - 1.6) / 2.5))
      hull.slam = Math.max(slam, hull.slam * Math.exp(-dt * 2.5))
    },
    draw(view) {
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      program.use()
      gl.uniformMatrix4fv(program.at('uView'), false, view.viewProjection)
      gl.uniformMatrix3fv(program.at('uTurn'), false, turn)
      gl.uniform3f(program.at('uAt'), hull.x, boat.y, hull.z)
      gl.uniform3fv(program.at('uEye'), view.eye)
      gl.bindVertexArray(array)
      gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 9)
      gl.bindVertexArray(null)
    },
  }
  if (options.keys) {
    window.addEventListener('keydown', (e) => {
      const key = known[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!key || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return
      e.preventDefault()
      boat.auto = false
      keys.add(key)
    })
    window.addEventListener('keyup', (e) => keys.delete(known[e.key.length === 1 ? e.key.toLowerCase() : e.key]))
    window.addEventListener('blur', () => keys.clear())
  }
  return boat
}
