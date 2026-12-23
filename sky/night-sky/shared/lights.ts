/* Draws the stars, the planets with their discs, and photographs of a few famous clouds and clusters. */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Vector } from '../../day-and-night/shared/heavens.ts'
import { dot } from '../../day-and-night/shared/heavens.ts'
import type { Catalogue } from './catalogue.ts'
import type { ClearSky } from './clear-sky.ts'
import { picture } from './clear-sky.ts'
import jupiterAt from './data/jupiter.webp?url'
import lagoonAt from './data/lagoon.webp?url'
import omegaAt from './data/omega.webp?url'
import orionAt from './data/orion.webp?url'
import type { JupiterNow, Planet, Wanderer } from './planets.ts'
import { among, cross, minus, turned, turnedBack, unit } from './planets.ts'

/** The faintest star seen gets this much fainter when looking closer: more light comes in through a wider glass. */
export const gain = (closer: number) => Math.min(6.2, 5 * Math.log10(closer))
/** Stars fainter than this are not in the list; made-up ones fill in behind them in the telescope. */
const FAINTEST = 8.5
const FILL_FROM = 14

/** How bright the sky is behind something, and so how faint a star could be seen there (Schaefer, 1990). */
const SEEN = /* glsl */ `
uniform float uLuxPerLight;
uniform float uGain;
float airAt(float up) { return 1.0 / (up + 0.025 * exp(-11.0 * up)); }
float above(vec3 d, float magnitude) {
  float behind = dot(sky(d), vec3(0.2126, 0.7152, 0.0722)) * uLuxPerLight;
  float dark = 12.58 - 1.0857 * log(max(behind, 1e-5));
  float faintest = 7.93 - 5.0 * log(pow(10.0, 4.316 - dark / 5.0) + 1.0) / 2.302585;
  return faintest + uGain - magnitude - 0.14 * (airAt(d.y) - 1.0);
}
`

/** Photographs: middle, width and height in degrees, and how far north is turned from straight up. */
const PHOTOS = [
  { url: orionAt, ra: 83.7844, dec: -5.4788, wide: 59.95 / 60, high: 46.56 / 60 },
  { url: lagoonAt, ra: 270.9041, dec: -24.3869, wide: 93.49 / 60, high: 62.61 / 60 },
  { url: omegaAt, ra: 201.6946, dec: -47.4797, wide: 50.88 / 60, high: 50.88 / 60 },
]
const ANDROMEDA = { ra: 10.6847, dec: 41.2688, lean: 35 }

const KIND: Record<Planet, number> = { mercury: 0, venus: 1, mars: 2, jupiter: 3, saturn: 4 }
const TINT: Record<Planet, number> = { mercury: 0.9, venus: 0.7, mars: 1.45, jupiter: 0.8, saturn: 0.95 }

export function createLights(context: Context, sky: ClearSky) {
  const { gl } = context
  const inVertex = sky.light.glsl.replaceAll('gl_FragCoord.xy', 'vec2(0.0)')
  const points = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aStar;    // direction, magnitude
layout(location = 1) in float aColour; // blue light against yellow; 10 more for things that do not twinkle
uniform mat4 uView;
uniform vec3 uEye;
uniform mat3 uTurn;
uniform vec3 uDots;   // pixels to a dot, time, how much of these to show
out vec3 vColour;
${inVertex}
${SEEN}
void main() {
  vec3 d = uTurn * aStar.xyz;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vColour = vec3(0.0);
  if (d.y < 0.002 || dot(d, uMoonAt) > ${Math.cos(0.00452 * 1.01).toFixed(8)}) return;
  vec4 p = uView * vec4(uEye + d * 15000.0, 1.0);
  if (p.w < 0.0 || max(abs(p.x), abs(p.y)) > p.w * 1.05) return;
  float over = above(d, aStar.w);
  if (over <= 0.0) return;
  bool steady = aColour > 5.0;
  float k = steady ? aColour - 10.0 : aColour;
  float id = float(gl_VertexID);
  float restless = steady ? 0.0 : min(0.5, 0.06 * airAt(d.y));
  float twinkle = 1.0 + restless * sin(uDots.y * (5.0 + fract(id * 0.618) * 6.0) + id) * step(0.001, uDots.y);
  gl_PointSize = uDots.x * min(19.0, 3.0 + 1.25 * max(0.0, over - 1.6));
  vec3 tint = k < 0.4 ? mix(vec3(0.66, 0.79, 1.0), vec3(1.0), clamp((k + 0.3) / 0.7, 0.0, 1.0))
    : k < 0.8 ? mix(vec3(1.0), vec3(1.0, 0.91, 0.76), (k - 0.4) / 0.4)
    : mix(vec3(1.0, 0.91, 0.76), vec3(1.0, 0.60, 0.36), clamp((k - 0.8) / 1.0, 0.0, 1.0));
  // Eyes see colour only in bright stars.
  tint = mix(vec3(0.93, 0.96, 1.0), tint, smoothstep(1.0, 4.0, over));
  vColour = tint * (1.0 - exp(-0.95 * over)) * 1.15 * twinkle * uDots.z * leftOver(d.y);
  gl_Position = vec4(p.xy, p.w * 0.999999, p.w);
}`, /* glsl */ `
in vec3 vColour;
out vec4 colour;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  // A hard white heart in a soft glow, as bright stars look.
  colour = vec4((vColour * exp(-3.6 * r) + vec3(0.28) * max(max(vColour.r, vColour.g), vColour.b) * exp(-16.0 * r)) * (1.0 - r * r) * step(r, 1.0), 1.0);
}`)

  const discs = createProgram(gl, /* glsl */ `
uniform mat4 uView;
uniform vec3 uEye;
uniform vec3 uMiddle;
uniform vec3 uWest;
uniform vec3 uNorth;
uniform vec4 uSize;      // half width and height as tangents, magnitude to be seen by, strength
out vec2 vAt;
flat out vec3 vShow;
${inVertex}
${SEEN}
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec3 d = uMiddle + uWest * vAt.x * uSize.x + uNorth * vAt.y * uSize.y;
  vShow = uMiddle.y > 0.0 ? clamp(above(uMiddle, uSize.z) * 0.6, 0.0, 1.0) * uSize.w * leftOver(uMiddle.y) : vec3(0.0);
  vec4 p = uView * vec4(uEye + d * 15000.0, 1.0);
  gl_Position = vec4(p.xy, p.w * 0.999999, p.w);
}`, /* glsl */ `
uniform int uKind;
uniform vec4 uBody;      // half width in radii, pole towards us, facing longitude in turns, colour seen
uniform vec3 uLamp;      // west, north, towards us
uniform sampler2D uPhoto;
in vec2 vAt;
flat in vec3 vShow;
out vec4 colour;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float grain(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float grains(vec3 p) { return 0.5 * grain(p) + 0.3 * grain(p * 2.1 + 3.0) + 0.2 * grain(p * 4.3 + 7.0); }

/** Saturn's rings at a distance from its middle, in its own radii: how bright, and how much they hide. */
vec2 ring(float r) {
  float soft = max(fwidth(r), 0.004);
  #define BETWEEN(a, b) (smoothstep(a - soft, a + soft, r) * (1.0 - smoothstep(b - soft, b + soft, r)))
  float c = BETWEEN(1.24, 1.526), b = BETWEEN(1.526, 1.95), a = BETWEEN(2.027, 2.269) * (1.0 - 0.5 * BETWEEN(2.205, 2.22));
  float fine = 0.9 + 0.1 * sin(r * 90.0) * sin(r * 37.0);
  return vec2(c * 0.16 + b * mix(0.72, 1.0, smoothstep(1.53, 1.75, r)) * fine + a * 0.66, c * 0.2 + b * 0.95 + a * 0.7);
}

void main() {
  if (uKind == 5) {
    vec3 c = texture(uPhoto, vec2(0.5 + 0.5 * vAt.x, 0.5 - 0.5 * vAt.y)).rgb;
    c = max(c - 0.09, 0.0) * 1.1;
    float glow = dot(c, vec3(0.3, 0.5, 0.2));
    c = mix(vec3(0.74, 1.0, 0.95) * glow * 0.5, c, uBody.w);
    colour = vec4(c * vShow * smoothstep(1.0, 0.72, max(abs(vAt.x), abs(vAt.y))) * smoothstep(1.25, 0.8, length(vAt)), 1.0);
    return;
  }
  if (uKind == 6) {
    float r = length(vAt * vec2(1.0, 1.0));
    float core = exp(-r * 26.0) * 0.55, disc = exp(-r * 5.0) * 0.22;
    float dust = 1.0 - 0.45 * smoothstep(0.06, 0.02, abs(r - 0.33 + 0.02 * sin(atan(vAt.y, vAt.x) * 2.0))) * smoothstep(-0.3, 0.8, vAt.x);
    colour = vec4(mix(vec3(0.92, 0.96, 1.0), mix(vec3(0.72, 0.80, 1.0), vec3(1.0, 0.88, 0.70), exp(-r * 6.0)), uBody.w) * (core + disc * dust) * smoothstep(1.0, 0.55, r) * vShow, 1.0);
    return;
  }
  vec2 p = vAt * uBody.x;
  float lean = uBody.y, level = sqrt(max(0.0, 1.0 - lean * lean));
  float flatten = uKind == 4 ? 0.098 : uKind == 3 ? 0.065 : 0.0;
  vec2 q = vec2(p.x, p.y / (1.0 - flatten * level * level));
  float r = length(q);
  float soft = max(fwidth(r), 1e-4);
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - min(1.0, r * r))));
  float sinUp = clamp(n.y * level + n.z * lean, -1.0, 1.0);
  float across = atan(n.x, n.z * level - n.y * lean);
  vec3 land;
  if (uKind == 3) {
    vec2 at = vec2(0.365 + 0.19 + across / 6.28318530718 - uBody.z, 0.5 - asin(sinUp) / 3.14159265359);
    vec2 wide = vec2(fwidth(n.x), fwidth(n.y)) / 6.2832;
    land = pow(textureGrad(uPhoto, at, vec2(wide.x, 0.0), vec2(0.0, wide.y * 2.0)).rgb, vec3(1.25)) * 1.08;
  } else if (uKind == 4) {
    float bands = 0.5 + 0.22 * sin(sinUp * 17.0) + 0.16 * sin(sinUp * 31.0 + 1.0) + 0.1 * sin(sinUp * 58.0);
    land = mix(vec3(0.70, 0.58, 0.40), vec3(0.95, 0.86, 0.66), bands) * mix(1.0, 0.8, smoothstep(0.6, 0.95, abs(sinUp)));
  } else if (uKind == 2) {
    vec3 on = vec3(cos(across + uBody.z * 6.2832), sinUp * 1.2, sin(across + uBody.z * 6.2832));
    float dark = smoothstep(0.50, 0.62, grains(on * 2.3 + 11.0)) * smoothstep(0.75, 0.2, abs(sinUp + 0.12));
    land = mix(vec3(0.90, 0.53, 0.30), vec3(0.42, 0.25, 0.17), dark * 0.8);
    land = mix(land, vec3(0.95, 0.96, 1.0), smoothstep(0.94, 0.97, abs(sinUp) + 0.02 * grains(on * 6.0)));
  } else if (uKind == 1) land = vec3(1.0, 0.96, 0.86) * (0.95 + 0.05 * grains(vec3(n.y * 4.0, n.x, 1.0)));
  else land = vec3(0.62, 0.57, 0.52) * (0.8 + 0.4 * grains(n * 5.0));
  float lit = max(dot(n, uLamp), 0.0);
  // Thick air dims towards the edge only gently.
  float shine = uKind == 1 || uKind >= 3 ? pow(lit, 0.6) : pow(lit, 0.75);
  float body = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, r);
  vec3 c = land * shine * body * 1.12;
  if (uKind == 4) {
    // The rings lie flat around its middle; this is the spot on them behind this place in the picture.
    float tilt = abs(lean) < 0.004 ? 0.004 : lean;
    vec3 on = vec3(p, -p.y * level / tilt);
    float far = length(on);
    vec2 rings = ring(far);
    float along = dot(on, uLamp);
    float dimmed = along < 0.0 ? smoothstep(0.96, 1.04, length(on - along * uLamp)) : 1.0;
    float front = on.z > 0.0 ? 1.0 : 1.0 - body;
    c = mix(c, vec3(0.93, 0.86, 0.72) * rings.x * mix(0.05, 1.0, dimmed), rings.y * front);
  }
  colour = vec4(c * vShow, 1.0);
}`)

  const photos = PHOTOS.map((p) => {
    const at = among(p.ra, p.dec)
    const east = unit(cross([0, 0, 1], at))
    return { ...p, at, west: [-east[0], -east[1], -east[2]] as Vector, north: cross(at, east), texture: null as WebGLTexture | null }
  })
  const andromeda = (() => {
    const at = among(ANDROMEDA.ra, ANDROMEDA.dec)
    const east = unit(cross([0, 0, 1], at))
    const north = cross(at, east)
    const [c, s] = [Math.cos((ANDROMEDA.lean * Math.PI) / 180), Math.sin((ANDROMEDA.lean * Math.PI) / 180)]
    // Its long side leans from north towards east.
    const long = north.map((v, i) => v * c + east[i] * s) as Vector
    return { at, long, short: cross(at, long) }
  })()
  let clouds: WebGLTexture | null = null
  const nothing = gl.createVertexArray()

  /** A list of points on the graphics side: direction, magnitude and colour each. */
  function list(data: Float32Array | null, room = 0) {
    const array = gl.createVertexArray()
    const buffer = gl.createBuffer()
    gl.bindVertexArray(array)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    else gl.bufferData(gl.ARRAY_BUFFER, room * 20, gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16)
    gl.bindVertexArray(null)
    let held = data ? data.length / 5 : 0
    return {
      get count() {
        return held
      },
      set(rows: Float32Array) {
        held = Math.min(room, rows.length / 5)
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, rows.subarray(0, held * 5))
      },
      draw(count = held) {
        gl.bindVertexArray(array)
        gl.drawArrays(gl.POINTS, 0, Math.min(count, held))
        gl.bindVertexArray(null)
      },
    }
  }
  let stars: ReturnType<typeof list> | null = null
  let catalogue: Catalogue | null = null
  const few = list(null, 16)
  const fill = list(null, 12000)
  let filled = ''
  let made = 0

  /** Made-up faint stars for one part of the sky, the same every time, as thick as real ones are there. */
  function fillIn(middle: Vector, need: number) {
    // In steps, so that zooming does not make them anew for every frame.
    const half = 2 ** Math.ceil(Math.log2(need))
    const at = performance.now()
    if (at - made < 120) return
    const dec = (Math.asin(middle[2]) * 180) / Math.PI
    const ra = ((Math.atan2(middle[1], middle[0]) * 180) / Math.PI + 360) % 360
    const step = Math.max(1, half / 2)
    const key = `${Math.round(dec / step)} ${Math.round((ra * Math.cos((dec * Math.PI) / 180)) / step)} ${half}`
    if (key === filled) return
    filled = key
    made = at
    const reach = half + step * 0.8
    const rows: number[] = []
    const near = Math.cos((Math.min(80, reach * 1.45) * Math.PI) / 180)
    for (let y = Math.floor(dec - reach); y <= dec + reach; y++) {
      if (y < -90 || y > 89) continue
      const wide = Math.max(1, Math.round(360 * Math.cos(((y + 0.5) * Math.PI) / 180)))
      for (let x = 0; x < wide; x++) {
        const middleOf = among(((x + 0.5) / wide) * 360, y + 0.5)
        if (dot(middleOf, middle) < near) continue
        const galactic = Math.abs(dot(middleOf, POLE))
        let seed = (y + 91) * 73_856_093 ^ (x + 7) * 19_349_663
        const random = () => {
          seed = Math.imul(seed ^ (seed >>> 15), 2_246_822_519) + 0x9e3779b9
          return ((seed ^ (seed >>> 13)) >>> 0) / 4_294_967_296
        }
        // Down to magnitude 12 there are about 20 to a square degree far from the Milky Way, 200 in it.
        const many = 20 + 180 * Math.exp(-galactic / 0.16)
        for (let i = 0; i < many; i++) {
          const magnitude = 12.2 + Math.log(random() + 1e-4) / Math.log(2.6)
          const v = among(((x + random()) / wide) * 360, y + random())
          const colour = 0.2 + random() * 1.1
          if (magnitude > FAINTEST && rows.length < 60_000) rows.push(...v, magnitude, colour)
        }
      }
    }
    fill.set(new Float32Array(rows))
  }

  return {
    get faintCount() {
      return fill.count
    },
    use(from: Catalogue) {
      catalogue = from
      stars = list(from.data)
      // Fetched ahead, one after another, so that turning to them does not stumble.
      setTimeout(() => (clouds ??= picture(gl, jupiterAt, true)), 400)
      photos.forEach((photo, i) => setTimeout(() => (photo.texture ??= picture(gl, photo.url)), 700 + i * 300))
    },
    draw(view: View, wanderers: Wanderer[], jupiter: JupiterNow, time: number, dots: number, closer: number) {
      const { turn } = sky
      const more = gain(closer)
      const pixel = (2 * view.halfAngle) / view.height
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)

      points.use()
      sky.light.bind(points)
      gl.uniformMatrix4fv(points.at('uView'), false, view.viewProjection)
      gl.uniform3fv(points.at('uEye'), view.eye)
      gl.uniformMatrix3fv(points.at('uTurn'), false, turn)
      gl.uniform1f(points.at('uLuxPerLight'), sky.candelas)
      gl.uniform1f(points.at('uGain'), more)
      gl.uniform3f(points.at('uDots'), dots, time, 1)
      if (stars && catalogue) {
        // They come brightest first, so stop where no eye could follow.
        let [low, high] = [0, catalogue.count]
        while (low < high) {
          const middle = (low + high) >> 1
          if (catalogue.magnitude(middle) < 7.2 + more) low = middle + 1
          else high = middle
        }
        stars.draw(low)
      }
      const rows: number[] = []
      for (const w of wanderers) if (w.radius / pixel < 3) rows.push(...w.at, w.magnitude, TINT[w.id] + 10)
      const jove = wanderers.find((w) => w.id === 'jupiter')
      if (jove && closer > 4) {
        const { west, north } = axes(jove)
        jupiter.moons.forEach((m, i) => {
          if (!m.hidden) rows.push(...unit(jove.at.map((v, k) => v + (west[k] * m.west + north[k] * m.north) * jove.radius) as Vector), [5, 5.3, 4.6, 5.7][i], 10.6)
        })
      }
      few.set(new Float32Array(rows))
      few.draw()
      const share = Math.min(1, Math.max(0, (closer - FILL_FROM) / 8))
      if (share > 0) {
        const ahead: Vector = [-Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), -Math.cos(view.yaw) * Math.cos(view.pitch)]
        fillIn(turnedBack(turn, ahead), (view.halfAngle * 180 / Math.PI) * Math.max(1, view.width / view.height))
        gl.uniform3f(points.at('uDots'), dots * 0.9, time, share)
        fill.draw()
      }

      discs.use()
      sky.light.bind(discs)
      gl.uniformMatrix4fv(discs.at('uView'), false, view.viewProjection)
      gl.uniform3fv(discs.at('uEye'), view.eye)
      gl.uniform1f(discs.at('uLuxPerLight'), sky.candelas)
      gl.uniform1f(discs.at('uGain'), more)
      gl.uniform1i(discs.at('uPhoto'), 14)
      gl.bindVertexArray(nothing)
      const seen = sky.photo ? 1 : 0.12
      const place = (at: Vector, west: Vector, north: Vector) => {
        gl.uniform3fv(discs.at('uMiddle'), turned(turn, at))
        gl.uniform3fv(discs.at('uWest'), turned(turn, west))
        gl.uniform3fv(discs.at('uNorth'), turned(turn, north))
      }
      const big = 0.3 + 0.7 * Math.min(1, Math.max(0, (closer - 1) / 10))
      gl.uniform4f(discs.at('uBody'), 1, 0, 0, seen)
      for (const photo of photos) {
        if (turned(turn, photo.at)[1] < 0) continue
        photo.texture ??= picture(gl, photo.url)
        bindTexture(gl, 14, photo.texture)
        gl.uniform1i(discs.at('uKind'), 5)
        place(photo.at, photo.west, photo.north)
        gl.uniform4f(discs.at('uSize'), Math.tan((photo.wide * Math.PI) / 360), Math.tan((photo.high * Math.PI) / 360), 5, big)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      gl.uniform1i(discs.at('uKind'), 6)
      place(andromeda.at, andromeda.long, andromeda.short)
      gl.uniform4f(discs.at('uSize'), 0.0279, 0.0092, 4.5, 0.55 + 0.45 * big)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

      for (const w of wanderers) {
        const across = w.radius / pixel
        if (across < 1.2) continue
        clouds ??= picture(gl, jupiterAt, true)
        bindTexture(gl, 14, clouds)
        const { west, north } = axes(w)
        const wide = w.id === 'saturn' ? 2.35 : 1.1
        place(w.at, west, north)
        gl.uniform1i(discs.at('uKind'), KIND[w.id])
        gl.uniform4f(discs.at('uSize'), Math.tan(w.radius) * wide, Math.tan(w.radius) * wide, 2, Math.min(1, (across - 1.2) / 2))
        gl.uniform4f(discs.at('uBody'), wide, w.open, w.id === 'jupiter' ? jupiter.facing / 360 : 0, 1)
        gl.uniform3f(discs.at('uLamp'), dot(w.lamp, west), dot(w.lamp, north), -dot(w.lamp, w.at))
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}

const POLE = among(192.859, 27.128)
/** West and north on a planet's own face. */
function axes(w: Wanderer): { west: Vector; north: Vector } {
  const along = dot(w.pole, w.at)
  const north = unit(minus(w.pole, w.at.map((v) => v * along) as Vector))
  const east = cross(north, w.at)
  return { west: [-east[0], -east[1], -east[2]], north }
}
