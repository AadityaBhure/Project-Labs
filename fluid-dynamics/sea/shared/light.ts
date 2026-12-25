/* One low sun and one sky for every test of the sea. Plain enough to judge the water by. */

import type { Context, Program } from './gl.ts'

/** Where light comes from. Another section can put its own sky over this sea. */
export interface Light {
  /**
   * GLSL defining:
   *   vec3 SUN        direction of the brightest light, sun or moon
   *   vec3 SUNLIGHT   its colour and strength, 1 for the fixed sun
   *   vec3 SUNSHINE   the same without the fixed sun's own tint, for things coloured to suit it
   *   vec3 SKYLIGHT   light from the whole sky, compared with the fixed one
   *   vec3 sky(vec3 d)      what the sea mirrors from a direction
   *   vec3 beyond(vec3 d)   what the eye sees there, with the sun's disc
   *   float reaching(vec3 off)   share of SUN's light that gets to a place this far from the viewer
   *   vec3 finish(vec3 c)   from light to screen
   * If it defines UNDEVELOPED, finish() keeps all of the light, for something else to turn into a picture.
   * If it defines SHADED, some of the sea lies in shade, and sunlight from deep in the water counts too.
   * If it defines VEILED, it also defines:
   *   vec3 veil(vec3 c, vec3 off)   what is left of a colour at a place this far from the viewer
   *   void pelted(vec2 at, float far, inout vec2 slope, inout float rough, out float splash)   what falls on the water
   */
  glsl: string
  /** Hands a program its values. Texture units from 9 up are free. */
  bind(program: Program): void
}

export const SUN = (() => {
  const up = 0.3
  const angle = -1.95
  const flat = Math.cos(up)
  return [flat * Math.cos(angle), Math.sin(up), flat * Math.sin(angle)] as const
})()

const SKY = /* glsl */ `
const vec3 SUN = vec3(${SUN.map((v) => v.toFixed(5)).join(', ')});
const vec3 SUNLIGHT = vec3(1.0, 0.80, 0.58);
const vec3 SUNSHINE = vec3(1.0);
const vec3 SKYLIGHT = vec3(1.0);

vec3 sky(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 c = mix(vec3(0.50, 0.585, 0.66), vec3(0.085, 0.19, 0.38), 1.0 - pow(1.0 - up, 3.2));
  float near = max(dot(d, SUN), 0.0);
  c += SUNLIGHT * (0.16 * pow(near, 6.0) + 0.35 * pow(near, 90.0));
  return c;
}

vec3 beyond(vec3 d) {
  return sky(d) + SUNLIGHT * 30.0 * smoothstep(0.99996, 0.99998, dot(d, SUN));
}

float reaching(vec3 off) { return 1.0; }

vec3 finish(vec3 c) {
  c *= 1.15;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  // Half a level of noise hides banding in the sky.
  return c + (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5) / 255.0;
}
`

export const lightOf = (context: Context): Light => context.light ?? { glsl: SKY, bind: () => undefined }

export const EARTH = 6_371_000 / (1 - 0.13)
/** The curve of the Earth, so the horizon sits where it should. */
export const CURVE = `(1.0 / ${(2 * EARTH).toFixed(1)})`
