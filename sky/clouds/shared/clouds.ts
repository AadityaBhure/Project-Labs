/*
 * Clouds over the finished sea and sky.
 *
 * The clouds in view are drawn anew in every frame, by front.ts. The sea also mirrors clouds that are not
 * in view, and all of them dim the daylight. For that, the whole sky is painted onto a small picture, a
 * strip each frame. Between two finished ones the light fades from the older to the newer, each carried
 * along by the wind.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN, startProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Light } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Colour } from '../../day-and-night/shared/air.ts'
import { luminance } from '../../day-and-night/shared/air.ts'
import type { Heavens } from '../../day-and-night/shared/heavens.ts'
import type { Sky } from '../../day-and-night/shared/skies.ts'
import { createRealSky } from '../../day-and-night/shared/skies.ts'
import { createField, MAP, REGIONS } from './field.ts'
import { AIM, createFront } from './front.ts'
import type { CloudSettings, Detail, Turning, Way } from './kinds.ts'
import { scalesOf } from './kinds.ts'
import { createSplitter, HAND } from './packed.ts'
import { createRays, RAYED, RAYS } from './rays.ts'
import type { Lie } from './shadows.ts'
import { LANDED, lieOf, LYING, SHADOWS } from './shadows.ts'
import { CLOUDS, paint, SHADE } from './shape.ts'

/**
 * The whole sky, for what the eye does not look at directly: reflections in the sea, and how much light comes
 * through. Painted a strip each frame, and moved with the wind in between.
 */
const WHOLE = { wide: 512, high: 128, frames: 48, steps: 32, sunSteps: 4, carry: 0.2 }
/** Light that the thickest haze takes away in a kilometre near the sea. */
const HAZIEST = 0.13
/** Size of the map that says how far clouds have moved since they were painted. */
const AROUND = [384, 96]

/**
 * Finds what the wind has carried to a direction since a picture was painted. Near cloud crosses the sky
 * faster than far cloud, so the picture remembers how far away its cloud was. Moving all of it by one
 * height would show it double when two pictures are blended.
 */
const SPOT = /* glsl */ `
vec2 spot(vec3 d, float high) {
  float rise = asin(clamp(d.y / length(d), 0.0, 1.0));
  return vec2(atan(d.x, -d.z) / 6.28318530718, (0.5 + sqrt(rise / 1.57079632679) * (high - 1.0)) / high);
}
/**
 * The sky laid flat, as far from the middle as the angle from straight up. Moves over the sky are kept this way,
 * because it is even everywhere: seen from above, small errors at the horizon would grow into streaks.
 */
vec2 flattened(vec3 d) {
  float side = length(d.xz);
  return d.xz * (atan(side, d.y) / max(side, 1e-6));
}
`
const FOLLOW = /* glsl */ `
${SPOT}
vec3 follow(sampler2D far, vec3 d, vec2 carried, vec2 up, vec2 size) {
  d = normalize(vec3(d.x, clamp(d.y, 0.0, 1.0), d.z));
  if (dot(carried, carried) < 1e-9) return d;
  // Start where low cloud would have been: it hides whatever high cloud is behind it.
  vec3 shift = vec3(carried.x, 0.0, carried.y);
  vec3 from = normalize(d * up.x / (d.y + 0.015) - shift);
  vec2 f;
  float lod = log2(size.x / 512.0) + 1.0;
  for (int i = 0; i < 3; i++) {
    f = textureLod(far, spot(from, size.y), max(lod - float(i), 0.0)).rg;
    // High cloud behind does not count here, or the search would jump between both.
    f *= 1.0 - smoothstep(0.55, 0.75, f.g * (from.y + 0.015) / (f.r * up.y + 1e-9));
    float near = (from.y + 0.015) / up.x;
    float t = (f.g + 0.004 * near) / (f.r + 0.004 * near * near);
    from = normalize(d * length(from * t + shift) - shift);
  }
  // No low cloud there: then it is high cloud, all of it at one height, unless low cloud was in front of that.
  float t = up.y / (d.y + 0.015);
  // Judged from a little around it, so that the change from one to the other lies clear of the cloud's edge.
  f = textureLod(far, spot(from, size.y), lod + 1.0).rg;
  if (f.r * t < 1.8 * f.g + 0.01 / t) {
    vec3 high = normalize(d * t - shift);
    f = textureLod(far, spot(high, size.y), lod).rg;
    if (f.r * t < 1.8 * f.g + 0.01 / t) return high;
  }
  return from;
}
`

type Start = ReturnType<typeof startProgram>
type Four = [number, number, number, number]

interface Picture {
  colour: WebGLTexture
  colourFrame: WebGLFramebuffer
  /** How much the cloud hides, over how far away it is squared, and over how far away it is. */
  far: WebGLTexture
  farFrame: WebGLFramebuffer
  /** For painting both at once. */
  frame: WebGLFramebuffer
  shade: WebGLTexture
  shadeFrame: WebGLFramebuffer
  lie: Lie
  /** How far the wind had carried things, and how much light was raised, when it was painted. */
  drift: [number, number]
  raise: number
  glow: number
  /** The height at which most of its cloud drifts past. */
  up: number
  /** The height of its high cloud. */
  high: number
}

/** What the air under the clouds is told in every frame. */
export interface Lighting {
  /** Lets a program look up the shadows of the clouds, with `landed` from shadows.ts. */
  bindShade(program: Program, unit: number): void
  /** Towards the sun or moon, its light, and light from all round under the clouds, as shown. */
  lamp: number[]
  beam: Colour
  around: Colour
  /** How bright white cloud is about now. */
  glow: number
  dt: number
  /** Tells a program all about the clouds. */
  bindClouds(program: Program): void
}

/** Something in the air between the clouds and the sea, such as rain and fog. */
export interface Between {
  /**
   * GLSL defining:
   *   vec3 aired(vec3 c, vec3 d)           what is left of a colour in the sky, seen from the sea
   *   vec3 flashed(vec4 c, vec3 d)         light that lightning adds to cloud
   *   float sunny()                        share of the sun's light that gets through to the viewer
   *   vec3 lightened                       skylight that lightning adds
   *   float hidden(vec3 d)                 how much of a star there is hidden, 0 to 1
   */
  glsl: string
  /** May use texture units 3 and 4. */
  bind(program: Program): void
  step(lighting: Lighting): void
}

/**
 * `between` puts something under the clouds. Clouds can then also turn from one sky into another without a
 * new start, by calling `turnTo` in every frame.
 */
export function createCloudySky(context: Context, start: { clouds: CloudSettings; way: Way; detail: Detail; turning?: Turning }, between?: Between) {
  const { gl } = context
  const first = between ? '#define CHANGING' : ''
  const real = createRealSky(context)
  const field = createField(context)

  // The finished sky under other names, so that clouds can be put in front of it.
  const clear = `
#define sky clearSky
#define beyond clearBeyond
#define finish clearFinish
#define reaching clearReaching
${real.light.glsl}
#undef sky
#undef beyond
#undef finish
#undef reaching
`
  const over = /* glsl */ `
#define SHADED
${clear}
uniform sampler2D uOld;
uniform sampler2D uNew;
uniform sampler2D uRays;  // haze under the clouds in every direction, and in view
uniform sampler2D uViewRays;
uniform sampler2D uShift; // where to look in each, against where it is now
uniform vec4 uFade;    // from old to new, how much brighter each should be now, softness of reflections
uniform vec3 uUnder;   // skylight under the clouds
uniform vec2 uEyes;    // how far eyes have opened, share of the sea in the sun
uniform vec2 uPictured;

${SPOT}
${AIM}
uniform sampler2D uFront; // the clouds in view, drawn anew in every frame
uniform float uFronted;
vec2 since(vec3 d, vec2 shift) {
  vec2 to = flattened(d) + shift;
  float rise = max(1.57079632679 - length(to), 0.0);
  return vec2(atan(to.x, -to.y) / 6.28318530718, (0.5 + sqrt(rise / 1.57079632679) * (uPictured.y - 1.0)) / uPictured.y);
}
/** Colours are blended as roots, weighted by how much the cloud hides. This turns them back. */
vec4 unrooted(vec4 c) { return vec4(c.rgb * c.rgb / max(c.a, 0.004), c.a); }
/** Colour of the clouds in a direction, and how much they hide. */
vec4 clouded(vec3 d, float lod) {
  d = normalize(vec3(d.x, clamp(d.y, 0.0, 1.0), d.z));
  vec4 shift = textureLod(uShift, spot(d, ${AROUND[1]}.0), 0.0);
  vec4 a = textureLod(uOld, since(d, shift.xy), lod), b = textureLod(uNew, since(d, shift.zw), lod);
  // Fading the roots looks even; fading the light itself would let bright cloud burst in over dark.
  return unrooted(mix(vec4(sqrt(a.rgb * a.a * uFade.y), a.a), vec4(sqrt(b.rgb * b.a * uFade.z), b.a), uFade.x));
}
/** The same for the eye. */
vec4 seen(vec3 d) {
  vec2 p = onScreen(d, uAim, uAimSpan);
  if (uFronted == 0.0 || p != clamp(p, vec2(0.0), vec2(1.0))) return clouded(d, 0.0);
  return unrooted(textureLod(uFront, p, 0.0));
}
${RAYED}
${LANDED}
${between ? between.glsl : /* glsl */ `
#define aired(c, d) (c)
#define flashed(c, d) (c).rgb
#define sunny() 1.0
#define lightened vec3(0.0)`}
vec3 sky(vec3 d) {
#ifdef UNDEVELOPED
  // With all of its light kept, the grain left from drawing the clouds would show in the sea as specks.
  vec4 c = clouded(d, max(uFade.w, 3.5));
#else
  vec4 c = clouded(d, uFade.w);
#endif
  // Waves mirror a wide piece of sky, so single rays blur in it.
  vec4 air = textureLod(uRays, spot(vec3(d.x, clamp(d.y, 0.0, 1.0), d.z), ${RAYS.high}.0), 2.0);
  return aired(rayed(clearSky(d) * (1.0 - c.a) + flashed(c, d), air), d);
}
vec3 beyond(vec3 d) {
  vec4 c = seen(d);
  vec4 air = uFronted == 0.0 ? vec4(0.0, 0.0, 0.0, 1.0) : textureLod(uViewRays, onScreen(d, uAim, uAimSpan), 0.0);
  return aired(rayed(clearBeyond(d) * (1.0 - c.a) + flashed(c, d), air), d);
}
float reaching(vec3 off) { return landed(off.xz * 0.001, 0.0) * sunny(); }
vec3 finish(vec3 c) { return clearFinish(c * uEyes.x); }
#define SKYLIGHT (uUnder + lightened)
`

  let { clouds, way, detail, turning } = start
  let pictures: Picture[] = []
  const splitter = createSplitter(gl)
  const handed = splitter.target(WHOLE.wide, WHOLE.high)
  const front = createFront(gl, clear, splitter, first)
  let painter: Program | null = null
  let shader: Program | null = null
  let painted = way
  /** Which picture is being painted, and which two are shown. */
  let [wet, older, newer] = [0, 1, 2]
  /** Strips painted so far, and into how many this round is cut. */
  let [strip, strips] = [0, 4]
  let ready = 0
  let hurry = true
  let hurried = true
  /** Whether the sky was changed since the last finished picture, and whether that one eases in. */
  let changed = true
  let eased = false
  let round = 0
  let shown = 1
  let fading = 1
  const wind = { map: [0, 0] as [number, number], age: 0 }
  /** The moment one round of painting belongs to. */
  let moment: { heavens: Heavens; raise: number; glare: Colour; above: Colour; below: Colour; lamp: number[]; beam: Colour } | null = null
  let heavens: Heavens | null = null
  let murk = 1
  /** Age of the clouds in the picture being painted. */
  let age = 0
  /** Where the wind had carried things in the last frame. */
  let before: [number, number] | null = null

  function texture(wide: number, high: number, levels: number, format: number, around: boolean) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, wide, high)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, around ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return [t, f] as const
  }
  function blur(p: Picture) {
    for (const t of [p.colour, p.far]) {
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.generateMipmap(gl.TEXTURE_2D)
    }
  }
  function prepare() {
    pictures = [0, 1, 2].map(() => {
      const [colour, colourFrame] = texture(WHOLE.wide, WHOLE.high, Math.log2(WHOLE.high) | 0, gl.RGBA16F, true)
      const [far, farFrame] = texture(WHOLE.wide, WHOLE.high, Math.log2(WHOLE.high) | 0, gl.RG16F, true)
      const frame = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, far, 0)
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
      const [shade, shadeFrame] = texture(SHADOWS, SHADOWS, 1, gl.RGBA8, false)
      return { colour, colourFrame, far, farFrame, frame, shade, shadeFrame, lie: lieOf([0, 1, 0], 1), drift: [0, 0], raise: 1, glow: 1, up: 1, high: 9 }
    })
    rebuild(way)
    front.rebuild(way, detail)
  }
  /** Programs for another way of drawing, while they are being made. */
  let coming: { way: Way; painter: Start; shader: Start } | null = null
  function rebuild(way: Way) {
    const flat = `${way === 'flat' ? '#define FLAT' : ''}\n${first}`
    const painter = startProgram(gl, FULLSCREEN, /* glsl */ `
uniform vec2 uPicture;
uniform float uMurk;   // light in the air under the clouds
uniform float uTry;
${HAND}
${clear}
${flat}
${CLOUDS}
${paint(way, WHOLE.steps, WHOLE.sunSteps)}
void main() {
  float round = (gl_FragCoord.x / uPicture.x) * 6.28318530718;
  float row = (gl_FragCoord.y - 0.5) / (uPicture.y - 1.0);
  float rise = max(row * row * 1.57079632679, 0.0006);
  vec3 d = vec3(cos(rise) * sin(round), sin(rise), -cos(rise) * cos(round));
  uvec2 q = uvec2(gl_FragCoord.xy);
  uint n = q.x * 1597334677u ^ q.y * 3812015801u ^ uint(uTry) * 2798796415u;
  n = (n ^ (n >> 15u)) * 2246822519u;
  vec4 colour = min(paint(d, float((n ^ (n >> 13u)) >> 8u) / 16777216.0), vec4(60000.0));
  hand(colour, nearness);
}`)
    const shader = startProgram(gl, FULLSCREEN, /* glsl */ `
out vec4 colour;
${flat}
${CLOUDS}
${LYING}
uniform vec2 uTo;
uniform vec4 uStretch;
${SHADE(way)}
void main() { colour = vec4(shadeAt(fromShade(gl_FragCoord.xy / ${SHADOWS}.0, uTo, uStretch))); }`)
    coming?.painter.drop()
    coming?.shader.drop()
    coming = { way, painter, shader }
  }
  /** Changes over to new programs once all of them are there. */
  function take(wait = false) {
    if (!wait && !(front.ready && (!coming || (coming.painter.ready() && coming.shader.ready())))) return
    front.take()
    if (!coming) return
    painter?.dispose()
    shader?.dispose()
    painter = coming.painter.finish()
    shader = coming.shader.finish()
    painted = coming.way
    coming = null
    again()
    front.turn()
  }
  function again() {
    strip = 0
    hurry = true
    changed = true
  }

  /** The height at which most of the cloud drifts past. */
  const height = () => (clouds.cover > 0.03 ? clouds.base + 0.35 * clouds.tall : clouds.highBase)
  const scales = () => (turning ? turning.scales[turning.here < 0.5 ? 0 : 1] : scalesOf(clouds))
  // Heaps are carved to a little less than their place on the map. This makes up for it.
  const filled = ({ cover, lumpy }: CloudSettings) => cover + 0.25 * lumpy * cover * (1 - cover)
  const lowOf = (c: CloudSettings): Four => [filled(c), c.base, c.tall, c.lumpy]
  /** The cover where it is most crowded, and between which regions the sky fills up, so that the whole comes to the same. */
  const crowdOf = (c: CloudSettings): [number, number, number] => {
    const cover = filled(c)
    const most = cover + 0.4 * c.grouped * (1 - cover)
    const empty = 1 - cover / most
    const soft = Math.max(0.001, Math.min(0.24, empty, 1 - empty))
    return [most, empty - soft, empty + soft]
  }
  const riseOf = (c: CloudSettings): [number, number] => [c.spread, Math.min(0.45 * c.tall, 0.6 * c.spread)]
  const highOf = (c: CloudSettings): Four => [c.high, c.highBase, c.kind, c.ragged]

  function bindClouds(p: Program, m = moment!, drift = pictures[wet].drift, old = age) {
    bindTexture(gl, 10, field.map, gl.TEXTURE_2D_ARRAY)
    bindTexture(gl, 11, field.billows, gl.TEXTURE_3D)
    bindTexture(gl, 12, real.through)
    gl.uniform1i(p.at('uMap'), 10)
    gl.uniform1i(p.at('uBillows'), 11)
    gl.uniform1i(p.at('uThrough'), 12)
    if (turning) {
      const { clouds: both, heading, come, soft, most, least } = turning
      gl.uniform4fv(p.at('uLows[0]'), both.flatMap(lowOf))
      gl.uniform2fv(p.at('uRises[0]'), both.flatMap(riseOf))
      gl.uniform3fv(p.at('uCrowds[0]'), both.flatMap(crowdOf))
      gl.uniform4fv(p.at('uHighs[0]'), both.flatMap(highOf))
      gl.uniform4f(p.at('uScales'), ...turning.scales[0], ...turning.scales[1])
      gl.uniform4f(p.at('uTurning'), ...heading, come, soft)
      gl.uniform2f(p.at('uEdges'), most, least)
      // Only skies that show anywhere count, or clear air would be searched for the clouds to come.
      const there = both.filter((c, i) => c.cover > 0.01 && (soft > 0 ? (i ? most > 0 : least < 1) : i ? come > 0 : come < 1))
      const top = (c: CloudSettings) => c.base + c.tall + Math.max(0, riseOf(c)[0] - riseOf(c)[1])
      gl.uniform2f(p.at('uBounds'), there.length ? Math.min(...there.map((c) => c.base)) : 1, there.length ? Math.max(...there.map(top)) : 0)
      gl.uniform3f(p.at('uAbout'), clouds.base, clouds.spread, clouds.tall)
    } else {
      gl.uniform2f(p.at('uScale'), ...scales())
      gl.uniform4f(p.at('uLow'), ...lowOf(clouds))
      gl.uniform2f(p.at('uRise'), ...riseOf(clouds))
      gl.uniform3f(p.at('uCrowd'), ...crowdOf(clouds))
      gl.uniform4f(p.at('uHigh'), ...highOf(clouds))
    }
    gl.uniform2fv(p.at('uDrift'), drift)
    gl.uniform1f(p.at('uAge'), old)
    gl.uniform3fv(p.at('uLamp'), m.lamp)
    gl.uniform3fv(p.at('uGlare'), m.glare)
    gl.uniform3fv(p.at('uAbove'), m.above)
    gl.uniform3fv(p.at('uBelow'), m.below)
  }

  // A light meter: what falls on the sea with and without the clouds. Read back late, so nothing waits for it.
  const meter = createProgram(gl, FULLSCREEN, /* glsl */ `
out vec4 colour;
${over}
void main() {
  int which = int(gl_FragCoord.x);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 96; i++) {
    float share = (float(i) + 0.5) / 96.0;
    float round = float(i) * 2.39996323;
    vec3 d = vec3(sqrt(share) * cos(round), sqrt(1.0 - share), sqrt(share) * sin(round));
    if (which == 0) sum += vec4(clearSky(d), 0.0);
    else if (which == 1) { vec4 c = clouded(d, log2(uPictured.x) - 6.0); sum += vec4(clearSky(d) * (1.0 - c.a) + c.rgb, c.a); }
    else sum += vec4(reaching(vec3(d.x, 0.0, d.z) * 17000.0), reaching(vec3(d.x, 0.0, d.z) * 700.0), 0.0, 0.0);
  }
  colour = sum / 96.0;
}`)
  // Following clouds takes several looks, so it is done once for the whole sky, not for every pixel shown.
  const [moves, movesFrame] = texture(AROUND[0], AROUND[1], 1, gl.RGBA16F, true)
  const mover = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uOldFar;
uniform sampler2D uNewFar;
uniform vec4 uCarried;
uniform vec4 uUp;      // the heights of low and high cloud in each
uniform vec2 uPictured;
out vec4 shift;
${FOLLOW}
void main() {
  float round = gl_FragCoord.x / ${AROUND[0]}.0 * 6.28318530718;
  float row = (gl_FragCoord.y - 0.5) / ${AROUND[1] - 1}.0;
  float rise = row * row * 1.57079632679;
  vec3 d = vec3(cos(rise) * sin(round), sin(rise), -cos(rise) * cos(round));
  vec2 a = flattened(follow(uOldFar, d, uCarried.xy, uUp.xy, uPictured)), b = flattened(follow(uNewFar, d, uCarried.zw, uUp.zw, uPictured));
  shift = vec4(a, b) - flattened(d).xyxy;
}`)
  function move() {
    const [a, b] = [pictures[older], pictures[newer]]
    gl.bindFramebuffer(gl.FRAMEBUFFER, movesFrame)
    gl.viewport(0, 0, AROUND[0], AROUND[1])
    mover.use()
    bindTexture(gl, 10, a.far)
    bindTexture(gl, 11, b.far)
    gl.uniform1i(mover.at('uOldFar'), 10)
    gl.uniform1i(mover.at('uNewFar'), 11)
    gl.uniform4f(mover.at('uCarried'), ...sinceThen(a), ...sinceThen(b))
    gl.uniform4f(mover.at('uUp'), a.up, a.high, b.up, b.high)
    gl.uniform2f(mover.at('uPictured'), WHOLE.wide, WHOLE.high)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  // The shadows as they are now: both pictures of them, each carried along by the wind, in one.
  const [shades, shadesFrame] = texture(SHADOWS, SHADOWS, Math.floor(Math.log2(SHADOWS)) + 1, gl.R8, false)
  let lie = lieOf([0, 1, 0], 1)
  const rays = createRays(gl, SPOT)
  const joiner = createProgram(gl, FULLSCREEN, /* glsl */ `
${LYING}
uniform sampler2D uOldShade;
uniform sampler2D uNewShade;
uniform vec2 uTo;
uniform vec4 uStretch;
uniform vec4 uTos;     // how each picture lies
uniform vec4 uOldStretch;
uniform vec4 uNewStretch;
uniform vec4 uCarried;
uniform float uShown;
out vec4 colour;
void main() {
  vec2 at = fromShade(gl_FragCoord.xy / ${SHADOWS}.0, uTo, uStretch);
  colour = vec4(mix(textureLod(uOldShade, onShade(at - uCarried.xy, uTos.xy, uOldStretch), 0.0).r, textureLod(uNewShade, onShade(at - uCarried.zw, uTos.zw, uNewStretch), 0.0).r, uShown));
}`)
  /** The height that light passes on its way down from the clouds, for how the shadows lie. */
  const passes = () => (clouds.cover > 0.01 ? clouds.base + 0.5 * clouds.spread : 0.5)
  function join() {
    const [a, b] = [pictures[older], pictures[newer]]
    lie = lieOf(lampNow(), passes())
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadesFrame)
    gl.viewport(0, 0, SHADOWS, SHADOWS)
    joiner.use()
    bindTexture(gl, 10, a.shade)
    bindTexture(gl, 11, b.shade)
    gl.uniform1i(joiner.at('uOldShade'), 10)
    gl.uniform1i(joiner.at('uNewShade'), 11)
    gl.uniform2fv(joiner.at('uTo'), lie.towards)
    gl.uniform4fv(joiner.at('uStretch'), lie.stretch)
    gl.uniform4f(joiner.at('uTos'), ...a.lie.towards, ...b.lie.towards)
    gl.uniform4fv(joiner.at('uOldStretch'), a.lie.stretch)
    gl.uniform4fv(joiner.at('uNewStretch'), b.lie.stretch)
    gl.uniform4f(joiner.at('uCarried'), ...sinceThen(a), ...sinceThen(b))
    gl.uniform1f(joiner.at('uShown'), shown)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindTexture(gl.TEXTURE_2D, shades)
    gl.generateMipmap(gl.TEXTURE_2D)
  }
  function bindShade(p: Program, unit: number) {
    bindTexture(gl, unit, shades)
    gl.uniform1i(p.at('uShade'), unit)
    gl.uniform2fv(p.at('uShadeTo'), lie.towards)
    gl.uniform4fv(p.at('uShadeStretch'), lie.stretch)
  }
  /** Rays ease in and out with the clouds. After a jump in time they start again from none. */
  const airy = { haze: 0, under: clouds.base, roof: clouds.base + 1 }
  function shine(soon: number) {
    airy.haze += (HAZIEST * clouds.rays * Math.min(1, clouds.cover / 0.1) - airy.haze) * soon
    airy.under += (clouds.base - airy.under) * soon
    airy.roof += (clouds.base + 0.5 + 0.7 * clouds.spread + 0.1 * clouds.tall - airy.roof) * soon
    if (!front.picture) return
    const m = lit()
    rays.draw(shades, lie, { lamp: m.lamp, beam: m.beam, around: m.above.map((v, c) => 0.45 * v * now.sky[c]), ...airy }, front, pictures[newer].far)
  }

  const [, dial] = texture(3, 1, 1, gl.RGBA16F, false)
  const pocket = gl.createBuffer()
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pocket)
  gl.bufferData(gl.PIXEL_PACK_BUFFER, 48, gl.STREAM_READ)
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  let waiting: WebGLSync | null = null
  const read = new Float32Array(12)
  /** Share of clear skylight and of direct light that gets under the clouds; `now` eases towards `then`. */
  const then = { sky: [1, 1, 1] as Colour, sun: 1, wide: 1, cover: 0 }
  const now = { sky: [1, 1, 1] as Colour, sun: 1, wide: 1, eyes: 1 }

  /** How bright white cloud is about now, as shown. */
  function glow() {
    const h = heavens!
    const bySun = real.air.direct(Math.max(0.5, h.sunTrue)).map((v, c) => v * Math.min(1, Math.exp((h.sunTrue - 0.5) * 0.8)) + real.air.direct(h.moonHeight)[c] * h.moonlight) as Colour
    return real.raise * (luminance(real.fromSky) / Math.PI + 0.1 * luminance(bySun))
  }
  /** Pictures painted a moment ago keep up with the light, also when time jumps from day to night. */
  const brighter = (p: Picture) => Math.min(3, glow() / p.glow)

  /** How far the wind has come since a picture was painted. */
  const sinceThen = (p: Picture): [number, number] => [wind.map[0] - p.drift[0], wind.map[1] - p.drift[1]]

  const bindOver = (p: Program) => {
    real.light.bind(p)
    const [a, b] = [pictures[older], pictures[newer]]
    const units: [string, number, WebGLTexture][] = [['uOld', 10, a.colour], ['uNew', 11, b.colour], ['uRays', 13, rays.whole], ['uShift', 14, moves], ['uFront', 15, front.picture ?? moves]]
    for (const [name, unit, t] of units) {
      bindTexture(gl, unit, t)
      gl.uniform1i(p.at(name), unit)
    }
    // Nothing that shows the sky itself also asks for shadows on the sea, so these two can share a place.
    if (p.at('uViewRays')) {
      bindTexture(gl, 12, rays.front)
      gl.uniform1i(p.at('uViewRays'), 12)
    } else bindShade(p, 12)
    rays.bind(p)
    gl.uniform4f(p.at('uFade'), shown, brighter(a), brighter(b), Math.log2(WHOLE.wide / 256))
    between?.bind(p)
    front.aim(p)
    gl.uniform1f(p.at('uFronted'), front.picture ? 1 : 0)
    const sky = real.fromSky
    const by = real.raise / Math.PI
    // The fixed sky's own light, which the sea's colours were chosen for.
    gl.uniform3f(p.at('uUnder'), (sky[0] * by * now.sky[0]) / 0.42, (sky[1] * by * now.sky[1]) / 0.5, (sky[2] * by * now.sky[2]) / 0.6)
    gl.uniform2f(p.at('uEyes'), now.eyes, now.wide)
    gl.uniform2f(p.at('uPictured'), WHOLE.wide, WHOLE.high)
  }
  const light: Light = { glsl: over, bind: bindOver }

  function readMeter() {
    if (waiting) {
      const state = gl.clientWaitSync(waiting, 0, 0)
      if (state === gl.TIMEOUT_EXPIRED) return
      gl.deleteSync(waiting)
      waiting = null
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pocket)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, read)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      if (!read.every(Number.isFinite)) return
      then.sky = [0, 1, 2].map((c) => Math.min(8, read[4 + c] / Math.max(read[c], 1e-6))) as Colour
      then.cover = read[7]
      then.wide = read[8]
      then.sun = read[9]
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, dial)
    gl.viewport(0, 0, 3, 1)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    meter.use()
    bindOver(meter)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pocket)
    gl.readPixels(0, 0, 3, 1, gl.RGBA, gl.FLOAT, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    waiting = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  }
  const luxNow = (share: { sky: Colour; sun: number }) => {
    const clearLight = luminance(real.fromSky)
    const under = luminance(real.fromSky.map((v, c) => v * share.sky[c]) as Colour)
    return { sky: real.above * (clearLight > 0 ? under / clearLight : 1), sun: real.straight * share.sun }
  }

  /** High clouds stay in the sun until it is well below the horizon. */
  const bySunNow = () => heavens!.sunTrue > -4.8
  /** Towards the sun or moon, without the bending of its light near the sea. */
  function lampNow() {
    const h = heavens!
    const angle = ((bySunNow() ? h.sunTrue : h.moonHeight) * Math.PI) / 180
    const at = bySunNow() ? h.sun : h.moon
    const flat = Math.hypot(at[0], at[2]) || 1
    return [(at[0] / flat) * Math.cos(angle), Math.sin(angle), (at[2] / flat) * Math.cos(angle)]
  }

  /** The light clouds are in now. */
  function lit(): NonNullable<typeof moment> {
    const h = heavens!
    const bySun = bySunNow()
    const by = real.raise * (bySun ? 1 : h.moonlight)
    const lampFlat = bySun ? h.sunTrue : h.moonHeight
    const sky = real.fromSky.map((v) => (v * real.raise) / Math.PI) as Colour
    const beam = real.air.direct(lampFlat).map((v) => v * by) as Colour
    const falls = Math.max(0, Math.sin((lampFlat * Math.PI) / 180))
    return {
      heavens: h, raise: real.raise,
      lamp: lampNow(),
      glare: [by, by, by],
      beam,
      above: sky,
      below: [0, 1, 2].map((c) => (0.055 * (beam[c] * falls * now.wide + sky[c] * Math.PI * now.sky[c])) / Math.PI) as Colour,
    }
  }
  /** Freezes the light that this round of painting will use. */
  function pose() {
    moment = lit()
    pictures[wet].drift = [...wind.map]
    pictures[wet].lie = lieOf(moment.lamp, passes())
    age = wind.age
    pictures[wet].raise = real.raise
    pictures[wet].glow = glow()
    pictures[wet].up = height()
    pictures[wet].high = clouds.highBase
  }

  function startAtGap() {
    const [near] = scales()
    // The gaps come back with every repeat of the map. Start from the one with the best view.
    let [to, best] = [[0, 0], -Infinity]
    const size = MAP / near
    const repeats = Array.from({ length: Math.ceil(REGIONS / size) }, (_, i) => i)
    for (const gap of field.gaps) {
      for (const at of repeats.flatMap((i) => repeats.map((j) => [(gap[0] + i) * size, (gap[1] + j) * size]))) {
        // Most visits begin facing south-west, where the sun is in the afternoon: a full side and an empty one look best.
        const side = (way: number) => {
          const looks = [8, 14, 22].flatMap((far) => [0.2, 0.5].map((turn) => field.crowded((at[0] + far * Math.sin(-2.36 + way * turn)) / REGIONS, (at[1] - far * Math.cos(-2.36 + way * turn)) / REGIONS)))
          return looks.reduce((a, b) => a + b) / looks.length
        }
        const [left, right] = [side(-1), side(1)]
        const score = Math.abs(left - right) - 2 * Math.abs((left + right) / 2 - 0.47) - 0.3 * Math.abs(field.crowded(at[0] / REGIONS, at[1] / REGIONS) - 0.5)
        if (score > best) [to, best] = [at.map((v) => -v), score]
      }
    }
    // Pictures already painted move along, so they stay where they are seen.
    for (const p of pictures) p.drift = [p.drift[0] + to[0] - wind.map[0], p.drift[1] + to[1] - wind.map[1]]
    wind.map = [to[0], to[1]]
    before = null
  }

  function stepBetween(dt: number) {
    const m = lit()
    const falls = Math.max(0, m.lamp[1])
    between!.step({
      bindShade, lamp: m.lamp, beam: m.beam, glow: glow(), dt,
      around: m.above.map((v, c) => v * now.sky[c] + (0.45 * m.beam[c] * falls * now.wide) / Math.PI) as Colour,
      bindClouds: (p) => bindClouds(p, m, wind.map, wind.age),
    })
  }

  /** What was light a moment ago, to tell when time jumps. */
  let lately: { lamp: number[]; raise: number } | null = null
  function drawFront(view: View) {
    const m = lit()
    if (lately) {
      const turned = m.lamp[0] * lately.lamp[0] + m.lamp[1] * lately.lamp[1] + m.lamp[2] * lately.lamp[2]
      if (turned < 0.9994 || Math.abs(Math.log(m.raise / lately.raise)) > 0.15) {
        front.turn()
        airy.haze = 0
      }
    }
    lately = m
    const came: [number, number] = before ? [wind.map[0] - before[0], wind.map[1] - before[1]] : [0, 0]
    before = [...wind.map]
    front.step({
      view, moved: came, glow: glow(), changing: turning?.pace,
      bind(p) {
        real.light.bind(p)
        bindClouds(p, m, wind.map, wind.age)
        gl.uniform1f(p.at('uMurk'), murk)
      },
    })
  }

  prepare()
  startAtGap()

  const cloudy: Sky = {
    light,
    // Stars go out behind clouds: to them, cloud is a sky too bright to shine through.
    starlight: { glsl: `${over}\nvec3 starSky(vec3 d) { vec4 c = seen(d); return clearSky(d) * exp(min(9.0 * c.a, 30.0))${between ? ' * exp(9.0 * hidden(d))' : ''}; }\n#define sky starSky\n`, bind: bindOver },
    get lux() {
      const { sky, sun } = luxNow(now)
      return sky + sun
    },
    get candelas() {
      return real.candelas
    },
    detail: real.detail,
    update(h, night, pixel) {
      real.update(h, night, pixel)
      heavens = h
    },
  }

  return {
    sky: cloudy,
    /** Share of the sky that clouds hide, as metered. */
    get hidden() {
      return then.cover
    },
    /** Share of the sea around that lies in the clouds' shadow. */
    get shaded() {
      return 1 - then.wide
    },
    /** Light on the open sea nearby, clouds and all, against the same sea without clouds. */
    get dimmed() {
      const { sky, sun } = luxNow({ sky: now.sky, sun: now.wide })
      return (sky + sun) / Math.max(1e-9, real.above + real.straight)
    },
    /** Pixels in the picture of the clouds in view. */
    get size() {
      return front.size
    },
    /** Whether the way of drawing last asked for is in use. */
    get settled() {
      return !coming && front.settled
    },
    get way() {
      return way
    },
    get detail() {
      return detail
    },
    /** For clouds with something between them and the sea: how things stand in this frame. `here` is the sky around the viewer. */
    turnTo(next: Turning, here: CloudSettings) {
      turning = next
      clouds = here
    },
    /** `fresh` starts from a gap between the clouds, so the first look is not from under one. */
    change(next: CloudSettings, fresh = false) {
      clouds = next
      if (fresh) startAtGap()
      again()
      front.turn()
    },
    redraw(nextWay: Way, nextDetail: Detail) {
      if (nextWay === way && nextDetail === detail) return
      if (nextWay !== way) rebuild(nextWay)
      way = nextWay
      detail = nextDetail
      front.rebuild(way, detail)
    },
    /** One frame's worth of painting. `moved` is how many seconds passed in the sky, `dt` in the room. */
    step(moved: number, dt: number, blows: [number, number], view: View) {
      // Only a first picture that nobody waited for has to stop here until its programs are made.
      take(!painter)
      const carried = (Math.hypot(blows[0], blows[1]) * moved) / 1000
      wind.map[0] += (blows[0] * moved) / 1000
      wind.map[1] += (blows[1] * moved) / 1000
      // Clouds change as slowly as real ones. When time is sped up they change faster too, but far less
      // than the clock, or they would seem to boil away.
      wind.age += Math.sqrt(moved * dt)

      const soon = 1 - Math.exp(-dt / 0.6)
      for (let c = 0; c < 3; c++) now.sky[c] += (then.sky[c] - now.sky[c]) * soon
      now.sun += (then.sun - now.sun) * soon
      now.wide += (then.wide - now.wide) * soon
      const under = luxNow({ sky: now.sky, sun: now.wide })
      // Days of rain are far darker than any cloud alone makes them, and eyes get used to that.
      const open = ((real.above + 0.12 * real.straight) / Math.max(1e-9, under.sky + 0.12 * under.sun)) ** (between ? 0.86 : 0.72)
      now.eyes += (Math.min(6, Math.max(0.6, open)) - now.eyes) * soon
      murk = 0.25 * now.wide + 0.75 * Math.min(1, luminance(now.sky))

      // When time jumps, start again with the new light; when it races, paint in fewer strips.
      if (moment && heavens) {
        const next = lampNow()
        const turned = moment.lamp[0] * next[0] + moment.lamp[1] * next[1] + moment.lamp[2] * next[2]
        if (turned < 0.9994 || Math.abs(Math.log(real.raise / moment.raise)) > 0.15) {
          if (hurried) hurry = true
          else again()
        }
      }

      if (strip === 0) {
        pose()
        hurried = hurry
        const quick = Math.round(WHOLE.frames / 4)
        strips = hurry ? (changed ? quick : 2 * quick) : WHOLE.frames
        // Clouds seen from a new side look different, so they should not be carried far between two pictures.
        strips = Math.min(strips, Math.max(Math.round(WHOLE.frames / 6), Math.round(WHOLE.carry / Math.max(carried, 1e-6))))
        if (painted === 'flat') strips = Math.min(strips, 16)
        if (eased && ready > 1) strips = 36
        round++
        hurry = false
      }
      const target = pictures[wet]
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, handed.frame)
      gl.viewport(0, 0, WHOLE.wide, WHOLE.high)
      const [left, right] = [strip, strip + 1].map((s) => Math.round((s * WHOLE.wide) / strips))
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(left, 0, right - left, WHOLE.high)
      painter!.use()
      real.light.bind(painter!)
      bindClouds(painter!)
      gl.uniform2f(painter!.at('uPicture'), WHOLE.wide, WHOLE.high)
      gl.uniform1f(painter!.at('uMurk'), murk)
      gl.uniform1f(painter!.at('uTry'), round)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
      splitter.split(handed.texture)
      // The shadows on the sea, by the same strips.
      const [from, to] = [strip, strip + 1].map((s) => Math.round((s * SHADOWS) / strips))
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.shadeFrame)
      gl.viewport(0, 0, SHADOWS, SHADOWS)
      gl.scissor(0, from, SHADOWS, to - from)
      shader!.use()
      bindClouds(shader!)
      gl.uniform2fv(shader!.at('uTo'), target.lie.towards)
      gl.uniform4fv(shader!.at('uStretch'), target.lie.stretch)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disable(gl.SCISSOR_TEST)
      strip++
      fading = Math.min(1, fading + 1 / strips)
      // A sky that was just changed eases in; otherwise the fade is even, so that drifting looks even.
      shown = eased ? fading * fading * (3 - 2 * fading) : fading

      if (strip >= strips) {
        blur(target)
        ;[older, newer] = [ready ? newer : wet, wet]
        wet = [0, 1, 2].find((i) => i !== older && i !== newer)!
        ready++
        eased = changed && !hurry
        if (eased) changed = false
        strip = 0
        fading = ready > 1 ? 0 : 1
        shown = fading
      }
      move()
      join()
      if (between) stepBetween(dt)
      drawFront(view)
      shine(soon)
      if (strip === 0 || strip === Math.floor(strips / 2)) readMeter()
    },
  }
}

