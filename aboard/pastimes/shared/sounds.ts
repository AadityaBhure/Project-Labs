/* What the pastimes sound like: chain, the winch, a fish in the pan, coffee, cards and paper. All of it is made here, and soft. */

import type { Skies, Stand } from '../../../sound/sounds-on-board/shared/ears.ts'
import { boiling } from '../../../sound/sounds-on-board/shared/liquid.ts'
import type { Space } from '../../../sound/sounds-on-board/shared/rooms.ts'
import { spaceOf } from '../../../sound/sounds-on-board/shared/rooms.ts'
import { breath, ring } from '../../../sound/sounds-on-board/shared/struck.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'

/** How loud each is, next to the sea and the engines in ears.ts. */
export const LOUD = { chain: 0.42, winch: 0.2, pan: 0.24, coffee: 0.3, clunk: 0.4, cards: 0.35, paper: 0.35 }

/** A loop: what `fill` makes, with its end laid over its beginning, at an even level. */
function looped(rate: number, secs: number, level: number, fill: (into: Float32Array) => void): Float32Array {
  const [n, over] = [Math.floor(rate * secs), Math.floor(rate * 0.35)]
  const raw = new Float32Array(n + over)
  fill(raw)
  const out = raw.slice(0, n)
  for (let i = 0; i < over; i++) out[i] = raw[i] * Math.sqrt(i / over) + raw[n + i] * Math.sqrt(1 - i / over)
  const share = level / Math.sqrt(out.reduce((sum, v) => sum + v * v, 0) / n || 1)
  return out.map((v) => v * share)
}
/** Iron links that run over a roller: a low, round tumble. High ringing is left out. */
export const chain = (rate: number) => looped(rate, 3, 0.1, (into) => {
  breath(into, rate, 0, 70, 420, 0.001, 1e4, 0.5)
  for (let t = 0; t < into.length / rate; t += 0.052 * (0.75 + 0.5 * Math.random())) {
    const [from, loud, off] = [Math.floor(t * rate), 0.05 + 0.06 * Math.random(), 0.9 + 0.2 * Math.random()]
    for (const [pitch, dies, share] of [[186, 34, 1], [312, 42, 0.8], [540, 60, 0.4], [910, 85, 0.12]]) ring(into, rate, from, pitch * off, dies, loud * share, 0.005)
  }
})
/** An electric motor in a box under the deck. */
export const winch = (rate: number) => looped(rate, 2, 0.1, (into) => {
  breath(into, rate, 0, 60, 260, 0.001, 1e4, 0.25)
  for (let i = 0; i < into.length; i++) {
    const t = i / rate
    const load = 1 + 0.18 * Math.sin(2 * Math.PI * 3 * t)
    into[i] += (0.1 * Math.sin(2 * Math.PI * 62 * t) + 0.07 * Math.sin(2 * Math.PI * 124 * t + 1) + 0.03 * Math.sin(2 * Math.PI * 186 * t + 2) + 0.012 * Math.sin(2 * Math.PI * 372 * t)) * load
  }
})
/** Butter around a fish: an even, warm hiss that breathes. No crackling, which would sound like clicks. */
export const sizzle = (rate: number) => looped(rate, 4, 0.09, (into) => {
  const high = new Float32Array(into.length)
  breath(into, rate, 0, 380, 1500, 0.001, 1e4, 1)
  breath(high, rate, 0, 1200, 3000, 0.001, 1e4, 0.3)
  for (let i = 0; i < into.length; i++) {
    const t = i / rate
    const breathes = 0.8 + 0.12 * Math.sin(2 * Math.PI * 1.5 * t) + 0.08 * Math.sin(2 * Math.PI * 4.25 * t + 1)
    into[i] = (into[i] + high[i]) * breathes
  }
})
/** The anchor comes home into its roller. */
export function clunk(rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 0.8))
  for (const [pitch, dies, loud] of [[92, 16, 0.5], [148, 22, 0.35], [233, 30, 0.2], [417, 44, 0.08]]) ring(out, rate, 0, pitch, dies, loud, 0.006)
  breath(out, rate, 0, 80, 500, 0.004, 0.04, 0.5)
  return out
}
/** A card laid on felt, or turned over. */
export function card(rate: number, turns: boolean): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 0.3))
  breath(out, rate, 0, 350, turns ? 2600 : 1700, turns ? 0.022 : 0.006, 0.022, 0.32)
  ring(out, rate, Math.floor(rate * (turns ? 0.05 : 0.004)), 165, 55, 0.1, 0.004)
  return out
}
export function shuffle(rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 1.2))
  for (let k = 0; k < 26; k++) {
    const one = new Float32Array(Math.ceil(rate * 0.12))
    breath(one, rate, 0, 350, 1900, 0.006, 0.014, 0.17)
    const from = Math.floor(rate * (0.03 + 0.034 * k + 0.006 * Math.random()))
    for (let i = 0; i < one.length && from + i < out.length; i++) out[from + i] += one[i]
  }
  return out
}
export function leaf(rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * 0.7))
  breath(out, rate, 0, 260, 2100, 0.13, 0.07, 0.4)
  breath(out, rate, Math.floor(rate * 0.24), 200, 1200, 0.03, 0.05, 0.25)
  return out
}

/** The same skies, with the pastimes heard under them. */
export function withPastimes(skies: Skies) {
  let context: AudioContext | null = null
  let places: Stand[] = []
  let next = 0
  const going: Record<string, { stand: Stand; from: AudioBufferSourceNode; level: number; to: number }> = {}
  const LOOPS: Record<string, [make: (rate: number) => Float32Array, at: Vector, space: Space, loud: number, near: number]> = {
    chain: [chain, [0, 1.65, -6.95], 'out', LOUD.chain, 1.6], winch: [winch, [0, 1.5, -6.16], 'out', LOUD.winch, 1.2],
    pan: [sizzle, [-0.86, 0.32, -2.75], 'fore', LOUD.pan, 0.7], coffee: [(rate) => boiling(rate, false), [-0.74, 0.4, -2.87], 'fore', LOUD.coffee, 0.4],
  }
  const wrap = (samples: Float32Array): AudioBuffer => {
    const buffer = context!.createBuffer(1, samples.length, context!.sampleRate)
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
    return buffer
  }
  function play(make: (rate: number) => Float32Array, at: Vector, loud: number) {
    if (!context || context.state !== 'running') return
    const stand = places[next++ % places.length]
    const from = context.createBufferSource()
    from.buffer = wrap(make(context.sampleRate))
    from.connect(stand.gain)
    Object.assign(stand, { at, level: loud, space: spaceOf(at) })
    from.start(context.currentTime + 0.02)
  }
  const own: Skies = {
    open(c, stand) {
      skies.open(c, stand)
      context = c
      for (const [name, [make, at, space, loud, near]] of Object.entries(LOOPS)) {
        const from = Object.assign(c.createBufferSource(), { buffer: wrap(make(c.sampleRate)), loop: true })
        const one = { stand: stand(at, space, loud, near), from, level: 0, to: 0 }
        one.stand.level = 0
        from.connect(one.stand.gain)
        from.start()
        going[name] = one
      }
      if (going.coffee) going.coffee.from.playbackRate.value = 0.62
      places = [0, 1, 2, 3].map(() => stand([0, 1, 0], 'house', 1, 1))
    },
    step(scene, here) {
      skies.step(scene, here)
      for (const one of Object.values(going)) {
        one.level += (one.to - one.level) * (1 - Math.exp(-scene.dt * 5))
        one.stand.level = one.level < 0.004 ? 0 : one.level
      }
    },
  }
  Object.defineProperty(own, 'slaps', { get: () => skies.slaps })
  return {
    skies: own,
    /** How loud a loop should become, 0 to 1. */
    level(name: 'chain' | 'winch' | 'pan' | 'coffee', to: number, at?: Vector) {
      const one = going[name]
      if (!one) return
      one.to = to
      if (at) one.stand.at = at
    },
    clunk: (at: Vector) => play(clunk, at, LOUD.clunk),
    card: (at: Vector, turns: boolean) => play((r) => card(r, turns), at, LOUD.cards),
    shuffle: (at: Vector) => play(shuffle, at, LOUD.cards),
    leaf: (at: Vector) => play(leaf, at, LOUD.paper),
  }
}
