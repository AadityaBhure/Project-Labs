/*
 * The cheap sea: a few dozen waves added up directly in the shaders, wherever they are needed. The
 * waves are picked to carry the same total energy as the full spectrum.
 */

import type { Context } from './gl.ts'
import type { PlaneWave, SeaState } from './spectrum.ts'
import { createSpectrum, representativeWaves } from './spectrum.ts'
import type { Surface } from './surface.ts'

const glsl = (count: number) => /* glsl */ `
uniform vec4 uWaves[${count}];  // kx, kz, amplitude, phase now
uniform float uSharp;

vec3 surfacePlace(vec2 p, float spacing) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${count}; i++) {
    vec4 w = uWaves[i];
    float k = length(w.xy);
    float seen = exp(-0.12 * k * k * spacing * spacing);
    float angle = dot(w.xy, p) + w.w;
    sum += w.z * seen * vec3(-w.x / k * uSharp * sin(angle), cos(angle), -w.y / k * uSharp * sin(angle));
  }
  return sum;
}

#ifdef PIXELS  // needs to know the size of a pixel
void surfaceShape(vec2 p, out vec2 slope, out float lost, out vec2 squeeze) {
  vec4 total = vec4(0.0);
  lost = 0.0;
  squeeze = vec2(0.0);
  vec2 dx = dFdx(p);
  vec2 dy = dFdy(p);
  for (int i = 0; i < ${count}; i++) {
    vec4 w = uWaves[i];
    float k = length(w.xy);
    // Fade each wave as it shrinks below a pixel, and count what is lost as roughness.
    float across = dot(w.xy, dx) * dot(w.xy, dx) + dot(w.xy, dy) * dot(w.xy, dy);
    float seen = exp(-0.12 * across);
    float angle = dot(w.xy, p) + w.w;
    float steep = w.z * k;
    total += seen * w.z * vec4(-w.xy * sin(angle), -w.xy * w.xy / k * cos(angle));
    lost += 0.5 * steep * steep * (1.0 - seen * seen);
    squeeze += vec2(seen * steep * cos(angle), 0.5 * steep * steep * (1.0 - seen * seen));
  }
  slope = total.xy / max(vec2(0.25), 1.0 + uSharp * total.zw);
}
#endif

vec2 surfaceSqueeze() {
  float all = 0.0;
  for (int i = 0; i < ${count}; i++) all += 0.5 * uWaves[i].z * uWaves[i].z * dot(uWaves[i].xy, uWaves[i].xy);
  return vec2(0.0, all);
}`

export function createSummed(context: Context, state: SeaState, count: number): Surface {
  const { gl } = context
  let waves: PlaneWave[] = []
  const data = new Float32Array(count * 4)
  let slope = 0
  let height = 0
  function setState(next: SeaState) {
    waves = representativeWaves(createSpectrum(next), count)
    slope = waves.reduce((sum, w) => sum + 0.5 * w.amplitude ** 2 * (w.kx ** 2 + w.kz ** 2), 0)
    height = 4 * Math.sqrt(waves.reduce((sum, w) => sum + 0.5 * w.amplitude ** 2, 0))
  }
  setState(state)
  const at = (x: number, z: number, t: number) => {
    const out = [0, 0, 0]
    for (const w of waves) {
      const angle = w.kx * x + w.kz * z - w.omega * t + w.phase
      const k = Math.hypot(w.kx, w.kz)
      out[0] += w.amplitude * Math.cos(angle)
      out[1] -= (w.kx / k) * w.amplitude * Math.sin(angle)
      out[2] -= (w.kz / k) * w.amplitude * Math.sin(angle)
    }
    return out
  }
  return {
    glsl: glsl(count),
    get resolvedSlope() {
      return slope
    },
    get waveHeight() {
      return height
    },
    setState,
    memory: count * 16,
    detail: `${count} waves in the shader`,
    step(t) {
      waves.forEach((w, i) => data.set([w.kx, w.kz, w.amplitude, (w.phase - w.omega * t) % (2 * Math.PI)], i * 4))
    },
    bind(program, _unit, sharp) {
      gl.uniform4fv(program.at('uWaves'), data)
      gl.uniform1f(program.at('uSharp'), sharp)
    },
    height(x, z, t) {
      let x0 = x
      let z0 = z
      for (let i = 0; i < 4; i++) {
        const d = at(x0, z0, t)
        x0 = x - d[1]
        z0 = z - d[2]
      }
      return at(x0, z0, t)[0]
    },
    dispose() {},
  }
}
