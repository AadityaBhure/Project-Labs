/* Everything heard on board, made here: water along the hull, the engine, steps, switches, the horn, a kettle and a radio. */

import type { Vector } from './model.ts'

/** A slow waltz of our own for the radio: melody and bass, as MIDI notes; 0 is silence. Three beats to a bar. */
export const MELODY = [
  76, 0, 74, 72, 0, 67, 69, 0, 72, 71, 0, 0, 74, 0, 72, 71, 0, 67, 69, 71, 74, 72, 0, 0,
  76, 0, 77, 79, 0, 76, 74, 0, 72, 69, 0, 0, 67, 69, 71, 72, 0, 76, 74, 0, 71, 72, 0, 0,
]
export const BASS = [48, 45, 53, 55, 55, 52, 50, 48, 48, 52, 53, 50, 55, 45, 55, 48]
export const CHORDS = [[64, 67], [60, 64], [65, 69], [62, 67], [62, 65], [60, 67], [65, 69], [64, 67], [64, 67], [67, 72], [65, 69], [62, 69], [62, 65], [60, 64], [62, 65], [64, 67]]
export const BEAT = 0.52
export const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** What things sound like when they are struck: pitch, length and loudness of the knock, then what rings and how long. */
const STRUCK: Record<string, [number, number, number, number[], number]> = {
  soft: [120, 0.14, 0.7, [], 0], fruit: [250, 0.07, 0.8, [], 0], paper: [1500, 0.09, 0.25, [], 0], book: [180, 0.1, 1.1, [], 0], rubber: [320, 0.07, 0.8, [], 0],
  wood: [430, 0.07, 0.9, [], 0], china: [2300, 0.03, 0.5, [1950, 3120], 0.16], glassy: [2700, 0.03, 0.5, [2480, 4050], 0.3], metal: [1300, 0.05, 0.6, [870, 1510, 2330], 0.4],
}

export function createSounds() {
  let context: AudioContext | null = null
  let out: GainNode
  let noise: AudioBuffer
  let muted = false
  const steady: Record<string, { gain: GainNode; tune?: (rate: number) => void }> = {}
  let radio: GainNode | null = null
  let diesels: { gain: GainNode; soft: BiquadFilterNode; parts: { o: OscillatorNode; order: number }[] }[] = []
  let next = 0
  let beat = 0

  function open() {
    if (context) return void context.resume()
    context = new AudioContext()
    out = context.createGain()
    out.gain.value = muted ? 0 : 0.7
    const squash = context.createDynamicsCompressor()
    out.connect(squash).connect(context.destination)
    noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

    const hiss = (low: number, wide: number) => {
      const from = context!.createBufferSource()
      const filter = context!.createBiquadFilter()
      const gain = context!.createGain()
      Object.assign(from, { buffer: noise, loop: true })
      filter.type = 'bandpass'
      filter.frequency.value = low
      filter.Q.value = wide
      gain.gain.value = 0
      from.connect(filter).connect(gain).connect(out)
      from.start()
      return { gain, tune: (rate: number) => filter.frequency.setTargetAtTime(low * rate, context!.currentTime, 0.4) }
    }
    steady.water = hiss(420, 0.5)
    steady.wind = hiss(240, 0.9)
    steady.boil = hiss(2600, 0.8)
    steady.rub = hiss(900, 0.7)

    // Two diesels under the floor. Six cylinders fire three times in each turn; below that is the shaking of
    // the engine itself, above it the clatter. The two never run quite alike, so together they throb.
    diesels = [0, 1].map((side) => {
      const gain = context!.createGain()
      const soft = context!.createBiquadFilter()
      const place = context!.createStereoPanner()
      soft.type = 'lowpass'
      gain.gain.value = 0
      place.pan.value = side ? 0.25 : -0.25
      const parts = [3, 1.5, 1, 6].map((order, i) => {
        const o = context!.createOscillator()
        const g = context!.createGain()
        o.type = i === 0 ? 'sawtooth' : 'triangle'
        g.gain.value = [0.55, 0.4, 0.3, 0.16][i]
        o.connect(g).connect(soft)
        o.start()
        return { o, order }
      })
      soft.connect(gain).connect(place).connect(out)
      return { gain, soft, parts }
    })

    // A small speaker: no deep notes and no high ones.
    radio = context.createGain()
    radio.gain.value = 0
    const small = context.createBiquadFilter()
    small.type = 'highpass'
    small.frequency.value = 260
    const box = context.createBiquadFilter()
    box.type = 'lowpass'
    box.frequency.value = 2700
    radio.connect(small).connect(box).connect(out)
  }

  function level(name: string, to: number, rate?: number) {
    if (!context || !steady[name]) return
    steady[name].gain.gain.setTargetAtTime(to, context.currentTime, 0.12)
    if (rate !== undefined) steady[name].tune?.(rate)
  }
  function tone(at: number, freq: number, long: number, loud: number, type: OscillatorType, into: AudioNode) {
    const o = context!.createOscillator()
    const g = context!.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(loud, at + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0005, at + long)
    o.connect(g).connect(into)
    o.start(at)
    o.stop(at + long + 0.05)
  }
  /** A short knock: how high, how long and how loud. */
  function knock(high: number, long: number, loud: number) {
    if (!context) return
    const now = context.currentTime
    const from = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    from.buffer = noise
    filter.type = 'bandpass'
    filter.frequency.value = high
    filter.Q.value = 1.4
    gain.gain.setValueAtTime(loud, now)
    gain.gain.exponentialRampToValueAtTime(0.0005, now + long)
    from.connect(filter).connect(gain).connect(out)
    from.start(now, Math.random() * 2)
    from.stop(now + long)
  }

  /** Something of this stuff struck: `loud` counts how hard and how near. */
  function strike(feel: string, loud: number) {
    const [high, long, much, rings, lasts] = STRUCK[feel] ?? STRUCK.wood
    const vary = 0.92 + Math.random() * 0.16
    knock(high * vary, long, loud * much)
    if (context && loud > 0.02) rings.forEach((f, i) => tone(context!.currentTime, f * vary, lasts, (loud * 0.2) / (1 + i), 'sine', out))
  }

  let struck = 0
  let horn: (() => void) | null = null
  return {
    /** Browsers only allow sound after a press. */
    open,
    get muted() {
      return muted
    },
    set muted(to) {
      muted = to
      if (context) out.gain.setTargetAtTime(to ? 0 : 0.7, context.currentTime, 0.05)
    },
    rest: () => void context?.suspend(),
    wake: () => void context?.resume(),
    level,
    strike,
    /** The horn for as long as it is pressed. */
    blow(on: boolean) {
      if (!context) return
      if (!on) {
        horn?.()
        horn = null
      } else if (!horn) {
        const g = context.createGain()
        const filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = 1400
        g.gain.setValueAtTime(0, context.currentTime)
        g.gain.linearRampToValueAtTime(0.16, context.currentTime + 0.07)
        filter.connect(g).connect(out)
        const pipes = [174.6, 220].map((f) => {
          const o = context!.createOscillator()
          o.type = 'sawtooth'
          o.frequency.value = f
          o.connect(filter)
          o.start()
          return o
        })
        horn = () => {
          g.gain.setTargetAtTime(0, context!.currentTime, 0.06)
          for (const o of pipes) o.stop(context!.currentTime + 0.4)
        }
      }
    },
    /** Something falling into the sea, 0 to 1. */
    splash(loud: number) {
      knock(520, 0.35, 0.9 * loud)
      knock(1700, 0.6, 0.35 * loud)
    },
    pour() {
      for (let i = 0; i < 5; i++) setTimeout(() => knock(900 + 160 * i, 0.3, 0.16), i * 170)
    },
    sip: () => knock(1900, 0.22, 0.09),
    /** One engine: turns a minute, how hard it works (0 to 1), and how loud it is where the listener stands. */
    diesel(side: 0 | 1, rpm: number, load: number, near: number) {
      if (!context) return
      const { gain, soft, parts } = diesels[side]
      const now = context.currentTime
      const turns = Math.max(rpm, 60) / 60 * (side ? 1.012 : 1)
      for (const { o, order } of parts) o.frequency.setTargetAtTime(turns * order, now, 0.06)
      soft.frequency.setTargetAtTime(150 + rpm * 0.09 + 260 * load, now, 0.15)
      gain.gain.setTargetAtTime(near * Math.min(1, rpm / 500) * (0.42 + 0.4 * load + rpm / 9000), now, 0.12)
    },
    /** The starter turning an engine over, from and until so many seconds from now. */
    crank(from: number, until: number) {
      if (!context) return
      const now = context.currentTime
      for (let at = from; at < until; at += 0.13) tone(now + at, 62 + 5 * Math.random(), 0.12, 0.3, 'sawtooth', out)
    },
    /** The bow or the side coming down on a wave, 0 to 1. */
    slam(hard: number) {
      if (!context || context.currentTime < struck) return
      struck = context.currentTime + 0.9
      knock(75, 0.5, 1.6 * hard)
      knock(700, 0.9, 0.22 * hard)
    },
    step: (inside: boolean) => knock((inside ? 170 : 240) * (0.9 + Math.random() * 0.2), 0.09, 0.5),
    click: () => knock(2300, 0.03, 0.5),
    /** The wipers go over once, which takes so many seconds. */
    wipe: (long: number) => knock(1400, long * 0.7, 0.05),
    slide: () => knock(620, 0.4, 0.28),
    thud: () => knock(150, 0.16, 0.9),
    clink: () => {
      if (context) [2100, 3370].forEach((f) => tone(context!.currentTime, f, 0.18, 0.05, 'sine', out))
    },
    horn() {
      if (!context) return
      const now = context.currentTime
      for (const f of [174.6, 220]) {
        const o = context.createOscillator()
        const g = context.createGain()
        o.type = 'sawtooth'
        o.frequency.value = f
        g.gain.setValueAtTime(0, now)
        g.gain.linearRampToValueAtTime(0.16, now + 0.07)
        g.gain.setValueAtTime(0.16, now + 1.3)
        g.gain.linearRampToValueAtTime(0, now + 1.6)
        const filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = 1400
        o.connect(filter).connect(g).connect(out)
        o.start(now)
        o.stop(now + 1.7)
      }
    },
    /** Loudness of the radio where the listener is; keeps the tune going. */
    radio(on: boolean, loud: number) {
      if (!context || !radio) return
      radio.gain.setTargetAtTime(on ? loud : 0, context.currentTime, 0.1)
      if (!on) {
        next = 0
        return
      }
      if (next < context.currentTime - 0.5) next = context.currentTime + 0.1
      while (next < context.currentTime + 0.25) {
        const bar = Math.floor(beat / 3) % BASS.length
        const note = MELODY[beat % MELODY.length]
        if (note) tone(next, pitch(note), 1.3, 0.34, 'triangle', radio)
        if (beat % 3 === 0) tone(next, pitch(BASS[bar] + 12), 0.9, 0.3, 'triangle', radio)
        else for (const c of CHORDS[bar]) tone(next, pitch(c), 0.4, 0.1, 'triangle', radio)
        next += BEAT
        beat++
      }
    },
  }
}

/** More about a sound, for ears that can use it: which thing, on what, where, how fast and how heavy. */
export interface What {
  name?: string
  on?: string
  at?: Vector
  speed?: number
  mass?: number
  kind?: 'switch' | 'knob' | 'lever' | 'key'
}
type Made = ReturnType<typeof createSounds>
export interface Sounds extends Omit<Made, 'open' | 'rest' | 'wake' | 'level' | 'strike' | 'click' | 'splash' | 'pour' | 'sip'> {
  open(): void
  rest(): void
  wake(): void
  level(name: string, to: number, rate?: number, what?: What): void
  strike(feel: string, loud: number, what?: What): void
  click(what?: What): void
  splash(loud: number, what?: What): void
  pour(what?: What): void
  sip(what?: What): void
}
