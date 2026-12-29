/*
 * What magic does to light: curtains of northern lights in the sky, a sea that glows where it is stirred, and thin
 * mist lying on the water. All of it is added to the light of the finished sky, so the boat and the sea take part
 * in it by themselves. With no magic, everything is as it was.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Light } from '../../../fluid-dynamics/sea/shared/light.ts'
import { LENGTH } from '../../../aboard/walking-on-deck/shared/hull.ts'

/** A picture unit that nothing else on the page uses. */
const UNIT = 20
/** Little lights that are bright enough, and near enough, to light the boat. */
export const NEAREST = 6

/** How strong each thing is, compared with daylight as shown. */
const STRONG = { curtains: 0.8, fromAbove: 0.07, sea: 0.75, mist: 0.55 }

const NOISE = /* glsl */ `
float magicHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float magicNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(magicHash(i), magicHash(i + vec2(1, 0)), f.x), mix(magicHash(i + vec2(0, 1)), magicHash(i + vec2(1, 1)), f.x), f.y);
}`

/** The sky all round on one sheet: across is the way one faces, up is how high one looks, finer near the sea. */
const SHEET = /* glsl */ `
vec2 onSheet(vec3 d) { return vec2(atan(d.x, -d.z) / 6.28318530718, sqrt(clamp(asin(clamp(d.y, 0.0, 1.0)) / 1.57079632679, 0.0, 1.0))); }`

/** Goes after the light of a sky, and takes over its names. */
const ADDED = /* glsl */ `
uniform sampler2D uCurtains;
uniform vec4 uMagic;       // how much there is, time, mist, how much colour the eyes keep in the dark
uniform vec3 uGlowAbove;   // light from the curtains on everything
uniform vec3 uGlowMist;
${NOISE}
${SHEET}
vec3 plainSkylight() { return SKYLIGHT; }
vec3 curtains(vec3 d, float lod) { return textureLod(uCurtains, onSheet(d), lod).rgb * (${STRONG.curtains.toFixed(2)} * uMagic.x) * smoothstep(-0.02, 0.05, d.y); }
/** Mist lies low, so only what is close to the horizon is seen through much of it. */
vec3 misted(vec3 c, float much) { return mix(c, uGlowMist, clamp(much, 0.0, 1.0) * uMagic.z); }
vec3 magicSky(vec3 d) {
  return misted(sky(d) + curtains(d, 2.5) * 0.8, exp(-max(d.y, 0.0) * 16.0));
}
vec3 magicBeyond(vec3 d) {
  vec3 c = beyond(d);
  if (uMagic.x > 0.0) c += curtains(d, 0.4) * (1.0 - 0.9 * seen(d).a);
  return misted(c, exp(-max(d.y, 0.0) * 16.0));
}
vec3 magicFinish(vec3 c) {
#ifdef UNDEVELOPED
  byNight *= uMagic.w;
#endif
  return finish(c);
}
#undef SKYLIGHT
#define SKYLIGHT (plainSkylight() + uGlowAbove)
#define sky magicSky
#define beyond magicBeyond
#define finish magicFinish
`

/** For the water, after the shape of the hull. */
export const GLOWING = /* glsl */ `
#define GLOWING
uniform vec4 uVisitor;     // where something great is, seen from above, how close to the water, how wide
const vec3 TEAL = vec3(0.05, 0.62, 0.78), DEEP = vec3(0.05, 0.16, 0.85);
/** Creatures that drift under the water and light up slowly, one in some squares of the sea. */
vec3 drifting(vec2 q, float far) {
  vec3 sum = vec3(0.0);
  if (far > 70.0) return sum;
  const float SIDE = 3.4;
  vec2 cell = floor(q / SIDE);
  float chance = magicHash(cell + 3.7);
  if (chance < 0.6) return sum;
  float seed = magicHash(cell + 51.3), turn = uMagic.y * (0.1 + 0.08 * seed) + seed * 40.0;
  vec2 off = q - (cell + 0.5) * SIDE - 0.7 * vec2(cos(turn), sin(turn * 0.8));
  // It opens and closes.
  float beat = sin(uMagic.y * (0.9 + 0.5 * seed) + seed * 30.0);
  float wide = mix(0.16, 0.42, seed * seed) * (1.0 + 0.13 * beat);
  float r = length(off) / wide;
  if (r > 2.4) return sum;
  // Seen through moving water, so its edge is never quite round or sharp.
  r *= 0.8 + 0.4 * magicNoise(off / wide * 1.6 + uMagic.y * 0.25 + seed * 20.0);
  float bell = exp(-r * r * 9.0) * 0.55 + exp(-r * r * 1.6) * 0.32;
  vec3 tint = seed < 0.4 ? vec3(0.1, 0.7, 0.8) : seed < 0.75 ? vec3(0.42, 0.25, 0.95) : vec3(0.95, 0.32, 0.6);
  return tint * bell * (0.55 + 0.45 * beat) * smoothstep(0.6, 0.72, chance) * (1.0 - smoothstep(35.0, 70.0, far));
}
/** What the water gives of its own light, and the mist on it. */
vec3 glowing(vec3 c, vec2 rest, vec3 world, vec3 toEye, float far, float facing, float foam, float churn, float crest, vec3 aboard) {
  if (uMagic.x <= 0.0) return c;
  float patchy = magicNoise(rest * 0.11 + uMagic.y * 0.02) * 0.65 + magicNoise(rest * 0.7 - uMagic.y * 0.05) * 0.35;
  // Hardly any in still water, more where a wave rises, and most where it breaks.
  float stirred = 0.16 * patchy * patchy * patchy + 0.3 * smoothstep(0.5, 1.2, crest) * smoothstep(0.3, 0.75, patchy);
  float broken = foam * 0.85 + 0.75 * smoothstep(0.03, 0.75, churn);
  // Along the planks, where the hull moves through it.
  float s = clamp(-aboard.z / ${(LENGTH / 2).toFixed(1)}, -1.0, 1.0);
  float off = max(length(vec2(max(abs(aboard.x) - shipHalf(s, 0.1), 0.0), max(abs(aboard.z) - ${(LENGTH / 2).toFixed(1)}, 0.0))), 0.0);
  if (off < 5.0) stirred += (0.9 * exp(-off * 2.4) + 0.2 * exp(-off * 0.7)) * (0.45 + 0.9 * magicNoise(rest * 2.1 + vec2(uMagic.y * 0.3, -uMagic.y * 0.2)));
  // And round whatever comes up from below.
  float round_ = uVisitor.z * exp(-dot(world.xz - uVisitor.xy, world.xz - uVisitor.xy) / (uVisitor.w * uVisitor.w));
  stirred += round_ * (0.35 + 0.5 * patchy);
  vec3 light = mix(DEEP, TEAL, clamp(0.25 + 2.2 * stirred + broken, 0.0, 1.0)) * stirred + TEAL * broken;
  // Single sparks in stirred water.
  if (far < 26.0) {
    vec2 q = rest * 5.0, cell = floor(q);
    float seed = magicHash(cell);
    // Too small to be drawn from further away, so there they are wider and dimmer.
    float wide = max(0.075, 0.017 * far);
    float spark = smoothstep(wide, 0.0, length(q - cell - 0.5 + 0.7 * vec2(seed - 0.5, magicHash(cell + 9.0) - 0.5))) * min(1.0, 0.012 / (wide * wide));
    float twinkle = pow(0.5 + 0.5 * sin(uMagic.y * (1.2 + 2.0 * seed) + seed * 90.0), 6.0);
    light += vec3(0.35, 0.95, 1.0) * spark * twinkle * step(0.55, seed) * min(1.0, (stirred + broken) * 4.0) * (1.0 - smoothstep(8.0, 26.0, far)) * 2.2;
  }
  // Looking along the water one sees its mirror more than what is in it.
  light += drifting(rest, far) * 0.5 * smoothstep(0.02, 0.35, facing);
  c += light * ${STRONG.sea.toFixed(2)} * uMagic.x;
  float steep = max(toEye.y / far, 0.012);
  float bank = 0.35 + 1.1 * magicNoise(world.xz * 0.021 + uMagic.y * vec2(0.013, 0.008)) * magicNoise(world.xz * 0.06 - uMagic.y * vec2(0.02, 0.005));
  return misted(c, 1.0 - exp(-0.034 * bank / steep));
}
`

/** For the boat: light that comes up off the glowing water, and from the small lights around her. Goes after `dancing`. */
export const LIT = /* glsl */ `
uniform vec4 uNear[${NEAREST}];   // where the small lights are, and how bright
uniform vec3 uNearTint[${NEAREST}];
vec3 plainDancing(vec3 spot, vec3 n, mat3 turn, float open) { return dancing(spot, n, turn, open); }
vec3 magicDancing(vec3 spot, vec3 n, mat3 turn, float open) {
  vec3 c = plainDancing(spot, n, turn, open);
  if (uMagic.x <= 0.0) return c;
  float s = clamp(-spot.z / ${(LENGTH / 2).toFixed(1)}, -1.0, 1.0);
  float outside = smoothstep(-0.12, -0.02, abs(spot.x) - shipHalf(s, spot.y)) + smoothstep(${(LENGTH / 2 - 0.4).toFixed(1)}, ${(LENGTH / 2 - 0.2).toFixed(1)}, abs(spot.z));
  c += vec3(0.05, 0.5, 0.62) * min(outside, 1.0) * exp(-max(spot.y, 0.0) * 1.7) * (0.55 - 0.45 * n.y) * 0.5;
  float free = smoothstep(0.08, 0.35, open);
  if (free > 0.0) for (int i = 0; i < ${NEAREST}; i++) {
    vec3 to = uNear[i].xyz - spot;
    float far2 = dot(to, to);
    c += uNearTint[i] * uNear[i].w * free * (0.25 + 0.75 * max(dot(n, to) * inversesqrt(far2), 0.0)) / (far2 + 0.25);
  }
  return c;
}
#define dancing magicDancing
`

export interface Spell {
  /** How much magic there is, 0 to 1. */
  much: number
  t: number
  /** The small lights nearest to the eyes: place on board and brightness, and their colours. */
  near: Float32Array
  tints: Float32Array
  /** Where the whale is over the sea, how close to the water, and how far its light reaches. */
  visitor: [number, number, number, number]
}

export function createSpell(context: Context) {
  const { gl } = context
  const spell: Spell = { much: 0, t: 0, near: new Float32Array(NEAREST * 4), tints: new Float32Array(NEAREST * 3), visitor: [0, 0, 0, 1] }
  const empty = gl.createVertexArray()
  let fine = true
  /** With smaller copies of itself, since waves mirror a wide piece of sky. */
  function make() {
    const [width, height] = fine ? [1536, 256] : [768, 128]
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RGBA16F, width, height)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const frame = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    return { texture, frame, width, height }
  }
  let sheet = make()

  /** Ribbons of light that hang from about 100 km high, seen from below. Heights and distances in hundreds of km. */
  const painter = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform vec4 uSheet;   // one over its size, time, steps
out vec4 colour;
${NOISE}
/** How bright the ribbons are at a place on the ground under them. The softer, the longer a step passes over. */
vec2 ribbons(vec2 p, float soft) {
  float t = uSheet.z, sum = 0.0, rays = 0.0;
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    // Folds that wander along each ribbon.
    float bend = 0.34 * sin(p.x * (0.9 + 0.17 * k) + t * 0.031 + k * 2.1) + 0.13 * sin(p.x * (2.7 + 0.5 * k) - t * 0.057 + k * 4.0) + 0.05 * sin(p.x * 7.3 + t * 0.09 + k);
    float off = p.y - (-3.1 + 1.65 * k + bend * (1.0 + 0.2 * k));
    float wide = 0.035 + 0.02 * k;
    float w = max(wide, soft);
    float lit = exp(-off * off / (w * w)) * wide / w;
    // One side fades slowly, as if it trailed.
    lit += 0.22 * exp(-max(off, 0.0) * 3.2) * step(0.0, off) * smoothstep(0.0, w, off);
    float along = 0.35 + 0.65 * smoothstep(0.25, 0.7, magicNoise(vec2(p.x * 0.55 - t * 0.012 + k * 17.0, t * 0.02 + k)));
    // Threads of light that run along it.
    float threads = magicNoise(vec2(p.x * 13.0 + t * 0.35 * (mod(k, 2.0) * 2.0 - 1.0), k * 9.0 + t * 0.12)) * 0.6 + magicNoise(vec2(p.x * 34.0 - t * 0.5, k * 5.0)) * 0.4;
    sum += lit * along * mix(0.35, 1.5, threads * threads);
    rays += lit * along;
  }
  return vec2(sum, rays);
}
void main() {
  vec2 at = gl_FragCoord.xy * uSheet.xy;
  float turn = at.x * 6.28318530718, up = at.y * at.y * 1.57079632679;
  vec3 d = vec3(sin(turn) * cos(up), sin(up), -cos(turn) * cos(up));
  // The curve of the earth keeps far curtains above the sea.
  float rise = max(d.y, 0.0) + 0.07;
  vec3 sum = vec3(0.0);
  int steps = int(uSheet.w);
  float each = 1.0 / float(steps);
  // Neighbours begin a little apart, or the steps would show as lines.
  float shift = 0.5 + 0.5 * (magicHash(gl_FragCoord.xy) - 0.5);
  for (int i = 0; i < steps; i++) {
    float h = (float(i) + shift) * each;
    float high = 1.0 + 1.7 * h * h;
    vec2 p = d.xz / rise * high;
    float soft = length(d.xz) / rise * 1.7 * 2.0 * h * each;
    vec2 got = ribbons(p, soft);
    // Sharp below and fading upwards, where another gas glows in another colour.
    float body = smoothstep(0.0, 0.1, h) * exp(-h * 3.1);
    // Real ones turn red up there. Violet suits a dream better.
    vec3 tint = mix(vec3(0.10, 1.0, 0.52), vec3(0.08, 0.55, 0.95), smoothstep(0.12, 0.45, h));
    tint = mix(tint, vec3(0.72, 0.22, 0.95), smoothstep(0.35, 0.85, h));
    tint = mix(vec3(0.95, 0.28, 0.62), tint, smoothstep(0.02, 0.13, h));
    sum += tint * body * mix(got.y, got.x, 0.85 - 0.3 * h);
  }
  // Far ones are seen through more of them, but through more air as well.
  sum *= each * 4.2 * min(1.0 / (rise + 0.25), 2.4) * smoothstep(0.0, 0.16, d.y + 0.03);
  colour = vec4(sum, 1.0);
}`)

  return {
    spell,
    /** The light of a sky with magic in it. */
    enchanted: (light: Light): Light => ({
      glsl: `${light.glsl}\n${ADDED}`,
      bind(p: Program) {
        light.bind(p)
        const { much, t } = spell
        bindTexture(gl, UNIT, sheet.texture)
        gl.uniform1i(p.at('uCurtains'), UNIT)
        gl.uniform4f(p.at('uMagic'), much, t % 5000, much * STRONG.mist, 1 - 0.6 * much)
        // They swell and fade a little, and everything with them.
        const breath = STRONG.fromAbove * much * (1 + 0.25 * Math.sin(t * 0.21) + 0.12 * Math.sin(t * 0.53))
        gl.uniform3f(p.at('uGlowAbove'), 0.25 * breath, 1.0 * breath, 0.8 * breath)
        gl.uniform3f(p.at('uGlowMist'), 0.035, 0.105, 0.13)
      },
    }),
    /** For the boat and the water around her, together with `LIT` and `GLOWING`. */
    bind(p: Program) {
      gl.uniform4fv(p.at('uNear'), spell.near)
      gl.uniform3fv(p.at('uNearTint'), spell.tints)
      gl.uniform4fv(p.at('uVisitor'), spell.visitor)
    },
    paint() {
      if (spell.much <= 0) return
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame)
      gl.viewport(0, 0, sheet.width, sheet.height)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      painter.use()
      gl.uniform4f(painter.at('uSheet'), 1 / sheet.width, 1 / sheet.height, spell.t % 5000, fine ? 34 : 18)
      gl.bindVertexArray(empty)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindVertexArray(null)
      bindTexture(gl, UNIT, sheet.texture)
      gl.generateMipmap(gl.TEXTURE_2D)
    },
    /** A coarser sky for weak graphics; false if it is coarse already. */
    lighten() {
      if (!fine) return false
      fine = false
      gl.deleteFramebuffer(sheet.frame)
      gl.deleteTexture(sheet.texture)
      sheet = make()
      return true
    },
  }
}
