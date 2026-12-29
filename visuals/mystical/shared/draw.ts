/* Draws the small lights and the whale of stars: light in the air, added to what is behind it. */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Drifter } from './lights.ts'
import type { Swimming } from './whale.ts'
import { CORNER, LONG, SHOULDER, STAR, whale } from './whale.ts'

/** Bends the resting whale as it swims, then puts it where it is. */
const SWIMS = /* glsl */ `
uniform mat4 uView;
uniform vec3 uAt;       // from the eye
uniform mat3 uTurn;
uniform vec4 uSwim;     // beat, how strong, sideways bend, seconds
vec3 swum(vec3 p, float part) {
  float beat = uSwim.x;
  if (part > 0.5) {
    // The long fins row slowly.
    float side = part > 1.5 ? 1.0 : -1.0;
    float out_ = max(side * p.x - ${SHOULDER.x.toFixed(3)}, 0.0);
    float a = 0.42 * sin(beat * 0.5 + 0.6) - 0.12 - 0.9 * out_ * cos(beat * 0.5 - 0.3);
    p.y += out_ * sin(a);
    p.x -= side * out_ * (1.0 - cos(a));
    p.z += out_ * 0.25 * sin(beat * 0.5 - 0.9);
  }
  float b = smoothstep(-0.3, 0.66, p.z);
  p.y += uSwim.y * (b * b * 1.6 * sin(beat - 3.4 * p.z) - 0.16 * (1.0 - b) * sin(beat - 0.5));
  p.x += uSwim.z * p.z * p.z;
  return uTurn * (p * ${LONG.toFixed(1)});
}`

export function createDrawing(context: Context) {
  const { gl } = context
  const light = lightOf(context)
  const { stars, lines, corners, index } = whale()

  // ---------------------------------------------------------------- the whale

  const dots = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aAt;
layout(location = 1) in vec2 aOwn;   // size, seed
uniform vec4 uShow;    // pixels in a radian, how much, 1 for lines
out vec4 vStar;        // brightness, colour, softness
${SWIMS}
void main() {
  vec3 p = uAt + swum(aAt.xyz, aAt.w);
  gl_Position = uView * vec4(p, 1.0);
  float far = max(length(p), 1.0);
  float twinkle = 0.72 + 0.28 * sin(uSwim.w * (0.8 + 2.2 * aOwn.y) + aOwn.y * 70.0);
  // A wave of light runs along it with every beat.
  float runs = pow(0.5 + 0.5 * cos(uSwim.x - 5.0 * aAt.z), 5.0);
  float wide = (0.16 + 0.62 * aOwn.x) * uShow.x / far;
  // Smaller than a few pixels they would flicker, so they grow and get dimmer.
  float size = max(wide, 2.4);
  gl_PointSize = size * 2.0;
  // Those that make up the figure are bright, the dust between them is faint.
  vStar = vec4(twinkle * (0.5 + 0.9 * runs) * uShow.y * min(1.0, (wide * wide) / (size * size)) * mix(0.045, 1.0, smoothstep(0.42, 0.7, aOwn.x)), aOwn.y, aOwn.x, uShow.z);
}`, /* glsl */ `
in vec4 vStar;
out vec4 colour;
${light.glsl}
void main() {
  vec3 tint = mix(vec3(0.45, 0.78, 1.0), vec3(0.85, 0.72, 1.0), smoothstep(0.55, 0.95, vStar.y));
  if (vStar.w > 0.5) { colour = vec4(finish(tint * vStar.x), 1.0); return; }
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float shape = exp(-r * r * 9.0) + 0.18 * exp(-r * r * 2.6) * (1.0 - smoothstep(0.7, 1.0, r));
  colour = vec4(finish((tint + vec3(0.4) * exp(-r * r * 20.0)) * shape * vStar.x * 0.9) * smoothstep(1.0, 0.8, r), 1.0);
}`)

  /** A veil of light where the skin turns away, which shows the shape. */
  const veil = createProgram(gl, /* glsl */ `
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aFaces;
layout(location = 2) in vec2 aOwn;   // part, how solid
uniform vec4 uShow;
out vec3 vRest;
out vec3 vFaces;
out vec3 vWay;
out float vSolid;
${SWIMS}
void main() {
  vec3 p = uAt + swum(aAt, aOwn.x);
  gl_Position = uView * vec4(p, 1.0);
  vRest = aAt;
  vWay = p;
  vFaces = uTurn * aFaces;
  vSolid = aOwn.y;
}`, /* glsl */ `
in vec3 vRest;
in vec3 vFaces;
in vec3 vWay;
in float vSolid;
uniform vec4 uShow;
uniform vec4 uSwim;
out vec4 colour;
${light.glsl}
void main() {
  float facing = abs(dot(normalize(vFaces), normalize(vWay)));
  float rim = mix(0.16, pow(1.0 - facing, 2.2), vSolid);
  float cloud = magicNoise(vRest.zy * 16.0 + vec2(uSwim.w * 0.08, 0.0)) * 0.6 + magicNoise(vRest.zx * 37.0 - uSwim.w * 0.05) * 0.4;
  float runs = pow(0.5 + 0.5 * cos(uSwim.x - 5.0 * vRest.z), 5.0);
  vec3 tint = mix(vec3(0.05, 0.42, 0.85), vec3(0.42, 0.2, 0.9), smoothstep(0.35, 0.7, cloud + 0.25 * vRest.z));
  colour = vec4(finish(tint * (0.004 + 0.075 * rim) * (0.35 + 1.3 * cloud * cloud + 0.35 * runs) * uShow.y), 1.0);
}`)

  function filled(data: Float32Array, stride: number, parts: [number, number, number][], order?: Uint16Array) {
    const array = gl.createVertexArray()
    gl.bindVertexArray(array)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    for (const [at, size, from] of parts) {
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, from * 4)
    }
    if (order) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW)
    }
    gl.bindVertexArray(null)
    return array
  }
  const sky = filled(stars, STAR, [[0, 4, 0], [1, 2, 4]], lines)
  const body = filled(corners, CORNER, [[0, 3, 0], [1, 3, 3], [2, 2, 6]], index)

  // ---------------------------------------------------------------- the small lights

  const MOST = 160
  const sprites = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aAt;     // from the eye, size
layout(location = 1) in vec4 aLight;  // colour, brightness
uniform mat4 uView;
uniform float uPixels;
out vec4 vLight;
void main() {
  gl_Position = uView * vec4(aAt.xyz, 1.0);
  float far = max(length(aAt.xyz), 0.1);
  float wide = aAt.w * uPixels / far;
  float size = max(wide, 1.6);
  gl_PointSize = min(size * 16.0, 480.0);
  vLight = vec4(aLight.rgb, aLight.a * min(1.0, wide * wide / (size * size)) * smoothstep(0.25, 0.6, far));
}`, /* glsl */ `
in vec4 vLight;
out vec4 colour;
${light.glsl}
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0 || vLight.a < 0.002) discard;
  // A small heart, and a wide soft light around it.
  float heart = exp(-r * r * 260.0), near = exp(-r * r * 60.0), wide = exp(-r * 5.5) * (1.0 - r) * (1.0 - r);
  vec3 c = vLight.rgb * vLight.rgb * (near * 0.5 + wide * 0.10) + mix(vLight.rgb, vec3(1.0), 0.25) * heart * 1.6;
  colour = vec4(finish(c * vLight.a) * (1.0 - r), 1.0);
}`)
  const data = new Float32Array(MOST * 8)
  const moving = gl.createVertexArray()
  const buffer = gl.createBuffer()
  gl.bindVertexArray(moving)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  for (const at of [0, 1]) {
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 32, at * 16)
  }
  gl.bindVertexArray(null)

  function added(work: () => void) {
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    work()
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    gl.bindVertexArray(null)
  }

  return {
    /** `from` is where the boat rests in the world, `lost` how much light fog takes in every metre. */
    whale(view: View, { at, heading, pitch, bank, beat, strong, bend }: Swimming, from: number[], much: number, t: number, lost = 0, size = 1) {
      const pixels = view.height / (2 * Math.tan(view.halfAngle))
      const off = at.map((v, i) => v + from[i] - view.eye[i])
      much *= Math.exp(-lost * Math.hypot(...off))
      const [ch, sh, cp, sp, cb, sb] = [Math.cos(heading), Math.sin(heading), Math.cos(pitch), Math.sin(pitch), Math.cos(bank), Math.sin(bank)]
      const turn = new Float32Array([ch * cb + sh * sp * sb, cp * sb, -sh * cb + ch * sp * sb, -ch * sb + sh * sp * cb, cp * cb, sh * sb + ch * sp * cb, sh * cp, -sp, ch * cp].map((v) => v * size))
      const eyed = fromEye(view)
      added(() => {
        for (const p of [veil, dots]) {
          p.use()
          light.bind(p)
          gl.uniformMatrix4fv(p.at('uView'), false, eyed)
          gl.uniform3fv(p.at('uAt'), off)
          gl.uniformMatrix3fv(p.at('uTurn'), false, turn)
          gl.uniform4f(p.at('uSwim'), beat, strong, bend, t % 5000)
          gl.uniform4f(p.at('uShow'), pixels, much, 0, 0)
          if (p === veil) {
            gl.bindVertexArray(body)
            gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0)
          } else {
            gl.bindVertexArray(sky)
            gl.drawArrays(gl.POINTS, 0, stars.length / STAR)
            gl.uniform4f(p.at('uShow'), pixels, much * 0.02, 1, 0)
            gl.drawElements(gl.LINES, lines.length, gl.UNSIGNED_SHORT, 0)
          }
        }
      })
    },
    lights(view: View, lights: readonly Drifter[], much: number, lost = 0, big = 1) {
      lights.slice(0, MOST).forEach(({ at, size, bright, tint }, i) => {
        const off = at.map((v, k) => v - view.eye[k])
        data.set([...off, size * big, ...tint, bright * much * Math.exp(-lost * Math.hypot(...off))], i * 8)
      })
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data)
      added(() => {
        sprites.use()
        light.bind(sprites)
        gl.uniformMatrix4fv(sprites.at('uView'), false, fromEye(view))
        gl.uniform1f(sprites.at('uPixels'), view.height / (2 * Math.tan(view.halfAngle)))
        gl.bindVertexArray(moving)
        gl.drawArrays(gl.POINTS, 0, Math.min(MOST, lights.length))
      })
    },
  }
}

/** The view, for places measured from the eye. */
function fromEye({ viewProjection: m, eye }: View): Float32Array {
  const out = new Float32Array(m)
  for (let r = 0; r < 4; r++) out[12 + r] = m[r] * eye[0] + m[4 + r] * eye[1] + m[8 + r] * eye[2] + m[12 + r]
  return out
}
