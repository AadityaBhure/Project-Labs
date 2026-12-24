/*
 * Sunrays: haze under the clouds, bright where the sun comes through a gap and dark where a cloud is in the way.
 *
 * All places on one line towards the sun share the same light, so the shadows on the sea tell for the whole
 * air under the clouds. Around the line from the viewer to the sun, those shadows are laid out as a fan: a row
 * for each direction away from that line, a column for each distance from it, holding how much sun there is up
 * to that distance. The sun on any stretch of any look into the sky is then the difference of two places in one
 * row. That is exact, however thin the ray, so there is nothing to blur and no grain to hide.
 *
 * Haze ends where a cloud begins, so rays pass in front of far clouds and behind near ones.
 */

import type { Gl, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { AIM, LOWEST_LOOK } from './front.ts'
import type { Lie } from './shadows.ts'
import { LANDED, LEAST_RISE, SHADOWS } from './shadows.ts'

/** The picture of the whole sky with rays in it, which only the sea mirrors. */
export const RAYS = { wide: 256, high: 64 }
/** Rows and columns of the fan, and what stretches the columns. The number of columns is a power of 4. */
const FAN = { round: 512, out: 256, even: 0.5, far: 34 }
/** The furthest haze that is looked at, in kilometres. */
const FURTHEST = 45
/** Stretches of a look up to the cloud, and in all. */
const [BEFORE, ALL] = [9, 14]

export interface Shining {
  /** Towards the sun or moon, and the light that comes from there, as shown. */
  lamp: number[]
  beam: number[]
  /** Light from all round under the clouds, and the share of the sea in the sun. */
  around: number[]
  usual: number
  /** Height of the lowest clouds, and above which there is no more haze to look at, in kilometres. */
  under: number
  roof: number
  /** Light that haze takes away in a kilometre near the sea. */
  haze: number
}

const LAMP = /* glsl */ `
uniform vec3 uLamp;
vec3 lamp() { return normalize(vec3(uLamp.x, max(uLamp.y, ${LEAST_RISE}), uLamp.z)); }
/** Two directions square to the lamp's, the first of them level. */
void sides(vec3 l, out vec3 level, out vec3 up) {
  level = normalize(vec3(-l.z, 0.0, l.x) + vec3(1e-5, 0.0, 0.0));
  up = cross(level, l);
}
`
const HAZY = /* glsl */ `
${LAMP}
uniform highp sampler2D uFan;
uniform vec4 uAir;     // height of the lowest clouds, where haze ends, light lost in a kilometre, share of the sea in the sun
float lobe(float g, float c) { return 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }

float row;             // where in the fan this look runs
const float WIDEN = ${(Math.asinh(FAN.far / FAN.even) / FAN.out).toFixed(8)};
/** Kilometres of sunlit air out to a distance from the line to the sun. */
float sunUpTo(float out_) {
  float x = min(asinh(out_ / ${FAN.even.toFixed(3)}) / WIDEN, ${FAN.out}.0 - 0.001);
  int i = int(x);
  float y = row - 0.5;
  int low = int(floor(y));
  float up = y - float(low);
  ivec2 at = ivec2(i, low & ${FAN.round - 1}), above = ivec2(i, (low + 1) & ${FAN.round - 1});
  // Each place holds the sum up to its outer side, and where that is.
  vec2 b = mix(texelFetch(uFan, at, 0).rg, texelFetch(uFan, above, 0).rg, up);
  vec2 a = i > 0 ? mix(texelFetch(uFan, at - ivec2(1, 0), 0).rg, texelFetch(uFan, above - ivec2(1, 0), 0).rg, up) : vec2(0.0);
  return mix(a.r, b.r, clamp((out_ - a.g) / (b.g - a.g), 0.0, 1.0));
}

/**
 * What the air in a direction does: sunlight it adds or misses, light from all round it adds, and how much it
 * lets through of what lies behind. A share of that is cloud, this far away.
 */
vec4 hazy(vec3 d, float share, float cloudAt) {
  vec3 l = lamp(), level, up;
  sides(l, level, up);
  float c = dot(d, l);
  vec3 off = d - l * c;
  float away = max(length(off), 1e-4);
  row = atan(dot(off, up), dot(off, level)) * ${(FAN.round / (2 * Math.PI)).toFixed(6)};
  float b = 6360.0 * d.y;
  float end = min(-b + sqrt(b * b + 12720.0 * uAir.y), ${FURTHEST}.0);
  float first = share > 0.01 ? min(cloudAt, end) : 0.5 * end;
  // Haze throws light mostly onwards, so rays show best towards the sun. Clear air sends it every way.
  float hazeTurn = mix(lobe(0.52, c), lobe(0.1, c), 0.25);
  // The furthest cloud has the colour of the air in front of it, so it counts as air.
  float solid = share * smoothstep(60.0, 15.0, cloudAt);
  float airTurn = 0.0133 * 0.0596831 * (1.0 + c * c);
  float clearTurn = 3.996e-3 * lobe(0.8, c);
  float shine = 0.0, glow = 0.0, lost = 0.0, sun = 0.0, far = 0.0, t = 0.0, reached = 1.0;
  for (int i = 1; i <= ${ALL}; i++) {
    float x = i <= ${BEFORE} ? float(i) / ${BEFORE}.0 : float(i - ${BEFORE}) / ${ALL - BEFORE}.0;
    float to = i <= ${BEFORE} ? first * x * x : first + (end - first) * x;
    float part = to - t;
    if (part > 1e-5) {
      float farther = to * away, more = sunUpTo(farther);
      float lit = clamp((more - sun) / max(farther - far, 1e-6), 0.0, 1.0);
      float mid = 0.5 * (t + to), height = mid * d.y + mid * mid / 12720.0;
      // Among the clouds, what one of them shades is no longer known.
      float below = 1.0 - smoothstep(uAir.x, uAir.y, height);
      float thick = uAir.z * exp(-height / 1.5 - mid / 30.0) * below * part;
      // Only what is not cloud lets the air behind it be seen.
      float seen = i <= ${BEFORE} ? 1.0 : 1.0 - share;
      // Far away one look crosses so many rays that they add up to a white veil, which eyes see past. They judge
      // light by what is around it, so part of the average is left out there.
      float even = uAir.w * mix(0.5, 0.85, smoothstep(2.0, 20.0, mid));
      // The colour of the clear sky knows no shadows, so what its own air would not have shone is taken away. That is
      // judged by the average too, far away and in front of clouds.
      float own = below * part * exp(-mid / 14.0) * (airTurn * exp(-height / 8.0) + clearTurn * (1.0 - 0.6 * solid) * exp(-height / 1.2));
      own *= min(1.0, uAir.z / 0.015);
      float missing = mix(1.0, uAir.w, max(solid, smoothstep(1.0, 16.0, mid))) - lit;
      float weight = seen * exp(-lost - 0.5 * thick);
      shine += weight * (thick * (lit - even) * hazeTurn - missing * own);
      glow += weight * thick;
      lost += thick;
      sun = more;
      far = farther;
    }
    t = to;
    if (i == ${BEFORE}) {
      reached = exp(-lost);
      // Nothing more to see behind solid cloud, or where the haze has ended.
      if (share > 0.98 || first >= end) break;
    }
  }
  return vec4(shine, glow, 0.0, mix(exp(-lost), reached, share));
}
`
/** Puts the air in front of a colour. Shade can only take away light that is there, and leaves its colour as it is. */
export const RAYED = /* glsl */ `
uniform vec3 uHazeBeam;
uniform vec3 uHazeAround;
vec3 rayed(vec3 c, vec4 air) {
  const vec3 bright = vec3(0.2126, 0.7152, 0.0722);
  float was = dot(c, bright);
  // The sky already has the colour of far, hazy air, so haze hides only part of it.
  c *= mix(1.0, air.a, 0.75) * was / (was + max(-air.r, 0.0) * dot(uHazeBeam, bright) + 1e-9);
  // Eyes and cameras lose detail in glare, but not all of it, so very bright haze is held back.
  float shine = max(air.r, 0.0);
  return c + uHazeBeam * shine / (1.0 + 6.0 * shine) + uHazeAround * 0.75 * air.g;
}
`

export function createRays(gl: Gl, spot: string) {
  const precise = gl.getExtension('EXT_color_buffer_float') !== null
  function texture(wide: number, high: number, format: number, filter: number, around: number, levels = 1) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, wide, high)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, around)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    return { texture: t, frame: f }
  }
  const fans = [0, 1].map(() => texture(FAN.out, FAN.round, precise ? gl.RG32F : gl.RG16F, gl.NEAREST, gl.CLAMP_TO_EDGE))
  const whole = texture(RAYS.wide, RAYS.high, gl.RGBA16F, gl.LINEAR, gl.REPEAT, 5)
  let front = { ...texture(1, 1, gl.RGBA16F, gl.LINEAR, gl.CLAMP_TO_EDGE), size: [1, 1] }

  const layer = createProgram(gl, FULLSCREEN, /* glsl */ `
${LANDED}
${LAMP}
out vec4 colour;
uniform float uSoft;   // how wide the sun's disc makes the edges of rays, in kilometres
float side(float x) { return ${FAN.even.toFixed(3)} * sinh(x * ${(Math.asinh(FAN.far / FAN.even) / FAN.out).toFixed(8)}); }
/** Which of the smaller copies of the shadows is about that soft at a place. Far away they all are. */
float softer(vec2 at) {
  float across = dot(at, vec2(-uShadeTo.y, uShadeTo.x));
  float pixel = sqrt(uShadeStretch.z * uShadeStretch.z + across * across) * uShadeStretch.w * ${(2 / SHADOWS).toFixed(6)};
  return max(0.0, log2(uSoft / pixel));
}
void main() {
  vec3 l = lamp(), level, up;
  sides(l, level, up);
  float round = floor(gl_FragCoord.y) * ${((2 * Math.PI) / FAN.round).toFixed(9)} + ${(Math.PI / FAN.round).toFixed(9)};
  vec3 way = level * cos(round) + up * sin(round);
  // Where the light that passes this row lands, for each kilometre away from the line to the sun.
  vec2 lands = way.xz - l.xz / l.y * way.y;
  float from = side(gl_FragCoord.x - 0.5), to = side(gl_FragCoord.x + 0.5);
  float lit = 0.0;
  for (int i = 0; i < 3; i++) lit += landed(lands * mix(from, to, (float(i) + 0.5) / 3.0), softer(lands * mix(from, to, (float(i) + 0.5) / 3.0))) / 3.0;
  colour = vec4(lit * (to - from), to, 0.0, 1.0);
}`)
  // Sums each row: every round adds up four sums that end next to each other.
  const adder = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform highp sampler2D uFan;
uniform int uApart;
out vec4 colour;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 sum = texelFetch(uFan, p, 0).rg;
  for (int i = 1; i < 4; i++) {
    int x = p.x - i * uApart;
    if (x >= 0) sum.r += texelFetch(uFan, ivec2(x, p.y), 0).r;
  }
  colour = vec4(sum, 0.0, 1.0);
}`)
  const seer = createProgram(gl, FULLSCREEN, /* glsl */ `
${AIM}
${HAZY}
uniform sampler2D uFar;
uniform vec2 uSize;
out vec4 colour;
void main() {
  vec2 p = gl_FragCoord.xy / uSize;
  vec3 d = normalize(uAim * vec3((p * 2.0 - 1.0) * uAimSpan, 1.0));
  if (d.y < -0.03) { colour = vec4(0.0, 0.0, 0.0, 1.0); return; }
  d = normalize(vec3(d.x, max(d.y, ${LOWEST_LOOK}), d.z));
  // How much is hidden, over how far away that is, and over that squared.
  vec2 f = textureLod(uFar, p, 0.0).rg;
  float at = f.r > 0.0 ? f.g / f.r : 1e4;
  colour = hazy(d, clamp(f.g * at, 0.0, 1.0), at);
}`)
  const around = createProgram(gl, FULLSCREEN, /* glsl */ `
${spot}
${HAZY}
uniform sampler2D uFar;
out vec4 colour;
void main() {
  float round = (gl_FragCoord.x / ${RAYS.wide}.0) * 6.28318530718;
  float row = (gl_FragCoord.y - 0.5) / ${RAYS.high - 1}.0;
  float rise = row * row * 1.57079632679;
  vec3 d = vec3(cos(rise) * sin(round), sin(rise), -cos(rise) * cos(round));
  vec2 f = textureLod(uFar, spot(d, float(textureSize(uFar, 0).y)), 0.0).rg;
  float at = f.r > 0.0 ? f.g / f.r : 1e4;
  colour = hazy(d, clamp(f.g * at, 0.0, 1.0), at);
}`)

  let empty = false
  let light: { beam: number[]; around: number[] } = { beam: [0, 0, 0], around: [0, 0, 0] }
  function tell(p: Program, s: Shining, far: WebGLTexture) {
    p.use()
    bindTexture(gl, 10, fans[0].texture)
    bindTexture(gl, 11, far)
    gl.uniform1i(p.at('uFan'), 10)
    gl.uniform1i(p.at('uFar'), 11)
    gl.uniform3fv(p.at('uLamp'), s.lamp)
    gl.uniform4f(p.at('uAir'), s.under, s.roof, s.haze, s.usual)
  }
  return {
    /** Tells a program that uses `rayed` about the light. */
    bind(p: Program) {
      gl.uniform3fv(p.at('uHazeBeam'), light.beam)
      gl.uniform3fv(p.at('uHazeAround'), light.around)
    },
    /** For the sea to mirror. */
    whole: whole.texture,
    /** For the eye. */
    get front() {
      return front.texture
    },
    /** `seen` tells how far away the clouds in view are, `wide` the same all round. */
    draw(shade: WebGLTexture, lie: Lie, s: Shining, seen: { far: WebGLTexture; size: number[]; aim(p: Program): void }, wide: WebGLTexture) {
      if (front.size[0] !== seen.size[0] || front.size[1] !== seen.size[1]) {
        gl.deleteTexture(front.texture)
        gl.deleteFramebuffer(front.frame)
        front = { ...texture(seen.size[0], seen.size[1], gl.RGBA16F, gl.LINEAR, gl.CLAMP_TO_EDGE), size: [...seen.size] }
        empty = false
      }
      light = s
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      const none = s.haze < 0.0005 || Math.max(...s.beam) < 1e-7
      if (none && empty) return
      empty = none
      if (none) s = { ...s, haze: 0 }
      gl.viewport(0, 0, FAN.out, FAN.round)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fans[0].frame)
      layer.use()
      bindTexture(gl, 10, shade)
      gl.uniform1i(layer.at('uShade'), 10)
      gl.uniform2fv(layer.at('uShadeTo'), lie.towards)
      gl.uniform4fv(layer.at('uShadeStretch'), lie.stretch)
      gl.uniform3fv(layer.at('uLamp'), s.lamp)
      // The sun is half a degree wide, and the bright cloud right around it adds a little.
      gl.uniform1f(layer.at('uSoft'), Math.min(0.4, (0.013 * s.under) / Math.max(LEAST_RISE, s.lamp[1])))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      adder.use()
      gl.uniform1i(adder.at('uFan'), 10)
      for (let apart = 1, i = 0; apart < FAN.out; apart *= 4, i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fans[(i + 1) % 2].frame)
        bindTexture(gl, 10, fans[i % 2].texture)
        gl.uniform1i(adder.at('uApart'), apart)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, front.frame)
      gl.viewport(0, 0, front.size[0], front.size[1])
      tell(seer, s, seen.far)
      seen.aim(seer)
      gl.uniform2f(seer.at('uSize'), front.size[0], front.size[1])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, whole.frame)
      gl.viewport(0, 0, RAYS.wide, RAYS.high)
      tell(around, s, wide)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindTexture(gl.TEXTURE_2D, whole.texture)
      gl.generateMipmap(gl.TEXTURE_2D)
    },
  }
}
