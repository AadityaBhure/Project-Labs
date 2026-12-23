/*
 * The same spectral sea as ../shared/ocean.ts, computed with WebGPU. A compute shader can keep a
 * whole line of the grid in fast on-chip memory, so each direction of the Fourier transform is one
 * dispatch instead of several drawing passes.
 */

import type { Band, SeaState } from '../shared/spectrum.ts'
import { bands, createSpectrum, initialAmplitudes, moments } from '../shared/spectrum.ts'

const common = (N: number, count: number) => /* wgsl */ `
const N = ${N}u;
const COUNT = ${count}u;
struct Now { time: f32, fade: f32, pad: vec2f, sizes: vec4f }
@group(0) @binding(0) var<uniform> now: Now;
@group(0) @binding(1) var<storage, read> start: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> work: array<vec4f>;  // grids 0..COUNT-1, then COUNT more
@group(0) @binding(3) var<storage, read_write> squeezed: array<f32>;
`

const move = /* wgsl */ `
@compute @workgroup_size(8, 8)
fn advance(@builtin(global_invocation_id) id: vec3u) {
  let cell = id.z * N * N + id.y * N + id.x;
  let s0 = start[cell];
  let n = vec2i(id.xy) - select(vec2i(0), vec2i(i32(N)), id.xy >= vec2u(N / 2u));
  let k = vec2f(n) * 6.28318530718 / now.sizes[id.z];
  let len = max(length(k), 1e-6);
  let turn = sqrt(9.81 * len + 7.4e-5 * len * len * len) * now.time;
  let c = cos(turn);
  let s = sin(turn);
  let h = vec2f(s0.x * c + s0.y * s + s0.z * c - s0.w * s, s0.y * c - s0.x * s + s0.w * c + s0.z * s);
  let ih = vec2f(-h.y, h.x);
  let u = k / len;
  let sx = ih * u.x; let sz = ih * u.y;
  let gx = ih * k.x; let gz = ih * k.y;
  let qx = -h * k.x * u.x; let qz = -h * k.y * u.y;
  work[cell] = vec4f(sx.x - sz.y, sx.y + sz.x, h);
  work[cell + COUNT * N * N] = vec4f(gx.x - gz.y, gx.y + gz.x, qx.x - qz.y, qx.y + qz.x);
}`

function transform(N: number): string {
  const steps: { radix: number; span: number }[] = []
  for (let span = 1; span < N; ) {
    const radix = Math.log2(N / span) % 2 === 0 ? 4 : 2
    steps.push({ radix, span })
    span *= radix
  }
  const last = steps.length % 2
  const body = steps
    .map(({ radix, span }, i) => /* wgsl */ `
  for (var i = me; i < N / ${radix}u; i += 64u) {
    let q = i % ${span}u;
    let to = (i / ${span}u) * ${span * radix}u + q;
    let angle = 6.28318530718 * f32(q) / ${span * radix}.0;
    let a = line[${i % 2}][i];
    let b = turn(line[${i % 2}][i + N / ${radix}u], angle);
    ${radix === 4
      ? `let c = turn(line[${i % 2}][i + N / 2u], angle * 2.0);
    let d = turn(line[${i % 2}][i + 3u * N / 4u], angle * 3.0);
    let ac = a + c; let am = a - c; let bd = b + d; let bm = b - d;
    let ibm = vec4f(-bm.y, bm.x, -bm.w, bm.z);
    line[${1 - (i % 2)}][to] = ac + bd;
    line[${1 - (i % 2)}][to + ${span}u] = am + ibm;
    line[${1 - (i % 2)}][to + ${2 * span}u] = ac - bd;
    line[${1 - (i % 2)}][to + ${3 * span}u] = am - ibm;`
      : `line[${1 - (i % 2)}][to] = a + b;
    line[${1 - (i % 2)}][to + ${span}u] = a - b;`}
  }
  workgroupBarrier();`)
    .join('\n')
  const entry = (name: string, address: string) => /* wgsl */ `
@compute @workgroup_size(64)
fn ${name}(@builtin(local_invocation_index) me: u32, @builtin(workgroup_id) group: vec3u) {
  let base = group.y * N * N;
  for (var i = me; i < N; i += 64u) { line[0][i] = work[${address}]; }
  workgroupBarrier();
  ${body}
  for (var i = me; i < N; i += 64u) { work[${address}] = line[${last}][i]; }
}`
  return /* wgsl */ `
var<workgroup> line: array<array<vec4f, N>, 2>;
fn turn(v: vec4f, angle: f32) -> vec4f {
  let c = cos(angle); let s = sin(angle);
  return vec4f(v.x * c - v.y * s, v.x * s + v.y * c, v.z * c - v.w * s, v.z * s + v.w * c);
}
${entry('rows', 'base + group.x * N + i')}
${entry('columns', 'base + i * N + group.x')}`
}

const gather = /* wgsl */ `
@group(1) @binding(0) var place: texture_storage_2d_array<rgba16float, write>;
@group(1) @binding(1) var change: texture_storage_2d_array<rgba16float, write>;
@group(1) @binding(2) var foam: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn gather(@builtin(global_invocation_id) id: vec3u) {
  let cell = id.z * N * N + id.y * N + id.x;
  let a = work[cell];
  let b = work[cell + COUNT * N * N];
  let q = max(-(b.z + b.w), squeezed[cell] * now.fade);
  squeezed[cell] = q;
  textureStore(place, id.xy, id.z, vec4f(a.x, a.z, a.y, dot(b.xy, b.xy)));
  textureStore(change, id.xy, id.z, b);
  textureStore(foam, id.xy, id.z, vec4f(q, q * q, 0.0, 1.0));
}`

const shrink = /* wgsl */ `
@group(0) @binding(0) var a: texture_2d_array<f32>;
@group(0) @binding(1) var b: texture_2d_array<f32>;
@group(0) @binding(2) var c: texture_2d_array<f32>;
@group(0) @binding(3) var toA: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var toB: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(5) var toC: texture_storage_2d_array<rgba16float, write>;
fn mean(t: texture_2d_array<f32>, p: vec2u, l: u32) -> vec4f {
  return 0.25 * (textureLoad(t, p, l, 0) + textureLoad(t, p + vec2u(1, 0), l, 0) + textureLoad(t, p + vec2u(0, 1), l, 0) + textureLoad(t, p + vec2u(1, 1), l, 0));
}
@compute @workgroup_size(8, 8)
fn shrink(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(toA))) { return; }
  textureStore(toA, id.xy, id.z, mean(a, id.xy * 2u, id.z));
  textureStore(toB, id.xy, id.z, mean(b, id.xy * 2u, id.z));
  textureStore(toC, id.xy, id.z, mean(c, id.xy * 2u, id.z));
}`

export interface GpuOcean {
  textures: GPUTexture[]
  bands: Band[]
  resolution: number
  slope: number
  height: number
  memory: number
  step(encoder: GPUCommandEncoder, t: number, dt: number, stamps?: GPUComputePassTimestampWrites): void
  setState(state: SeaState): void
  /** Heights and movements of one band, for checking. */
  read(band: number): Promise<Float32Array>
  dispose(): void
}

export function createGpuOcean(device: GPUDevice, state: SeaState, resolution: number, sizes?: number[]): GpuOcean {
  const N = resolution
  const bandList = bands(N, sizes)
  const count = bandList.length
  const cells = N * N * count
  const buffer = (size: number, usage: number) => device.createBuffer({ size, usage })
  const uniform = buffer(32, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST)
  const start = buffer(cells * 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST)
  const work = buffer(cells * 32, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC)
  const squeezed = buffer(cells * 4, GPUBufferUsage.STORAGE)
  const levels = Math.log2(N) + 1
  const textures = Array.from({ length: 3 }, () =>
    device.createTexture({
      size: [N, N, count], mipLevelCount: levels, format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    }),
  )

  const visibility = GPUShaderStage.COMPUTE
  const layout0 = device.createBindGroupLayout({
    entries: (['uniform', 'read-only-storage', 'storage', 'storage'] as const).map((type, binding) => ({ binding, visibility, buffer: { type } })),
  })
  const storage = { access: 'write-only', format: 'rgba16float', viewDimension: '2d-array' } as const
  const layout1 = device.createBindGroupLayout({ entries: [0, 1, 2].map((binding) => ({ binding, visibility, storageTexture: storage })) })
  const pipeline = (code: string, entryPoint: string, layouts: GPUBindGroupLayout[]) =>
    device.createComputePipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
      compute: { module: device.createShaderModule({ code }), entryPoint },
    })
  const head = common(N, count)
  const moving = pipeline(head + move, 'advance', [layout0])
  const rows = pipeline(head + transform(N), 'rows', [layout0])
  const columns = pipeline(head + transform(N), 'columns', [layout0])
  const gathering = pipeline(head + gather, 'gather', [layout0, layout1])
  const shrinkLayout = device.createBindGroupLayout({
    entries: [
      ...[0, 1, 2].map((binding) => ({ binding, visibility, texture: { sampleType: 'unfilterable-float', viewDimension: '2d-array' } as const })),
      ...[3, 4, 5].map((binding) => ({ binding, visibility, storageTexture: storage })),
    ],
  })
  const shrinking = pipeline(shrink, 'shrink', [shrinkLayout])

  const group0 = device.createBindGroup({
    layout: layout0,
    entries: [uniform, start, work, squeezed].map((b, binding) => ({ binding, resource: { buffer: b } })),
  })
  const level = (t: GPUTexture, baseMipLevel: number) => t.createView({ dimension: '2d-array', baseMipLevel, mipLevelCount: 1 })
  const group1 = device.createBindGroup({ layout: layout1, entries: textures.map((t, binding) => ({ binding, resource: level(t, 0) })) })
  const shrinkGroups = Array.from({ length: levels - 1 }, (_, l) =>
    device.createBindGroup({
      layout: shrinkLayout,
      entries: [...textures.map((t) => level(t, l)), ...textures.map((t) => level(t, l + 1))].map((resource, binding) => ({ binding, resource })),
    }),
  )

  let sea = { slope: 0, height: 0 }
  function setState(next: SeaState) {
    const spectrum = createSpectrum(next)
    bandList.forEach((band, i) => device.queue.writeBuffer(start, i * N * N * 16, initialAmplitudes(spectrum, band, i, N) as Float32Array<ArrayBuffer>))
    sea = moments(spectrum, 0.002, bandList[count - 1].to)
  }
  setState(state)
  const now = new Float32Array(8)
  bandList.forEach((b, i) => (now[4 + i] = b.size))

  return {
    textures, bands: bandList, resolution: N, setState,
    get slope() {
      return sea.slope
    },
    get height() {
      return sea.height
    },
    memory: cells * (16 + 32 + 4 + 24 * (4 / 3)),
    step(encoder, t, dt, stamps) {
      now[0] = t
      now[1] = Math.exp(-dt / 5)
      device.queue.writeBuffer(uniform, 0, now)
      const pass = encoder.beginComputePass(stamps ? { timestampWrites: stamps } : undefined)
      pass.setBindGroup(0, group0)
      pass.setPipeline(moving)
      pass.dispatchWorkgroups(N / 8, N / 8, count)
      pass.setPipeline(rows)
      pass.dispatchWorkgroups(N, count * 2)
      pass.setPipeline(columns)
      pass.dispatchWorkgroups(N, count * 2)
      pass.setPipeline(gathering)
      pass.setBindGroup(1, group1)
      pass.dispatchWorkgroups(N / 8, N / 8, count)
      pass.setPipeline(shrinking)
      shrinkGroups.forEach((group, l) => {
        const across = Math.max(1, Math.ceil((N >> (l + 1)) / 8))
        pass.setBindGroup(0, group)
        pass.dispatchWorkgroups(across, across, count)
      })
      pass.end()
    },
    async read(band) {
      const size = N * N * 16
      const copy = buffer(size, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ)
      const encoder = device.createCommandEncoder()
      encoder.copyBufferToBuffer(work, band * size, copy, 0, size)
      device.queue.submit([encoder.finish()])
      await copy.mapAsync(GPUMapMode.READ)
      const out = new Float32Array(copy.getMappedRange().slice(0))
      copy.destroy()
      return out
    },
    dispose() {
      ;[uniform, start, work, squeezed, ...textures].forEach((r) => r.destroy())
    },
  }
}
