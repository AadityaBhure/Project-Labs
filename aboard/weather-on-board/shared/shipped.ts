/*
 * Seawater on deck. The deck is cut into small squares, and water runs from each to the next as its own weight
 * takes it: to the lee side as she rolls, aft as she climbs a wave, and out through the slots under the rail. The same
 * squares remember what spray has made wet, roofs included. Needs no browser, so it can be tried in Node.
 */

import { deckAt, halfAt, LENGTH } from '../../walking-on-deck/shared/hull.ts'

export const ACROSS = 30
export const ALONG = 104
export const WIDE = 3.6
const DX = WIDE / ACROSS
const DZ = LENGTH / ALONG
const CELL = DX * DZ
const G = 9.81
/** Slots under the rail (the-boat/blender/deck.py), metres forward, and how high the rail is above the deck. */
const SCUPPERS = [-5.4, -3.6, -1.7, 0.3, 2.3, 4.0, 5.3]
const RAIL = 0.065
/** What stands on deck and keeps water out, from port to starboard and from bow to stern (z counts aft). */
const HOUSES = [[1.1, -2.46, 1.6], [0.96, 1.6, 5.45], [0.37, -4.72, -3.98]]

const across = (z: number) => {
  const s = -z / (LENGTH / 2)
  return halfAt(s, deckAt(s))
}
/** The deck's height: it rises to the bow, and a little to the middle. */
export function deckHeight(x: number, z: number): number {
  return deckAt(-z / (LENGTH / 2)) - 0.03 * Math.min(1, Math.abs(x) / Math.max(0.2, across(z))) ** 2
}

export function createShipped() {
  const N = ACROSS * ALONG
  const [depth, foam, wet, fresh, vx, vz] = Array.from({ length: 6 }, () => new Float32Array(N))
  const ground = new Float32Array(N)
  /** 0 where water cannot be, else 1. */
  const open = new Uint8Array(N)
  /** How wide the way out is, m: 0 for most of the edge. */
  const slot = new Float32Array(N)
  /** Flow to the next square to starboard and aft, m2/s. */
  const [qx, qz] = [new Float32Array(N), new Float32Array(N)]
  const spare = new Float32Array(N)
  const at = (i: number, j: number) => j * ACROSS + i
  const xOf = (i: number) => (i + 0.5) * DX - WIDE / 2
  const zOf = (j: number) => (j + 0.5) * DZ - LENGTH / 2

  for (let j = 0; j < ALONG; j++) {
    for (let i = 0; i < ACROSS; i++) {
      const [x, z] = [xOf(i), zOf(j)]
      const k = at(i, j)
      ground[k] = deckHeight(x, z)
      open[k] = Math.abs(x) < across(z) - 0.03 && !HOUSES.some(([half, from, to]) => Math.abs(x) < half && z > from && z < to) ? 1 : 0
    }
    // The outermost square on each side has the rail beside it.
    const near = SCUPPERS.filter((f) => Math.abs(-zOf(j) - f) < 0.13).length ? DZ : 0
    const row = Array.from({ length: ACROSS }, (_, i) => i).filter((i) => open[at(i, j)])
    if (near && row.length) slot[at(row[0], j)] = slot[at(row[row.length - 1], j)] = near
  }
  let busy = false
  /** All the water on deck, m3; the most that spray has wetted anything, 0 to 1; what ran out in the last step, m3, by side. */
  const sum = { water: 0, wet: 0, out: [0, 0] as [number, number] }

  /** How the flow between two squares changes; `climbs` is how much higher the next one lies because she leans. */
  function flow(was: number, k: number, next: number, upright: number, climbs: number, size: number, dt: number): number {
    if (!open[next]) return 0
    const fall = upright * (ground[k] + depth[k] - ground[next] - depth[next]) - climbs
    const h = fall > 0 ? depth[k] : depth[next]
    if (h < 2e-4) return 0
    // Planks and seams slow a thin layer most.
    const q = (was + ((G * h * fall) / size) * dt) / (1 + (1.3 + 0.007 / Math.max(h, 0.0015)) * dt)
    // No faster than water this deep can go down a slope like this.
    const most = h * (0.3 + 2.2 * Math.sqrt(G * h) + 1.2 * Math.sqrt(Math.abs(fall)))
    return Math.max(-most, Math.min(most, q))
  }

  function run(dt: number, up: [number, number, number]) {
    for (let j = 0; j < ALONG; j++) {
      for (let i = 0; i < ACROSS; i++) {
        const k = at(i, j)
        if (!open[k]) continue
        qx[k] = i + 1 < ACROSS ? flow(qx[k], k, k + 1, up[1], up[0] * DX, DX, dt) : 0
        qz[k] = j + 1 < ALONG ? flow(qz[k], k, k + ACROSS, up[1], up[2] * DZ, DZ, dt) : 0
      }
    }
    // Nothing gives more than it has.
    for (let j = 0; j < ALONG; j++) {
      for (let i = 0; i < ACROSS; i++) {
        const k = at(i, j)
        if (!open[k]) continue
        const [west, north] = [i ? k - 1 : -1, j ? k - ACROSS : -1]
        const leaves = (Math.max(0, qx[k]) + (west >= 0 ? Math.max(0, -qx[west]) : 0)) * DZ + (Math.max(0, qz[k]) + (north >= 0 ? Math.max(0, -qz[north]) : 0)) * DX
        const has = depth[k] * CELL
        spare[k] = leaves * dt > has ? has / (leaves * dt) : 1
      }
    }
    for (let j = 0; j < ALONG; j++) {
      for (let i = 0; i < ACROSS; i++) {
        const k = at(i, j)
        if (!open[k]) continue
        if (qx[k]) qx[k] *= qx[k] > 0 ? spare[k] : spare[k + 1]
        if (qz[k]) qz[k] *= qz[k] > 0 ? spare[k] : spare[k + ACROSS]
      }
    }
    for (let j = 0; j < ALONG; j++) {
      for (let i = 0; i < ACROSS; i++) {
        const k = at(i, j)
        if (!open[k]) continue
        const [inX, inZ] = [i ? qx[k - 1] : 0, j ? qz[k - ACROSS] : 0]
        let h = depth[k] + (((inX - qx[k]) * DZ + (inZ - qz[k]) * DX) / CELL) * dt
        const deep = Math.max(depth[k], 0.002)
        vx[k] = (0.5 * (inX + qx[k])) / deep
        vz[k] = (0.5 * (inZ + qz[k])) / deep
        // Out through the slots, and over the rail where it stands higher than that.
        const edge = i === 0 || i === ACROSS - 1 || !open[k - 1] || !open[k + 1]
        if (edge && h > 0) {
          const side = i > ACROSS / 2 ? 1 : 0
          // Towards the side that lies lower.
          const push = Math.max(0, h + (side ? -1 : 1) * up[0] * 0.12 * h * 4)
          let gone = slot[k] * 1.5 * Math.min(h, 0.03) * Math.sqrt(2 * G * push) * dt
          if (Math.abs(xOf(i)) > across(zOf(j)) - 0.2 && h > RAIL) gone += DZ * 0.4 * (h - RAIL) * Math.sqrt(2 * G * (h - RAIL)) * dt
          gone = Math.min(gone, h * CELL)
          h -= gone / CELL
          sum.out[side] += gone
        }
        // The last of it dries on the planks.
        depth[k] = Math.max(0, h - 0.00006 * dt)
      }
    }
  }

  return {
    depth, foam, wet, fresh, vx, vz, sum, open,
    /** Whether there is anything to work out or to show. */
    get busy() {
      return busy
    },
    /** Water that lands at a place on board: so many cubic metres, with so much air in it, spread over so many metres. */
    add(x: number, z: number, water: number, white: number, spread: number) {
      const [ci, cj] = [(x + WIDE / 2) / DX - 0.5, (z + LENGTH / 2) / DZ - 0.5]
      const [ri, rj] = [spread / DX, spread / DZ]
      let all = 0
      for (let pass = 0; pass < 2; pass++) {
        for (let j = Math.max(0, Math.ceil(cj - rj)); j <= Math.min(ALONG - 1, Math.floor(cj + rj)); j++) {
          for (let i = Math.max(0, Math.ceil(ci - ri)); i <= Math.min(ACROSS - 1, Math.floor(ci + ri)); i++) {
            const share = Math.max(0, 1 - ((i - ci) / ri) ** 2 - ((j - cj) / rj) ** 2)
            if (!pass) {
              all += share
              continue
            }
            const k = at(i, j)
            const h = (water * share) / all / CELL
            wet[k] = Math.min(1, wet[k] + h * 900 * 0.5 + 0.12 * share * Math.min(1, water * 1e5))
            fresh[k] = Math.min(1, fresh[k] + h * 160)
            if (!open[k]) continue
            foam[k] = (foam[k] * depth[k] + white * h) / (depth[k] + h + 1e-6)
            depth[k] += h
          }
        }
        if (!all) return
      }
      busy = true
    },
    /** `up` is the way up in the boat's own directions: starboard, up and aft. `airy` is how fast things dry. */
    step(dt: number, up: [number, number, number], airy: number) {
      sum.out = [0, 0]
      if (!busy || dt <= 0) return
      const parts = Math.max(1, Math.ceil(dt * 75))
      for (let n = 0; n < parts; n++) run(dt / parts, up)
      const [flat, dries, runs] = [Math.exp(-dt / 1.5), dt * airy, Math.exp(-dt / 2.6)]
      // Foam goes along with the water.
      spare.set(foam)
      sum.water = sum.wet = 0
      for (let j = 0; j < ALONG; j++) {
        for (let i = 0; i < ACROSS; i++) {
          const k = at(i, j)
          if (depth[k] > 2e-4) {
            const a = Math.max(0, Math.min(ACROSS - 1.001, i - (vx[k] * dt) / DX)), b = Math.max(0, Math.min(ALONG - 1.001, j - (vz[k] * dt) / DZ))
            const [i0, j0] = [Math.floor(a), Math.floor(b)]
            const [fa, fb, m] = [a - i0, b - j0, at(i0, j0)]
            foam[k] = ((spare[m] * (1 - fa) + spare[m + 1] * fa) * (1 - fb) + (spare[m + ACROSS] * (1 - fa) + spare[m + ACROSS + 1] * fa) * fb) * flat
            wet[k] = 1
            sum.water += depth[k] * CELL
          } else {
            foam[k] = 0
            wet[k] = Math.max(0, wet[k] - dries)
          }
          fresh[k] *= runs
          sum.wet = Math.max(sum.wet, wet[k])
        }
      }
      if (sum.water < 1e-5 && sum.wet <= 0) busy = false
    },
  }
}
export type Shipped = ReturnType<typeof createShipped>
