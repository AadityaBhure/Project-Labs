/*
 * Spray thrown up by the bow. Each drop's whole flight is known when it leaves (gravity plus air
 * drag), so the graphics card works out where it is now and nothing is simulated per frame.
 */

import type { Context } from './gl.ts'
import { createProgram } from './gl.ts'
import { lightOf } from './light.ts'
import type { Bow } from './bow.ts'
import type { View } from './water.ts'

const FLOATS = 8

export function createSpray(context: Context, capacity: number) {
  const { gl } = context
  const light = lightOf(context)
  const data = new Float32Array(capacity * FLOATS)
  for (let i = 0; i < capacity; i++) data[i * FLOATS + 3] = -1e6
  const array = gl.createVertexArray()
  const buffer = gl.createBuffer()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.bindVertexArray(null)
  const program = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aFrom;   // place, time it left
layout(location = 1) in vec4 aSpeed;  // velocity, size
uniform mat4 uView;
uniform vec3 uLens;  // height over width, zoom, half the height in pixels
uniform vec3 uTime;  // now, wind x, wind z
out vec2 vAt;
out float vStrength;
void main() {
  float age = uTime.x - aFrom.w;
  float mist = step(0.09, aSpeed.w);
  float life = mix(1.7, 1.3, mist);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vAt = corner;
  vStrength = 0.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (age < 0.0 || age > life) return;
  // Small drops are slowed and carried by the wind more than large ones.
  float drag = mix(0.7, 2.6, mist);
  vec3 settle = vec3(uTime.y, -9.81 / drag, uTime.z);
  vec3 p = aFrom.xyz + settle * age + (aSpeed.xyz - settle) * (1.0 - exp(-drag * age)) / drag;
  float size = aSpeed.w * (1.0 + mist * 3.0 * age);
  gl_Position = uView * vec4(p, 1.0);
  // Never thinner than a pixel; fade instead.
  float least = gl_Position.w / (uLens.y * uLens.z);
  float drawn = max(size, least);
  gl_Position.xy += corner * drawn * uLens.y * vec2(uLens.x, 1.0);
  float fade = 1.0 - age / life;
  vStrength = mix(0.9, 0.17, mist) * fade * min(1.0, age * 25.0) * (size * size) / (drawn * drawn);
}`, /* glsl */ `
in vec2 vAt;
in float vStrength;
out vec4 colour;
${light.glsl}
void main() {
  float r = dot(vAt, vAt);
  if (r > 1.0) discard;
  colour = vec4(finish(vec3(0.72, 0.78, 0.82) * (0.55 * SKYLIGHT + 0.45 * SUNSHINE * reaching(vec3(0.0)))), vStrength * (1.0 - r) * (1.0 - r * 0.5));
}`)
  let next = 0
  let owed = 0
  let alive = -1e6

  return {
    capacity,
    /** Drops torn off the sheet of water at the bow. */
    emit(bow: Bow, t: number, dt: number) {
      const { force } = bow
      if (force <= 0.02 || dt <= 0) return
      owed = Math.min(capacity / 4, owed + dt * force * capacity * 0.5)
      const tries = Math.floor(owed)
      owed -= tries
      const first = next
      let count = 0
      for (let n = 0; n < tries; n++) {
        const from = bow.loose(t)
        if (!from) continue
        count++
        const mist = Math.random() < 0.14 * force
        const o = next * FLOATS
        const apart = 0.5 + 0.9 * force
        for (let c = 0; c < 3; c++) {
          data[o + c] = from[c] + (Math.random() - 0.5) * 0.1
          data[o + 4 + c] = from[3 + c] + (Math.random() - 0.5) * apart
        }
        data[o + 3] = t - Math.random() * dt
        data[o + 5] += Math.random() * 0.7 * force
        data[o + 7] = mist ? 0.1 + 0.14 * Math.random() : 0.008 + 0.022 * Math.random() ** 3
        next = (next + 1) % capacity
      }
      if (!count) return
      alive = t
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      const send = (a: number, b: number) => gl.bufferSubData(gl.ARRAY_BUFFER, a * FLOATS * 4, data, a * FLOATS, (b - a) * FLOATS)
      if (next > first) send(first, next)
      else {
        send(first, capacity)
        if (next) send(0, next)
      }
    },
    draw(view: View, t: number, wind: [number, number]) {
      if (t - alive > 2) return
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      program.use()
      light.bind(program)
      const f = 1 / Math.tan(view.halfAngle)
      gl.uniformMatrix4fv(program.at('uView'), false, view.viewProjection)
      gl.uniform3f(program.at('uLens'), view.height / view.width, f, view.height / 2)
      gl.uniform3f(program.at('uTime'), t, wind[0], wind[1])
      gl.bindVertexArray(array)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, capacity)
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
