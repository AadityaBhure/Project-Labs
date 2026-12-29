/* Draws the gulls: herring gulls, 1.4 metres from tip to tip, made of a few hundred triangles bent by numbers. */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Gull } from './gulls.ts'
import { FLOCK } from './gulls.ts'

const FLOATS = 12
const [BODY, WING, TAIL] = [0, 1, 2]
/** From bill to rump: how far back, half width, half height, and how high its middle is. */
const RINGS = [
  [-0.302, 0.002, 0.002, 0.016], [-0.285, 0.007, 0.009, 0.019], [-0.25, 0.01, 0.013, 0.024], [-0.243, 0.024, 0.026, 0.028], [-0.215, 0.036, 0.039, 0.032],
  [-0.185, 0.038, 0.041, 0.032], [-0.145, 0.043, 0.045, 0.024], [-0.09, 0.06, 0.06, 0.01], [-0.02, 0.07, 0.069, 0], [0.06, 0.063, 0.062, 0], [0.13, 0.045, 0.043, 0.006], [0.2, 0.022, 0.018, 0.012], [0.23, 0.004, 0.004, 0.013],
]

function model() {
  const points: number[] = []
  const index: number[] = []
  const add = (...v: number[]) => points.push(...v) / 7 - 1
  const around = 12
  RINGS.forEach(([z, w, h, y], r) => {
    const [a, b] = [RINGS[Math.max(0, r - 1)], RINGS[Math.min(RINGS.length - 1, r + 1)]]
    const slope = (b[1] - a[1]) / (b[0] - a[0])
    for (let i = 0; i <= around; i++) {
      const t = (i / around) * 2 * Math.PI
      const n = [Math.cos(t) * h, Math.sin(t) * w]
      const long = Math.hypot(...n)
      const at = add(Math.cos(t) * w, y + Math.sin(t) * h, z, n[0] / long, n[1] / long, -slope, BODY)
      if (r && i) index.push(at, at - 1, at - around - 1, at - 1, at - around - 2, at - around - 1)
    }
  })
  // A wing is handed over as side, how far out, and how far from its front edge to its back.
  for (const side of [-1, 1]) {
    const [along, across] = [14, 4]
    for (let i = 0; i <= along; i++) {
      for (let j = 0; j <= across; j++) {
        const at = add(side, i / along, j / across, 0, 1, 0, WING)
        if (i && j) index.push(at, at - 1, at - across - 1, at - 1, at - across - 2, at - across - 1)
      }
    }
  }
  for (let i = 0; i <= 4; i++) {
    const x = i / 2 - 1
    const at = add(x * 0.02, 0.018, 0.17, 0, 1, 0, TAIL)
    add(x * 0.075, 0.014, 0.315 - 0.02 * x * x, 0, 1, 0, TAIL)
    if (i) index.push(at, at + 1, at - 1, at, at - 1, at - 2)
  }
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}

export function createBirds(context: Context) {
  const { gl } = context
  let program: ReturnType<typeof createProgram> | null = null
  const data = new Float32Array(FLOCK * FLOATS)
  const array = gl.createVertexArray()
  const buffer = gl.createBuffer()
  const { points, index } = model()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW)
  ;[[3, 0], [3, 12], [1, 24]].forEach(([size, from], i) => {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 28, from)
  })
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(3 + i)
    gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16)
    gl.vertexAttribDivisor(3 + i, 1)
  }
  gl.bindVertexArray(null)

  const start = () => (program ??= createProgram(gl, /* glsl */ `
layout(location = 0) in vec3 aPlace;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aKind;
layout(location = 3) in vec4 aAt;      // from the eye, and the way it faces
layout(location = 4) in vec4 aFlies;   // leaning, bill up, beat, how far the wings swing
layout(location = 5) in vec4 aRests;   // wings folded, where it looks, seed, -
uniform mat4 uView;
out vec3 vWay, vNormal, vMade;
flat out int vKind;
void main() {
  vKind = int(aKind + 0.5);
  vMade = aPlace;
  vec3 p = aPlace, n = aNormal;
  float folded = aRests.x;
  if (vKind == ${WING}) {
    float side = aPlace.x, s = aPlace.y, u = aPlace.z;
    float beat = sin(aFlies.z), late = sin(aFlies.z - 1.1), swing = aFlies.w;
    // An arm and a hand. Gliding, the arm is held up and the hand hangs a little; beating, the hand follows late.
    float arm = mix(0.2, 0.1 + 0.6 * beat, swing);
    float hand = arm + mix(-0.32, -0.08 + 0.5 * late, swing);
    float bend = smoothstep(0.32, 0.5, s);
    float tilt = mix(arm, hand, bend);
    vec2 reach = 0.64 * (min(s, 0.4) * vec2(cos(arm), sin(arm)) + max(s - 0.4, 0.0) * vec2(cos(hand), sin(hand)));
    float chord = s < 0.35 ? mix(0.135, 0.15, s / 0.35) : 0.15 * sqrt(max(0.0, 1.0 - pow((s - 0.35) / 0.655, 2.2)));
    float front = -0.075 - 0.055 * sin(min(s, 0.8) * 3.9) * (s < 0.8 ? 1.0 : 0.0) + 0.2 * max(0.0, s - 0.42) * (0.4 + s);
    vec3 out_ = vec3(0.045 + reach.x, 0.032 + reach.y + 0.045 * chord * 4.0 * u * (1.0 - u), front + chord * u);
    n = normalize(vec3(-sin(tilt), cos(tilt), 0.25 * (2.0 * u - 1.0)));
    // Laid on its back they reach past the tail.
    float back = -0.075 + 0.39 * s;
    float wide = 0.012 + 0.058 * max(0.0, 1.0 - pow((back - 0.0) / 0.34, 2.0));
    vec3 laid = vec3(wide * (0.45 + 0.55 * u) + 0.004, 0.062 - 0.03 * s - 0.05 * u * (1.0 - 0.8 * s), back);
    p = mix(out_, laid, folded);
    n = normalize(mix(n, vec3(0.5 + 0.4 * u, 0.75, 0.0), folded));
    p.x *= side;
    n.x *= side;
  } else if (p.z < -0.1) {
    // Head and neck: up and turning while it swims.
    float up = smoothstep(-0.1, -0.2, p.z), turn = aRests.y * up;
    p.y += 0.075 * folded * up;
    p.z += 0.055 * folded * up;
    vec2 q = vec2(p.x, p.z + 0.13);
    p.xz = vec2(q.x * cos(turn) + q.y * sin(turn), q.y * cos(turn) - q.x * sin(turn) - 0.13);
    n.xz = vec2(n.x * cos(turn) + n.z * sin(turn), n.z * cos(turn) - n.x * sin(turn));
  }
  // The body goes up a little as the wings go down.
  if (vKind != ${WING}) p.y -= 0.018 * sin(aFlies.z) * aFlies.w;
  vec3 back = vec3(sin(aAt.w), 0.0, cos(aAt.w)), right = vec3(back.z, 0.0, -back.x), up = vec3(0.0, 1.0, 0.0);
  float cp = cos(aFlies.y), sp = sin(aFlies.y), cb = cos(aFlies.x), sb = sin(aFlies.x);
  vec3 b = back * cp - up * sp, a = up * cp + back * sp;
  mat3 turned = mat3(right * cb + a * sb, a * cb - right * sb, b);
  vNormal = turned * n;
  vWay = aAt.xyz + turned * p;
  gl_Position = uView * vec4(vWay, 1.0);
}`, /* glsl */ `
in vec3 vWay, vNormal, vMade;
flat in int vKind;
out vec4 colour;
${lightOf(context).glsl}
void main() {
  vec3 v = -normalize(vWay), n = normalize(vNormal);
  bool above = dot(n, v) > 0.0;
  if (!above) n = -n;
  vec3 paint = vec3(0.80, 0.80, 0.78);
  float thin = 0.0;
  if (vKind == ${WING}) {
    float s = vMade.y, u = vMade.z;
    float tip = smoothstep(0.70, 0.74, s + 0.10 * (1.0 - u));
    if (above) {
      paint = mix(vec3(0.33, 0.36, 0.40), vec3(0.80), smoothstep(0.82, 0.88, u));
      paint = mix(paint, vec3(0.025), tip);
      paint = mix(paint, vec3(0.75), tip * smoothstep(0.03, 0.02, abs(s - 0.94)));
    } else paint = mix(vec3(0.74), vec3(0.22), tip * 0.85);
    thin = 1.0 - tip;
  } else if (vKind == ${TAIL}) thin = 0.8;
  else {
    if (vMade.y > 0.0) paint = mix(paint, vec3(0.33, 0.36, 0.40), smoothstep(-0.10, -0.06, vMade.z) * (1.0 - smoothstep(0.1, 0.14, vMade.z)) * smoothstep(0.03, 0.045, vMade.y));
    if (vMade.z < -0.246) paint = vMade.z < -0.27 && vMade.z > -0.286 && vMade.y < 0.018 ? vec3(0.55, 0.06, 0.03) : vec3(0.72, 0.46, 0.05);
    paint = mix(paint, vec3(0.02), smoothstep(0.0072, 0.0056, length(vMade.yz - vec2(0.045, -0.222))));
  }
  float sun = dot(n, SUN);
  // Feathers let some light through, so wings against the sun glow.
  vec3 lit = SUNLIGHT * 1.9 * (max(sun, 0.0) + 0.38 * thin * max(-sun, 0.0)) * reaching(vWay);
  lit += SKYLIGHT * vec3(0.42, 0.5, 0.6) * mix(0.42, 1.05, 0.5 + 0.5 * n.y);
  lit += SUNLIGHT * vec3(0.17, 0.145, 0.115) * (0.3 + 0.7 * max(SUN.y, 0.0));
  vec3 c = paint * lit;
#ifdef VEILED
  c = veil(c, vWay);
#endif
  colour = vec4(finish(c), 1.0);
}`))

  return {
    prepare: () => void start(),
    draw(view: View, birds: readonly Gull[]) {
      let n = 0
      for (const b of birds.slice(0, FLOCK)) {
        const off = b.at.map((v, i) => v - view.eye[i])
        data.set([...off, b.heading, b.bank, b.pitch, b.beat % (2 * Math.PI), b.swing, b.folded, b.looks, b.seed, 0], n++ * FLOATS)
      }
      if (!n) return
      const p = start()
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FLOATS)
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      p.use()
      lightOf(context).bind(p)
      gl.uniformMatrix4fv(p.at('uView'), false, fromEye(view))
      gl.bindVertexArray(array)
      gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, n)
      gl.bindVertexArray(null)
    },
  }
}

/** The view, for places measured from the eye. */
function fromEye({ viewProjection: m, eye }: View): Float32Array {
  const out = new Float32Array(m)
  for (let r = 0; r < 4; r++) out[12 + r] = m[r] * eye[0] + m[4 + r] * eye[1] + m[8 + r] * eye[2] + m[12 + r]
  return out
}
