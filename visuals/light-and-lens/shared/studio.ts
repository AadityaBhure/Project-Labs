/*
 * The finishing stage. The scene is drawn with all of its light kept, from starlight to the sun's disc, and only
 * here turned into a picture, the way a camera or an eye would:
 *
 *   1. shade in corners and light in the air, from how far away everything is, at half the size
 *   2. glare, by blurring the picture smaller and smaller and adding a little of it back
 *   3. exposure, following how bright the view is
 *   4. colour: how much of all that light a screen can show, and with what contrast
 *   5. edges smoothed, detail sharpened, and the picture brought to the size of the screen
 */

import type { Context, Program, Target } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, createTarget, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Light } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { Hollow, View } from '../../../fluid-dynamics/sea/shared/water.ts'
import { DEPTHS } from '../../../fluid-dynamics/sea/shared/water.ts'
import { ROOMS } from '../../../aboard/the-boat/shared/ship.ts'
import { SHADE, SHADOW } from '../../../aboard/walking-on-deck/shared/ship.ts'

export const EFFECTS = {
  colour: 'Colour and exposure',
  glare: 'Glare around lights',
  corners: 'Shade in corners',
  air: 'Sun in the cabin air',
  dancing: 'Light off the water',
  mirror: 'Soft mirror in the water',
  edges: 'Smooth edges, sharp detail',
  lens: 'Lens',
} as const
export type Effect = keyof typeof EFFECTS
/** Which side of the picture shows it finished: all, none, or the right half. */
export type Compare = 'after' | 'before' | 'half'

/**
 * Light from nothing to the sun's disc in ten bits a colour: the root of c / (1 + the strongest colour). Edges
 * averaged this way stay smooth beside bright things, and see-through things blend as they do on a screen.
 */
const STORED = /* glsl */ `
vec3 stored(vec3 c) {
  c = max(c, vec3(0.0));
  return sqrt(c / (1.0 + max(max(c.r, c.g), c.b)));
}`
const RESTORED = /* glsl */ `
vec3 restored(vec3 e) {
  e *= e;
  return e / max(1.0 - max(max(e.r, e.g), e.b), 0.004);
}`

const { near: NEAR, far: FAR } = DEPTHS
const DEPTH = /* glsl */ `
uniform highp sampler2D uDepth;
/** Metres straight ahead, from the depth as drawn. */
float metres(float d) { return ${(2 * NEAR * FAR).toFixed(1)} / (${(FAR + NEAR).toFixed(2)} - (d * 2.0 - 1.0) * ${(FAR - NEAR).toFixed(2)}); }
float ahead(ivec2 p) { return metres(texelFetch(uDepth, clamp(p, ivec2(0), textureSize(uDepth, 0) - 1), 0).r); }
/** Distances in two bytes, finer close by. */
vec2 pack(float z) { float v = min(${NEAR.toFixed(2)} / z, 1.0) * 255.0; return vec2(floor(v) / 255.0, fract(v)); }
float unpack(vec2 b) { return ${NEAR.toFixed(2)} / max(b.x + b.y / 255.0, 1e-5); }
`
const LEVELS = 5
/** Set by eye, against photographs taken on boats. */
const LOOK = { contrast: 1.45, colour: 1.3, exposure: 2.15, follow: 0.45, glare: 0.05, air: 0.004, corners: 0.22, grain: 0.012, sharp: 0.35 }

/** The same steps as someone likes them: shares of the usual, and how much warmer or colder the light is. */
export const TASTE = { contrast: 1, colour: 1, exposure: 1, follow: 1, glare: 1, air: 1, corners: 1, grain: 1, sharp: 1, warm: 0 }

/** Something laid over the developed picture, which keeps its own colours: the picture on a screen. Gets how far away everything is. */
export type Over = (depth: WebGLTexture) => void

export function createStudio(context: Context, light: Light, on: Record<Effect, boolean>) {
  const { gl } = context
  const wide = gl.getExtension('EXT_color_buffer_float') ? gl.R11F_G11F_B10F : gl.RGBA16F
  const empty = gl.createVertexArray()
  const taste = { ...TASTE }

  // ---------------------------------------------------------------- the steps

  /** Shade in corners, and how far the sun lights the air in the rooms. */
  const nearby = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform vec2 uSpan;
uniform mat3 uAboard;      // from the view (right, up, back) to the boat's own directions
uniform vec3 uEyeAboard;
uniform mat3 uTurn;
uniform vec4 uDo;          // shade in corners, light in the air, pixels in a metre at a metre, frame
uniform vec3 uLow[3], uHigh[3];
out vec4 colour;
${light.glsl}
${DEPTH}
${SHADE}
${SHADOW}
vec3 spotAt(ivec2 p, float z) {
  vec2 q = ((vec2(p) + 0.5) / vec2(textureSize(uDepth, 0)) * 2.0 - 1.0) * uSpan;
  return vec3(q * z, -z);
}
vec3 spotAt(ivec2 p) { return spotAt(p, ahead(p)); }

float corners(ivec2 p, vec3 here, float turn) {
  // Which way the surface faces, from whichever neighbour lies on the same one.
  vec3 r = spotAt(p + ivec2(2, 0)) - here, l = here - spotAt(p - ivec2(2, 0));
  vec3 u = spotAt(p + ivec2(0, 2)) - here, d = here - spotAt(p - ivec2(0, 2));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  const float REACH = 0.42;
  float far = min(REACH * uDo.z / -here.z, 110.0);
  if (far < 2.0) return 1.0;
  float hidden = 0.0;
  for (int i = 0; i < 10; i++) {
    float part = (float(i) + 0.5) / 10.0;
    float angle = turn + float(i) * 2.3999632;
    vec3 v = spotAt(p + ivec2(vec2(cos(angle), sin(angle)) * (part * far + 1.0))) - here;
    float vv = dot(v, v), vn = dot(v, n);
    float fade = max(0.0, 1.0 - vv / (REACH * REACH));
    hidden += fade * fade * max(0.0, vn - 0.012 + 0.002 * here.z) / (sqrt(vv) + 0.01);
  }
  return clamp(1.0 - hidden * 0.34, 0.0, 1.0);
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2;
  float z = ahead(p);
  vec3 here = spotAt(p, z);
  // Sixteen turns in a four by four block, which the blur after this evens out.
  int cell = (int(gl_FragCoord.x) & 3) + 4 * (int(gl_FragCoord.y) & 3);
  float order = float(int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5)[cell]) / 16.0;
  vec3 way = uAboard * here;
  vec3 spot = uEyeAboard + way;
  float shade = 1.0, lit = 0.0;
  // Only on the boat and where it meets the water.
  float off = max(max(abs(spot.x) - 1.9, abs(spot.z) - 7.6), spot.y - 8.0);
  if (uDo.x > 0.0 && off < 0.6) shade = mix(corners(p, here, order * 6.2832), 1.0, smoothstep(0.0, 0.6, off));
  if (uDo.y > 0.0) {
    float whole = length(way);
    vec3 dir = way / whole;
    vec3 sunAt = SUN * uTurn;
    float towards = dot(dir, sunAt);
    // Dust sends most light on in nearly the way it was going.
    float dust = 0.35 + 0.9 * pow(max(0.0, 0.5 + 0.5 * towards), 4.0);
    for (int k = 0; k < 3; k++) {
      vec3 one = (uLow[k] - uEyeAboard) / dir, two = (uHigh[k] - uEyeAboard) / dir;
      vec3 a = min(one, two), b = max(one, two);
      float from = max(max(a.x, a.y), max(a.z, 0.0)), to = min(min(b.x, b.y), min(b.z, whole));
      if (to <= from) continue;
      float sum = 0.0;
      for (int i = 0; i < 12; i++) {
        vec3 q = uEyeAboard + dir * mix(from, to, (float(i) + order) / 12.0);
        vec3 at = shadeAt(q, uTurn);
        at.z -= 0.0012;
        sum += texture(uShade, at);
      }
      lit += sum / 12.0 * (to - from) * dust;
    }
  }
  colour = vec4(shade, sqrt(min(lit / 4.0, 1.0)), pack(z));
}`)

  /** Evens out the sixteen turns, without crossing from one thing to another. */
  const evened = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uFrom;
out vec4 colour;
${DEPTH}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), most = textureSize(uFrom, 0) - 1;
  vec4 mine = texelFetch(uFrom, p, 0);
  float z = unpack(mine.zw);
  vec3 sum = vec3(0.0);
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec4 c = texelFetch(uFrom, clamp(p + ivec2(x, y), ivec2(0), most), 0);
    float w = exp(-abs(unpack(c.zw) - z) / (0.02 * z) );
    sum += vec3(c.x * w, c.y, w);
  }
  colour = vec4(sum.z > 0.0 ? sum.x / sum.z : mine.x, sum.y / 16.0, mine.zw);
}`)

  /** To a quarter of the size, back into light. Averaged as stored, so one bright pixel cannot flicker over many. */
  const first = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uStep;
out vec4 colour;
${RESTORED}
void main() {
  vec2 q = gl_FragCoord.xy * 4.0 * uStep;
  vec3 c = vec3(0.0);
  for (int y = -1; y < 2; y += 2) for (int x = -1; x < 2; x += 2) c += restored(texture(uFrom, q + vec2(x, y) * uStep).rgb);
  colour = vec4(min(c * 0.25, vec3(48.0)), 1.0);
}`)
  /** Thirteen looks for each smaller picture, so nothing shimmers (Jimenez, 2014). */
  const down = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uStep;
out vec4 colour;
vec3 at(float x, float y) { return textureLod(uFrom, gl_FragCoord.xy * 2.0 * uStep + vec2(x, y) * uStep, 0.0).rgb; }
void main() {
  vec3 c = 0.125 * (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0));
  c += 0.125 * at(0.0, 0.0);
  c += 0.0625 * (at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0));
  c += 0.03125 * (at(-2.0, -2.0) + at(2.0, -2.0) + at(-2.0, 2.0) + at(2.0, 2.0));
  colour = vec4(c, 1.0);
}`)
  /** Each blurred picture is laid over the next finer one. */
  const up = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uStep;
uniform float uShare;
out vec4 colour;
void main() {
  vec2 q = gl_FragCoord.xy * 0.5 * uStep;
  vec3 c = vec3(0.0);
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += textureLod(uFrom, q + vec2(x, y) * uStep, 0.0).rgb * float((2 - abs(x)) * (2 - abs(y)));
  colour = vec4(c / 16.0, uShare);
}`)

  /** How bright the view is, the middle counting most, followed as slowly as eyes do. */
  const meter = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uFrom;
uniform sampler2D uWas;
uniform float uPart;
out vec4 colour;
void main() {
  float sum = 0.0, all = 0.0;
  for (int y = 0; y < 5; y++) for (int x = 0; x < 7; x++) {
    vec2 q = (vec2(x, y) + 0.5) / vec2(7.0, 5.0);
    float w = 1.0 - 0.7 * length(q * 2.0 - 1.0) / 1.4142;
    sum += w * log2(max(dot(textureLod(uFrom, q, 0.0).rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
    all += w;
  }
  float was = texelFetch(uWas, ivec2(0), 0).r;
  colour = vec4(mix(was, sum / all, uPart));
}`)

  /** AgX by Troy Sobotka, in the short form by Benjamin Wrensch. */
  const AGX = /* glsl */ `
vec3 agx(vec3 c) {
  c = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104) * c;
  c = clamp((log2(max(c, vec3(1e-10))) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = c * c, x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  // More contrast and colour than the plain curve, as a photographer would print it.
  c = pow(max(c, vec3(0.0)), vec3(uGrade.x));
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(grey + (c - grey) * uGrade.y, vec3(0.0));
  return mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116) * c;
}`
  const develop = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uNear;
uniform sampler2D uGlare;
uniform sampler2D uMeter;
uniform vec4 uHas;       // shade in corners, light in the air, glare, colour
uniform vec4 uGrade;     // contrast, strength of colour, exposure, how far it follows the view
uniform vec3 uLens;      // darker towards the corners, where the finished side begins, warmer light
out vec4 colour;
${light.glsl}
${DEPTH}
${RESTORED}
${AGX}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 size = vec2(textureSize(uScene, 0)), q = gl_FragCoord.xy / size;
  vec3 c = restored(texelFetch(uScene, p, 0).rgb);
  if (gl_FragCoord.x < uLens.y) {
    c = developed(c);
    colour = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)));
    return;
  }
  if (uHas.x + uHas.y > 0.0) {
    // From half the size, by whichever of the four around is as far away as this.
    float z = ahead(p);
    vec2 h = gl_FragCoord.xy * 0.5 - 0.5;
    ivec2 b = ivec2(floor(h)), most = textureSize(uNear, 0) - 1;
    vec2 f = h - vec2(b);
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1);
      vec4 s = texelFetch(uNear, clamp(b + o, ivec2(0), most), 0);
      float w = mix(1.0 - f.x, f.x, float(o.x)) * mix(1.0 - f.y, f.y, float(o.y)) + 1e-3;
      w *= exp(-min(abs(unpack(s.zw) - z) / (0.03 * z), 9.0));
      sum += vec3(s.xy, 1.0) * w;
    }
    sum.xy /= sum.z;
    // Shade counts for soft light. Where the sun shines straight in, there is little of it.
    float strong = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float shade = mix(1.0, sum.x, 1.0 - 0.75 * smoothstep(0.35, 1.6, strong));
    // Light that gets into a corner has touched it already, and brings its colour.
    vec3 own = c / max(max(max(c.r, c.g), c.b), 1e-4);
    c *= mix(vec3(shade), pow(vec3(shade), vec3(1.25) - 0.5 * own), 0.7);
    c += restored(finish(SUNLIGHT)) * uHas.y * sum.y * sum.y * 4.0;
  }
  if (uHas.z > 0.0) c = mix(c, textureLod(uGlare, q, 0.0).rgb, uHas.z);
  vec2 off = (q * 2.0 - 1.0) * vec2(min(1.0, size.x / size.y / 1.78), 1.0);
  float r2 = dot(off, off) * 0.5;
  c *= 1.0 - uLens.x * r2 * (0.6 + 0.4 * r2);
  if (uHas.w > 0.0) {
    float seen = texelFetch(uMeter, ivec2(0), 0).r;
    c *= uGrade.z * exp2(clamp((-1.6 - seen) * uGrade.w, -0.9, 0.45)) * vec3(1.0 + uLens.z, 1.0, 1.0 - uLens.z);
    c = clamp(agx(c), 0.0, 1.0);
  } else c = developed(c);
  colour = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)));
}`)

  /** The last step. Edges are smoothed along the way they run, after Lottes' FXAA; the rest is sharpened. */
  const last = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uFrom;
uniform vec4 uSize;        // of the page, and of the picture
uniform vec4 uHas;         // smooth and sharpen, grain, where the finished side begins, frame
out vec4 colour;
/** Between pixels along a smooth curve, for making a picture larger without blur (Catmull and Rom). */
vec3 curved(vec2 q) {
  vec2 at = q * uSize.zw, mid = floor(at - 0.5) + 0.5, f = at - mid;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (1.5 * f - 2.5), w3 = f * f * (0.5 * f - 0.5);
  vec2 w2 = 1.0 - w0 - w1 - w3, w12 = w1 + w2;
  vec2 a = (mid - 1.0) / uSize.zw, b = (mid + w2 / w12) / uSize.zw, d = (mid + 2.0) / uSize.zw;
  vec3 c = textureLod(uFrom, b, 0.0).rgb * w12.x * w12.y + textureLod(uFrom, vec2(a.x, b.y), 0.0).rgb * w0.x * w12.y + textureLod(uFrom, vec2(d.x, b.y), 0.0).rgb * w3.x * w12.y
         + textureLod(uFrom, vec2(b.x, a.y), 0.0).rgb * w12.x * w0.y + textureLod(uFrom, vec2(b.x, d.y), 0.0).rgb * w12.x * w3.y;
  return c / (w12.x * w12.y + (w0.x + w3.x) * w12.y + w12.x * (w0.y + w3.y));
}
void main() {
  vec2 q = gl_FragCoord.xy / uSize.xy, one = 1.0 / uSize.zw;
  bool same = uSize.x == uSize.z;
  bool done = gl_FragCoord.x >= uHas.z;
  vec4 m = textureLod(uFrom, q, 0.0);
  vec3 c = m.rgb;
  if (done && uHas.x > 0.0) {
    vec4 n = textureLod(uFrom, q + vec2(0.0, one.y), 0.0), s = textureLod(uFrom, q - vec2(0.0, one.y), 0.0);
    vec4 e = textureLod(uFrom, q + vec2(one.x, 0.0), 0.0), w = textureLod(uFrom, q - vec2(one.x, 0.0), 0.0);
    float low = min(m.a, min(min(n.a, s.a), min(e.a, w.a))), high = max(m.a, max(max(n.a, s.a), max(e.a, w.a)));
    float range = high - low;
    if (!same) c = curved(q);
    // Sharper, but never beyond what is around it.
    vec3 around = 0.25 * (n.rgb + s.rgb + e.rgb + w.rgb);
    vec3 least = min(m.rgb, min(min(n.rgb, s.rgb), min(e.rgb, w.rgb))), most = max(m.rgb, max(max(n.rgb, s.rgb), max(e.rgb, w.rgb)));
    vec3 sharp = clamp(c + (c - around) * uHas.x * (1.0 - smoothstep(0.1, 0.5, range)), least, most);
    if (range > max(0.05, high * 0.14)) {
      float nw = textureLod(uFrom, q + vec2(-one.x, one.y) * 0.5, 0.0).a, ne = textureLod(uFrom, q + one * 0.5, 0.0).a;
      float sw = textureLod(uFrom, q - one * 0.5, 0.0).a, se = textureLod(uFrom, q + vec2(one.x, -one.y) * 0.5, 0.0).a;
      vec2 way = vec2((sw + se) - (nw + ne), (ne + se) - (nw + sw)) * vec2(1.0, -1.0);
      way = vec2(way.x, -way.y);
      float little = max((nw + ne + sw + se) * 0.03, 0.008);
      way = clamp(way / (min(abs(way.x), abs(way.y)) + little), -6.0, 6.0) * one;
      vec4 close = 0.5 * (textureLod(uFrom, q + way * (1.0 / 6.0), 0.0) + textureLod(uFrom, q - way * (1.0 / 6.0), 0.0));
      vec4 further = 0.5 * close + 0.25 * (textureLod(uFrom, q + way * 0.5, 0.0) + textureLod(uFrom, q - way * 0.5, 0.0));
      sharp = mix(sharp, further.a < low || further.a > high ? close.rgb : further.rgb, 0.8);
    }
    c = sharp;
  }
  // Grain, finest in the light, and half a level of noise against banding.
  uvec2 g = uvec2(gl_FragCoord.xy) + uvec2(uHas.w * 7919.0, uHas.w * 104729.0);
  uint v = g.x * 1597334677u ^ g.y * 3812015801u;
  v = (v ^ (v >> 15u)) * 2246822519u;
  float noise = float((v ^ (v >> 13u)) >> 8u) / 16777216.0 - 0.5;
  c += noise * (1.0 / 255.0 + (done ? uHas.y : 0.0) * (0.35 + sqrt(max(m.a, 0.0)) * (1.0 - m.a)));
  if (uHas.z > 1.0 && abs(gl_FragCoord.x - uHas.z) < 1.0) c = vec3(0.95);
  colour = vec4(c, 1.0);
}`)

  // ---------------------------------------------------------------- what it is drawn on

  interface Sheets {
    frame: WebGLFramebuffer
    buffers: WebGLRenderbuffer[]
    scene: WebGLTexture
    depth: WebGLTexture
    flat: WebGLFramebuffer
    near: Target[]
    blurred: Target[]
    print: Target
  }
  let sheets: Sheets | null = null
  let [width, height, across, tall] = [0, 0, 0, 0]
  /** Pixels drawn along one of the page's. */
  let share = 1
  const meters = [0, 1].map(() => createTarget(gl, 1, 1, gl.RGBA16F))
  let metered = 0
  let fresh = true
  let count = 0
  let compare: Compare = 'after'
  let steady = 0
  let glow = 1
  let over: Over | null = null

  const smooth = (t: WebGLTexture) => {
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)
  }
  function dispose() {
    if (!sheets) return
    gl.deleteFramebuffer(sheets.frame)
    gl.deleteFramebuffer(sheets.flat)
    sheets.buffers.forEach((b) => gl.deleteRenderbuffer(b))
    gl.deleteTexture(sheets.scene)
    gl.deleteTexture(sheets.depth)
    ;[...sheets.near, ...sheets.blurred, sheets.print].forEach((t) => t.dispose())
    sheets = null
  }
  function prepare() {
    dispose()
    gl.activeTexture(gl.TEXTURE0)
    const frame = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    // Weak graphics get half the samples at edges; the last step smooths the rest.
    const samples = Math.min(share < 0.75 ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES) as number)
    const buffers = ([[gl.RGB10_A2, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const).map(([format, at]) => {
      const buffer = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, across, tall)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, buffer)
      return buffer
    })
    const one = createTarget(gl, across, tall, gl.RGB10_A2)
    const [scene] = one.textures
    smooth(scene)
    const depth = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, depth)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, across, tall)
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0)
    const [hw, hh] = [Math.ceil(across / 2), Math.ceil(tall / 2)]
    const near = [0, 1].map(() => createTarget(gl, hw, hh, gl.RGBA8))
    const blurred = Array.from({ length: LEVELS }, (_, i) => {
      const t = createTarget(gl, Math.max(2, Math.ceil(across / 4 / 2 ** i)), Math.max(2, Math.ceil(tall / 4 / 2 ** i)), wide)
      smooth(t.textures[0])
      return t
    })
    const print = createTarget(gl, across, tall, gl.RGBA8)
    smooth(print.textures[0])
    sheets = { frame, buffers, scene, depth, flat: one.frame, near, blurred, print }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    context.frame = frame
  }

  function paint(p: Program, to: Target | null, textures: [string, WebGLTexture][]) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null)
    gl.viewport(0, 0, to?.width ?? width, to?.height ?? height)
    textures.forEach(([name, t], i) => {
      if (!p.at(name)) return
      bindTexture(gl, i, t)
      gl.uniform1i(p.at(name), i)
    })
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  /** Where the finished side begins, in pixels of a picture this wide. */
  const side = (of: number) => (compare === 'after' ? 0 : compare === 'before' ? of + 9 : Math.round(of / 2))

  return {
    on,
    /** For shaders that draw both sides: 0 where the picture is left as it was. */
    get split() {
      return side(across)
    },
    get compare() {
      return compare
    },
    set compare(to: Compare) {
      compare = to
    },
    get size(): [number, number] {
      return [across, tall]
    },
    get share() {
      return share
    },
    set share(to: number) {
      share = to
    },
    /** From 0 to 1, how far the exposure stays as it is, whatever is looked at: a film brings its own. */
    set steady(to: number) {
      steady = to
    },
    /** Share of the usual glare. A bright film would lay its own over everything. */
    set glow(to: number) {
      glow = to
    },
    set over(to: Over) {
      over = to
    },
    /** After a jump, eyes adjust at once. */
    refresh() {
      fresh = true
    },
    /** Makes room for a page of this many pixels, and says how many to draw. */
    open(w: number, h: number): [number, number] {
      const [a, t] = [Math.max(8, Math.round(w * share)), Math.max(8, Math.round(h * share))]
      ;[width, height] = [w, h]
      if (!sheets || a !== across || t !== tall) {
        ;[across, tall] = [a, t]
        prepare()
      }
      return [across, tall]
    },
    /** From everything drawn to the page. */
    finish(view: View, hollow: Hollow, dt: number) {
      const { frame, scene, depth, flat, near, blurred, print } = sheets!
      count = (count + 1) % 1024
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat)
      gl.blitFramebuffer(0, 0, across, tall, 0, 0, across, tall, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST)
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT])
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.disable(gl.CULL_FACE)
      gl.depthMask(true)
      gl.bindVertexArray(empty)
      const any = compare !== 'before'
      const has = (e: Effect) => any && on[e]

      if (has('corners') || has('air')) {
        const { at, turn } = hollow.pose
        const [cy, sy, cp, sp] = [Math.cos(view.yaw), Math.sin(view.yaw), Math.cos(view.pitch), Math.sin(view.pitch)]
        const [level, over] = [[cy, 0, -sy], [sy * sp, cp, cy * sp]]
        const [cr, sr] = [Math.cos(view.roll ?? 0), Math.sin(view.roll ?? 0)]
        const axes = [level.map((v, i) => v * cr + over[i] * sr), over.map((v, i) => v * cr - level[i] * sr), [sy * cp, -sp, cy * cp]]
        const aboard = (v: number[]) => [0, 3, 6].map((c) => turn[c] * v[0] + turn[c + 1] * v[1] + turn[c + 2] * v[2])
        const tan = Math.tan(view.halfAngle)
        nearby.use()
        light.bind(nearby)
        hollow.bind(nearby)
        // Above the units that the sky and the shadows use.
        bindTexture(gl, 0, depth)
        gl.uniform1i(nearby.at('uDepth'), 0)
        gl.uniform2f(nearby.at('uSpan'), (tan * across) / tall, tan)
        gl.uniformMatrix3fv(nearby.at('uAboard'), false, axes.flatMap(aboard))
        gl.uniform3fv(nearby.at('uEyeAboard'), aboard(view.eye.map((v, i) => v - at[i])))
        gl.uniformMatrix3fv(nearby.at('uTurn'), false, turn)
        gl.uniform4f(nearby.at('uDo'), has('corners') ? 1 : 0, has('air') ? 1 : 0, tall / 2 / tan, count)
        gl.uniform3fv(nearby.at('uLow[0]'), ROOMS.flatMap((r) => r.low))
        gl.uniform3fv(nearby.at('uHigh[0]'), ROOMS.flatMap((r) => r.high))
        paint(nearby, near[0], [])
        evened.use()
        paint(evened, near[1], [['uFrom', near[0].textures[0]]])
      }

      if (any) {
        first.use()
        gl.uniform2f(first.at('uStep'), 1 / across, 1 / tall)
        paint(first, blurred[0], [['uFrom', scene]])
        down.use()
        for (let i = 1; i < LEVELS; i++) {
          gl.uniform2f(down.at('uStep'), 1 / blurred[i - 1].width, 1 / blurred[i - 1].height)
          paint(down, blurred[i], [['uFrom', blurred[i - 1].textures[0]]])
        }
        meter.use()
        gl.uniform1f(meter.at('uPart'), fresh ? 1 : 1 - Math.exp(-dt / 1.1))
        fresh = false
        paint(meter, meters[1 - metered], [['uFrom', blurred[LEVELS - 1].textures[0]], ['uWas', meters[metered].textures[0]]])
        metered = 1 - metered
        if (on.glare) {
          up.use()
          gl.enable(gl.BLEND)
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
          gl.uniform1f(up.at('uShare'), 0.55)
          for (let i = LEVELS - 1; i > 0; i--) {
            gl.uniform2f(up.at('uStep'), 1 / blurred[i].width, 1 / blurred[i].height)
            paint(up, blurred[i - 1], [['uFrom', blurred[i].textures[0]]])
          }
          gl.disable(gl.BLEND)
        }
      }

      develop.use()
      light.bind(develop)
      gl.uniform4f(develop.at('uHas'), has('corners') ? 1 : 0, has('air') ? LOOK.air * taste.air : 0, has('glare') ? LOOK.glare * taste.glare * glow : 0, on.colour ? 1 : 0)
      gl.uniform4f(develop.at('uGrade'), LOOK.contrast * taste.contrast, LOOK.colour * taste.colour, LOOK.exposure * taste.exposure, LOOK.follow * taste.follow * (1 - steady))
      gl.uniform3f(develop.at('uLens'), on.lens ? LOOK.corners * taste.corners * (1 - steady) : 0, side(across), taste.warm * (1 - steady))
      paint(develop, print, [['uScene', scene], ['uDepth', depth], ['uNear', near[1].textures[0]], ['uGlare', blurred[0].textures[0]], ['uMeter', meters[metered].textures[0]]])
      over?.(depth)

      last.use()
      gl.uniform4f(last.at('uSize'), width, height, across, tall)
      gl.uniform4f(last.at('uHas'), on.edges ? (share < 1 ? LOOK.sharp * 1.5 : LOOK.sharp) * taste.sharp : 0, on.lens ? LOOK.grain * taste.grain : 0, side(width), count)
      paint(last, null, [['uFrom', print.textures[0]]])
      gl.bindVertexArray(null)
    },
    look: LOOK,
    taste,
  }
}

export type Studio = ReturnType<typeof createStudio>

/** The same light, kept whole instead of finished. */
export const undeveloped = (light: Light): Light => ({ glsl: `#define UNDEVELOPED\n${STORED}\n${light.glsl}`, bind: (p) => light.bind(p) })
