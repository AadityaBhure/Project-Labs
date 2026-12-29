/*
 * The anchor, and the chain between it and the boat. The chain hangs in the curve that its weight gives it, partly
 * along the sea bed, and pulls at the bow; that she turns into the wind and swings to and fro comes from this pull
 * and from nothing else. Works without a browser. Heights are metres in the world, forces newtons.
 */

import type { Vector } from '../../walking-on-deck/shared/model.ts'

/** The sea bed: a sand bank, this far under the still water. The sea on the page does not know about it. */
export const BED = 15
/** Chain on board, and what is let out by itself: three times the depth. */
export const CHAIN = { all: 90, usual: 45 }
/** 10 mm chain in water, N for each metre. */
const WEIGHT = 19.7
/** A rope with some give takes up the jerks. N for each metre, and N for each m/s that it is drawn out. */
const [GIVES, SLOWS] = [10_000, 5000]
/** An anchor of 30 kg, dug into sand. */
const HOLDS = 9000
/** Metres a second: falling through water, chain running out behind the anchor, let out by hand, and hauled in. */
const FALLS = 3.2
const RUNS = 1.7
const HAULS = 0.75
/** Where the chain leaves the boat: over the roller at the stem. */
export const ROLLER: Vector = [0, 1.62, -7.1]

export type AnchorState = 'up' | 'falling' | 'down' | 'coming'
export interface Sign {
  sign: 'splash' | 'bottom' | 'held' | 'drags' | 'free' | 'home'
}

/** How the chain lies when it is pulled sideways by `pull`: how far it reaches, and how much of it hangs. */
function lies(pull: number, chain: number, high: number): { far: number; hangs: number } {
  const a = Math.max(1, pull) / WEIGHT
  const hangs = Math.sqrt(high * high + 2 * high * a)
  if (hangs <= chain) return { far: chain - hangs + a * Math.acosh(1 + high / a), hangs }
  // All of it hangs: the curve through both ends.
  const want = Math.sqrt(Math.max(0, chain * chain - high * high))
  return { far: Math.min(want, 2 * a * Math.asinh(want / (2 * a))), hangs: chain }
}

export function createAnchor() {
  let state: AnchorState = 'up'
  /** Metres of chain outside the boat, and how fast it runs, outwards. */
  let chain = 0
  let runs = 0
  let until = CHAIN.usual
  /** The anchor in the world. */
  const at: Vector = [0, 0, 0]
  let falls = 0
  let pull = 0
  let hangs = 0
  let far = 0
  let dug = 0
  let wet = false
  let since = 0
  let quiet = 0
  let told = false
  const force: Vector = [0, 0, 0]
  const heard: Sign[] = []

  return {
    at, force, heard,
    get state() { return state },
    get chain() { return chain },
    get runs() { return runs },
    /** Newtons along the sea, and metres from the bow to the anchor over it. */
    get pull() { return pull },
    get far() { return far },
    get hangs() { return hangs },
    get until() { return until },
    get since() { return since },
    /** Whether she lies to it: dug in, with all the chain out. */
    get lies() { return state === 'down' && dug > 0.6 && chain > until - 1 },
    drop(from: Vector) {
      if (state !== 'up') return
      state = 'falling'
      at.splice(0, 3, ...from)
      chain = 0.4
      falls = runs = dug = since = 0
      wet = told = false
      until = CHAIN.usual
    },
    /** More chain holds better: it pulls the anchor along the sea bed and not upwards. */
    more(by: number) {
      until = Math.min(CHAIN.all, Math.max(BED + 4, until + by))
    },
    haul() {
      if (state !== 'up') state = 'coming'
    },
    /** `bow` is the roller in the world, `v` how fast it moves, `sea` the water's height there. */
    step(dt: number, bow: Vector, v: Vector, sea: number) {
      since += dt
      force.fill(0)
      pull = hangs = 0
      if (state === 'up' || dt <= 0) {
        runs = 0
        return
      }
      const bed = -BED
      const off: Vector = [at[0] - bow[0], at[1] - bow[1], at[2] - bow[2]]
      far = Math.hypot(off[0], off[2])
      const high = bow[1] - at[1]
      const before = chain

      if (state === 'falling') {
        // Through air it falls freely; water soon holds it to an even pace.
        const top = at[1] > sea ? 6 : FALLS
        falls += (at[1] > sea ? 7 : (top - falls) * 4) * dt
        falls = Math.min(falls, 6)
        at[1] -= falls * dt
        if (!wet && at[1] < sea) {
          wet = true
          heard.push({ sign: 'splash' })
        }
        // It stays below the bow until it lands.
        const along = 1 - Math.exp(-dt * 3)
        at[0] -= off[0] * along
        at[2] -= off[2] * along
        chain = Math.max(chain, bow[1] - at[1] + 0.2)
        if (at[1] <= bed) {
          at[1] = bed
          state = 'down'
          heard.push({ sign: 'bottom' })
        }
      } else {
        if (state === 'coming') chain = Math.max(0, chain - HAULS * dt * (pull > 2500 ? 0.5 : 1))
        else if (chain < until - 0.01) {
          // What she does not take along yet lies in a heap.
          chain = Math.min(until, chain + Math.min(RUNS, 0.3 + (until - chain) * 0.5) * dt)
        } else if (chain > until + 0.01) chain = Math.max(until, chain - HAULS * dt)

        if (at[1] <= bed + 0.01 && chain > high + 0.3) {
          // The pull that makes the chain and its rope reach as far as they have to.
          let [low, top] = [0, 60_000]
          for (let i = 0; i < 26; i++) {
            const middle = (low + top) / 2
            // The rope gives way along the line it is drawn, which is steep when there is little chain.
            const { hangs: up } = lies(middle, chain, high)
            const drawn = Math.hypot(middle, up < chain ? WEIGHT * up : (middle * high) / Math.max(far, 0.3))
            if (lies(middle, chain + drawn / GIVES, high).far < far) low = middle
            else top = middle
          }
          pull = (low + top) / 2
          const lie = lies(pull, chain, high)
          hangs = lie.hangs
          if (far > 0.05) {
            const way = [off[0] / far, off[2] / far]
            const leaves = -(v[0] * way[0] + v[2] * way[1])
            if (pull > 150) pull = Math.max(0, pull + SLOWS * leaves * Math.min(1, pull / 2500))
            force[0] = way[0] * pull
            force[2] = way[1] * pull
          }
          force[1] = -(hangs < chain ? WEIGHT * hangs : (WEIGHT * chain) / 2 + Math.min(30_000, (pull * high) / Math.max(far, 0.3)))
          // Pulled upwards it breaks out; pulled along the bed it digs in deeper.
          const flat = hangs < chain ? 1 : Math.max(0.12, 1 - 1.6 * (high / chain))
          const strength = HOLDS * flat * (0.25 + 0.75 * dug)
          if (pull > strength && far > 0.5) {
            const slides = Math.min(1.2, (pull - strength) / 3500) * dt
            at[0] -= (off[0] / far) * slides
            at[2] -= (off[2] / far) * slides
            dug = Math.min(1, dug + slides * (flat > 0.9 ? 0.8 : -0.8))
            dug = Math.max(0, dug)
            if (quiet <= 0 && dug > 0.9 && state === 'down') heard.push({ sign: 'drags' })
            if (dug > 0.9) quiet = 25
          } else if (state === 'down' && dug < 1 && pull > 60) {
            dug = Math.min(1, dug + dt * (pull / 900) * flat)
            if (dug >= 1 && !told) {
              told = true
              heard.push({ sign: 'held' })
            }
          }
          quiet -= dt
        } else if (state === 'coming') {
          // Straight up and down: it lets go of the sand and hangs from the bow.
          if (at[1] <= bed + 0.01 && dug >= 0) {
            heard.push({ sign: 'free' })
            dug = -1
          }
          const along = 1 - Math.exp(-dt * 1.6)
          at[0] -= off[0] * along
          at[2] -= off[2] * along
          at[1] = Math.max(bed, bow[1] - chain)
          force[1] = -WEIGHT * Math.min(chain, high) - 250
          if (chain <= 0.02) {
            state = 'up'
            since = 0
            heard.push({ sign: 'home' })
          }
        }
      }
      runs = (chain - before) / dt
    },
    /** Points of the chain from the roller down, as far as it can be seen: at most `deep` metres of it. */
    line(bow: Vector, deep: number, out: Vector[]) {
      const n = out.length
      const long = Math.min(deep, Math.max(0.02, state === 'falling' || far < 0.3 ? bow[1] - at[1] : chain))
      const [dx, dz] = [at[0] - bow[0], at[2] - bow[2]]
      const flat = Math.hypot(dx, dz) || 1
      const a = Math.max(1, pull) / WEIGHT
      // Along the curve, counted from its lowest point.
      const s0 = hangs ? (hangs < chain ? hangs : (hangs * 0.5 + (bow[1] - at[1]) * 0.5 / Math.tanh(Math.max(0.05, far / (2 * a))))) : 0
      for (let i = 0; i < n; i++) {
        const s = (long * i) / (n - 1)
        const p = out[i]
        if (!hangs || pull < 4) {
          p[0] = bow[0] + dx * Math.min(1, s / Math.max(chain, 1))
          p[1] = bow[1] - s
          p[2] = bow[2] + dz * Math.min(1, s / Math.max(chain, 1))
          continue
        }
        const [u, u0] = [Math.asinh((s0 - s) / a), Math.asinh(s0 / a)]
        const along = a * (u0 - u)
        p[0] = bow[0] + (dx / flat) * along
        p[1] = bow[1] - a * (Math.cosh(u0) - Math.cosh(u))
        p[2] = bow[2] + (dz / flat) * along
      }
      return long
    },
  }
}
export type Anchor = ReturnType<typeof createAnchor>
