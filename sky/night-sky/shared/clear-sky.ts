/* The sky from real air, with the measured Milky Way and the real face of the moon behind it. */

import type { Context, Gl, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Heavens, Vector } from '../../day-and-night/shared/heavens.ts'
import type { Sky } from '../../day-and-night/shared/skies.ts'
import { createRealSky } from '../../day-and-night/shared/skies.ts'
import milkyAt from './data/milky-way.webp?url'
import moonAt from './data/moon.webp?url'
import { among, days, precession, times, turned } from './planets.ts'

/** A picture that is plain black until it has come in. */
export function picture(gl: Gl, url: string, around = false): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]))
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, around ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const image = new Image()
  image.src = url
  image.decode().then(() => {
    // The sea keeps its own textures bound from frame to frame, so put back what was here.
    const [unit, before] = [gl.getParameter(gl.ACTIVE_TEXTURE) as number, gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null]
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.activeTexture(unit)
    gl.bindTexture(gl.TEXTURE_2D, before)
  }).catch(() => undefined)
  return texture
}

const MOON = 0.00452
/** The moon's own north, near enough: it leans 1.5 degrees from the pole of the Earth's path. */
const MOON_NORTH = among(270, 66.56)

const GLSL = /* glsl */ `
#undef beyond
uniform sampler2D uGalaxyMap;
uniform sampler2D uMoonMap;
uniform vec3 uGalaxy;   // strength as shown, how much colour is seen, and how much of the air's own glow

/** Light left after crossing the air, with blue lost first, as on a clear night at sea. */
vec3 leftOver(float up) {
  float air = 1.0 / (max(up, 0.0) + 0.025 * exp(-11.0 * max(up, 0.0)));
  return exp(-0.921 * vec3(0.09, 0.14, 0.24) * (air - 1.0));
}

vec3 galaxy(vec3 d) {
  vec3 e = uAmongStars * d;
  vec2 at = vec2(0.5 - atan(e.y, e.x) / 6.28318530718, 0.5 - asin(clamp(e.z, -1.0, 1.0)) / 3.14159265359);
  vec3 c = textureLod(uGalaxyMap, at, max(0.0, log2(uPixel * 4096.0 / 6.2832))).rgb;
  c = pow(c, vec3(2.5)) * 1.2;
  return mix(vec3(dot(c, vec3(0.25, 0.55, 0.20))) * vec3(0.95, 0.98, 1.0), c, uGalaxy.y);
}

vec3 moonFace(vec3 d) {
  if (dot(d, uMoonAt) < 0.9999) return vec3(0.0);
  vec3 side = cross(uMoonAt, uMoonUp);
  vec2 p = vec2(dot(d, side), dot(d, uMoonUp)) / ${MOON};
  float r = length(p);
  float rim = uPixel / ${MOON};
  if (r > 1.0 + rim) return vec3(0.0);
  p /= max(1.0, r + 1e-4);
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - dot(p, p))));
  vec3 lamp = vec3(dot(uSunAt, side), dot(uSunAt, uMoonUp), -dot(uSunAt, uMoonAt));
  float lit = max(dot(n, lamp), 0.0);
  lit = 2.0 * lit / (lit + max(n.z, 0.05) + 1e-4);
  vec2 at = vec2(0.5 + atan(n.x, n.z) / 3.14159265359, 0.5 - asin(clamp(n.y, -1.0, 1.0)) / 3.14159265359);
  vec3 land = textureLod(uMoonMap, at, max(0.0, log2(uPixel / ${MOON} * 512.0 / 1.5708))).rgb;
  land = pow(land, vec3(2.0)) * 2.1;
  return uMoonFace * land * (min(lit, 1.15) + 0.006) * smoothstep(1.0 + rim, 1.0 - rim, r);
}

vec3 beyond(vec3 d) {
  vec3 c = sky(d) * uGalaxy.z;
  if (d.y > -0.02 && uGalaxy.x > 0.002) c += uGalaxy.x * galaxy(d) * leftOver(d.y);
  c += moonFace(d);
  if (dot(d, uSunAt) > 0.9998) {
    vec3 side = normalize(vec3(-uSunAt.z, 0.0, uSunAt.x));
    float r = length(vec2(dot(d, side), dot(d, cross(side, uSunAt)) / uSquash) / 0.00465);
    c += uSunDisc * smoothstep(1.0 + uPixel / 0.00465, 1.0 - uPixel / 0.00465, r) * (0.4 + 0.6 * sqrt(max(0.0, 1.0 - r * r)));
  }
  return c;
}
`

export interface ClearSky extends Sky {
  /** Turns directions among the stars of the year 2000 into directions here. */
  readonly turn: Float32Array
  readonly now: Heavens
  /** Shown as a camera's long exposure sees it, rather than an eye. */
  photo: boolean
  /** The moment, for the slow circling of the Earth's axis. */
  time: number
}

export function createClearSky(context: Context): ClearSky {
  const { gl } = context
  const real = createRealSky(context)
  const milky = picture(gl, milkyAt, true)
  const moon = picture(gl, moonAt)
  let now: Heavens | null = null
  let turn: Float32Array = new Float32Array(9)
  let north: Vector = [0, 1, 0]
  /** A telescope spreads the glow of the Milky Way thin, while its stars stay bright. */
  let thin = 1
  const sky: ClearSky = {
    photo: false,
    time: 0,
    detail: `${real.detail}, Milky Way from a map of 4096 x 2048`,
    get turn() { return turn },
    get now() { return now! },
    get lux() { return real.lux },
    get candelas() { return real.candelas },
    light: {
      glsl: `#define beyond plainBeyond\n${real.light.glsl}\n${GLSL}`,
      bind(p: Program) {
        real.light.bind(p)
        if (!now) return
        bindTexture(gl, 12, milky)
        bindTexture(gl, 13, moon)
        gl.uniform1i(p.at('uGalaxyMap'), 12)
        gl.uniform1i(p.at('uMoonMap'), 13)
        // Eyes make more of the difference between dark and light than a screen shows.
        const deep = Math.min(1, Math.max(0, -Math.log10(Math.max(real.lux, 1e-4)) - 1) / 1.5)
        gl.uniform3f(p.at('uGalaxy'), real.raise * thin * 1.2e-8 * (sky.photo ? 8 : 3.6), sky.photo ? 1 : 0.2, 1 - 0.45 * deep)
        gl.uniform3fv(p.at('uMoonUp'), north)
        if (sky.photo) gl.uniform1f(p.at('uBlind'), 0)
      },
    },
    update(heavens, night, pixel) {
      turn = times(heavens.turn, precession(days(sky.time)))
      now = { ...heavens, turn }
      const up = turned(turn, MOON_NORTH)
      const along = up[0] * heavens.moon[0] + up[1] * heavens.moon[1] + up[2] * heavens.moon[2]
      const side = up.map((v, i) => v - along * heavens.moon[i])
      const long = Math.hypot(...side) || 1
      north = [side[0] / long, side[1] / long, side[2] / long]
      thin = 1.1 / (1 + 0.0001 / pixel)
      real.update(now, night, pixel)
    },
  }
  return sky
}
