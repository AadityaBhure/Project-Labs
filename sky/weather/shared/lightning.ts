/* Lightning: when and where it strikes, the light it throws, and the bolt itself. */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Flash } from './veil.ts'

const MOST = 400

/** A flash that has just begun: where, in kilometres from the viewer, how high its cloud hangs, and the bolt, if there is one: pairs of places in metres and how strong each stretch is. */
export interface Strike {
  x: number
  z: number
  base: number
  bolt: Float32Array | null
}

export function createLightning(context: Context, gentle: boolean, struck?: (strike: Strike) => void) {
  const { gl } = context
  let program: Program | null = null
  const array = gl.createVertexArray()
  const buffer = gl.createBuffer()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, MOST * 28, gl.DYNAMIC_DRAW)
  for (const [i, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 28, offset)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.bindVertexArray(null)

  let parts = 0
  /** How high the bolt begins, in metres. */
  let reach = 1
  /** The present flash: how old it is, when its strokes come and how strong they are. */
  let flash: { age: number; strokes: [when: number, strong: number][]; at: [number, number, number]; bolt: boolean; far: number } | null = null

  /** A crooked way down, with branches that lead nowhere. Metres. */
  function grow(x: number, z: number, top: number) {
    const lines: number[] = []
    const branch = (from: number[], to: number[], strong: number, depth: number) => {
      let points = [from, to]
      for (let bend = 0.17, round = 0; round < (depth ? 4 : 6); round++, bend *= 0.93) {
        points = points.flatMap((p, i) => {
          const q = points[i + 1]
          if (!q) return [p]
          const long = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])
          return [p, p.map((v, c) => (v + q[c]) / 2 + (Math.random() - 0.5) * 2 * bend * long * (c === 1 ? 0.4 : 1))]
        })
      }
      points.forEach((p, i) => {
        const q = points[i + 1]
        if (!q || lines.length >= MOST * 7) return
        lines.push(...p, ...q, strong * (depth ? 1 - i / points.length : 1))
        if (depth < 2 && i > 4 && Math.random() < (depth ? 0.05 : 0.11)) {
          const reach = p[1] * (0.2 + 0.35 * Math.random())
          const way = Math.random() * 2 * Math.PI
          branch(p, [p[0] + Math.cos(way) * reach * 0.8, Math.max(60, p[1] - reach), p[2] + Math.sin(way) * reach * 0.8], strong * 0.4, depth + 1)
        }
      })
    }
    branch([x, top, z], [x + (Math.random() - 0.5) * 0.5 * top, -5, z + (Math.random() - 0.5) * 0.5 * top], 1, 0)
    parts = Math.min(MOST, lines.length / 7)
    reach = top
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    const bolt = new Float32Array(lines.slice(0, parts * 7))
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, bolt)
    return bolt
  }

  function start(): Program {
    const light = lightOf(context)
    const kept = light.glsl.includes('#define UNDEVELOPED')
    return (program ??= createProgram(gl, /* glsl */ `
layout(location = 0) in vec3 aFrom;
layout(location = 1) in vec3 aTo;
layout(location = 2) in float aStrong;
uniform mat4 uView;
uniform vec3 uEye;
uniform vec3 uLens;   // height over width, zoom, half the height in pixels
out vec2 vAt;
out vec4 vKind;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec3 off = mix(aFrom, aTo, corner.y);
  vec4 a = uView * vec4(uEye + aFrom, 1.0), b = uView * vec4(uEye + aTo, 1.0);
  vAt = vec2(corner.x * 2.0 - 1.0, corner.y);
  vKind = vec4(aStrong, off);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (a.w < 10.0 || b.w < 10.0) return;
  vec2 way = (b.xy / b.w - a.xy / a.w) * vec2(1.0 / uLens.x, 1.0);
  way /= max(length(way), 1e-6);
  vec4 at = mix(a, b, corner.y);
  // A few pixels wide at any distance: the light spreads in the eye, not in the air.
  float wide = max(6.0 * at.w / uLens.z, 8.0 * uLens.y) * (0.45 + 0.55 * aStrong);
  at.xy += vec2(-way.y, way.x) * vAt.x * wide * vec2(uLens.x, 1.0);
  gl_Position = at;
}`, /* glsl */ `
in vec2 vAt;
in vec4 vKind;
out vec4 colour;
${light.glsl}
uniform float uTop;
void main() {
  float r = abs(vAt.x);
  float core = smoothstep(0.24, 0.1, r) + 0.22 * exp(-5.0 * r) * (1.0 - r);
  vec3 through = veil(vec3(1.0), vKind.yzw) - veil(vec3(0.0), vKind.yzw);
  colour = vec4(vec3(0.86, 0.9, 1.0) * min(1.0, uFlash.w * 2.2) * vKind.x * smoothstep(1.0, 0.75, vKind.z / uTop) * core * sqrt(max(through.g, 0.0)), 1.0);${kept ? '\n  colour.rgb *= 0.97;' : ''}
}`))
  }

  return {
    /** Starts making the shaders now, so that the page does not wait for them later. The light must be known. */
    prepare: () => void start(),
    /** `rate` tells how many flashes a minute there are at a place; `most` is the highest there is anywhere. */
    step(dt: number, most: number, rate: (x: number, z: number) => number, base: number): Flash {
      if (flash) {
        flash.age += dt
        if (flash.age > 1.6) flash = null
      } else if (Math.random() < (most / 60) * dt) {
        // Anywhere within ten kilometres, where the weather there has lightning.
        const [way, far] = [Math.random() * 2 * Math.PI, 2 + 8 * Math.sqrt(Math.random())]
        const [x, z] = [Math.cos(way) * far, Math.sin(way) * far]
        if (Math.random() * most < rate(x, z)) this.strike(x, z, base)
      }
      if (!flash) return { at: [0, 1, 0], strong: 0 }
      const { age, strokes, at, far } = flash
      // Each stroke is over in a moment; the cloud glows on a little.
      const strong = gentle ? 0.3 * Math.min(1, age * 3) * Math.max(0, 1 - age / 1.5) : strokes.reduce((sum, [when, s]) => sum + (age < when ? 0 : s * Math.exp(-(age - when) / 0.07)), 0)
      return { at, strong: Math.min(1.4, strong) * Math.min(1, 4.5 / far) }
    },
    /** One flash at a place, in kilometres from the viewer. */
    strike(x: number, z: number, base: number) {
      const far = Math.hypot(x, z)
      const high = Math.hypot(far, base * 1.4)
      const bolt = Math.random() < 0.55
      const strokes: [number, number][] = [[0, 1]]
      while (strokes.length < 3 && Math.random() < 0.65) strokes.push([strokes[strokes.length - 1][0] + 0.045 + 0.06 * Math.random(), 0.35 + 0.6 * Math.random()])
      flash = { age: 0, strokes, at: [x / high, (base * 1.4) / high, z / high], bolt, far }
      const lines = bolt ? grow(x * 1000, z * 1000, base * 1000 + 250) : null
      struck?.({ x, z, base, bolt: lines })
    },
    draw(view: View, strong: number) {
      if (!flash?.bolt || strong < 0.02) return
      const light = lightOf(context)
      const kept = light.glsl.includes('#define UNDEVELOPED')
      const program = start()
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      // Where all light is kept, the numbers near 1 stand for far more of it, so there two bright things may not simply add up.
      gl.blendFunc(gl.ONE, kept ? gl.ONE_MINUS_SRC_COLOR : gl.ONE)
      program.use()
      light.bind(program)
      gl.uniformMatrix4fv(program.at('uView'), false, view.viewProjection)
      gl.uniform3f(program.at('uEye'), view.eye[0], 0, view.eye[2])
      gl.uniform3f(program.at('uLens'), view.height / view.width, 1 / Math.tan(view.halfAngle), view.height / 2)
      gl.uniform1f(program.at('uTop'), reach)
      gl.bindVertexArray(array)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, parts)
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
