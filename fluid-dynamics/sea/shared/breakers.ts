/*
 * What happens at a breaking crest. The spectral sea is a smooth sheet that only squeezes; here, where
 * it is squeezed too hard, the crest is thrown forward down its own front, carries a roll of
 * tumbling foam, and tosses water into the air.
 *
 * Two parts, both on the graphics card:
 *   the roll   a square of sea around the viewer holding how thick the tumbling water is and how far
 *              the crest leans, carried along at the speed of the wave
 *   the spray  clusters of drops that leave those crests, fly under gravity and air drag, and end
 *              where they meet the water again
 */

import { TALL } from './foam.ts'
import type { Context, Program, Target } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram, createTarget } from './gl.ts'
import type { Light } from './light.ts'
import { lightOf } from './light.ts'
import type { Surface } from './surface.ts'
import type { View } from './water.ts'

export interface Roll {
  texture: WebGLTexture
  x: number
  z: number
  size: number
}

export interface BreakerSettings {
  /** Unit direction most waves travel. */
  heading: [number, number]
  wind: [number, number]
  gravity: number
  sharp: number
  /** Share of the sea to be breaking at any moment. */
  cover: number
  /** How far crests are thrown forward, 1 as designed. */
  curl: number
  /** How much spray, 1 as designed. */
  spray: number
}

/** Cell of the roll, m. Finer than the foam gains nothing: the drawn mesh is no finer. */
const CELL = 0.45

/** Speed of a breaking wave from its height: waves break at a height near 0.08 of their length. */
const SPEED = /* glsl */ `
float breakerSpeed(float gravity, float height) { return 1.41 * sqrt(gravity * height); }`

const ROLL = (surface: Surface) => /* glsl */ `
${surface.glsl}
${SPEED}
uniform sampler2D uBefore;
uniform sampler2D uLimits;
uniform vec3 uAt;       // corner, cell
uniform vec4 uWas;      // corner a step ago, size, 1 at the very start
uniform vec2 uHeading;
uniform vec3 uStep;     // step, gravity, curl
uniform float uWaves;   // height of the sea
${TALL}
out vec4 roll;          // how fully it breaks, lean x, lean z, height of the breaking wave
void main() {
  vec2 p = uAt.xy + gl_FragCoord.xy * uAt.z;
  // Looked at over a metre and a half, so that only waves worth the name spill.
  vec3 bend = surfaceBend(p, 1.5);
  float least = 1.0 + 0.5 * (bend.x + bend.y) - sqrt(0.25 * (bend.x - bend.y) * (bend.x - bend.y) + bend.z * bend.z);
  // The crest lies across the direction in which the water is squeezed most.
  float turn = 0.5 * atan(2.0 * bend.z, bend.x - bend.y) + 1.5707963;
  vec2 way = vec2(cos(turn), sin(turn));
  if (dot(way, uHeading) < 0.0) way = -way;
  float limit = texelFetch(uLimits, ivec2(0), 0).x;
  float crest = max(surfacePlace(p, 1.5).y, 0.0);
  least += spared(crest, uWaves);
  float breaking = (1.0 - smoothstep(limit - 0.08, limit, least)) * smoothstep(0.1, 0.45, crest);
  float high = 1.7 * crest;
  vec4 want = vec4(1.0, way * 0.42 * crest * uStep.z, high) * breaking;
  // Tumbling water travels with its wave and takes a moment to gather and to settle.
  vec4 old = vec4(0.0);
  vec2 from = (p - way * breakerSpeed(uStep.y, high) * uStep.x - uWas.xy) / uWas.z;
  if (uWas.w < 0.5 && all(greaterThan(from, vec2(0.0))) && all(lessThan(from, vec2(1.0)))) old = textureLod(uBefore, from, 0.0);
  roll = mix(old, want, 1.0 - exp(-uStep.x / (want.w > old.w ? 0.22 : 0.4)));
}`

/** Moves the limit at which water breaks until the wanted share of the sea is breaking. */
const BALANCE = /* glsl */ `
uniform sampler2D uRoll;
uniform sampler2D uLimits;
uniform vec3 uAim;  // share wanted, step, 1 at the very start
uniform float uQuick;
out vec4 limits;
void main() {
  vec4 was = texelFetch(uLimits, ivec2(0), 0);
  if (uAim.z > 0.5) { limits = vec4(0.45, 0.0, 0.0, 1.0); return; }
  if (uQuick > 0.5) was.y = 0.0;
  float share = textureLod(uRoll, vec2(0.5), 20.0).x;
  float off = clamp(log(uAim.x / max(share, 1e-6)), -2.5, 1.5);
  float rate = min(uAim.y, 0.1) * mix(0.01, 0.2, exp(-was.y / 5.0));
  limits = vec4(clamp(was.x + off * rate, 0.0, 0.9), was.y + uAim.y, share, 1.0);
}`

const RANDOM = /* glsl */ `
uvec3 mixed(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 random(uvec3 v) { return vec3(mixed(v) >> 8u) / 16777216.0; }`

/** Mist is told from drops by its size; it hangs in the air and goes where the wind goes. */
const KINDS = /* glsl */ `
const float MIST = 0.3;
float lifeOf(float size, float chance) { return size > MIST ? 1.1 + 2.2 * chance : 4.0; }`

const FLY = (surface: Surface) => /* glsl */ `
${surface.glsl}
${SPEED}
${RANDOM}
${KINDS}
uniform sampler2D uPlaces;
uniform sampler2D uSpeeds;
uniform sampler2D uRoll;
uniform vec3 uRollAt;   // corner, size
uniform vec2 uFocus;
uniform vec4 uStep;     // step, gravity, amount, count of steps
uniform vec2 uWind;
layout(location = 0) out vec4 place;  // where, age
layout(location = 1) out vec4 speed;  // velocity, size
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  place = texelFetch(uPlaces, cell, 0);
  speed = texelFetch(uSpeeds, cell, 0);
  float dt = uStep.x;
  if (dt <= 0.0) return;
  vec3 own = random(uvec3(cell, 7u));
  if (place.w >= 0.0 && speed.w > 0.0) {
    bool mist = speed.w > MIST;
    // Air drag, from the speed at which such drops fall when it balances their weight.
    float falls = mist ? 0.5 : 4.0 + 5.0 * own.x;
    float drag = uStep.y / falls;
    vec3 air = vec3(uWind.x, 0.0, uWind.y) * (mist ? 0.75 + 0.3 * own.y : 0.6);
    speed.xyz = (speed.xyz + dt * (vec3(0.0, -uStep.y, 0.0) + drag * air)) / (1.0 + drag * dt);
    place.xyz += speed.xyz * dt;
    place.w += dt;
    vec2 rest = place.xz - surfacePlace(place.xz, 1.0).xz;
    rest = place.xz - surfacePlace(rest, 1.0).xz;
    vec3 water = surfacePlace(rest, 1.0);
    if (place.w > lifeOf(speed.w, own.z) || place.y < water.y - 0.15) place.w = -1.0;
    return;
  }
  place.w = -1.0;
  speed.w = 0.0;
  // Waiting drops look for a breaking crest, most often close to the viewer.
  for (uint i = 0u; i < 4u; i++) {
    uvec3 key = uvec3(cell, uint(uStep.w) * 4u + i);
    vec3 a = random(key);
    float far = uRollAt.z * 0.48 * pow(a.x, 0.65);
    vec2 rest = uFocus + far * vec2(cos(6.2832 * a.y), sin(6.2832 * a.y));
    vec2 q = (rest - uRollAt.xy) / uRollAt.z;
    if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) continue;
    vec4 roll = textureLod(uRoll, q, 0.0);
    // Water is tossed only where the crest tumbles in earnest.
    float force = smoothstep(0.45, 0.95, roll.x) * min(1.0, 0.3 + 0.35 * roll.w);
    if (a.z > 0.4 * force * uStep.z * dt * 60.0) continue;
    vec3 b = random(key + 101u);
    vec3 c = random(key + 211u);
    float lean = length(roll.yz);
    vec2 way = lean > 1e-4 ? roll.yz / lean : normalize(uWind + 1e-4);
    float wave = breakerSpeed(uStep.y, roll.w);
    float rise = sqrt(uStep.y * roll.w);
    float blow = length(uWind) / 20.0;
    bool mist = b.x < clamp(0.004 + 0.017 * blow * blow * blow, 0.0, 0.04);
    place = vec4(vec3(rest.x, 0.0, rest.y) + surfacePlace(rest, 0.5) + vec3(roll.y, roll.w * 0.11 * b.y, roll.z), 0.0);
    vec2 aside = vec2(-way.y, way.x) * (c.x - 0.5);
    speed.xz = way * wave * (0.7 + 0.45 * b.z) + aside * wave * 0.45;
    speed.y = rise * (mist ? 0.1 + 0.45 * c.y : 0.12 + 0.75 * c.y * c.y);
    // Fewer are spent far away, so each stands for more water there.
    float share = 1.0 + far / 14.0;
    speed.w = mist ? (0.4 + 0.5 * c.z) * min(share, 2.0) : min(MIST - 0.05, (0.018 + 0.06 * c.z * c.z * c.z) * min(1.0, 0.45 + roll.w * 0.4) * share);
    return;
  }
}`

/** Drops are looked after in rows of this many. */
const ROW = 16

/** Which rows have a drop in the air. */
const BUSY = /* glsl */ `
uniform sampler2D uPlaces;
out vec4 busy;
void main() {
  ivec2 row = ivec2(gl_FragCoord.xy);
  float any = 0.0;
  for (int i = 0; i < ${ROW}; i++) any = max(any, step(0.0, texelFetch(uPlaces, ivec2(row.x * ${ROW} + i, row.y), 0).w));
  busy = vec4(any);
}`

const DRAW_VERTEX = /* glsl */ `
layout(location = 0) in uint aRow;
${RANDOM}
${KINDS}
uniform sampler2D uPlaces;
uniform sampler2D uSpeeds;
uniform mat4 uView;
uniform vec3 uLens;  // height over width, zoom, half the height in pixels
uniform vec3 uEye;
out vec2 vAt;
flat out vec4 vKind; // chance, strength, tear, 1 for mist
out vec3 vWay;
void main() {
  int across = textureSize(uPlaces, 0).x;
  int drop = int(aRow) * ${ROW} + gl_InstanceID % ${ROW};
  ivec2 cell = ivec2(drop % across, drop / across);
  vec4 place = texelFetch(uPlaces, cell, 0);
  vec4 speed = texelFetch(uSpeeds, cell, 0);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vAt = corner;
  vKind = vec4(0.0);
  vWay = vec3(0.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (place.w < 0.0 || speed.w <= 0.0) return;
  float chance = random(uvec3(cell, 7u)).z;
  bool mist = speed.w > MIST;
  float age = place.w / lifeOf(speed.w, chance);
  float size = speed.w * (mist ? 1.0 + 1.8 * age : 1.0 + 1.6 * min(place.w, 1.2));
  vec4 at = uView * vec4(place.xyz, 1.0);
  // Mist fades out before it could cover the screen, and what cannot be seen is not drawn at all.
  float near = mist ? smoothstep(4.0, 14.0, at.w) : smoothstep(1.2, 4.0, at.w);
  if (near <= 0.0 || abs(at.x) > at.w * 1.2 + 2.0) return;
  // Drops blur along their path for as long as a camera's shutter is open.
  vec4 was = uView * vec4(place.xyz - speed.xyz * (mist ? 0.0 : 0.022), 1.0);
  vec2 path = (at.xy / at.w - was.xy / max(was.w, 0.2)) * vec2(1.0 / uLens.x, 1.0) * at.w / uLens.y * 0.5;
  float along = length(path);
  vec2 way = along > 1e-5 ? path / along : vec2(1.0, 0.0);
  float least = 0.8 * at.w / (uLens.y * uLens.z);
  float drawn = max(size, least);
  vec2 off = way * corner.x * (drawn + min(along, size * 3.0)) + vec2(-way.y, way.x) * corner.y * drawn;
  float shown = near * (size * size) / (drawn * drawn);
  if (shown < 0.01) return;
  at.xy += off * uLens.y * vec2(uLens.x, 1.0);
  gl_Position = at;
  float strength = mist ? 0.12 * (1.0 - age) * smoothstep(0.0, 0.12, age) : 0.95 * smoothstep(0.0, 0.05, place.w) * (1.0 - smoothstep(1.4, 3.0, place.w));
  vKind = vec4(chance, strength * shown, min(1.0, place.w * 0.8), mist ? 1.0 : 0.0);
  vWay = place.xyz - uEye;
}`

const drawFragment = (light: Light) => /* glsl */ `
in vec2 vAt;
flat in vec4 vKind;
in vec3 vWay;
out vec4 colour;
${light.glsl}
float dots(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p) - 0.5;
  vec3 h = fract(sin(vec3(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)), dot(i, vec2(419.2, 371.9)))) * 43758.5453);
  return smoothstep(0.32 * h.z + 0.12, 0.05, length(f - (h.xy - 0.5) * 0.6));
}
void main() {
  float r = dot(vAt, vAt);
  if (vKind.w < 0.5) {
    // Ragged outlines, different for each.
    r *= 1.35 + 0.35 * sin(vAt.x * 3.1 + vKind.x * 40.0) + 0.3 * sin(vAt.y * 4.7 + vAt.x * 2.0 + vKind.x * 97.0);
  }
  if (r > 1.0) discard;
  float soft = (1.0 - r) * (1.0 - r);
  float cover = soft;
  if (vKind.w < 0.5) {
    // Not one drop but a clot of water that tears into many.
    vec2 p = vAt * 2.6 + vKind.x * 91.0;
    float many = max(dots(p), dots(p * 1.9 + 7.0));
    cover = mix(min(1.0, soft * 1.5), many * (1.0 - r), smoothstep(0.02, 0.45, vKind.z) * step(length(fwidth(vAt)), 0.6));
  }
  // Drops pass light on, so spray glows when the sun is behind it.
  float ahead = max(dot(normalize(vWay), SUN), 0.0);
  vec3 light = SKYLIGHT * vec3(0.42, 0.50, 0.58) + SUNLIGHT * reaching(vWay) * (0.30 + 0.9 * pow(ahead, 5.0));
  light *= vKind.w > 0.5 ? 0.8 : 0.66 + 0.34 * vKind.x;
#ifdef VEILED
  light = veil(light, vWay);
#endif
  colour = vec4(finish(light), cover * vKind.y);
}`

export function createBreakers(context: Context, options: { cells: number; drops: number }) {
  const { gl } = context
  const lit = lightOf(context)
  const N = options.cells
  const size = N * CELL
  const rolls = [0, 1].map(() => {
    const target = createTarget(gl, 1, 1, gl.RGBA16F)
    gl.deleteTexture(target.textures[0])
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(N) + 1, gl.RGBA16F, N, N)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    target.textures[0] = texture
    return target
  })
  const limits = [0, 1].map(() => createTarget(gl, 1, 1, context.precise ? gl.RGBA32F : gl.RGBA16F))
  const balance = createProgram(gl, FULLSCREEN, BALANCE)
  let quick = 0
  // Places in the world need full precision. Without it there is no spray, only the roll.
  const across = context.precise ? options.drops : 0
  const flights: Target[] = across ? [0, 1].map(() => createTarget(gl, across, across, gl.RGBA32F, 2)) : []
  for (const f of flights) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.frame)
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, -1])
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0])
  }
  const painter = createProgram(gl, DRAW_VERTEX, drawFragment(lit))

  // Most drops are waiting for a crest to break, so only the rows in use are drawn. Asking the graphics card
  // which those are takes a frame or two; a drop is still fading in by then.
  const rowsWide = across / ROW
  const every = Uint32Array.from({ length: rowsWide * across }, (_, i) => i)
  const finder = across ? createProgram(gl, FULLSCREEN, BUSY) : null
  const found = across ? createTarget(gl, rowsWide, across, gl.RGBA8) : null
  const answer = new Uint8Array(every.length * 4)
  const pockets = across ? [0, 1, 2, 3].map(() => ({ buffer: gl.createBuffer(), asked: null as WebGLSync | null, at: 0 })) : []
  for (const { buffer } of pockets) {
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, answer.length, gl.STREAM_READ)
  }
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  const inUse = gl.createVertexArray()
  const rowList = gl.createBuffer()
  gl.bindVertexArray(inUse)
  gl.bindBuffer(gl.ARRAY_BUFFER, rowList)
  gl.bufferData(gl.ARRAY_BUFFER, every, gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 0, 0)
  gl.vertexAttribDivisor(0, ROW)
  gl.bindVertexArray(null)
  let rows = every.length
  let heard = -1

  function listRows(list: Uint32Array) {
    rows = list.length
    if (!rows) return
    gl.bindBuffer(gl.ARRAY_BUFFER, rowList)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, list)
  }
  function askRows() {
    const free = pockets.find((p) => !p.asked)
    if (!free) return
    finder!.use()
    bindTexture(gl, 0, flights[flight].textures[0])
    gl.uniform1i(finder!.at('uPlaces'), 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, found!.frame)
    gl.viewport(0, 0, rowsWide, across)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, free.buffer)
    gl.readPixels(0, 0, rowsWide, across, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    free.asked = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    free.at = steps
  }
  function hearRows() {
    let best: (typeof pockets)[number] | null = null
    for (const p of pockets) {
      if (!p.asked || gl.clientWaitSync(p.asked, 0, 0) === gl.TIMEOUT_EXPIRED) continue
      gl.deleteSync(p.asked)
      p.asked = null
      if (p.at > heard && p.at > (best?.at ?? -1)) best = p
    }
    if (best) {
      heard = best.at
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, best.buffer)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, answer)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      listRows(every.filter((i) => answer[i * 4] > 0))
    } else if (steps - heard > 6 && rows < every.length) listRows(every)
  }
  const empty = gl.createVertexArray()
  let roller: Program | null = null
  let flyer: Program | null = null
  let built = ''
  let latest = 0
  let flight = 0
  let steps = 0
  let was: [number, number] | null = null

  function prepare(surface: Surface) {
    if (built === surface.glsl) return
    roller?.dispose()
    flyer?.dispose()
    roller = createProgram(gl, FULLSCREEN, ROLL(surface))
    flyer = across ? createProgram(gl, FULLSCREEN, FLY(surface)) : null
    built = surface.glsl
  }

  return {
    prepare,
    memory: N * N * 8 * 2 * (4 / 3) + across * across * 64,
    /** After a change of sea, the limit may move quickly again. */
    unsettle() {
      quick = 1
    },
    step(surface: Surface, dt: number, eye: [number, number], s: BreakerSettings): Roll {
      prepare(surface)
      const corner: [number, number] = [Math.round((eye[0] - size / 2) / CELL) * CELL, Math.round((eye[1] - size / 2) / CELL) * CELL]
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.bindVertexArray(empty)
      balance.use()
      bindTexture(gl, 0, rolls[latest].textures[0])
      bindTexture(gl, 1, limits[latest].textures[0])
      gl.uniform1i(balance.at('uRoll'), 0)
      gl.uniform1i(balance.at('uLimits'), 1)
      gl.uniform3f(balance.at('uAim'), Math.max(1e-6, s.cover), dt, was ? 0 : 1)
      gl.uniform1f(balance.at('uQuick'), quick)
      quick = 0
      gl.bindFramebuffer(gl.FRAMEBUFFER, limits[1 - latest].frame)
      gl.viewport(0, 0, 1, 1)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      const r = roller!
      r.use()
      surface.bind(r, 0, s.sharp)
      gl.uniform1i(r.at('uBefore'), 3)
      gl.uniform1i(r.at('uLimits'), 4)
      bindTexture(gl, 3, rolls[latest].textures[0])
      bindTexture(gl, 4, limits[1 - latest].textures[0])
      gl.uniform3f(r.at('uAt'), corner[0], corner[1], CELL)
      gl.uniform4f(r.at('uWas'), was?.[0] ?? 0, was?.[1] ?? 0, size, was ? 0 : 1)
      gl.uniform2f(r.at('uHeading'), ...s.heading)
      gl.uniform1f(r.at('uWaves'), surface.waveHeight)
      gl.uniform3f(r.at('uStep'), dt, s.gravity, s.curl)
      latest = 1 - latest
      gl.bindFramebuffer(gl.FRAMEBUFFER, rolls[latest].frame)
      gl.viewport(0, 0, N, N)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      was = corner
      bindTexture(gl, 0, rolls[latest].textures[0])
      gl.generateMipmap(gl.TEXTURE_2D)

      if (flyer && dt > 0) {
        flyer.use()
        surface.bind(flyer, 0, s.sharp)
        gl.uniform1i(flyer.at('uPlaces'), 3)
        gl.uniform1i(flyer.at('uSpeeds'), 4)
        gl.uniform1i(flyer.at('uRoll'), 5)
        bindTexture(gl, 3, flights[flight].textures[0])
        bindTexture(gl, 4, flights[flight].textures[1])
        bindTexture(gl, 5, rolls[latest].textures[0])
        gl.uniform3f(flyer.at('uRollAt'), corner[0], corner[1], size)
        gl.uniform2f(flyer.at('uFocus'), ...eye)
        gl.uniform4f(flyer.at('uStep'), dt, s.gravity, s.spray, steps++ % 1e6)
        gl.uniform2f(flyer.at('uWind'), ...s.wind)
        flight = 1 - flight
        gl.bindFramebuffer(gl.FRAMEBUFFER, flights[flight].frame)
        gl.viewport(0, 0, across, across)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        askRows()
      }
      return { texture: rolls[latest].textures[0], x: corner[0], z: corner[1], size }
    },
    /** Last, over everything solid. */
    draw(view: View) {
      if (!across) return
      hearRows()
      if (!rows) return
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      painter.use()
      lit.bind(painter)
      bindTexture(gl, 0, flights[flight].textures[0])
      bindTexture(gl, 1, flights[flight].textures[1])
      gl.uniform1i(painter.at('uPlaces'), 0)
      gl.uniform1i(painter.at('uSpeeds'), 1)
      gl.uniformMatrix4fv(painter.at('uView'), false, view.viewProjection)
      gl.uniform3f(painter.at('uLens'), view.height / view.width, 1 / Math.tan(view.halfAngle), view.height / 2)
      gl.uniform3fv(painter.at('uEye'), view.eye)
      gl.bindVertexArray(inUse)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rows * ROW)
      gl.bindVertexArray(empty)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
    /** For checks: the roll, and the drops' places and speeds. */
    read() {
      const roll = new Float32Array(N * N * 4)
      gl.bindFramebuffer(gl.FRAMEBUFFER, rolls[latest].frame)
      gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, roll)
      const drops = [0, 1].map((i) => {
        const out = new Float32Array(across * across * 4)
        if (!across) return out
        gl.bindFramebuffer(gl.FRAMEBUFFER, flights[flight].frame)
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + i)
        gl.readPixels(0, 0, across, across, gl.RGBA, gl.FLOAT, out)
        gl.readBuffer(gl.COLOR_ATTACHMENT0)
        return out
      })
      return { roll, places: drops[0], speeds: drops[1] }
    },
    dispose() {
      ;[...rolls, ...limits, ...flights, found].forEach((t) => t?.dispose())
      ;[roller, flyer, painter, balance, finder].forEach((p) => p?.dispose())
      for (const { buffer, asked } of pockets) {
        gl.deleteBuffer(buffer)
        if (asked) gl.deleteSync(asked)
      }
      gl.deleteBuffer(rowList)
      ;[empty, inUse].forEach((a) => gl.deleteVertexArray(a))
    },
  }
}
