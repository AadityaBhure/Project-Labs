/*
 * What things on board can lie on and fall against. Walls, floors and stairs are the boxes that people walk on.
 * Those were made for feet and shoulders, so where a cup or a book needs more care there are finer ones here,
 * measured from the same scripts in the-boat/blender: x to starboard, y up, f forward, in metres.
 */

import { halfAt, LENGTH } from '../../walking-on-deck/shared/hull.ts'
import type { Box, Vector } from '../../walking-on-deck/shared/model.ts'
import type { Feel, Fixed } from './falling.ts'
import { createFixed } from './falling.ts'

type Size = [x0: number, x1: number, y0: number, y1: number, f0: number, f1: number]

/** A box; `lean` tips its top aft and `heel` its top to port, both in radians. */
function block([x0, x1, y0, y1, f0, f1]: Size, feel: Feel = 'wood', lean = 0, heel = 0, turn = 0): Fixed {
  const [cl, sl, ch, sh, ct, st] = [Math.cos(lean), Math.sin(lean), Math.cos(heel), Math.sin(heel), Math.cos(turn), Math.sin(turn)]
  const spin = ([x, y, z]: Vector): Vector => [x * ct + z * st, y, -x * st + z * ct]
  const tip = ([x, y, z]: Vector): Vector => {
    const [b, c] = [y * cl - z * sl, y * sl + z * cl]
    return spin([x * ch - b * sh, x * sh + b * ch, c])
  }
  return createFixed({
    kind: 'box', at: [(x0 + x1) / 2, (y0 + y1) / 2, -(f0 + f1) / 2], half: [(x1 - x0) / 2, (y1 - y0) / 2, (f1 - f0) / 2],
    axes: [tip([1, 0, 0]), tip([0, 1, 0]), tip([0, 0, 1])],
  }, feel)
}

const LOW = -0.65       // floor of the forward cabin
const COUNTER = 0.25
const FINE: [Size, Feel, lean?: number, heel?: number][] = [
  // the helm: a chest, a sloping panel and a top with a low edge in front of the window
  [[-1.05, 0.3, 0.45, 1.1, 1.945, 2.36], 'wood'], [[-1.05, 0.3, 1.02, 1.36, 2.09, 2.36], 'wood'],
  [[-1.05, 0.3, 1.0925, 1.3625, 1.993, 2.023], 'wood', -0.588],
  [[-1.05, 0.31, 1.352, 1.38, 2.34, 2.362], 'wood'], [[-0.025, 0.065, 1.27, 1.385, 1.96, 2.085], 'metal'], [[-0.55, -0.35, 1.36, 1.46, 2.1, 2.3], 'metal'],
  // the shelf behind the sofa, its edge, and the radio
  [[-0.4, 1.05, 1.395, 1.425, -1.55, -1.375], 'wood'], [[-0.4, 1.05, 1.42, 1.45, -1.386, -1.372], 'wood'],
  [[0.45, 0.79, 1.425, 1.65, -1.55, -1.418], 'wood'], [[-0.42, -0.375, 1.3, 1.62, -1.55, -1.38], 'wood'],
  // the sofa: a seat, a back that leans, and its arm
  [[-0.44, 1.05, 0.45, 0.845, -1.55, -0.99], 'soft'], [[-0.44, 1.05, 0.8, 1.37, -1.53, -1.42], 'soft', 0.12],
  [[-0.45, -0.39, 0.45, 1.03, -1.55, -0.99], 'wood'], [[-0.45, -0.39, 1.0, 1.21, -1.55, -1.38], 'wood'], [[-0.45, -0.39, 0.45, 1.02, -0.99, -0.6], 'wood'],
  // the table: a top on two feet
  [[-0.24, 0.84, 1.135, 1.17, -0.88, -0.36], 'wood'], [[-0.08, -0.02, 0.45, 1.135, -0.72, -0.52], 'wood'], [[0.62, 0.68, 0.45, 1.135, -0.72, -0.52], 'wood'],
  [[-0.08, -0.02, 0.45, 0.505, -0.84, -0.4], 'wood'], [[0.62, 0.68, 0.45, 0.505, -0.84, -0.4], 'wood'],
  // the galley: the counter around the sink, its raised edge, and the front below
  [[-1.5, -0.42, LOW, 0.09, 2.5, 4.0], 'wood'], [[-1.5, -0.93, 0.09, COUNTER, 3.14, 4.0], 'wood'], [[-0.57, -0.42, 0.09, COUNTER, 3.14, 4.0], 'wood'],
  [[-0.94, -0.56, 0.09, COUNTER, 3.14, 3.29], 'wood'], [[-0.94, -0.56, 0.09, COUNTER, 3.63, 4.0], 'wood'],
  [[-0.445, -0.41, 0.2, 0.272, 3.14, 4.012], 'wood'], [[-0.95, -0.41, 0.2, 0.272, 3.985, 4.012], 'wood'], [[-1.5, -0.98, 0.09, COUNTER, 2.42, 3.15], 'wood'],
  // the cooker, what pots stand on, and the rail around it
  [[-0.98, -0.45, -0.1, 0.265, 2.58, 3.142], 'metal'], [[-0.93, -0.55, 0.26, 0.2965, 2.68, 3.06], 'metal'],
  [[-0.985, -0.965, 0.25, 0.331, 2.6, 3.14], 'metal'], [[-0.475, -0.455, 0.25, 0.331, 2.6, 3.14], 'metal'], [[-0.98, -0.46, 0.25, 0.331, 2.595, 2.615], 'metal'], [[-0.98, -0.46, 0.25, 0.331, 3.125, 3.145], 'metal'],
  // the tap
  [[-1.015, -0.985, COUNTER, 0.5, 3.445, 3.475], 'metal'], [[-1.03, -0.97, COUNTER, 0.32, 3.34, 3.58], 'metal'],
  // the cupboard on the wall, the shelf for jars, and what stands in the rack behind the sink
  [[-1.28, -0.72, 0.68, 1.1, 2.42, 2.742], 'wood'], [[-0.72, -0.12, 0.79, 0.8155, 2.42, 2.56], 'wood'], [[-0.72, -0.12, 0.81, 0.84, 2.548, 2.56], 'wood'],
  [[-1.219, -1.049, 0.575, 0.634, 3.295, 3.465], 'china'], [[-1.168, -1.038, 0.575, 0.66, 3.535, 3.665], 'china'],
  // the desk, its edges and its lamp
  [[0.5, 1.45, 0.13, 0.1735, 3.2, 4.0], 'wood'], [[0.545, 1.45, LOW, 0.14, 3.21, 3.99], 'wood'], [[0.488, 0.505, 0.14, 0.19, 3.3, 3.9], 'wood'],
  [[0.6, 1.125, 0.15, 0.195, 3.19, 3.212], 'wood'], [[0.6, 0.945, 0.15, 0.195, 3.985, 4.007], 'wood'], [[0.99, 1.08, 0.17, 0.185, 3.225, 3.315], 'metal'], [[1.025, 1.045, 0.18, 0.42, 3.26, 3.28], 'metal'],
  // the bed and the lockers beside it
  [[-0.74, 0.74, -0.35, 0.165, -5.4, -3.44], 'wood'], [[-0.7, 0.7, 0.16, 0.3, -5.4, -3.48], 'soft'],
  [[-1.62, -1.02, -0.35, 0.3, -4.92, -1.98], 'wood'], [[1.02, 1.62, -0.35, 0.3, -4.92, -1.98], 'wood'],
  [[-1.032, -1.008, 0.29, 0.335, -4.92, -1.98], 'wood'], [[1.008, 1.032, 0.29, 0.335, -4.92, -1.98], 'wood'],
  // seats on deck
  [[-0.62, 0.62, 1.81, 1.902, 5.345, 5.73], 'soft'], [[-1.2, 0, 1.63, 1.66, -6.82, -6.42], 'wood'],
  // the sides of both stairwells below the floor, and what is under the stairs
  [[-0.42, -0.34, -0.45, 0.45, -1.6, -0.5], 'wood'], [[-1.1, -1.0, -0.45, 0.45, -1.6, -0.5], 'wood'], [[-1.1, -0.34, -0.45, 0.45, -0.6, -0.5], 'wood'], [[-1.1, -0.34, -0.45, -0.35, -1.7, -0.5], 'wood'],
  [[0.24, 0.32, -0.75, 0.45, 1.2, 2.42], 'wood'], [[1.0, 1.1, -0.75, 0.45, 1.2, 2.42], 'wood'], [[0.24, 1.1, -0.75, 0.45, 1.2, 1.3], 'wood'], [[0.24, 1.1, -0.75, LOW, 1.2, 2.5], 'wood'],
  // the bulkheads, from the doorways out to the ship's sides
  [[1.0, 1.75, -0.8, 1.12, -1.68, -1.54], 'wood'], [[-1.75, -1.0, -0.8, 1.12, -1.68, -1.54], 'wood'], [[1.0, 1.75, -0.9, 1.16, 2.3, 2.44], 'wood'], [[-1.75, -1.0, -0.9, 1.16, 2.3, 2.44], 'wood'],
  [[-1.7, 1.7, -0.6, 1.1, -5.52, -5.42], 'wood'], [[-1.2, 1.2, -0.9, 1.4, 6.02, 6.12], 'wood'],
  // the fire extinguisher
  [[0.366, 0.45, 0.87, 1.14, 1.378, 1.462], 'metal'],
]
/** Boxes for people that are finer above, or were only there to keep shoulders off the hull. */
const instead = (b: Box): boolean => {
  const [x, y, f] = [b.at[0], b.at[1], -b.at[2]]
  const top = y + b.half[1]
  if (b.rail || b.name === 'helm' || b.name.startsWith('door') || b.name.startsWith('lid') || b.name === 'hatch') return true
  const hull = Math.abs(x) - b.half[0] > 0.25 && Math.abs(top - 1.1) < 0.03 && b.half[1] > 0.6 && f > 2.4 && f < 6
  const aft = Math.abs(x) - b.half[0] > 1.3 && Math.abs(top - 1.08) < 0.01 && f < -1.6
  const finer = [[0.86, -1.275], [1.12, -1.075], [1.17, -0.62], [0.25, 3.275], [0.17, 3.6], [0.28, -4.425], [0.3, -3.45], [1.66, -6.62], [1.9, 5.535]]
  return hull || aft || finer.some(([t, at]) => Math.abs(top - t) < 0.008 && Math.abs(f - at) < 0.02)
}

export function createPlaces(boxes: Box[]): Fixed[] {
  const out = boxes.filter((b) => b.kind === 'solid' && !instead(b)).map((b) => {
    const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)]
    // A sheet of glass gets some body, or fast things would slip past it.
    return createFixed({ kind: 'box', at: b.at, axes: [[c, 0, -s], [0, 1, 0], [s, 0, c]], half: b.half.map((h) => Math.max(h, 0.008)) as Vector }, b.at[1] + b.half[1] > 1.04 && b.half[1] < 0.06 ? 'deck' : 'wood')
  })
  for (const [size, feel, lean, heel] of FINE) out.push(block(size, feel, lean, heel))
  // The inside of the hull: flat pieces from frame to frame, each leaning as the side does there.
  const half = (f: number, y: number) => halfAt(f / (LENGTH / 2), y) - 0.055
  for (const [f0, f1, low, high] of [[2.42, 6.02, LOW, 1.24], [-5.42, -1.58, -0.35, 1.1]]) {
    const [rows, frames] = [5, Math.round((f1 - f0) / 0.4)]
    for (let i = 0; i < frames; i++) {
      for (let k = 0; k < rows; k++) {
        const [f, y, l, h] = [f0 + ((i + 0.5) * (f1 - f0)) / frames, low + ((k + 0.5) * (high - low)) / rows, (f1 - f0) / frames, (high - low) / rows]
        const [dy, df] = [(half(f, y + h / 2) - half(f, y - h / 2)) / h, (half(f + l / 2, y) - half(f - l / 2, y)) / l]
        const x = half(f, y)
        for (const side of [-1, 1]) {
          const thick = 0.12
          const wall = block([-thick, 0, -h * 0.56, h * 0.56, -l * 0.55, l * 0.55], 'wood', 0, -side * Math.atan(dy), -side * Math.atan(df))
          // Its inner face passes through the side of the hull.
          const middle = wall.axes[0].map((v, a) => v * side * thick / 2 + [side * x, y, -f][a]) as Vector
          out.push(createFixed({ kind: 'box', at: middle, axes: wall.axes, half: [thick / 2, h * 0.56, l * 0.55] }, 'wood'))
        }
      }
    }
  }
  // Shelves and low boards that follow the hull: how far their middle is from its side, half as wide as they are.
  const follows: [sides: number[], f0: number, f1: number, from: number, wide: number, y0: number, y1: number][] = [
    // the shelves for books in the bow, and their edge
    [[-1, 1], 4.2, 5.74, 0.13, 0.075, 0.55, 0.5935], [[-1, 1], 4.2, 5.74, 0.195, 0.006, 0.585, 0.635],
    // the plates' shelf in the galley, and its edge
    [[-1], 3.2, 3.93, 0.1675, 0.1075, 0.545, 0.575], [[-1], 3.2, 3.93, 0.27, 0.006, 0.565, 0.605],
    // along the back of the galley, the desk and the lockers in the aft cabin
    [[-1], 2.47, 4.0, 0.085, 0.032, 0.2, 0.3125], [[1], 3.2, 4.0, 0.085, 0.032, 0.13, 0.2325], [[-1, 1], -4.915, -1.985, 0.085, 0.032, 0.25, 0.3625],
  ]
  for (const [sides, f0, f1, from, wide, y0, y1] of follows) {
    const n = Math.ceil((f1 - f0) / 0.2)
    const long = (f1 - f0) / n
    for (const side of sides) {
      for (let f = f0; f < f1 - long / 2; f += long) {
        const [x, slope] = [half(f + long / 2, y1) + 0.055, (half(f + long, y1) - half(f, y1)) / long]
        const m = side * (x - from)
        out.push(block([m - wide, m + wide, y0, y1, f - 0.01, f + long + 0.01], 'wood', 0, 0, -side * Math.atan(slope)))
      }
    }
  }
  // Around the deck runs a low wall. The wires above it stop people, not things.
  for (const b of boxes) {
    if (b.kind !== 'solid' || !b.rail || !b.turn && b.half[0] > 0.1 || b.half[0] > 0.04 || b.at[1] < 1.5) continue
    const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)]
    out.push(createFixed({ kind: 'box', at: [b.at[0], b.at[1] - b.half[1] + 0.07, b.at[2]], axes: [[c, 0, -s], [0, 1, 0], [s, 0, c]], half: [0.05, 0.055, b.half[2]] }, 'wood'))
  }
  out.push(block([-1.44, 1.44, 1.2, 1.296, -7.01, -6.91], 'wood'))
  return out
}

/** The drawer below the bed, from where it is when it is shut. */
export const DRAWER: Size[] = [[-0.625, 0.625, -0.272, 0.078, -3.472, -3.445], [-0.57, 0.57, -0.26, -0.145, -3.95, -3.47], [-0.57, -0.556, -0.25, 0.03, -3.95, -3.47], [0.556, 0.57, -0.25, 0.03, -3.95, -3.47], [-0.57, 0.57, -0.25, 0.03, -3.964, -3.95]]
export const drawer = () => DRAWER.map((s) => block(s, 'wood'))
