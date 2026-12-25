/* Reads the boat that blender/boat.py wrote: a line of JSON, then corners of 16 bytes, then triangles. */

import file from './boat.bin?url'

export type Vector = [number, number, number]

/** Right, up and back in metres, from the middle of the boat at the waterline. */
export interface Part {
  name: string
  at: Vector
  first: number
  count: number
  /** The box around it, from `at`. */
  low: Vector
  high: Vector
}

export interface Box {
  kind: 'solid' | 'use' | 'spot'
  name: string
  at: Vector
  half: Vector
  /** Turn to port, radians. */
  turn: number
  /** A railing or a pane of glass: it stops people but not their eyes. */
  rail?: boolean
  pane?: boolean
}

export interface Model {
  corners: Uint8Array
  triangles: Uint16Array
  materials: { name: string; colour: Vector }[]
  parts: Part[]
  boxes: Box[]
}

export const SCALE = 1 / 4000
export const CORNER = 16

export async function loadModel(): Promise<Model> {
  const answer = await fetch(file)
  if (!answer.ok) throw new Error('The boat could not be loaded.')
  const buffer = await answer.arrayBuffer()
  const long = new DataView(buffer).getUint32(0, true)
  const words = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, long))) as Pick<Model, 'materials' | 'parts' | 'boxes'> & { corners: number }
  const from = 4 + long
  const corners = new Uint8Array(buffer, from, words.corners * CORNER)
  const triangles = new Uint16Array(buffer, from + corners.length)
  const places = new Int16Array(buffer, from, (words.corners * CORNER) / 2)
  for (const part of words.parts) {
    part.low = [Infinity, Infinity, Infinity]
    part.high = [-Infinity, -Infinity, -Infinity]
    for (let i = part.first; i < part.first + part.count; i++) {
      for (let a = 0; a < 3; a++) {
        const v = places[(triangles[i] * CORNER) / 2 + a] * SCALE
        part.low[a] = Math.min(part.low[a], v)
        part.high[a] = Math.max(part.high[a], v)
      }
    }
  }
  return { ...words, corners, triangles }
}
