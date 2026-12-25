/* Runs the engine and the water in the browser's sound thread, a few milliseconds at a time. */

import { Diesel, PARTS } from './diesel.ts'
import { OUTPUTS, Water } from './water.ts'

// The sound thread has names of its own, which TypeScript's browser types leave out.
declare const sampleRate: number
declare function registerProcessor(name: string, make: unknown): void
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}

registerProcessor('diesel', class extends AudioWorkletProcessor {
  private engine: Diesel
  private spare = Array.from({ length: PARTS }, () => new Float32Array(128))
  constructor(options: { processorOptions: { seed: number } }) {
    super()
    this.engine = new Diesel(sampleRate, options.processorOptions.seed)
    this.port.onmessage = ({ data }) => {
      if (data.only) this.engine.only = data.only
      this.engine.tell(data)
    }
  }
  process(_: unknown, outputs: Float32Array[][]) {
    const [block, exhaust, prop] = outputs.map((o, i) => o[0] ?? this.spare[i])
    this.engine.run(block, exhaust, prop)
    return true
  }
})

registerProcessor('water', class extends AudioWorkletProcessor {
  private water = new Water(sampleRate)
  private spare = Array.from({ length: OUTPUTS }, () => new Float32Array(128))
  constructor() {
    super()
    this.port.onmessage = ({ data }) => this.water.tell(data)
  }
  process(_: unknown, outputs: Float32Array[][]) {
    this.water.run(outputs.map((o, i) => o[0] ?? this.spare[i]))
    return true
  }
})
