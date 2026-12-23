/* One low sun and one sky for every test. Plain enough to judge the water by. */

export const SUN = (() => {
  const up = 0.3
  const angle = -1.95
  const flat = Math.cos(up)
  return [flat * Math.cos(angle), Math.sin(up), flat * Math.sin(angle)] as const
})()

export const SKY = /* glsl */ `
const vec3 SUN = vec3(${SUN.map((v) => v.toFixed(5)).join(', ')});
const vec3 SUNLIGHT = vec3(1.0, 0.80, 0.58);

vec3 sky(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 c = mix(vec3(0.50, 0.585, 0.66), vec3(0.085, 0.19, 0.38), 1.0 - pow(1.0 - up, 3.2));
  float near = max(dot(d, SUN), 0.0);
  c += SUNLIGHT * (0.16 * pow(near, 6.0) + 0.35 * pow(near, 90.0));
  return c;
}

vec3 finish(vec3 c) {
  c *= 1.15;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  // Half a level of noise hides banding in the sky.
  return c + (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5) / 255.0;
}
`

const EARTH = 6_371_000 / (1 - 0.13)
/** The curve of the Earth, so the horizon sits where it should. */
export const CURVE = `(1.0 / ${(2 * EARTH).toFixed(1)})`
