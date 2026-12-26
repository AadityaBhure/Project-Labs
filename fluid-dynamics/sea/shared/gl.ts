/* Small WebGL2 helpers shared by the sea tests. */

import type { Light } from './light.ts'
import type { Hollow } from './water.ts'

export type Gl = WebGL2RenderingContext

export interface Context {
  gl: Gl
  /** Full 32-bit targets if the device can draw to them, 16-bit otherwise. */
  precise: boolean
  anisotropy: { ext: EXT_texture_filter_anisotropic; most: number } | null
  /** The sun and sky over the sea, if not the fixed ones. Set it before anything is built. */
  light?: Light
  /** Something large and hollow floating here, to keep the water out of. Set it before anything is built. */
  hollow?: Hollow
  /** Where the picture is drawn, if not straight onto the page. */
  frame?: WebGLFramebuffer
}

/** Null when the browser cannot run the simulations at all. */
export function createContext(canvas: HTMLCanvasElement, allowPrecise = true, antialias = true): Context | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias, powerPreference: 'high-performance' })
  if (!gl) return null
  const full = gl.getExtension('EXT_color_buffer_float')
  if (!full && !gl.getExtension('EXT_color_buffer_half_float')) return null
  const ext = gl.getExtension('EXT_texture_filter_anisotropic')
  return {
    gl,
    precise: allowPrecise && full !== null,
    anisotropy: ext && { ext, most: Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number) },
  }
}

export interface Program {
  use(): void
  /** Location of a uniform; null is fine if the compiler removed it. */
  at(name: string): WebGLUniformLocation | null
  dispose(): void
}

/**
 * A program that the browser starts to make now and that is waited for only when it is first used, so that several
 * are made at the same time. Wait for `settled` before the first picture, or the page stands still until they are there.
 */
export function createProgram(gl: Gl, vertex: string, fragment: string): Program {
  const start = startProgram(gl, vertex, fragment)
  let made: Program | null = null
  const finished = () => (made ??= start.finish())
  return {
    use: () => finished().use(),
    at: (name) => finished().at(name),
    dispose: () => (made ? made.dispose() : start.drop()),
  }
}

/** Programs that were started and not used yet. */
const unfinished = new WeakMap<Gl, Set<() => boolean>>()

/** Waits until every program started so far has been made, while the page goes on answering. */
export async function settled(gl: Gl): Promise<void> {
  const all = unfinished.get(gl)
  while (all && [...all].some((ready) => !ready())) await new Promise((done) => setTimeout(done, 20))
}

/** Has a program made in the background, where the browser can, so that nothing has to wait for it. */
export function startProgram(gl: Gl, vertex: string, fragment: string): { ready(): boolean; finish(): Program; drop(): void } {
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  const program = gl.createProgram()
  const head = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DArray;\n'
  const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, head + source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    return shader
  })
  gl.linkProgram(program)
  const ready = () => !parallel || gl.isContextLost() || (gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) as boolean)
  const others = unfinished.get(gl) ?? new Set()
  unfinished.set(gl, others.add(ready))
  return {
    ready,
    finish() {
      others.delete(ready)
      return finishProgram(gl, program, shaders)
    },
    drop() {
      others.delete(ready)
      shaders.forEach((s) => gl.deleteShader(s))
      gl.deleteProgram(program)
    },
  }
}

function finishProgram(gl: Gl, program: WebGLProgram, shaders: WebGLShader[]): Program {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error([gl.getProgramInfoLog(program), ...shaders.map((s) => gl.getShaderInfoLog(s))].filter(Boolean).join('\n'))
  }
  shaders.forEach((s) => gl.deleteShader(s))
  const locations = new Map<string, WebGLUniformLocation | null>()
  return {
    use: () => gl.useProgram(program),
    at(name) {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name))
      return locations.get(name)!
    },
    dispose: () => gl.deleteProgram(program),
  }
}

/** One triangle covering the target. */
export const FULLSCREEN = /* glsl */ `
void main() {
  gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0);
}`

export interface Target {
  frame: WebGLFramebuffer
  textures: WebGLTexture[]
  width: number
  height: number
  dispose(): void
}

export function createTexture(gl: Gl, width: number, height: number, format: number, data: Float32Array | null = null): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height)
  if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, data)
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST)
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE)
  return texture
}

export function createTarget(gl: Gl, width: number, height: number, format: number, count = 1): Target {
  const textures = Array.from({ length: count }, () => createTexture(gl, width, height, format))
  const frame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0))
  gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i))
  return {
    frame, textures, width, height,
    dispose() {
      gl.deleteFramebuffer(frame)
      textures.forEach((t) => gl.deleteTexture(t))
    },
  }
}

export function bindTexture(gl: Gl, unit: number, texture: WebGLTexture, kind: number = gl.TEXTURE_2D): void {
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(kind, texture)
}

/** Times GPU work where the browser allows it. Results arrive some frames later. */
export function createTimer(gl: Gl) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
  const waiting: { query: WebGLQuery; label: string }[] = []
  const smooth = new Map<string, number>()
  const samples = new Map<string, number[]>()
  return {
    available: ext !== null,
    measure(label: string, work: () => void) {
      if (!ext || waiting.length > 40) return work()
      const query = gl.createQuery()!
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
      work()
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      waiting.push({ query, label })
    },
    /** Collects finished results; milliseconds by label. */
    collect() {
      if (!ext) return smooth
      const broken = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean
      while (waiting.length && gl.getQueryParameter(waiting[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const { query, label } = waiting.shift()!
        const ms = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6
        gl.deleteQuery(query)
        if (broken) continue
        // The first few include building the shaders.
        if ((samples.get(label)?.length ?? 0) >= 4) smooth.set(label, (smooth.get(label) ?? ms) * 0.9 + ms * 0.1)
        samples.set(label, [...(samples.get(label) ?? []).slice(-400), ms])
      }
      return smooth
    },
    samples,
  }
}
