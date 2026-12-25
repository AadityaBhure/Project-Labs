/* What both skies share: how eyes adjust, the discs of the sun and moon, the Milky Way and the stars. */

import type { Context, Gl, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Light } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Colour } from './air.ts'
import { SUN_LUX } from './air.ts'
import type { Heavens, Vector } from './heavens.ts'
import { dot, lift } from './heavens.ts'
import catalogue from './stars.bin?url'

/** Light on the sea on a clear night without a moon, from stars and the faint glow of the air itself. */
export const STARLIGHT_LUX = 0.0015

/** How bright the sky should look on average against its light: powers of ten of lux, share of white. */
const LOOKS: [number, number][] = [
  [-3, 0.009], [-2, 0.016], [-1.4, 0.024], [-0.7, 0.026], [0.7, 0.032], [2, 0.06], [3.2, 0.13], [3.7, 0.205], [4.2, 0.34], [5, 0.36],
]
const NOON = 0.34

/**
 * Eyes open up in the dark, but not all the way: night still looks dark. Returns how many times the
 * light must be raised, for light counted in shares of the sun's. `lux` is what falls from the whole sky,
 * with a little of the direct light: eyes look at the sky, not into the sun. `night` runs from 0, as
 * dark as it gets, to 1, nearly as bright as day.
 */
export function adjusted(lux: number, night: number): number {
  const p = Math.log10(Math.max(lux, 1e-6))
  let share = LOOKS[0][1]
  if (p >= LOOKS[LOOKS.length - 1][0]) share = LOOKS[LOOKS.length - 1][1]
  else {
    for (let i = 1; i < LOOKS.length; i++) {
      const [[a, low], [b, high]] = [LOOKS[i - 1], LOOKS[i]]
      if (p >= a && p < b) share = low + ((high - low) * (p - a)) / (b - a)
    }
  }
  return ((Math.PI * SUN_LUX) / Math.max(lux, 1e-6)) * NOON * (share / NOON) ** (1.7 - 1.4 * night)
}

/** Below about 1 lux eyes lose colour, and what is left looks blue. */
export const colourBlind = (lux: number) => Math.min(1, Math.max(0, (0.3 - Math.log10(Math.max(lux, 1e-6))) / 2.6))

export interface Bodies {
  heavens: Heavens
  /** Colour of the sun's disc and of the moon's face where it is lit, as shown. */
  sunDisc: Colour
  moonFace: Colour
  /** Strength of the Milky Way as shown. */
  milky: number
  blind: number
  /** Height of one pixel, radians. */
  pixel: number
}

const list = (v: ArrayLike<number>) => `vec3(${Array.from(v, (n) => n.toFixed(5)).join(', ')})`
const fromSphere = (across: number, up: number): Vector => {
  const [a, u] = [(across * Math.PI) / 180, (up * Math.PI) / 180]
  return [Math.cos(u) * Math.cos(a), Math.cos(u) * Math.sin(a), Math.sin(u)]
}
const POLE = fromSphere(192.859, 27.128)
const CENTRE = fromSphere(266.405, -28.936)

/** The moon's dark plains: longitude, latitude and radius in degrees, and how dark. */
const PLAINS = [
  [-16, 33, 19, 1], [17, 28, 11, 1], [31, 8, 13, 1], [59, 17, 8, 1], [51, -8, 11, 0.8], [35, -15, 6, 0.8],
  [-17, -21, 11, 0.8], [-39, -24, 7, 0.9], [-57, 18, 21, 0.85], [-45, 40, 14, 0.7], [-30, -3, 13, 0.7], [0, 56, 7, 0.5], [12, 2, 7, 0.4],
].map(([x, y, r, dark]) => {
  const [a, u] = [(x * Math.PI) / 180, (y * Math.PI) / 180]
  return `  dark = max(dark, ${dark.toFixed(2)} * smoothstep(${Math.cos(((r * 1.35) * Math.PI) / 180).toFixed(5)}, ${Math.cos(((r * 0.7) * Math.PI) / 180).toFixed(5)}, dot(n, ${list([Math.cos(u) * Math.sin(a), Math.sin(u), Math.cos(u) * Math.cos(a)])}) + wobble));`
}).join('\n')

const MOON_SIZE = 0.00452

/** From light to screen. */
const DEVELOPED = /* glsl */ `
vec3 developed(vec3 c) {
  c *= 1.15;
  // Half by brightness alone, so bright orange stays orange instead of turning yellow. Not the sun
  // itself, which is bright enough to look white.
  float most = max(max(c.r, c.g), max(c.b, 1e-5));
  vec3 whole = c / most * ((most * (2.51 * most + 0.03)) / (most * (2.43 * most + 0.59) + 0.14));
  c = mix((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), whole, 0.45 - 0.37 * smoothstep(4.0, 20.0, most));
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}`

/** Needs `vec3 sky(vec3)` before it; defines beyond() and finish(). */
export const BODIES = /* glsl */ `
uniform vec3 uSunAt;
uniform vec3 uSunDisc;
uniform float uSquash;     // how much the air flattens the sun
uniform vec3 uMoonAt;
uniform vec3 uMoonUp;      // towards the pole star, across the moon's face
uniform vec3 uMoonFace;
uniform mat3 uAmongStars;  // from here to directions among the stars
uniform float uMilky;
uniform float uBlind;
uniform float uPixel;

/** One random number for each corner of a square of the grid. */
vec4 corners(vec3 i) {
  uvec3 at = uvec3(ivec3(i) + 4096);
  uvec4 n = (at.x + uvec4(0u, 1u, 0u, 1u)) * 1597334677u ^ (at.y + uvec4(0u, 0u, 1u, 1u)) * 3812015801u ^ at.z * 2798796415u;
  n = (n ^ (n >> 15u)) * 2246822519u;
  return vec4((n ^ (n >> 13u)) >> 8u) / 16777216.0;
}
float grain3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 c = mix(corners(i), corners(i + vec3(0.0, 0.0, 1.0)), f.z);
  return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y);
}

/** The glow of the galaxy's faint stars, with the dust that splits it in two. */
float milkyWay(vec3 d) {
  vec3 e = uAmongStars * d;
  float off = dot(e, ${list(POLE)});
  if (abs(off) > 0.62) return 0.0;
  float inward = dot(e, ${list(CENTRE)});
  float clouds = 0.55 * grain3(e * 7.0) + 0.3 * grain3(e * 17.0) + 0.15 * grain3(e * 41.0);
  float wide = mix(0.13, 0.21, smoothstep(0.0, 1.0, inward));
  float band = exp(-off * off / (wide * wide)) * mix(0.32, 1.0, smoothstep(-0.6, 1.0, inward)) * (0.25 + 1.5 * clouds * clouds);
  float bulge = 0.4 * exp(-(1.0 - inward) / 0.03);
  float rift = smoothstep(0.05, 0.6, inward) * exp(-pow((off - 0.015 - 0.09 * (clouds - 0.5)) / 0.05, 2.0)) * smoothstep(0.2, 0.75, clouds);
  return (band + bulge) * (1.0 - 0.6 * rift);
}

vec3 moon(vec3 d) {
  vec3 side = cross(uMoonAt, uMoonUp);
  vec2 p = vec2(dot(d, side), dot(d, uMoonUp)) / ${MOON_SIZE};
  float r = length(p);
  float rim = uPixel / ${MOON_SIZE};
  if (dot(d, uMoonAt) < 0.0 || r > 1.0 + rim) return vec3(0.0);
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
  vec3 lamp = vec3(dot(uSunAt, side), dot(uSunAt, uMoonUp), -dot(uSunAt, uMoonAt));
  // Moon dust sends light back the way it came, so a full moon looks flat, not round.
  float lit = max(dot(n, lamp), 0.0);
  lit = 2.0 * lit / (lit + max(n.z, 0.05) + 1e-4);
  float dark = 0.0;
  float wobble = 0.05 * (grain3(n * 5.0) - 0.5) + 0.02 * (grain3(n * 13.0) - 0.5);
${PLAINS}
  float land = 0.92 + 0.16 * grain3(n * 9.0);
  return uMoonFace * (min(lit, 1.15) * land * (1.0 - 0.5 * dark) + 0.006) * smoothstep(1.0 + rim, 1.0 - rim, r);
}

vec3 beyond(vec3 d) {
  vec3 c = sky(d);
  if (uMilky > 0.002 && d.y > -0.02) c += vec3(0.92, 0.95, 1.0) * uMilky * milkyWay(d) * smoothstep(0.0, 0.45, d.y);
  c += moon(d);
  if (dot(d, uSunAt) > 0.9998) {
    vec3 side = normalize(vec3(-uSunAt.z, 0.0, uSunAt.x));
    vec2 p = vec2(dot(d, side), dot(d, cross(side, uSunAt)) / uSquash) / 0.00465;
    float r = length(p);
    // Darker towards the rim, as the real disc is.
    c += uSunDisc * smoothstep(1.0 + uPixel / 0.00465, 1.0 - uPixel / 0.00465, r) * (0.4 + 0.6 * sqrt(max(0.0, 1.0 - r * r)));
  }
  return c;
}

float reaching(vec3 off) { return 1.0; }

${DEVELOPED}
#ifdef UNDEVELOPED
/** How much of a place is seen with eyes used to the dark. Whatever a lamp lights keeps its colour. */
float byNight = 1.0;
#endif
vec3 finish(vec3 c) {
  float blind = uBlind * 0.62;
#ifdef UNDEVELOPED
  blind *= byNight;
#endif
  c = mix(c, dot(c, vec3(0.08, 0.52, 0.40)) * vec3(0.56, 0.86, 1.62), blind);
#ifdef UNDEVELOPED
  return stored(c);
#else
  return developed(c) + (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5) / 255.0;
#endif
}
`

export function bindBodies(gl: Gl, p: Program, { heavens, sunDisc, moonFace, milky, blind, pixel }: Bodies): void {
  const { moon, turn } = heavens
  gl.uniform3fv(p.at('uSunAt'), heavens.sun)
  gl.uniform3fv(p.at('uSunDisc'), sunDisc)
  gl.uniform1f(p.at('uSquash'), Math.min(1, 1 + (lift(heavens.sunTrue + 0.25) - lift(heavens.sunTrue - 0.25)) / 0.5))
  gl.uniform3fv(p.at('uMoonAt'), moon)
  // The stars' pole is the third column of the turn.
  const pole: Vector = [turn[6], turn[7], turn[8]]
  const along = dot(pole, moon)
  const up = pole.map((v, i) => v - along * moon[i])
  const long = Math.hypot(...up)
  gl.uniform3f(p.at('uMoonUp'), up[0] / long, up[1] / long, up[2] / long)
  gl.uniform3fv(p.at('uMoonFace'), moonFace)
  gl.uniformMatrix3fv(p.at('uAmongStars'), true, turn)
  gl.uniform1f(p.at('uMilky'), milky)
  gl.uniform1f(p.at('uBlind'), blind)
  gl.uniform1f(p.at('uPixel'), pixel)
}

/**
 * 5,656 real stars. Each shows if the sky behind it is dark enough to see it by: the rule links the
 * faintest visible star to the brightness of the sky (Schaefer, 1990; the short form used by Unihedron).
 */
export function createStars(context: Context, light: Light) {
  const { gl } = context
  const program = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aStar;   // direction, magnitude
layout(location = 1) in float aKind;  // spectral type: 0 hot and blue, 60 cool and red
uniform mat4 uView;
uniform vec3 uEye;
uniform mat3 uTurn;
uniform float uLuxPerLight;   // candelas per square metre in one unit of shown light
uniform vec4 uDots;           // pixels to a dot, time, height of a pixel, magnification
out vec3 vColour;
${light.glsl.replace('gl_FragCoord.xy', 'vec2(0.0)')}
void main() {
  vec3 d = uTurn * aStar.xyz;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vColour = vec3(0.0);
  if (d.y < 0.002 || dot(d, uMoonAt) > ${Math.cos(MOON_SIZE * 1.02).toFixed(8)}) return;
  // Low stars shine through more air.
  float air = 1.0 / (d.y + 0.025 * exp(-11.0 * d.y));
  float magnitude = aStar.w + 0.2 * (air - 1.0);
  float behind = dot(sky(d), vec3(0.2126, 0.7152, 0.0722)) * uLuxPerLight;
  float dark = 12.58 - 1.0857 * log(max(behind, 1e-5));
  float faintest = 7.93 - 5.0 * log(pow(10.0, 4.316 - dark / 5.0) + 1.0) / 2.302585;
  float over = faintest - magnitude + 0.35 * log2(uDots.w);
  if (over <= 0.0) return;
  float id = float(gl_VertexID);
  float restless = min(0.55, 0.07 * air);
  float twinkle = 1.0 + restless * sin(uDots.y * (5.0 + fract(id * 0.618) * 6.0) + id) * step(0.001, uDots.y);
  float shine = 1.0 - exp(-0.8 * over);
  gl_PointSize = uDots.x * (2.6 + 0.8 * max(0.0, over - 3.2));
  vec3 tint = aKind < 25.0 ? mix(vec3(0.72, 0.82, 1.0), vec3(1.0), aKind / 25.0) : mix(vec3(1.0), vec3(1.0, 0.72, 0.46), (aKind - 25.0) / 40.0);
  vColour = tint * shine * twinkle;
  vec4 p = uView * vec4(uEye + d * 15000.0, 1.0);
  gl_Position = vec4(p.xy, p.w * 0.999999, p.w);
}`, /* glsl */ `
in vec3 vColour;
out vec4 colour;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  colour = vec4(vColour * exp(-3.2 * r) * (1.0 - r * r) * step(r, 1.0), 1.0);
}`)
  const array = gl.createVertexArray()
  let count = 0
  void fetch(catalogue).then((answer) => answer.arrayBuffer()).then((buffer) => {
    const from = new DataView(buffer)
    count = buffer.byteLength / 6
    const data = new Float32Array(count * 5)
    for (let i = 0; i < count; i++) {
      const at = fromSphere((from.getUint16(i * 6, true) / 65_536) * 360, (from.getInt16(i * 6 + 2, true) / 32_767) * 90)
      data.set([...at, from.getUint8(i * 6 + 4) / 30 - 2, from.getUint8(i * 6 + 5)], i * 5)
    }
    gl.bindVertexArray(array)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16)
    gl.bindVertexArray(null)
  }).catch(() => undefined)

  return {
    get count() {
      return count
    },
    /** `candelas` is what one unit of shown light stands for; `time` is 0 to hold the stars still. */
    draw(view: View, heavens: Heavens, candelas: number, time: number, dots: number, closer: number) {
      if (!count) return
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      program.use()
      light.bind(program)
      gl.uniformMatrix4fv(program.at('uView'), false, view.viewProjection)
      gl.uniform3fv(program.at('uEye'), view.eye)
      gl.uniformMatrix3fv(program.at('uTurn'), false, heavens.turn)
      gl.uniform1f(program.at('uLuxPerLight'), candelas)
      gl.uniform4f(program.at('uDots'), dots, time, 0, closer)
      gl.bindVertexArray(array)
      gl.drawArrays(gl.POINTS, 0, count)
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
