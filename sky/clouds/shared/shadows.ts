/*
 * The shadows of the clouds on the sea, as one picture around the viewer.
 *
 * It is finest close by, where a pixel is as wide as the soft edge the sun's disc gives a shadow, and gets
 * coarser with distance. It is turned to the sun, because a low sun throws long shadows. Places in the air
 * use it too: they are lit if the light that passes them lands in the sun.
 */

/** Side of the picture in pixels. */
export const SHADOWS = 768
/** How far the shadows reach to each side, in kilometres. */
const REACH = 32
/** Up to here pixels are nearly the same size, in kilometres. */
const EVEN = 1.7

/** How a picture lies on the sea: towards the lamp, then how it stretches that way and across. */
export interface Lie {
  towards: [number, number]
  stretch: [number, number, number, number]
}
export const LEAST_RISE = 0.02

/** `under` is the height that light passes on its way down from the clouds. */
export function lieOf(lamp: number[], under: number): Lie {
  const flat = Math.hypot(lamp[0], lamp[2])
  const rise = Math.max(LEAST_RISE, lamp[1])
  const even = EVEN * Math.min(4, Math.max(1, 0.4 / rise))
  // Light that passes a place high up lands further away, so more is needed that way.
  const far = REACH + Math.min(120, (under * flat) / rise)
  return { towards: flat > 1e-4 ? [lamp[0] / flat, lamp[2] / flat] : [1, 0], stretch: [even, Math.asinh(far / even), EVEN, Math.asinh(REACH / EVEN)] }
}

/** `at` is a place in kilometres from the viewer, `lie.xy` points to the lamp. */
export const LYING = /* glsl */ `
vec2 onShade(vec2 at, vec2 to, vec4 stretch) {
  return asinh(vec2(dot(at, to), dot(at, vec2(-to.y, to.x))) / stretch.xz) / stretch.yw * 0.5 + 0.5;
}
vec2 fromShade(vec2 p, vec2 to, vec4 stretch) {
  vec2 v = sinh((p * 2.0 - 1.0) * stretch.yw) * stretch.xz;
  return to * v.x + vec2(-to.y, to.x) * v.y;
}
`
/** Looks a place up in the shadows as they are now. Outside the picture it is as light as on average. */
export const LANDED = /* glsl */ `
${LYING}
uniform sampler2D uShade;
uniform vec2 uShadeTo;
uniform vec4 uShadeStretch;
float landed(vec2 at, float lod) {
  vec2 p = onShade(at, uShadeTo, uShadeStretch), rim = min(p, 1.0 - p);
  float edge = smoothstep(0.0, 0.03, min(rim.x, rim.y));
  float lit = textureLod(uShade, clamp(p, 0.0, 1.0), lod).r;
  return edge < 1.0 ? mix(textureLod(uShade, vec2(0.5), ${Math.floor(Math.log2(SHADOWS))}.0).r, lit, edge) : lit;
}
`
