/* The water and sky of ../shared/water.ts written again in WebGPU's language, slightly simplified. */

import { SUN } from '../shared/light.ts'
import { measuredFoam, measuredSlope } from '../shared/spectrum.ts'
import type { View } from '../shared/water.ts'
import { buildMesh, tail } from '../shared/water.ts'
import type { GpuOcean } from './gpu-ocean.ts'

const code = (count: number, N: number) => /* wgsl */ `
struct Frame { view: mat4x4f, eye: vec4f, look: vec4f, sizes: vec4f, sea: vec4f }
@group(0) @binding(0) var<uniform> f: Frame;
@group(0) @binding(1) var smooth_: sampler;
@group(0) @binding(2) var place: texture_2d_array<f32>;
@group(0) @binding(3) var change: texture_2d_array<f32>;
@group(0) @binding(4) var foamy: texture_2d_array<f32>;
const SUN = vec3f(${SUN.map((v) => v.toFixed(5)).join(', ')});
const SUNLIGHT = vec3f(1.0, 0.80, 0.58);

fn sky(d: vec3f) -> vec3f {
  let up = max(d.y, 0.0);
  let c = mix(vec3f(0.50, 0.585, 0.66), vec3f(0.085, 0.19, 0.38), 1.0 - pow(1.0 - up, 3.2));
  let near = max(dot(d, SUN), 0.0);
  return c + SUNLIGHT * (0.16 * pow(near, 6.0) + 0.35 * pow(near, 90.0));
}
fn finish(colour: vec3f) -> vec4f {
  let c = colour * 1.15;
  let m = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return vec4f(pow(clamp(m, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0);
}
struct Water { @builtin(position) at: vec4f, @location(0) rest: vec2f, @location(1) world: vec3f, @location(2) @interpolate(flat) squeeze: vec2f }

@vertex fn waterVertex(@location(0) a: vec3f) -> Water {
  let rest = f.eye.xz + a.xy;
  var p = vec3f(rest.x, 0.0, rest.y);
  var all = vec2f(0.0);
  for (var i = 0; i < ${count}; i++) {
    let lod = log2(max(1.0, a.z * ${N}.0 / f.sizes[i]));
    p += textureSampleLevel(place, smooth_, rest / f.sizes[i] + 0.5 / ${N}.0, i, lod).xyz;
    let q = textureSampleLevel(foamy, smooth_, vec2f(0.5), i, 20.0).xy;
    all += vec2f(q.x, max(0.0, q.y - q.x * q.x));
  }
  let away = p.xz - f.eye.xz;
  p.y -= dot(away, away) * 6.8279e-8;
  var clip = f.view * vec4f(p, 1.0);
  clip.z = (clip.z + clip.w) * 0.5;
  return Water(clip, rest, p, all);
}

fn hash(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  var t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(hash(i), hash(i + vec2f(1, 0)), t.x), mix(hash(i + vec2f(0, 1)), hash(i + vec2f(1, 1)), t.x), t.y);
}

@fragment fn waterFragment(w: Water) -> @location(0) vec4f {
  var total = vec4f(0.0);
  var lost = 0.0;
  var squeeze = vec2f(0.0);
  for (var i = 0; i < ${count}; i++) {
    let at = w.rest / f.sizes[i] + 0.5 / ${N}.0;
    let c = textureSample(change, smooth_, at, i);
    total += c;
    lost += max(0.0, textureSample(place, smooth_, at, i).w - dot(c.xy, c.xy));
    let q = textureSample(foamy, smooth_, at, i).xy;
    squeeze += vec2f(q.x, max(0.0, q.y - q.x * q.x));
  }
  let slope = total.xy / max(vec2f(0.25), 1.0 + total.zw);
  let toEye = f.eye.xyz - w.world;
  let far = length(toEye);
  let v = toEye / far;
  var n = normalize(vec3f(-slope.x, 1.0, -slope.y));
  var facing = dot(n, v);
  if (facing < 0.02) { n = normalize(n + v * (0.02 - facing)); facing = 0.02; }
  let rough = clamp(lost + f.sea.x, 0.0005, 0.25);
  let sigma = sqrt(rough);
  let mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
  var r = reflect(-v, n);
  r.y = abs(r.y) + sigma * 0.35;
  let h = normalize(v + SUN);
  let nh = max(dot(n, h), 1e-3);
  let facets = exp(-(1.0 - nh * nh) / (nh * nh) / rough) / (3.14159 * rough * nh * nh * nh * nh);
  let fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  let glitter = SUNLIGHT * 2.6 * fresnel * facets / (4.0 * max(facing, 0.12)) * smoothstep(-0.05, 0.1, dot(n, SUN));
  let crest = clamp(w.world.y / max(f.sea.z, 0.3) + 0.35, 0.0, 1.4);
  let through = pow(max(dot(-v, SUN), 0.0), 3.0) * crest * pow(max(0.5 - 0.5 * dot(SUN, n), 0.0), 2.0);
  let body = vec3f(0.004, 0.022, 0.034) + vec3f(0.012, 0.062, 0.062) * (0.42 * max(dot(n, SUN), 0.0) + 0.16 * crest) + vec3f(0.03, 0.22, 0.19) * through * 1.6;
  var c = mix(body, sky(normalize(r)), mirror) + min(glitter, vec3f(3.0));
  let limit = w.squeeze.x + f.sea.y * sqrt(w.squeeze.y);
  let grain = noise(w.rest * 1.7) * 0.6 + noise(w.rest * 5.3) * 0.4 - 0.5;
  let x = (squeeze.x + grain * 0.55 * sqrt(w.squeeze.y) - limit) / sqrt(2.0 * (squeeze.y + 0.0162 * w.squeeze.y));
  let foam = 0.5 + 0.5 * sign(x) * sqrt(1.0 - exp(-x * x * 1.2732));
  c = mix(c, vec3f(0.62, 0.67, 0.71) * (0.62 + 0.5 * max(dot(n, SUN), 0.0)), foam * 0.88);
  c = mix(c, sky(vec3f(-v.x, 0.0, -v.z)), 1.0 - exp(-pow(far / 9000.0, 1.4)));
  return finish(c);
}

struct Sky { @builtin(position) at: vec4f, @location(0) p: vec2f }
@vertex fn skyVertex(@builtin(vertex_index) i: u32) -> Sky {
  let p = vec2f(select(-1.0, 3.0, i == 1u), select(-1.0, 3.0, i == 2u));
  return Sky(vec4f(p, 1.0, 1.0), p);
}
@fragment fn skyFragment(s: Sky) -> @location(0) vec4f {
  let cp = cos(f.look.y); let sp = sin(f.look.y); let cy = cos(f.look.x); let sy = sin(f.look.x);
  var d = normalize(vec3f(s.p * f.look.zw, -1.0));
  d = vec3f(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
  d = vec3f(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);
  return finish(sky(d) + SUNLIGHT * 30.0 * smoothstep(0.99996, 0.99998, dot(d, SUN)));
}`

export function createDrawing(device: GPUDevice, canvas: HTMLCanvasElement, ocean: GpuOcean) {
  const context = canvas.getContext('webgpu') as unknown as GPUCanvasContext
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'opaque' })
  const module = device.createShaderModule({ code: code(ocean.bands.length, ocean.resolution) })
  const both = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: both, buffer: {} },
      { binding: 1, visibility: both, sampler: {} },
      ...[2, 3, 4].map((binding) => ({ binding, visibility: both, texture: { viewDimension: '2d-array' } as const })),
    ],
  })
  const depth = 'depth24plus'
  const pipeline = (name: string, compare: GPUCompareFunction, buffers: GPUVertexBufferLayout[]) =>
    device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module, entryPoint: `${name}Vertex`, buffers },
      fragment: { module, entryPoint: `${name}Fragment`, targets: [{ format }] },
      depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: compare },
      multisample: { count: 4 },
    })
  const water = pipeline('water', 'less', [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }])
  const sky = pipeline('sky', 'less-equal', [])

  const mesh = buildMesh(260, 14)
  const upload = (data: Float32Array | Uint32Array, usage: number) => {
    const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST })
    device.queue.writeBuffer(b, 0, data as Float32Array<ArrayBuffer>)
    return b
  }
  const points = upload(mesh.points, GPUBufferUsage.VERTEX)
  const index = upload(mesh.index, GPUBufferUsage.INDEX)
  const frame = new Float32Array(32)
  const uniform = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const sampler = device.createSampler({
    addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8,
  })
  const group = device.createBindGroup({
    layout,
    entries: [{ buffer: uniform }, sampler, ...ocean.textures.map((t) => t.createView({ dimension: '2d-array' }))].map((resource, binding) => ({ binding, resource })),
  })
  let targets: GPUTexture[] = []

  return (encoder: GPUCommandEncoder, view: View, wind: number) => {
    const { width, height } = canvas
    if (targets[0]?.width !== width || targets[0].height !== height) {
      targets.forEach((t) => t.destroy())
      targets = [format, depth].map((kind) =>
        device.createTexture({ size: [width, height], sampleCount: 4, format: kind as GPUTextureFormat, usage: GPUTextureUsage.RENDER_ATTACHMENT }),
      )
    }
    const t = Math.tan(view.halfAngle)
    frame.set(view.viewProjection, 0)
    frame.set([...view.eye, 0, view.yaw, view.pitch, (t * width) / height, t], 16)
    frame.set(ocean.bands.map((b) => b.size), 24)
    frame.set([Math.max(0.002, measuredSlope(wind) - ocean.slope), tail(measuredFoam(wind)), ocean.height, 0], 28)
    device.queue.writeBuffer(uniform, 0, frame)
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: targets[0].createView(), resolveTarget: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: targets[1].createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 },
    })
    pass.setBindGroup(0, group)
    pass.setPipeline(water)
    pass.setVertexBuffer(0, points)
    pass.setIndexBuffer(index, 'uint32')
    pass.drawIndexed(mesh.index.length)
    pass.setPipeline(sky)
    pass.draw(3)
    pass.end()
  }
}
