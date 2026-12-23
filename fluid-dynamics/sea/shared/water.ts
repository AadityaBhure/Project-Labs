/* Draws any Surface: same mesh, same light, same foam rule, so only the motion differs. */

import type { Context, Program } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram } from './gl.ts'
import { CURVE, SKY } from './light.ts'
import { measuredFoam, measuredSlope } from './spectrum.ts'
import type { Surface } from './surface.ts'

export interface View {
  eye: [number, number, number]
  yaw: number
  pitch: number
  /** Half the vertical angle of view, radians. */
  halfAngle: number
  width: number
  height: number
  viewProjection: Float32Array
}

/** A square of simulated ripples laid over the sea around something moving. */
export interface Patch {
  texture: WebGLTexture
  /** World position of its corner, and its side in metres. */
  x: number
  z: number
  size: number
}

const vertex = (surface: Surface) => /* glsl */ `
layout(location = 0) in vec3 aAt;   // offset from the viewer, vertex spacing
uniform mat4 uView;
uniform vec3 uEye;
uniform vec4 uPatch;
uniform sampler2D uRipples;
out vec2 vRest;
out vec3 vWorld;
flat out vec2 vSqueeze;
${surface.glsl}

void main() {
  vec2 rest = uEye.xz + aAt.xy;
  vec3 p = vec3(rest.x, 0.0, rest.y) + surfacePlace(rest, aAt.z);
  if (uPatch.z > 0.0) {
    vec2 q = (p.xz - uPatch.xy) / uPatch.z;
    if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) p.y += textureLod(uRipples, q, 0.0).x;
  }
  vec2 away = p.xz - uEye.xz;
  p.y -= dot(away, away) * ${CURVE};
  vRest = rest;
  vWorld = p;
  vSqueeze = surfaceSqueeze();
  gl_Position = uView * vec4(p, 1.0);
}`

const fragment = (surface: Surface) => /* glsl */ `
#define PIXELS
in vec2 vRest;
in vec3 vWorld;
flat in vec2 vSqueeze;
uniform vec3 uEye;
uniform float uHidden;     // slope of the ripples too small for any grid
uniform float uFoamLimit;  // standard deviations above average at which water breaks
uniform float uHeight;     // significant wave height
uniform vec4 uPatch;
uniform sampler2D uRipples;
out vec4 colour;
${SKY}
${surface.glsl}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec2 slope, squeeze;
  float lost;
  surfaceShape(vRest, slope, lost, squeeze);
  float churn = 0.0;
  if (uPatch.z > 0.0) {
    vec2 q = (vWorld.xz - uPatch.xy) / uPatch.z;
    if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) {
      vec4 ripple = texture(uRipples, q);
      slope += ripple.yz;
      churn = ripple.w;
    }
  }

  vec3 toEye = uEye - vWorld;
  float far = length(toEye);
  vec3 v = toEye / far;
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  // Facets turned away from the viewer are hidden by others in front, so lean them back.
  float facing = dot(n, v);
  if (facing < 0.02) { n = normalize(n + v * (0.02 - facing)); facing = 0.02; }

  float rough = clamp(lost + uHidden, 0.0005, 0.25);
  float sigma = sqrt(rough);
  // Average mirror strength of a rough sea: Bruneton, Neyret and Holzschuch, 2010.
  float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));

  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + sigma * 0.35;
  vec3 reflected = sky(normalize(r));

  // Sun glitter: the share of tiny facets tilted to mirror the sun (Beckmann).
  vec3 h = normalize(v + SUN);
  float nh = max(dot(n, h), 1e-3);
  float tan2 = (1.0 - nh * nh) / (nh * nh);
  float facets = exp(-tan2 / rough) / (3.14159 * rough * nh * nh * nh * nh);
  float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  vec3 glitter = SUNLIGHT * 2.6 * fresnel * facets / (4.0 * max(facing, 0.12)) * smoothstep(-0.05, 0.1, dot(n, SUN));

  // Light coming back out of the water, strongest through thin crests with the sun behind them.
  float crest = clamp(vWorld.y / max(uHeight, 0.3) + 0.35, 0.0, 1.4);
  float through = pow(max(dot(-v, SUN), 0.0), 3.0) * crest * pow(max(0.5 - 0.5 * dot(SUN, n), 0.0), 2.0);
  vec3 body = vec3(0.004, 0.022, 0.034) + vec3(0.012, 0.062, 0.062) * (0.42 * max(dot(n, SUN), 0.0) + 0.16 * crest)
            + vec3(0.03, 0.22, 0.19) * through * 1.6;

  vec3 c = mix(body, reflected, mirror) + min(glitter, vec3(3.0));

  // Foam covers the measured share of the sea. At a distance it blends by its likely cover rather
  // than flickering (after Dupuy and Bruneton, 2012).
  float limit = vSqueeze.x + uFoamLimit * sqrt(vSqueeze.y);
  float grain = noise(vRest * 1.7) * 0.6 + noise(vRest * 5.3) * 0.4 - 0.5;
  float width = sqrt(2.0 * (squeeze.y + 0.0018 * vSqueeze.y * 9.0));
  float x = (squeeze.x + grain * 0.55 * sqrt(vSqueeze.y) - limit) / width;
  float foam = 0.5 + 0.5 * sign(x) * sqrt(1.0 - exp(-x * x * 1.2732));
  if (churn > 0.01) {
    // Churned water starts as a white sheet and tears into lace as it fades.
    vec2 q = vWorld.xz;
    q += 0.35 * vec2(noise(q * 0.9), noise(q * 0.9 + 17.0));
    float lace = 0.55 * (1.0 - abs(2.0 * noise(q * 1.3) - 1.0)) + 0.3 * (1.0 - abs(2.0 * noise(q * 3.1 + 5.0) - 1.0)) + 0.15 * noise(q * 11.0);
    lace = mix(lace, 0.6, smoothstep(60.0, 200.0, far));
    foam = max(foam, smoothstep(1.02 - churn, 1.3 - churn * 0.9, lace) * (0.35 + 0.65 * churn));
  }
  vec3 white = vec3(0.62, 0.67, 0.71) * (0.62 + 0.5 * max(dot(n, SUN), 0.0));
  c = mix(c, white, foam * 0.88);

  c = mix(c, sky(vec3(-v.x, 0.0, -v.z)), 1.0 - exp(-pow(far / 9000.0, 1.4)));
  colour = vec4(finish(c), 1.0);
}`

const SKY_FRAGMENT = /* glsl */ `
uniform vec2 uSpan;
uniform vec2 uTurn;
uniform vec2 uSize;
out vec4 colour;
${SKY}
void main() {
  vec2 p = (gl_FragCoord.xy / uSize * 2.0 - 1.0) * uSpan;
  float cp = cos(uTurn.y), sp = sin(uTurn.y), cy = cos(uTurn.x), sy = sin(uTurn.x);
  vec3 d = normalize(vec3(p, -1.0));
  d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
  d = vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);
  vec3 c = sky(d) + SUNLIGHT * 30.0 * smoothstep(0.99996, 0.99998, dot(d, SUN));
  colour = vec4(finish(c), 1.0);
}`

const SECTORS = 32

/** Rings around the viewer: close together underfoot, far apart at the horizon. */
export function buildMesh(rings: number, perSector: number) {
  const across = SECTORS * perSector
  const nearest = 0.28
  const farthest = 16_000
  // r = a (e^(bi) - 1), with the first step `nearest` wide.
  let low = 1e-4
  let high = 1
  for (let i = 0; i < 60; i++) {
    const b = (low + high) / 2
    if ((nearest * (Math.exp(b * rings) - 1)) / (Math.exp(b) - 1) > farthest) high = b
    else low = b
  }
  const b = (low + high) / 2
  const radius = (i: number) => (nearest * (Math.exp(b * i) - 1)) / (Math.exp(b) - 1)
  const points = new Float32Array((rings + 1) * (across + 1) * 3)
  let p = 0
  for (let j = 0; j <= across; j++) {
    const angle = (j / across) * 2 * Math.PI
    for (let i = 0; i <= rings; i++) {
      const r = radius(i)
      points[p++] = r * Math.sin(angle)
      points[p++] = -r * Math.cos(angle)
      points[p++] = Math.max(radius(i + 1) - r, (r * 2 * Math.PI) / across)
    }
  }
  // Grouped by direction, so only the part in view need be drawn.
  const index = new Uint32Array(rings * across * 6)
  let q = 0
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < rings; i++) {
      const a = j * (rings + 1) + i
      const c = a + rings + 1
      index.set([a, c, a + 1, a + 1, c, c + 1], q)
      q += 6
    }
  }
  return { points, index, perSector: rings * perSector * 6 }
}

/** How many standard deviations above average leaves this share of a bell curve. */
export function tail(share: number): number {
  const p = Math.min(0.5, Math.max(1e-7, share))
  const t = Math.sqrt(-2 * Math.log(p))
  return t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3)
}

export function createWater(context: Context, detail: 'high' | 'low') {
  const { gl } = context
  const mesh = detail === 'high' ? buildMesh(260, 14) : buildMesh(170, 8)
  const array = gl.createVertexArray()
  gl.bindVertexArray(array)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, mesh.points, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  const empty = gl.createVertexArray()

  const background = createProgram(gl, FULLSCREEN, SKY_FRAGMENT)
  let program: Program | null = null
  let shown = ''

  return {
    draw(surface: Surface, view: View, wind: number, sharp: number, patch: Patch | null) {
      if (shown !== surface.glsl) {
        program?.dispose()
        program = createProgram(gl, vertex(surface), fragment(surface))
        shown = surface.glsl
      }
      const p = program!
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      p.use()
      gl.uniformMatrix4fv(p.at('uView'), false, view.viewProjection)
      gl.uniform3fv(p.at('uEye'), view.eye)
      gl.uniform1f(p.at('uHidden'), Math.max(0.002, measuredSlope(wind) - surface.resolvedSlope))
      gl.uniform1f(p.at('uFoamLimit'), tail(measuredFoam(wind)))
      gl.uniform1f(p.at('uHeight'), surface.waveHeight)
      surface.bind(p, 0, sharp)
      gl.uniform4f(p.at('uPatch'), patch?.x ?? 0, patch?.z ?? 0, patch?.size ?? 0, 0)
      gl.uniform1i(p.at('uRipples'), 5)
      if (patch) bindTexture(gl, 5, patch.texture)
      gl.bindVertexArray(array)

      const halfAcross = Math.atan((Math.tan(view.halfAngle) * view.width) / view.height)
      const steep = Math.abs(view.pitch) + view.halfAngle
      const sector = (2 * Math.PI) / SECTORS
      // Looking well down, the ground underfoot comes into view on every side.
      const reach = steep > 1.1 ? SECTORS / 2 : Math.ceil((halfAcross / Math.cos(Math.min(1.2, steep)) + 0.1) / sector) + 1
      const middle = Math.floor((-view.yaw / sector) % SECTORS)
      const total = Math.min(SECTORS, reach * 2 + 1)
      const first = (((middle - Math.floor(total / 2)) % SECTORS) + SECTORS) % SECTORS
      const one = Math.min(total, SECTORS - first)
      gl.drawElements(gl.TRIANGLES, one * mesh.perSector, gl.UNSIGNED_INT, first * mesh.perSector * 4)
      if (total > one) gl.drawElements(gl.TRIANGLES, (total - one) * mesh.perSector, gl.UNSIGNED_INT, 0)
      gl.bindVertexArray(empty)
      return ((total * mesh.perSector) / 3) | 0
    },
    /** Last, so it fills only what the water left uncovered. */
    drawSky(view: View) {
      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LEQUAL)
      gl.depthRange(1, 1)
      background.use()
      gl.bindVertexArray(empty)
      const t = Math.tan(view.halfAngle)
      gl.uniform2f(background.at('uSpan'), (t * view.width) / view.height, t)
      gl.uniform2f(background.at('uTurn'), view.yaw, view.pitch)
      gl.uniform2f(background.at('uSize'), gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.depthRange(0, 1)
    },
  }
}

export function lookFrom(eye: [number, number, number], yaw: number, pitch: number, width: number, height: number): View {
  const halfAngle = Math.min(0.62, Math.max(0.42, Math.atan((Math.tan(0.42) * height) / width)))
  const f = 1 / Math.tan(halfAngle)
  const near = 0.15
  const far = 20_000
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const right = [cy, 0, -sy]
  const up = [sy * sp, cp, cy * sp]
  const back = [sy * cp, -sp, cy * cp]
  const dot = (a: number[]) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]
  const sx = (f * height) / width
  const za = (far + near) / (near - far)
  const zb = (2 * far * near) / (near - far)
  const m = new Float32Array(16)
  for (let i = 0; i < 3; i++) {
    m[i * 4] = right[i] * sx
    m[i * 4 + 1] = up[i] * f
    m[i * 4 + 2] = back[i] * za
    m[i * 4 + 3] = -back[i]
  }
  m[12] = -dot(right) * sx
  m[13] = -dot(up) * f
  m[14] = -dot(back) * za + zb
  m[15] = dot(back)
  return { eye, yaw, pitch, halfAngle, width, height, viewProjection: m }
}
