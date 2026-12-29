/* Rain, thunder and gulls, put in their places around the boat. */

import type { Strike } from '../../../sky/weather/shared/lightning.ts'
import type { Skies, Stand } from '../../../sound/sounds-on-board/shared/ears.ts'
import type { Space } from '../../../sound/sounds-on-board/shared/rooms.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import { cry, RATE as CRIED } from './cry.ts'
import address from './falls.ts?worker&url'
import type { Fall } from './rain.ts'
import { OUT, OUTS } from './rain.ts'
import { hidden, RATE, thunder } from './thunder.ts'

/** How loud each is, next to the sea and the engines in ears.ts. */
export const LOUD = { roof: 0.2, above: 0.2, deck: 0.4, glass: 0.3, sea: 0.7, drips: 0.35, thunder: 1.5, shaken: 0.2, gulls: 0.12 }
const FAR = 40

export function createSkies(): Skies & { slaps: NonNullable<Skies['slaps']>; tell(fall: Fall): void; struck(strike: Strike): void; readonly waiting: number; calls: (() => Vector)[]; landed: () => void } {
  let context: AudioContext | null = null
  let node: AudioWorkletNode | null = null
  /** Deep notes that come straight through the planks. */
  let shaken: BiquadFilterNode | null = null
  let fall: Fall = { rain: 0, running: 0, wind: 0 }
  let sent = 0
  let seed = 1
  const rolls: { stand: Stand; from: AudioBufferSourceNode | null; way: [number, number]; until: number }[] = []
  /** Bangs that have not arrived yet. */
  const coming: { left: number; bolt: Float32Array; way: [number, number]; made: ReturnType<typeof thunder> | null }[] = []

  /** Two gulls can be heard at once. */
  const cries: AudioBuffer[] = []
  const gulls: { stand: Stand; at: (() => Vector) | null; until: number }[] = []

  return {
    slaps: [],
    /** Gulls that call, each with where it is now, seen from the boat. Emptied once heard. */
    calls: [],
    landed: () => undefined,
    get waiting() {
      return coming.length
    },
    tell(next) {
      fall = next
    },
    struck({ x, z, base, bolt }) {
      if (coming.length > 5) return
      const long = Math.hypot(x, z)
      coming.push({ left: Infinity, bolt: bolt ?? hidden(x, z, base, ++seed), way: [x / long, z / long], made: null })
    },
    open(c, stand) {
      context = c
      const places: [number, Vector, Space, number, number, boolean][] = [
        [OUT.roof, [-0.9, 2.5, 0.1], 'house', LOUD.roof, 1.3, false],
        [OUT.roofStarboard, [0.9, 2.5, 0.1], 'house', LOUD.roof, 1.3, false],
        [OUT.roof, [-0.8, 1.4, -3.6], 'fore', LOUD.above, 1.2, false],
        [OUT.roofStarboard, [0.8, 1.4, -3.6], 'fore', LOUD.above, 1.2, false],
        [OUT.roof, [-0.8, 1.65, 3.4], 'aft', LOUD.above, 1.2, false],
        [OUT.roofStarboard, [0.8, 1.65, 3.4], 'aft', LOUD.above, 1.2, false],
        [OUT.deck, [0, 1.2, -4.6], 'out', LOUD.deck, 2.2, false],
        [OUT.deck, [0, 1.4, 4.4], 'out', LOUD.deck, 2.2, false],
        [OUT.glass, [0, 1.95, -2.3], 'house', LOUD.glass, 1, false],
        [OUT.port, [-30, 0, 0], 'out', LOUD.sea, 30, true],
        [OUT.starboard, [30, 0, 0], 'out', LOUD.sea, 30, true],
        [OUT.drips, [-1.25, 1.2, 0.6], 'out', LOUD.drips, 1, false],
        [OUT.drips, [1.25, 1.2, -0.4], 'out', LOUD.drips, 1, false],
      ]
      const stands = places.map(([, at, space, loud, near, plain]) => Object.assign(stand(at, space, loud, near, plain), { level: 1, part: 'rain' }))
      shaken = c.createBiquadFilter()
      Object.assign(shaken, { type: 'lowpass' })
      shaken.frequency.value = 190
      for (const [at, space] of [[[0, 1.6, 0], 'house'], [[0, 0.6, -3.8], 'fore'], [[0, 0.8, 3.4], 'aft']] as [Vector, Space][]) shaken.connect(Object.assign(stand(at, space, LOUD.shaken, 3, true), { level: 1, part: 'thunder' }).gain)
      for (let i = 0; i < 3; i++) rolls.push({ stand: Object.assign(stand([0, 10, -FAR], 'out', LOUD.thunder, FAR, true), { part: 'thunder' }), from: null, way: [0, -1], until: 0 })
      // Made now, because each takes a few milliseconds.
      for (let i = 0; i < 6; i++) {
        const samples = cry()
        cries.push(c.createBuffer(1, samples.length, CRIED))
        cries[i].copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
      }
      for (let i = 0; i < 2; i++) gulls.push({ stand: Object.assign(stand([0, 10, 10], 'out', LOUD.gulls, 14), { part: 'gulls' }), at: null, until: 0 })
      c.audioWorklet.addModule(address).then(() => {
        node = new AudioWorkletNode(c, 'rain', { numberOfInputs: 0, numberOfOutputs: OUTS, outputChannelCount: Array.from({ length: OUTS }, () => 1) })
        places.forEach(([output], i) => node!.connect(stands[i].gain, output))
      }, () => undefined) // Without the sound thread there is still thunder.
    },
    step({ dt, body }) {
      if (!context) return
      const calls = this.calls.splice(0)
      for (const g of gulls) {
        if (g.until < context.currentTime) {
          const at = calls.shift()
          if (!at) continue
          const from = context.createBufferSource()
          from.buffer = cries[Math.floor(Math.random() * cries.length)]
          // No two calls are the same.
          from.playbackRate.value = 0.93 + 0.14 * Math.random()
          from.connect(g.stand.gain)
          from.start()
          Object.assign(g, { at, until: context.currentTime + from.buffer.duration / from.playbackRate.value })
          g.stand.level = 1
        }
        g.stand.at = g.at!()
      }
      if (node && (sent -= dt) <= 0) {
        sent = 0.1
        node.port.postMessage(fall)
      }
      const [s, c] = [Math.sin(body.heading), Math.cos(body.heading)]
      const seen = ([x, z]: [number, number]): Vector => [(x * c - z * s) * FAR, 10, (x * s + z * c) * FAR]
      for (const r of rolls) if (r.until > context.currentTime) r.stand.at = seen(r.way)
      for (const one of coming) {
        if (!one.made) {
          // One in a picture at most: it takes a few milliseconds. The nearest bang is still seconds away.
          one.made = thunder(one.bolt, ++seed)
          one.left = one.made.after
          break
        }
        one.left -= dt
      }
      const at = coming.findIndex((o) => o.left <= 0)
      if (at < 0) return
      const [{ made, way }] = coming.splice(at, 1)
      const roll = rolls.reduce((a, b) => (a.until < b.until ? a : b))
      roll.from?.stop()
      const buffer = context.createBuffer(1, made!.samples.length, RATE)
      buffer.copyToChannel(made!.samples as Float32Array<ArrayBuffer>, 0)
      const from = context.createBufferSource()
      from.buffer = buffer
      from.connect(roll.stand.gain)
      from.connect(shaken!)
      from.start()
      Object.assign(roll, { from, way, until: context.currentTime + buffer.duration })
      Object.assign(roll.stand, { at: seen(way), level: 1 })
    },
  }
}
