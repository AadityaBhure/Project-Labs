/* Two ways to colour the sky. Both give the sea its light, so either can be laid over it. */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Light } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { Air, Colour } from './air.ts'
import { AIR, createAir, luminance, SUN_LUX } from './air.ts'
import type { Heavens, Vector } from './heavens.ts'
import type { Bodies } from './night.ts'
import { adjusted, bindBodies, BODIES, colourBlind, STARLIGHT_LUX } from './night.ts'

export interface Sky {
  light: Light
  /** Sets everything for this moment. Call it before drawing; it may draw to its own small pictures. */
  update(heavens: Heavens, night: number, pixel: number): void
  /** Light on a flat sea, and what one unit of shown light stands for in candelas per square metre. */
  readonly lux: number
  readonly candelas: number
  detail: string
  /** What the stars are hidden by, if not by the light above. */
  starlight?: Light
}

/** The sky from real air, open to anything that wants to be lit by it. */
export interface RealSky extends Sky {
  air: Air
  /** Table of the light left after crossing the air. */
  through: WebGLTexture
  /** What shares of the sun's light are multiplied by to be shown. */
  readonly raise: number
  /** Light of the whole sky on a flat sea, as shares of the sun's, and in lux with the direct light apart. */
  readonly fromSky: Colour
  readonly above: number
  readonly straight: number
}

const scaled = (c: Colour, by: number): Colour => [c[0] * by, c[1] * by, c[2] * by]
const added = (a: Colour, b: Colour): Colour => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
/** The fixed sky's own light, which the sea's colours were chosen for. */
const USUAL: Colour = [0.42, 0.5, 0.6]
const USUAL_SUN: Colour = [1, 0.8, 0.58]
/** Faint light of the night sky itself, as shares of the sun's. */
const NIGHT_GLOW = scaled([0.92, 1, 1.12], STARLIGHT_LUX / SUN_LUX / Math.PI)

const LAMP = /* glsl */ `
uniform vec3 SUN;
uniform vec3 SUNLIGHT;
uniform vec3 SUNSHINE;
uniform vec3 SKYLIGHT;
`

/** Light on the sea as everyone sees it: from the brighter of sun and moon, and from the whole sky. */
interface Falling {
  at: Vector
  lamp: Colour
  sky: Colour
}

function bindLamp(context: Context, p: Program, { at, lamp, sky }: Falling) {
  const { gl } = context
  gl.uniform3fv(p.at('SUN'), at)
  gl.uniform3fv(p.at('SUNLIGHT'), lamp)
  gl.uniform3f(p.at('SUNSHINE'), lamp[0] / USUAL_SUN[0], lamp[1] / USUAL_SUN[1], lamp[2] / USUAL_SUN[2])
  gl.uniform3f(p.at('SKYLIGHT'), sky[0] / USUAL[0], sky[1] / USUAL[1], sky[2] / USUAL[2])
}

/** Everything about a moment that does not depend on how the sky is coloured. */
function measure(air: Air, heavens: Heavens, night: number) {
  const { sun, moon, sunHeight, sunTrue, moonHeight, moonlight } = heavens
  const bySun = air.direct(sunHeight)
  const byMoon = scaled(air.direct(moonHeight), moonlight)
  const sky = added(air.fromSky(sunTrue), added(scaled(air.fromSky(moonHeight), moonlight), scaled(NIGHT_GLOW, Math.PI)))
  const straight = SUN_LUX * (luminance(bySun) * Math.max(0, sun[1]) + luminance(byMoon) * Math.max(0, moon[1]))
  const above = SUN_LUX * luminance(sky)
  const lux = above + straight
  // In dusk nearly all light comes from one low band of sky. Eyes adjust to that, not to the average.
  const band = (Math.PI * SUN_LUX * luminance(air.look(5, 0, sunTrue))) / above
  const dusk = Math.min(1, Math.max(0, (-1 - sunTrue) / 7))
  const raise = adjusted(above + 0.12 * straight, night) / Math.max(1, band) ** (0.42 * dusk)
  // The sun is always the brighter while any of it shows.
  const sunUp = sunHeight > -0.3
  return { bySun, byMoon, sky, lux, raise, sunUp, above, straight }
}

/** How the discs look. The sun's true brightness is far past white, so only its colour is kept. */
function faces({ bySun, byMoon, raise }: ReturnType<typeof measure>, heavens: Heavens) {
  const strong = scaled(bySun, raise / 6.8e-5)
  const most = Math.max(...strong, 1e-9)
  const sunDisc = scaled(strong, Math.min(1, 45 / most))
  // A full moon's face, spread over its own small disc.
  const face = scaled(byMoon, raise / 6.4e-5 / Math.max(0.05, heavens.lit))
  const bright = Math.max(...face, 1e-9)
  return { sunDisc, moonFace: scaled(face, Math.min(1, 0.95 / bright)) }
}

/**
 * The cheap way: a few colours chosen by eye for each height of the sun, blended up the sky.
 * Zenith, horizon, glow around the sun, and direct light.
 */
const PAINTS: [height: number, zenith: Colour, horizon: Colour, glow: Colour, lamp: Colour][] = [
  [-18, [0.006, 0.009, 0.018], [0.013, 0.017, 0.028], [0, 0, 0], [0, 0, 0]],
  [-12, [0.010, 0.017, 0.040], [0.030, 0.036, 0.056], [0.04, 0.02, 0.01], [0, 0, 0]],
  [-6, [0.034, 0.062, 0.140], [0.155, 0.125, 0.140], [0.34, 0.14, 0.05], [0, 0, 0]],
  [-2, [0.075, 0.120, 0.240], [0.340, 0.240, 0.220], [0.80, 0.32, 0.10], [0, 0, 0]],
  [0, [0.090, 0.145, 0.280], [0.420, 0.310, 0.270], [1.00, 0.46, 0.17], [0.10, 0.03, 0.01]],
  [4, [0.100, 0.175, 0.330], [0.480, 0.430, 0.400], [1.00, 0.66, 0.36], [0.60, 0.32, 0.13]],
  [15, [0.090, 0.190, 0.380], [0.500, 0.570, 0.630], [1.00, 0.80, 0.58], [1.00, 0.80, 0.58]],
  [45, [0.075, 0.180, 0.400], [0.440, 0.600, 0.740], [0.90, 0.84, 0.76], [1.25, 1.14, 0.98]],
  [90, [0.070, 0.175, 0.410], [0.410, 0.590, 0.750], [0.80, 0.78, 0.74], [1.35, 1.28, 1.15]],
]
const MOONLIT: Colour = [0.030, 0.042, 0.066]

export function createPaintedSky(context: Context): Sky {
  const { gl } = context
  // Only the light levels come from the real air; every colour is painted.
  const air = createAir()
  let now: { falling: Falling; zenith: Colour; horizon: Colour; glow: number[]; bodies: Bodies } | null = null
  let [lux, candelas] = [0, 1]
  return {
    detail: 'nine sets of colours',
    get lux() {
      return lux
    },
    get candelas() {
      return candelas
    },
    light: {
      glsl: /* glsl */ `
${LAMP}
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow[2];   // around the sun and around the moon
uniform vec3 uLamps[2];
vec3 sky(vec3 d) {
  vec3 c = mix(uHorizon, uZenith, 1.0 - pow(1.0 - max(d.y, 0.0), 3.2));
  for (int i = 0; i < 2; i++) {
    float near = max(dot(d, uLamps[i]), 0.0);
    c += uGlow[i] * (0.16 * pow(near, 6.0) + 0.35 * pow(near, 90.0));
  }
  return c;
}
${BODIES}`,
      bind(p) {
        if (!now) return
        bindLamp(context, p, now.falling)
        gl.uniform3fv(p.at('uZenith'), now.zenith)
        gl.uniform3fv(p.at('uHorizon'), now.horizon)
        gl.uniform3fv(p.at('uGlow[0]'), now.glow)
        gl.uniform3fv(p.at('uLamps[0]'), [...now.bodies.heavens.sun, ...now.bodies.heavens.moon])
        bindBodies(gl, p, now.bodies)
      },
    },
    update(heavens, night, pixel) {
      const m = measure(air, heavens, night)
      const h = Math.min(89.9, Math.max(-18, heavens.sunTrue))
      const i = PAINTS.findIndex(([at], n) => n > 0 && h < at)
      const [low, high] = [PAINTS[i - 1], PAINTS[i]]
      const part = (h - low[0]) / (high[0] - low[0])
      const between = (n: 1 | 2 | 3 | 4) => low[n].map((v, c) => v + (high[n][c] - v) * part) as Colour
      const dark = 0.5 + night
      const moon = m.sunUp ? 0 : Math.min(1, (m.lux - STARLIGHT_LUX > 0 ? heavens.moonlight / 2.4e-6 : 0) * Math.max(0, heavens.moon[1] * 2)) * Math.min(1, Math.max(0, (-h - 4) / 6))
      const nightly = 1 + (dark - 1) * Math.min(1, Math.max(0, -h / 8))
      const zenith = scaled(added(between(1), scaled(MOONLIT, moon * 0.7)), nightly)
      const horizon = scaled(added(between(2), scaled(MOONLIT, moon * 1.4)), nightly)
      const lamp = m.sunUp ? scaled(between(4), Math.min(1, (heavens.sunHeight + 0.3) / 0.6)) : scaled([0.20, 0.21, 0.22], moon * nightly)
      const glow = [...between(3), ...scaled([0.10, 0.11, 0.13], moon)]
      lux = m.lux
      candelas = SUN_LUX / m.raise
      now = {
        falling: { at: m.sunUp ? heavens.sun : heavens.moon, lamp, sky: added(scaled(zenith, 0.5), scaled(horizon, 0.5)) },
        zenith, horizon, glow,
        bodies: { heavens, ...faces(m, heavens), milky: m.raise * 1.2e-8, blind: colourBlind(m.lux), pixel },
      }
    },
  }
}

const WIDE = 256
const HIGH = 96

/**
 * The exact way: light is followed through real air. Every frame needs only one small picture of the
 * whole sky, which the sea and the background then look up.
 */
export function createRealSky(context: Context): RealSky {
  const { gl } = context
  const air = createAir()
  const table = ({ data, width, height }: { data: Float32Array | null; width: number; height: number }) => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, width, height)
    if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, data)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }
  const through = table(air.through)
  const many = table(air.many)
  const whole = table({ data: null, width: WIDE, height: HIGH })
  const frame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, whole, 0)
  const painter = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform vec3 uSunAt;
uniform vec3 uMoonAt;
uniform vec2 uStrong;   // how much to raise sunlight and moonlight
uniform vec3 uGlow;
out vec4 colour;
${AIR}
void main() {
  // Rows crowd together near the horizon, where the colours change fastest.
  float round = (gl_FragCoord.x / ${WIDE}.0) * 6.28318530718;
  float row = (gl_FragCoord.y - 0.5) / ${HIGH - 1}.0;
  float rise = row * row * 1.57079632679;
  vec3 d = vec3(cos(rise) * sin(round), sin(rise), -cos(rise) * cos(round));
  vec3 c = uGlow * (1.0 + 0.9 * pow(1.0 - d.y, 6.0));
  if (uStrong.x > 0.0) c += uStrong.x * throughAir(d, uSunAt);
  if (uStrong.y > 0.0) c += uStrong.y * throughAir(d, uMoonAt);
  colour = vec4(min(c, vec3(60000.0)), 1.0);
}`)
  let now: { falling: Falling; bodies: Bodies; parts: ReturnType<typeof measure> } | null = null
  let painted = ''
  let [lux, candelas] = [0, 1]
  return {
    detail: `sky picture ${WIDE} x ${HIGH}, 32 steps through the air`,
    air,
    through,
    get raise() {
      return now?.parts.raise ?? 1
    },
    get fromSky() {
      return now?.parts.sky ?? [0, 0, 0]
    },
    get above() {
      return now?.parts.above ?? 0
    },
    get straight() {
      return now?.parts.straight ?? 0
    },
    get lux() {
      return lux
    },
    get candelas() {
      return candelas
    },
    light: {
      glsl: /* glsl */ `
${LAMP}
uniform sampler2D uWholeSky;
vec3 sky(vec3 d) {
  vec2 at = vec2(atan(d.x, -d.z) / 6.28318530718, (0.5 + sqrt(asin(clamp(d.y, 0.0, 1.0)) / 1.57079632679) * ${HIGH - 1}.0) / ${HIGH}.0);
  return textureLod(uWholeSky, at, 0.0).rgb;
}
${BODIES}`,
      bind(p) {
        if (!now) return
        bindTexture(gl, 9, whole)
        gl.uniform1i(p.at('uWholeSky'), 9)
        bindLamp(context, p, now.falling)
        bindBodies(gl, p, now.bodies)
      },
    },
    update(heavens, night, pixel) {
      const m = measure(air, heavens, night)
      lux = m.lux
      candelas = SUN_LUX / m.raise
      now = {
        parts: m,
        falling: {
          at: m.sunUp ? heavens.sun : heavens.moon,
          // The sea's shader counts a matt white thing in the sun as 1.9 pi times this.
          lamp: scaled(m.sunUp ? m.bySun : m.byMoon, m.raise / 5.97),
          sky: scaled(m.sky, m.raise / Math.PI),
        },
        bodies: { heavens, ...faces(m, heavens), milky: m.raise * 1.2e-8, blind: colourBlind(m.lux), pixel },
      }
      // The sky changes slowly, so paint it again only when something has moved by a hundredth of a degree.
      const key = [...heavens.sun, ...heavens.moon, Math.log(m.raise)].map((v) => v.toFixed(4)).join()
      if (key === painted) return
      painted = key
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.viewport(0, 0, WIDE, HIGH)
      painter.use()
      bindTexture(gl, 0, through)
      bindTexture(gl, 1, many)
      gl.uniform1i(painter.at('uThrough'), 0)
      gl.uniform1i(painter.at('uMany'), 1)
      const angle = (heavens.sunTrue * Math.PI) / 180
      const flat = Math.hypot(heavens.sun[0], heavens.sun[2]) || 1
      gl.uniform3f(painter.at('uSunAt'), (heavens.sun[0] / flat) * Math.cos(angle), Math.sin(angle), (heavens.sun[2] / flat) * Math.cos(angle))
      gl.uniform3fv(painter.at('uMoonAt'), heavens.moon)
      gl.uniform2f(painter.at('uStrong'), heavens.sunTrue > -20 ? m.raise : 0, heavens.moonHeight > -12 ? m.raise * heavens.moonlight : 0)
      gl.uniform3fv(painter.at('uGlow'), scaled(NIGHT_GLOW, m.raise))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
  }
}
