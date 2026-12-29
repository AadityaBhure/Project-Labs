/*
 * What the pastimes add to the picture: the chain down to the anchor, playing cards on their tray, the open logbook,
 * and steam from what is hot. Fish are drawn by fishing/shared/draw.ts. Everything is placed from the viewer's eye.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'
import { DEPTHS } from '../../../fluid-dynamics/sea/shared/water.ts'
import { outdoors } from '../../fishing/shared/draw.ts'
import { PROBED } from '../../switches-and-objects/shared/probes.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import { SHADE, SHADOW } from '../../walking-on-deck/shared/ship.ts'

type Hollow = NonNullable<Context['hollow']>

/** Free while the ship is not being drawn, which binds its own picture there again. */
const UNIT = 1
/** Rings of the chain: how far apart, how long and wide, and how thick the iron is. */
export const LINK = { pitch: 0.03, long: 0.0215, wide: 0.0145, iron: 0.0048 }
const LINKS = 420
export const QUADS = 160
const QUAD = 13
const PUFFS = 48

/** A picture that changes: whoever draws on it sets `changed`. */
export interface Sheet {
  canvas: HTMLCanvasElement
  changed: boolean
}
/** Something flat on a tray: its middle across, along and above it, how it is turned, its size, and its place in the picture. */
export interface Flat {
  x: number
  y: number
  z: number
  turn: number
  wide: number
  tall: number
  /** Left, top, width and height, each 0 to 1. */
  from: [number, number, number, number]
  /** How much of it covers what is below, and 1 for something that only darkens. */
  cover?: number
  shadow?: boolean
}
/** Where a flat thing lies: its middle, right, up as one reads it, and the way it faces. In the world. */
export interface Lies {
  at: Vector
  right: Vector
  up: Vector
  face: Vector
}
export interface Puff {
  at: Vector
  size: number
  thick: number
  seed: number
}
export interface Shown {
  chain: { points: Vector[]; long: number; paid: number } | null
  cards: { lies: Lies; flats: Flat[]; sheet: Sheet } | null
  /** `open`: 0 shut, 1 lying flat. */
  book: { lies: Lies; open: number; sheet: Sheet } | null
  puffs: Puff[]
  /** Light from probes.ts for what is held, and at the steam, and the ship's lamps. */
  here: Float32Array
  hot: Float32Array
  lamps: Float32Array
}

/** The open book: how wide a page is, how tall, and how thick the paper of one side. */
export const PAGE = { wide: 0.153, tall: 0.234, thick: 0.0085 }
const [ACROSS, SHEETS] = [14, 6]

export function createDrawing(context: Context) {
  const { gl } = context
  let programs: { chain: Program; flat: Program; book: Program; steam: Program } | null = null

  function start() {
    if (programs) return programs
    const light = lightOf(context)
    const common = `${outdoors(light)}
uniform vec3 uEyeAt;       // the eye on the boat, whose shadow falls on what is near
uniform mat3 uOnBoat;
${SHADE}
${SHADOW}
float sunny(vec3 way) { return unshaded(shadeAt(way * uOnBoat + uEyeAt, uOnBoat) - vec3(0.0, 0.0, 0.0008)) * reaching(way); }`
    const chain = createProgram(gl, /* glsl */ `
layout(location = 0) in vec3 aPlace;    // on a ring whose middle is 0: along, across, out
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aAt;       // of this ring, from the eye
layout(location = 3) in vec4 aWay;      // which way the chain runs, and which ring this is
uniform mat4 uView;
uniform float uPixel;
uniform float uSea;
out vec3 vWay, vNormal;
out float vUnder;
flat out float vSeed;
void main() {
  vec3 z = aWay.xyz, x = normalize(cross(abs(z.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), z)), y = cross(z, x);
  // Every other ring lies across its neighbours.
  float a = aWay.w * 1.5708 + 0.5 + 0.22 * sin(aWay.w * 12.9);
  vec3 side = x * cos(a) + y * sin(a), out_ = y * cos(a) - x * sin(a);
  vNormal = normalize(z * aNormal.x + side * aNormal.y + out_ * aNormal.z);
  vec3 at = aAt + z * aPlace.x + side * aPlace.y + out_ * aPlace.z;
  vec4 seen = uView * vec4(at, 1.0);
  at += vNormal * max(0.0, 0.5 * uPixel * seen.w - ${(LINK.iron / 2).toFixed(5)});
  seen = uView * vec4(at, 1.0);
  vUnder = 0.0;
  if (at.y < uSea && uSea < 0.0) {
    // Seen through the surface, which the depth buffer already holds.
    vec3 top = at * (uSea / at.y);
    vUnder = length(at - top);
    vec4 there = uView * vec4(top * 0.985, 1.0);
    seen.z = there.z / there.w * seen.w;
  }
  vWay = at;
  vSeed = aWay.w;
  gl_Position = seen;
}`, /* glsl */ `
in vec3 vWay, vNormal;
in float vUnder;
flat in float vSeed;
out vec4 colour;
${common}
void main() {
  vec3 v = -normalize(vWay), n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  float facing = max(dot(n, v), 0.02);
  // Zinc, dull and a little uneven.
  float worn = dice(vec3(vSeed, 1.0, 2.0));
  vec3 paint = mix(vec3(0.42, 0.43, 0.43), vec3(0.33, 0.27, 0.22), 0.35 * worn);
  float rough = 0.42 + 0.15 * worn;
  float shine = sunny(vWay);
  vec3 beam = SUNLIGHT * 1.55 * shine;
  vec3 r = reflect(-v, n), h = normalize(v + SUN);
  float nh = max(dot(n, h), 0.0), a = rough * rough, d = nh * nh * (a * a - 1.0) + 1.0;
  vec3 c = paint * (allAround(r, rough) * 0.8 + skylit(n) * 0.35 + lamplit(vWay) * 0.8) + beam * max(dot(n, SUN), 0.0) * paint * min(12.0, 0.2 + a * a / (d * d) * 0.25 / max(0.15, facing));
  float cover = 1.0;
  if (vUnder > 0.0) {
    float mirror = 0.02 + 0.98 * pow(1.0 - max(v.y, 0.0), 5.0);
    c = c * exp(-vUnder * vec3(0.5, 0.13, 0.09)) + SKYLIGHT * vec3(0.004, 0.03, 0.04) * min(1.0, vUnder);
    cover = 0.85 * exp(-vUnder * 0.55) * (1.0 - mirror);
  }
  if (cover < 0.01) discard;
  colour = vec4(airy(c, vWay), cover);
}`)
    const legible = /* glsl */ `
/** Whoever reads in a dim room holds the paper to the light. */
vec3 legible(vec3 light) { return light * (1.0 + 2.4 * (1.0 - smoothstep(0.08, 0.6, dot(light, vec3(0.3, 0.55, 0.15))))); }`
    const flat = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aPlace;    // across, along, above, turned
layout(location = 1) in vec4 aSize;     // width, height, how much it covers, 1 for a shadow
layout(location = 2) in vec4 aFrom;
uniform mat4 uView;
uniform vec3 uMiddle, uRight, uUp, uFace;
out vec2 vMade;
out vec3 vWay;
flat out vec2 vKind;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 p = (q - 0.5) * aSize.xy, cs = vec2(cos(aPlace.w), sin(aPlace.w));
  p = vec2(p.x * cs.x - p.y * cs.y, p.x * cs.y + p.y * cs.x) + aPlace.xy;
  vWay = uMiddle + uRight * p.x + uUp * p.y + uFace * aPlace.z;
  vMade = aFrom.xy + vec2(q.x, 1.0 - q.y) * aFrom.zw;
  vKind = aSize.zw;
  gl_Position = uView * vec4(vWay, 1.0);
}`, /* glsl */ `
in vec2 vMade;
in vec3 vWay;
flat in vec2 vKind;
uniform sampler2D uSheet;
uniform vec3 uFace;
out vec4 colour;
${common}
${PROBED}
${legible}
void main() {
  vec4 made = texture(uSheet, vMade);
  float cover = made.a * vKind.x;
  if (cover < 0.004) discard;
  if (vKind.y > 0.5) { colour = vec4(vec3(0.0), cover); return; }
  vec3 paint = made.rgb / max(made.a, 0.01);
  float open;
  vec3 face = normalize(uFace);
  vec3 near = legible(roomlight(face * uOnBoat, uOnBoat, open));
  vec3 v = -normalize(vWay);
  vec3 c = paint * (near + SUNLIGHT * 1.55 * max(dot(face, SUN), 0.0) * sunny(vWay));
  // Linen paper has a faint shine.
  float over = 0.35 * (0.04 + 0.96 * pow(1.0 - max(dot(face, v), 0.0), 5.0));
  c = c * (1.0 - over) + mix(near * 0.45, allAround(reflect(-v, face), 0.4), smoothstep(0.12, 0.5, open)) * over;
  colour = vec4(finish(c), cover);
}`)
    const book = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aPlace;    // side (-1 left, 1 right), across 0 to 1, up 0 to 1, which sheet
uniform mat4 uView;
uniform vec3 uMiddle, uRight, uUp, uFace;
uniform float uOpen;
out vec2 vMade;
out vec3 vWay, vNormal;
flat out float vSheet;
const vec3 SIZE = vec3(${PAGE.wide}, ${PAGE.tall}, ${PAGE.thick});
/** Where a page runs: from the fold up over a round shoulder, then flat to its edge. */
vec2 curve(float s, float lift) {
  float x = s * SIZE.x;
  return vec2(x * (1.0 - 0.02 * lift), lift * (0.0105 * (1.0 - exp(-x / 0.012)) - 0.0035 * smoothstep(0.01, SIZE.x, x)));
}
void main() {
  float cover = step(4.5, aPlace.w), depth = aPlace.w / 4.0;
  float lift = cover > 0.5 ? 0.0 : 1.0 - 0.75 * depth;
  float grow = cover > 0.5 ? 1.022 : 1.0 - 0.006 * depth;
  vec2 p = curve(aPlace.y * grow, lift), q = curve(aPlace.y * grow + 0.01, lift);
  // Shut, the left half lies over the right one.
  float a = aPlace.x < 0.0 ? 3.14159 * (1.0 - uOpen) : 0.0;
  vec2 cs = vec2(cos(a), sin(a));
  float side = aPlace.x;
  vec2 at = vec2(side * p.x, p.y), way = vec2(side * (q.x - p.x), q.y - p.y);
  at = vec2(at.x * cs.x + at.y * cs.y, -at.x * cs.y + at.y * cs.x);
  way = vec2(way.x * cs.x + way.y * cs.y, -way.x * cs.y + way.y * cs.x);
  vec2 n = normalize(vec2(-way.y, way.x) * side);
  // The fold moves to the middle as it opens.
  at.x -= (1.0 - uOpen) * SIZE.x * 0.5;
  float y = (aPlace.z - 0.5) * SIZE.y * (cover > 0.5 ? 1.025 : 1.0);
  vWay = uMiddle + uRight * at.x + uUp * y + uFace * at.y;
  vNormal = uRight * n.x + uFace * n.y;
  vMade = vec2(0.5 + 0.5 * side * aPlace.y, 1.0 - aPlace.z);
  vSheet = aPlace.w;
  gl_Position = uView * vec4(vWay, 1.0);
}`, /* glsl */ `
in vec2 vMade;
in vec3 vWay, vNormal;
flat in float vSheet;
uniform sampler2D uSheet;
out vec4 colour;
${common}
${PROBED}
${legible}
void main() {
  vec3 v = -normalize(vWay), n = normalize(vNormal);
  bool under = dot(n, v) < 0.0;
  if (under) n = -n;
  vec3 paint = vSheet > 4.5 || under ? vec3(0.018, 0.03, 0.09) : vSheet > 0.5 ? vec3(0.62, 0.57, 0.47) * (0.75 + 0.25 * step(0.5, fract(vSheet * 0.5))) : texture(uSheet, vMade).rgb;
  float open;
  vec3 near = legible(roomlight(n * uOnBoat, uOnBoat, open));
  // Light hardly gets into the fold.
  if (vSheet < 4.5 && !under) near *= 1.0 - 0.5 * exp(-abs(vMade.x - 0.5) / 0.016);
  vec3 c = paint * (near + SUNLIGHT * 1.55 * max(dot(n, SUN), 0.0) * sunny(vWay));
  colour = vec4(finish(c), 1.0);
}`)
    const steam = createProgram(gl, /* glsl */ `
layout(location = 0) in vec4 aPlace;    // from the eye, and how large
layout(location = 1) in vec2 aMore;     // how thick, and which one it is
uniform mat4 uView;
uniform vec3 uSide, uTop;
out vec2 vAt;
out vec3 vWay;
flat out vec2 vMore;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float a = aMore.y * 6.283;
  vec2 p = vec2(vAt.x * cos(a) - vAt.y * sin(a), vAt.x * sin(a) + vAt.y * cos(a));
  vWay = aPlace.xyz + (uSide * p.x + uTop * p.y) * aPlace.w;
  vMore = aMore;
  gl_Position = uView * vec4(vWay, 1.0);
}`, /* glsl */ `
in vec2 vAt;
in vec3 vWay;
flat in vec2 vMore;
out vec4 colour;
${common}
${PROBED}
void main() {
  float r = dot(vAt, vAt);
  if (r > 1.0) discard;
  float curls = mottled(vec3(vAt * 1.7, vMore.y * 91.0)) * 0.65 + mottled(vec3(vAt * 4.1, vMore.y * 37.0)) * 0.35;
  float cover = vMore.x * (1.0 - r) * (1.0 - r) * smoothstep(0.25, 0.75, curls);
  // Thin where one's nose is in it.
  cover *= smoothstep(0.12, 0.4, length(vWay));
  float open;
  vec3 c = vec3(0.85) * roomlight(vec3(0.0, 1.0, 0.0), uOnBoat, open) + SUNLIGHT * 0.5 * sunny(vWay);
  colour = vec4(finish(c), cover);
}`)
    programs = { chain, flat, book, steam }
    return programs
  }

  // ---------------------------------------------------------------- shapes

  const buffer = (data: BufferSource | number, usage: number) => {
    const made = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, made)
    if (typeof data === 'number') gl.bufferData(gl.ARRAY_BUFFER, data, usage)
    else gl.bufferData(gl.ARRAY_BUFFER, data, usage)
    return made
  }
  const attribute = (at: number, size: number, stride: number, offset: number, each = 0) => {
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4)
    gl.vertexAttribDivisor(at, each)
  }
  const elements = (triangles: number[]) => {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW)
    return triangles.length
  }
  const grid = (first: number, across: number, along: number, out: number[]) => {
    for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
      const k = first + j * (across + 1) + i
      out.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1)
    }
  }

  const ringArray = gl.createVertexArray()
  gl.bindVertexArray(ringArray)
  const [round, thin] = [12, 5]
  const ring: number[] = []
  for (let j = 0; j <= round; j++) {
    const a = (j / round) * 2 * Math.PI
    const [c, s] = [Math.cos(a), Math.sin(a)]
    // Two half circles with straight sides between them.
    const middle = [(LINK.long - LINK.wide) * Math.sign(Math.abs(c) < 1e-6 ? 0 : c) * Math.min(1, Math.abs(c) * 2) + (LINK.wide - LINK.iron) * c, (LINK.wide - LINK.iron) * s * 0.8]
    for (let i = 0; i <= thin; i++) {
      const b = (i / thin) * 2 * Math.PI
      const n = [c * Math.cos(b), s * Math.cos(b), Math.sin(b)]
      ring.push(middle[0] + (n[0] * LINK.iron) / 2, middle[1] + (n[1] * LINK.iron) / 2, (n[2] * LINK.iron) / 2, ...n)
    }
  }
  buffer(new Float32Array(ring), gl.STATIC_DRAW)
  attribute(0, 3, 6, 0)
  attribute(1, 3, 6, 3)
  const links = new Float32Array(LINKS * 7)
  const linkBuffer = buffer(links.byteLength, gl.DYNAMIC_DRAW)
  attribute(2, 3, 7, 0, 1)
  attribute(3, 4, 7, 3, 1)
  const ringTriangles: number[] = []
  grid(0, thin, round, ringTriangles)
  const ringCount = elements(ringTriangles)

  const flatArray = gl.createVertexArray()
  gl.bindVertexArray(flatArray)
  const flats = new Float32Array(QUADS * (QUAD - 1))
  const flatBuffer = buffer(flats.byteLength, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 3; i++) attribute(i, 4, 12, i * 4, 1)

  const bookArray = gl.createVertexArray()
  gl.bindVertexArray(bookArray)
  const [leaves, leafTriangles]: [number[], number[]] = [[], []]
  for (let k = SHEETS - 1; k >= 0; k--) for (const side of [-1, 1]) {
    const first = leaves.length / 4
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= ACROSS; i++) leaves.push(side, (i / ACROSS) ** 1.6, j, k)
    grid(first, ACROSS, 1, leafTriangles)
  }
  buffer(new Float32Array(leaves), gl.STATIC_DRAW)
  attribute(0, 4, 4, 0)
  const leafCount = elements(leafTriangles)

  const steamArray = gl.createVertexArray()
  gl.bindVertexArray(steamArray)
  const puffs = new Float32Array(PUFFS * 6)
  const steamBuffer = buffer(puffs.byteLength, gl.DYNAMIC_DRAW)
  attribute(0, 4, 6, 0, 1)
  attribute(1, 2, 6, 4, 1)
  gl.bindVertexArray(null)

  const textures = new Map<Sheet, WebGLTexture>()
  function picture(sheet: Sheet) {
    let texture = textures.get(sheet)
    if (!texture) {
      const { width, height } = sheet.canvas
      texture = gl.createTexture()
      textures.set(sheet, texture)
      bindTexture(gl, UNIT, texture)
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.SRGB8_ALPHA8, width, height)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)
      if (context.anisotropy) gl.texParameterf(gl.TEXTURE_2D, context.anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, context.anisotropy.most))
      sheet.changed = true
    }
    bindTexture(gl, UNIT, texture)
    if (!sheet.changed) return
    sheet.changed = false
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sheet.canvas)
    gl.generateMipmap(gl.TEXTURE_2D)
  }

  const matrix = new Float32Array(16)
  return {
    prepare: () => void start(),
    draw(view: View, hollow: Hollow, { chain, cards, book, puffs: steaming, here, hot, lamps }: Shown, { lamp, sea }: { lamp: number; sea: number }) {
      if (!chain && !cards && !book && !steaming.length) return
      const all = start()
      const light = lightOf(context)
      const { eye } = view
      const { pose } = hollow
      const m = pose.turn
      const from = (p: Vector): Vector => [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]]
      const board = (v: Vector): Vector => [0, 1, 2].map((r) => m[r] * v[0] + m[r + 3] * v[1] + m[r + 6] * v[2]) as Vector
      matrix.set(view.viewProjection)
      matrix[12] = matrix[13] = matrix[15] = 0
      matrix[14] = (2 * DEPTHS.far * DEPTHS.near) / (DEPTHS.near - DEPTHS.far)
      const lit = from(board([0, 2.5, 1.9]).map((v, i) => v + pose.at[i]) as Vector)
      const d = from(pose.at)
      const begin = (p: Program, probe: Float32Array) => {
        p.use()
        light.bind(p)
        hollow.bind(p)
        gl.uniformMatrix4fv(p.at('uView'), false, matrix)
        gl.uniform4f(p.at('uLit'), ...lit, lamp)
        gl.uniformMatrix3fv(p.at('uOnBoat'), false, m)
        gl.uniform3fv(p.at('uEyeAt'), [0, 3, 6].map((c) => -(m[c] * d[0] + m[c + 1] * d[1] + m[c + 2] * d[2])))
        gl.uniform4fv(p.at('uHere[0]'), probe)
        gl.uniform4fv(p.at('uLamps'), lamps)
      }
      const lay = (p: Program, lies: Lies, sheet: Sheet) => {
        gl.uniform3f(p.at('uMiddle'), ...from(lies.at))
        gl.uniform3f(p.at('uRight'), ...lies.right)
        gl.uniform3f(p.at('uUp'), ...lies.up)
        gl.uniform3f(p.at('uFace'), ...lies.face)
        picture(sheet)
        gl.uniform1i(p.at('uSheet'), UNIT)
      }
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.CULL_FACE)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(true)

      if (chain) {
        // Rings lie at even steps, and move along as more of it goes out.
        const { points, long, paid } = chain
        const each = long / (points.length - 1)
        const shift = paid / LINK.pitch
        const first = Math.ceil(-shift)
        let n = 0
        for (let k = first; n < LINKS; k++) {
          const s = (k + shift) * LINK.pitch
          if (s > long) break
          const i = Math.min(points.length - 2, Math.floor(s / each))
          const t = s / each - i
          const [a, b] = [points[i], points[i + 1]]
          const way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
          const l = Math.hypot(...way) || 1
          links.set([a[0] + way[0] * t - eye[0], a[1] + way[1] * t - eye[1], a[2] + way[2] * t - eye[2], way[0] / l, way[1] / l, way[2] / l, ((k % 1024) + 1024) % 1024], n * 7)
          n++
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, linkBuffer)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, links, 0, n * 7)
        begin(all.chain, here)
        gl.uniform1f(all.chain.at('uPixel'), (2 * Math.tan(view.halfAngle)) / view.height)
        gl.uniform1f(all.chain.at('uSea'), sea - eye[1])
        gl.bindVertexArray(ringArray)
        gl.drawElementsInstanced(gl.TRIANGLES, ringCount, gl.UNSIGNED_SHORT, 0, n)
      }
      if (book) {
        begin(all.book, here)
        lay(all.book, book.lies, book.sheet)
        gl.uniform1f(all.book.at('uOpen'), book.open)
        gl.bindVertexArray(bookArray)
        gl.drawElements(gl.TRIANGLES, leafCount, gl.UNSIGNED_SHORT, 0)
      }
      gl.depthMask(false)
      if (cards) {
        const n = Math.min(QUADS, cards.flats.length)
        for (let i = 0; i < n; i++) {
          const f = cards.flats[i]
          flats.set([f.x, f.y, f.z, f.turn, f.wide, f.tall, f.cover ?? 1, f.shadow ? 1 : 0, ...f.from], i * 12)
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, flatBuffer)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, flats, 0, n * 12)
        begin(all.flat, here)
        lay(all.flat, cards.lies, cards.sheet)
        gl.bindVertexArray(flatArray)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
      }
      if (steaming.length) {
        const n = Math.min(PUFFS, steaming.length)
        steaming.slice(0, n).forEach((p, i) => puffs.set([...from(p.at), p.size, p.thick, p.seed], i * 6))
        gl.bindBuffer(gl.ARRAY_BUFFER, steamBuffer)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, puffs, 0, n * 6)
        begin(all.steam, hot)
        const v = view.viewProjection
        const l = Math.hypot(v[0], v[4], v[8]) || 1
        const u = Math.hypot(v[1], v[5], v[9]) || 1
        gl.uniform3f(all.steam.at('uSide'), v[0] / l, v[4] / l, v[8] / l)
        gl.uniform3f(all.steam.at('uTop'), v[1] / u, v[5] / u, v[9] / u)
        gl.bindVertexArray(steamArray)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
      }
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
export type Drawing = ReturnType<typeof createDrawing>
