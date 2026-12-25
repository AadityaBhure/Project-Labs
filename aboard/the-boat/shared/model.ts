/*
 * Reads the boat that blender/boat.py wrote: files that together are one packed stream. Unpacked it is a line of
 * JSON, then columns of numbers stored as steps from the one before, low bytes first (see blender/write.py).
 */

import type { Box, Vector } from '../../walking-on-deck/shared/model.ts'

/** A block of the boat, so that what lies behind the viewer can be left out. */
export interface Cell {
  /** 0 below deck, 1 in the wheelhouse, 2 outside. */
  where: 0 | 1 | 2
  /** Things of a few centimetres, which matter little to shadows and mirrors. */
  small: boolean
  first: number
  count: number
  low: Vector
  high: Vector
}

export interface Part {
  name: string
  /** Right, up and back in metres, from the middle of the boat at the waterline. */
  at: Vector
  first: number
  count: number
  cells: Cell[]
  /** The box around it, from `at`. */
  low: Vector
  high: Vector
  /** For things that can be picked up: kilograms, what they are made of, and a rough shape to fall and roll with. */
  body?: { mass: number; feel: string; pieces: unknown[] }
}

/** Which blocks of the boat can be seen from each of the cubes that the space on board is cut into (blender/sight.py). */
export interface Sight {
  low: Vector
  cube: number
  many: Vector
  /** For each cube a number in base sixteen, with one bit for each block, the first block last. */
  seen: string[]
}

export interface Material {
  name: string
  /** Which of the pictures it is made of, and the tint over it. */
  layer: number
  tint: Vector
  metal: number
  rough: number
  varnish: number
  relief: number
}

export interface DetailedModel {
  corners: ArrayBuffer
  triangles: Uint32Array
  materials: Material[]
  parts: Part[]
  boxes: Box[]
  sight: Sight
  /** The pictures of the materials and their relief, then the light: from the sky, where it comes from, and lamps. */
  pictures: { colour: ImageBitmap[]; relief: ImageBitmap[]; light: ImageBitmap[] }
}

/** Place 3 x 16 bits, material 8, radius of wires and pipes in tenths of a millimetre 8, direction 3 x 8, spare 8, place on the material 2 x 16, on the light 2 x 16. */
export const CORNER = 20
export const SCALE = 1 / 4000

export const LAYERS = ['mahogany', 'deck', 'sole', 'cloth', 'paint', 'boards', 'metal', 'rope', 'decal']
const files = import.meta.glob<string>('./boat-*.bin', { query: '?url', import: 'default', eager: true })
const pictures = import.meta.glob<string>(['./materials/*.webp', './light/*.webp'], { query: '?url', import: 'default', eager: true })

async function get(url: string): Promise<Response> {
  const answer = await fetch(url)
  if (!answer.ok) throw new Error('A part of the boat could not be loaded.')
  return answer
}

async function picture(path: string, size: number): Promise<ImageBitmap> {
  const blob = await (await get(pictures[path])).blob()
  return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high' })
}

async function shape() {
  const names = Object.keys(files).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
  const pieces = await Promise.all(names.map(async (n) => (await get(files[n])).arrayBuffer()))
  const data = await new Response(new Blob(pieces).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const bytes = new Uint8Array(data)
  const long = new DataView(data).getUint32(0, true)
  const words = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + long))) as Pick<DetailedModel, 'materials' | 'parts' | 'boxes' | 'sight'> & { corners: number; count: number }
  let from = 4 + long
  const n = words.corners
  const corners = new ArrayBuffer(n * CORNER)
  const [small, wide] = [new Uint8Array(corners), new Uint16Array(corners)]
  /** Puts a column back in place, at this byte of every corner. */
  const column = (at: number, bits: 8 | 16) => {
    let value = 0
    if (bits === 8) for (let i = 0; i < n; i++) small[i * CORNER + at] = value = (value + bytes[from + i]) & 255
    else for (let i = 0; i < n; i++) wide[(i * CORNER + at) / 2] = value = (value + bytes[from + i] + (bytes[from + n + i] << 8)) & 65535
    from += (n * bits) / 8
  }
  for (const at of [0, 2, 4]) column(at, 16)
  for (const at of [6, 7, 8, 9, 10]) column(at, 8)
  for (const at of [12, 14, 16, 18]) column(at, 16)
  const count = words.count
  const triangles = new Uint32Array(count)
  let newest = 0
  for (let i = 0; i < count; i++) {
    const v = newest - (bytes[from + i] | (bytes[from + count + i] << 8) | (bytes[from + 2 * count + i] << 16))
    triangles[i] = v
    if (v >= newest) newest = v + 1
  }
  for (const part of words.parts) {
    part.low = [0, 1, 2].map((a) => Math.min(...part.cells.map((c) => c.low[a]))) as Vector
    part.high = [0, 1, 2].map((a) => Math.max(...part.cells.map((c) => c.high[a]))) as Vector
  }
  return { ...words, corners, triangles }
}

export async function loadDetailed(detail: 'high' | 'low'): Promise<DetailedModel> {
  if (!('DecompressionStream' in window)) throw new Error('This browser cannot unpack the boat.')
  const [fine, light] = detail === 'high' ? [1024, 2048] : [512, 1024]
  const [body, colour, relief, lit] = await Promise.all([
    shape(),
    Promise.all(LAYERS.map((l) => picture(`./materials/${l}.webp`, fine))),
    // The sheet of dials and prints is flat.
    Promise.all(LAYERS.slice(0, 8).map((l) => picture(`./materials/${l}-relief.webp`, fine))),
    Promise.all(['sky', 'ways', 'lamps'].map((l) => picture(`./light/${l}.webp`, light))),
  ])
  return { ...body, pictures: { colour, relief, light: lit } }
}
