/* Runs the rain in the browser's sound thread. */

import { OUTS, Rain } from './rain.ts'

// The sound thread has names of its own, which TypeScript's browser types leave out.
declare const sampleRate: number
declare function registerProcessor(name: string, make: unknown): void
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}

registerProcessor('rain', class extends AudioWorkletProcessor {
  private rain = new Rain(sampleRate)
  private spare = Array.from({ length: OUTS }, () => new Float32Array(128))
  constructor() {
    super()
    this.port.onmessage = ({ data }) => this.rain.tell(data)
  }
  process(_: unknown, outputs: Float32Array[][]) {
    this.rain.run(outputs.map((o, i) => o[0] ?? this.spare[i]))
    return true
  }
})
