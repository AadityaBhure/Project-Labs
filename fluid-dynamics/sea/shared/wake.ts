/*
 * Waves made by things in the water, on a square that travels with them.
 *
 * 'real'   Each wave length moves at its own true speed, as in deep water. Solved exactly in the
 *          Fourier domain, so it is stable at any time step (after Tessendorf's eWave, 2014).
 * 'simple' The ordinary wave equation: every wave moves at one speed. Far cheaper, but it cannot
 *          make a true ship's wake.
 *
 * A hull moves water aside: the surface rises where the hull arrives and falls where it leaves, by the
 * depth of hull that came or went. A boat at rest leaves the water flat. The wake follows from that alone.
 */

import { createFft } from './fft.ts'
import type { Context, Target } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram, createTarget } from './gl.ts'
import { DRAUGHT, STATIONS, WIDTH } from './hull.ts'
import { DEEP, GRAVITY } from './spectrum.ts'
import type { Patch } from './water.ts'

export interface Hull {
  x: number
  z: number
  /** Unit vector the bow points along. */
  dx: number
  dz: number
  length: number
  beam: number
  speed: number
  /** How hard the bow is hitting the water, 0 to 1. */
  slam: number
  /** Where water thrown by the bow lands on each side: x, z, radius, how much. */
  falls?: Float32Array
  /** Water the bow takes from beside it on each side this step: x, z, radius, cubic metres. It comes down at `falls`. */
  thrown?: Float32Array
  /** How deep the hull is at each cross-section, stern first. Resting depth if left out. */
  depths?: Float32Array
  /** Places at which the boat wants to know its own waves, x and z in turn, and the answers. */
  points?: Float32Array
  own?: Float32Array
  /** For a wake that churns, each of two propellers: x, z, how fast it sends its water astern, m/s, and how white that is. */
  wash?: Float32Array
}

export type WakeKind = 'real' | 'simple'

const SOURCES = /* glsl */ `
uniform sampler2D uState;
uniform ivec2 uShift;
uniform vec4 uSquare;   // corner x, corner z, cell size, cells
uniform vec4 uHull;     // x, z, bow direction
uniform vec4 uHullWas;  // the same one step ago
uniform float uDepths[${STATIONS}];
uniform float uDepthsWere[${STATIONS}];
uniform vec4 uShape;    // half length, half beam, -, time step
uniform vec4 uTap;      // x, z, radius, height
uniform vec2 uWorld;    // gravity, depth (0 for deep)
uniform vec4 uFalls[2];  // where the bow's water lands: x, z, radius, how white
uniform vec4 uThrown[2]; // where it was taken: x, z, radius, volume

vec4 before(ivec2 cell) {
  ivec2 at = cell + uShift;
  return any(lessThan(at, ivec2(0))) || any(greaterThanEqual(at, ivec2(int(uSquare.w)))) ? vec4(0.0) : texelFetch(uState, at, 0);
}
vec2 worldAt(ivec2 cell) { return uSquare.xy + (vec2(cell) + 0.5) * uSquare.z; }
${WIDTH}
/** Depth of hull here, softened over about one cell. */
float hullDepth(vec2 p, vec4 hull, float depths[${STATIONS}]) {
  vec2 d = p - hull.xy;
  float s = dot(d, hull.zw) / uShape.x;
  float soft = uSquare.z / uShape.x;
  if (abs(s) > 1.3) return 0.0;
  // Water behind a square stern is dragged along a little way before it closes in.
  float ends = smoothstep(-1.3, -0.8, s) * (1.0 - smoothstep(1.0 - soft, 1.0 + soft, s));
  float width = uShape.y * hullWidth(clamp(s, -1.0, 1.0), 2.2);
  float drawn = max(width, uSquare.z * 0.8);
  float across = abs(dot(d, vec2(-hull.w, hull.z)));
  float at = clamp((s + 1.0) * 0.5 * ${STATIONS}.0 - 0.5, 0.0, ${STATIONS - 1}.0);
  int i = min(int(at), ${STATIONS - 2});
  return mix(depths[i], depths[i + 1], at - float(i)) * ends * (width / drawn) * (1.0 - smoothstep(0.55, 1.05, across / drawn));
}
/** How far the hull lifts the water here in this step by pushing it aside. */
float displaced(vec2 p) { return hullDepth(p, uHull, uDepths) - hullDepth(p, uHullWas, uDepthsWere); }
float tapped(vec2 p) {
  float r = dot(p - uTap.xy, p - uTap.xy) / (uTap.z * uTap.z);
  return uTap.w * (1.0 - r) * exp(-r);  // adds no water overall
}
/** Water thrown by the bow is missing beside it and comes down further out. */
float poured(vec2 p) {
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    if (uThrown[i].w <= 0.0 || uFalls[i].w <= 0.0) continue;
    vec2 a = (p - uFalls[i].xy) / uFalls[i].z;
    vec2 b = (p - uThrown[i].xy) / uThrown[i].z;
    sum += uThrown[i].w * (exp(-dot(a, a)) / (uFalls[i].z * uFalls[i].z) - exp(-dot(b, b)) / (uThrown[i].z * uThrown[i].z)) / 3.14159;
  }
  return sum;
}
/** Waves reaching the edge fade out instead of coming back in on the other side. */
float edge(ivec2 cell) {
  vec2 d = min(vec2(cell), uSquare.w - 1.0 - vec2(cell)) / (uSquare.w * 0.1);
  float e = 1.0 - clamp(min(d.x, d.y), 0.0, 1.0);
  return 1.0 - 0.12 * e * e;
}`

/** Water thrown back by the propellers, only for boats that have them. */
const CHURNED = /* glsl */ `
uniform vec4 uWash[2];
uniform float uClock;
float chance(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
/** Boils that come up and go again, 0 to 1. */
float boils(vec2 p) {
  p = p * 0.8 + vec2(1.7, -1.1) * uClock;
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y);
}
/** How fast the water streams here, x and z, and how white it is. */
vec3 streaming(vec2 p) {
  vec3 sum = vec3(0.0);
  vec2 ahead = uHull.zw, side = vec2(-ahead.y, ahead.x);
  for (int i = 0; i < 2; i++) {
    vec4 w = uWash[i];
    float back = -dot(p - w.xy, ahead) * sign(w.z);
    if (w.w <= 0.0 || back < 0.0 || back > 40.0) continue;
    float across = dot(p - w.xy, side);
    // Going astern, it meets the hull and comes up along both her sides.
    if (w.z < 0.0) {
      float own = dot(w.xy - uHull.xy, side);
      across += own - sign(own) * (1.55 + 0.12 * back);
    }
    // A jet widens as it slows (Blaauw and van de Kaa, 1978).
    float wide = 0.4 + 0.12 * back;
    float strong = exp(-across * across / (wide * wide));
    sum.xy -= ahead * w.z * min(1.0, 3.6 / (back + 1.0)) * strong;
    sum.z += w.w * strong * smoothstep(0.6, 2.4, back) * exp(-max(back - 2.5, 0.0) / (1.5 + 0.8 * abs(w.z)));
  }
  return sum;
}`

const PUSH = (churns: boolean) => /* glsl */ `${SOURCES}${churns ? CHURNED : ''}
out vec4 state;  // height, potential, height added by the hull
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec2 p = worldAt(cell);
  vec4 was = before(cell);
  vec2 s = was.xy;
  // Water steeper than it can stand breaks, and the churning drains the wave: an eddy viscosity, as
  // coastal wave models use (Kennedy and others, 2000).
  float breaking = smoothstep(0.3, 0.7, length(was.zw));
  if (breaking > 0.0) {
    vec2 around = 0.25 * (before(cell + ivec2(1, 0)).xy + before(cell - ivec2(1, 0)).xy + before(cell + ivec2(0, 1)).xy + before(cell - ivec2(0, 1)).xy);
    s = mix(s, around, breaking * min(0.8, 4.0 * 0.7 * uShape.w / (uSquare.z * uSquare.z)));
  }
  s.x += tapped(p) + poured(p);${churns ? '\n  s.x += (boils(p * 1.3 + 40.0) - 0.5) * streaming(p).z * uShape.w * 0.6;' : ''}
  state = vec4(s * edge(cell), displaced(p), 0.0);
}`

const TURN = /* glsl */ `
uniform sampler2D uWaves;
uniform float uSize;
uniform float uDt;
uniform vec2 uWorld;
out vec4 result;
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  int N = textureSize(uWaves, 0).x;
  vec2 f = texelFetch(uWaves, here, 0).xy;
  vec2 g = texelFetch(uWaves, (N - here) % N, 0).xy;
  ivec2 n = here - N * ivec2(greaterThanEqual(here, ivec2(N / 2)));
  vec2 k = vec2(n) * 6.28318530718 / uSize;
  float len = length(k);
  if (len < 1e-6 || n.x == -N / 2 || n.y == -N / 2) { result = vec4(0.0); return; }
  // Height and potential travelled as one complex number; separate them again.
  vec2 h = 0.5 * vec2(f.x + g.x, f.y - g.y);
  vec2 p = 0.5 * vec2(f.y + g.y, g.x - f.x);
  // The hull pushes all the way down its sides, which hardly stirs waves shorter than it is deep.
  float deep = len * ${DRAUGHT};
  h += texelFetch(uWaves, here, 0).zw * (1.0 - exp(-deep)) / deep;
  float bottom = uWorld.y > 0.0 ? max(tanh(min(len * uWorld.y, 10.0)), 1e-3) : 1.0;
  float w = sqrt((uWorld.x * len + 7.4e-5 * len * len * len) * bottom);
  float c = cos(w * uDt);
  float s = sin(w * uDt);
  float calm = exp(-(0.004 * len * len + 0.02) * uDt) / float(N * N);
  vec2 h2 = (h * c + p * (len * bottom / w) * s) * calm;
  vec2 p2 = (p * c - h * (w / (len * bottom)) * s) * calm;
  result = vec4(h2.x - p2.y, h2.y + p2.x, -k.x * h2.y - k.y * h2.x, k.x * h2.x - k.y * h2.y);
}`

const SIMPLE = /* glsl */ `${SOURCES}
uniform float uSpeed;
out vec4 state;  // height, rate of rise
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec2 p = worldAt(cell);
  vec4 s = before(cell);
  float around = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1))[i];
    around += before(cell + o).x;
  }
  float rise = s.y + uShape.w * uSpeed * uSpeed * (around - 4.0 * s.x) / (uSquare.z * uSquare.z);
  rise *= 1.0 - 0.15 * uShape.w;
  state = vec4(vec2(s.x + rise * uShape.w + tapped(p) + poured(p) + displaced(p), rise) * edge(cell), 0.0, 0.0);
}`

const SHOW = (kind: WakeKind, churns: boolean) => /* glsl */ `${SOURCES}${churns ? CHURNED : ''}
uniform sampler2D uBefore;
uniform vec2 uChurn;  // speed 0 to 1, slam 0 to 1
out vec4 shown;       // height, slope x, slope z, foam
float old(ivec2 c) {
  ivec2 at = c + uShift;
  return any(lessThan(at, ivec2(0))) || any(greaterThanEqual(at, ivec2(int(uSquare.w)))) ? 0.0 : texelFetch(uBefore, at, 0).w;
}
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, cell, 0);
  ${kind === 'real'
    ? 'vec2 slope = s.zw;'
    : `ivec2 most = ivec2(int(uSquare.w) - 1);
  vec2 slope = vec2(texelFetch(uState, min(cell + ivec2(1, 0), most), 0).x - texelFetch(uState, max(cell - ivec2(1, 0), ivec2(0)), 0).x,
                    texelFetch(uState, min(cell + ivec2(0, 1), most), 0).x - texelFetch(uState, max(cell - ivec2(0, 1), ivec2(0)), 0).x) / (2.0 * uSquare.z);`}
  float dt = uShape.w;
  // Foam spreads a little as it fades.
  ${churns ? `// The wash carries it along. What is left of it long after is a pale trail.
  vec3 stream = streaming(worldAt(cell));
  vec2 from = vec2(cell) - stream.xy * dt / uSquare.z;
  vec2 part = fract(from);
  ivec2 at = ivec2(floor(from));
  float sw = old(at), se = old(at + ivec2(1, 0)), nw = old(at + ivec2(0, 1)), ne = old(at + ivec2(1, 1));
  float here = mix(mix(sw, se, part.x), mix(nw, ne, part.x), part.y);
  ` : 'float here = old(cell);\n  '}float near = 0.25 * (old(cell + ivec2(1, 0)) + old(cell - ivec2(1, 0)) + old(cell + ivec2(0, 1)) + old(cell - ivec2(0, 1)));
  float foam = mix(here, near, min(0.5, dt * 1.2)) * exp(-dt / ${churns ? 'mix(22.0, 7.0, smoothstep(0.15, 0.45, here))' : '7.0'});
  vec2 d = worldAt(cell) - uHull.xy;
  float along = dot(d, uHull.zw) / uShape.x;
  float across = abs(dot(d, vec2(-uHull.w, uHull.z))) / uShape.y;
  float stern = smoothstep(-1.5, -1.05, along) * (1.0 - smoothstep(-0.95, -0.7, along)) * (1.0 - smoothstep(0.35, 0.85, across));
  float bow = smoothstep(0.35, 0.7, along) * (1.0 - smoothstep(1.0, 1.25, along)) * (1.0 - smoothstep(0.7, 1.5, across));
  foam = max(foam, max(stern * uChurn.x * 0.95, bow * uChurn.y));${churns ? '\n  foam = max(foam, min(1.0, stream.z) * (0.4 + 0.75 * boils(worldAt(cell))));' : ''}
  for (int i = 0; i < 2; i++) {
    float away = distance(worldAt(cell), uFalls[i].xy) / max(uFalls[i].z, 0.01);
    foam = max(foam, uFalls[i].w * (1.0 - smoothstep(0.35, 1.0, away)));
  }
  // Water steeper than it can stand breaks.
  foam = max(foam, smoothstep(${kind === 'real' ? '0.3, 0.6' : '0.6, 1.2'}, length(slope)) * 0.8);
  shown = vec4(s.x, slope, foam);
}`

const NOTHING = new Float32Array(8)

const PROBE = /* glsl */ `
uniform sampler2D uShown;
uniform vec3 uCorner;  // corner, size
uniform vec2 uPoints[27];
out vec4 level;
void main() {
  level = textureLod(uShown, (uPoints[int(gl_FragCoord.x)] - uCorner.xy) / uCorner.z, 0.0);
}`

export interface Wake {
  /** Moves the square to follow the hull and advances the waves by dt. */
  step(dt: number, hull: Hull | null, centre: [number, number], world?: { gravity: number; depth: number }): Patch
  tap(x: number, z: number, radius?: number, height?: number): void
  clear(): void
  read(): Float32Array
  memory: number
  passes: number
  dispose(): void
}

/** With `churns`, the propellers of the hull stir up the water behind them. */
export function createWake(context: Context, kind: WakeKind, N: number, size: number, churns = false): Wake {
  const { gl, precise } = context
  const cell = size / N
  const working = precise ? gl.RGBA32F : gl.RGBA16F
  const real = kind === 'real'
  const fft = real ? createFft(context, N, 1, 1, working) : null
  const pair: [Target, Target] = fft?.targets ?? [createTarget(gl, N, N, working), createTarget(gl, N, N, working)]
  const first = createProgram(gl, FULLSCREEN, real ? PUSH(churns) : SIMPLE)
  const turn = real ? createProgram(gl, FULLSCREEN, TURN) : null
  const show = createProgram(gl, FULLSCREEN, SHOW(kind, churns))
  // The heights a boat asks for come back a frame or two later, so nothing ever waits for them.
  const probe = createProgram(gl, FULLSCREEN, PROBE)
  const probed = createTarget(gl, 27, 1, working)
  const answer = gl.createBuffer()
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, answer)
  gl.bufferData(gl.PIXEL_PACK_BUFFER, 27 * 16, gl.STREAM_READ)
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  const heard = new Float32Array(27 * 4)
  let asked: WebGLSync | null = null

  function listen(hull: Hull, x: number, z: number) {
    if (!hull.points || !hull.own) return
    if (asked) {
      if (gl.getSyncParameter(asked, gl.SYNC_STATUS) !== gl.SIGNALED) return
      gl.deleteSync(asked)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, answer)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, heard)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      hull.own.forEach((_, i, own) => (own[i] = heard[i * 4]))
    }
    probe.use()
    bindTexture(gl, 0, shown[latest].textures[0])
    gl.uniform1i(probe.at('uShown'), 0)
    gl.uniform3f(probe.at('uCorner'), x, z, size)
    gl.uniform2fv(probe.at('uPoints'), hull.points)
    gl.bindFramebuffer(gl.FRAMEBUFFER, probed.frame)
    gl.viewport(0, 0, 27, 1)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, answer)
    gl.readPixels(0, 0, 27, 1, gl.RGBA, gl.FLOAT, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    asked = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  }

  const shown = [createTarget(gl, N, N, gl.RGBA16F), createTarget(gl, N, N, gl.RGBA16F)]
  shown.forEach((t) => {
    // Rebuilt with smaller copies, so a distant wake does not shimmer.
    gl.deleteTexture(t.textures[0])
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(N) + 1, gl.RGBA16F, N, N)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    t.textures[0] = texture
  })
  let latest = 0
  let state = 1
  let origin: [number, number] | null = null
  /** The hull one step ago; it starts already in place, in still water. */
  let was: { at: [number, number, number, number]; depths: Float32Array } | null = null
  const resting = new Float32Array(STATIONS).fill(DRAUGHT)
  const taps: [number, number, number, number][] = []
  let clock = 0

  function draw(target: Target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
    gl.viewport(0, 0, N, N)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  return {
    memory: N * N * ((precise ? 16 : 8) * 2 + 16 * (4 / 3)),
    passes: real ? fft!.passes * 2 + 3 : 2,
    tap: (x, z, radius = 0.9, height = 0.5) => void taps.push([x, z, radius, height]),
    clear() {
      origin = null
      was = null
    },
    step(dt, hull, centre, world = { gravity: GRAVITY, depth: DEEP }) {
      const bottom = world.depth >= DEEP ? 0 : world.depth
      const corner: [number, number] = [Math.round((centre[0] - size / 2) / cell), Math.round((centre[1] - size / 2) / cell)]
      const shift = origin ? [corner[0] - origin[0], corner[1] - origin[1]] : [N * 2, 0]
      origin = corner
      const at: [number, number, number, number] = [hull?.x ?? 0, hull?.z ?? 0, hull?.dx ?? 1, hull?.dz ?? 0]
      const depths = hull ? (hull.depths ?? resting) : new Float32Array(STATIONS)
      was ??= { at, depths: depths.slice() }
      const tap = taps.shift() ?? [0, 0, 1, 0]
      clock = (clock + dt) % 1000
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      const common = (p: typeof first) => {
        p.use()
        gl.uniform1i(p.at('uState'), 0)
        gl.uniform2i(p.at('uShift'), shift[0], shift[1])
        gl.uniform4f(p.at('uSquare'), corner[0] * cell, corner[1] * cell, cell, N)
        gl.uniform4f(p.at('uHull'), ...at)
        gl.uniform4f(p.at('uHullWas'), ...was!.at)
        gl.uniform1fv(p.at('uDepths'), depths)
        gl.uniform1fv(p.at('uDepthsWere'), was!.depths)
        gl.uniform4f(p.at('uShape'), (hull?.length ?? 2) / 2, (hull?.beam ?? 1) / 2, 0, dt)
        gl.uniform2f(p.at('uWorld'), world.gravity, bottom)
        gl.uniform4fv(p.at('uFalls'), hull?.falls ?? NOTHING)
        gl.uniform4fv(p.at('uThrown'), hull?.thrown ?? NOTHING)
        gl.uniform4f(p.at('uTap'), ...(tap as [number, number, number, number]))
        if (!churns) return
        gl.uniform4fv(p.at('uWash'), hull?.wash ?? NOTHING)
        gl.uniform1f(p.at('uClock'), clock)
      }

      common(first)
      gl.uniform1f(first.at('uSpeed'), 4)
      bindTexture(gl, 0, pair[state].textures[0])
      draw(pair[1 - state])
      state = 1 - state
      if (fft && turn) {
        fft.run('forward', state as 0 | 1)
        turn.use()
        bindTexture(gl, 0, pair[state].textures[0])
        gl.uniform1i(turn.at('uWaves'), 0)
        gl.uniform1f(turn.at('uSize'), size)
        gl.uniform1f(turn.at('uDt'), dt)
        gl.uniform2f(turn.at('uWorld'), world.gravity, bottom)
        draw(pair[1 - state])
        state = 1 - state
        fft.run('inverse', state as 0 | 1)
      }

      common(show)
      gl.uniform2f(show.at('uChurn'), hull ? Math.min(1, hull.speed / 6) : 0, hull?.slam ?? 0)
      gl.uniform1i(show.at('uBefore'), 1)
      bindTexture(gl, 0, pair[state].textures[0])
      bindTexture(gl, 1, shown[latest].textures[0])
      latest = 1 - latest
      draw(shown[latest])
      bindTexture(gl, 0, shown[latest].textures[0])
      gl.generateMipmap(gl.TEXTURE_2D)
      was = { at, depths: depths.slice() }
      if (hull) listen(hull, corner[0] * cell, corner[1] * cell)
      return { texture: shown[latest].textures[0], x: corner[0] * cell, z: corner[1] * cell, size }
    },
    read() {
      const out = new Float32Array(N * N * 4)
      gl.bindFramebuffer(gl.FRAMEBUFFER, shown[latest].frame)
      gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, out)
      return out
    },
    dispose() {
      if (fft) fft.dispose()
      else pair.forEach((t) => t.dispose())
      shown.forEach((t) => t.dispose())
      probed.dispose()
      gl.deleteBuffer(answer)
      if (asked) gl.deleteSync(asked)
      ;[first, turn, show, probe].forEach((p) => p?.dispose())
    },
  }
}
