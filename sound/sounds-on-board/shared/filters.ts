/* Small building blocks for sound, each fed one sample at a time. They know nothing of browsers, so they also run in Node. */

/** Random numbers that can be repeated, -1 to 1. */
export function createNoise(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1
  return () => {
    s ^= s << 13
    s >>>= 0
    s ^= s >>> 17
    s ^= s << 5
    s >>>= 0
    return s / 2147483648 - 1
  }
}

/** Something that rings at one pitch and dies out: `decay` is how fast, per second. */
export class Ringing {
  private a = 0
  private b = 0
  private one = 0
  private two = 0
  private much = 0
  private rate: number
  constructor(rate: number, pitch: number, decay: number, loud = 1) {
    this.rate = rate
    this.set(pitch, decay, loud)
  }
  set(pitch: number, decay: number, loud: number) {
    const r = Math.exp(-decay / this.rate)
    const w = (2 * Math.PI * Math.min(pitch, this.rate * 0.45)) / this.rate
    this.a = 2 * r * Math.cos(w)
    this.b = r * r
    this.much = loud * Math.sin(w)
  }
  run(x: number): number {
    const y = this.a * this.one - this.b * this.two + this.much * x
    this.two = this.one
    this.one = Math.abs(y) < 1e-15 ? 0 : y
    return y
  }
}

/** Lets low sounds through. */
export class Low {
  private k = 0
  private y = 0
  private rate: number
  constructor(rate: number, pitch: number) {
    this.rate = rate
    this.set(pitch)
  }
  set(pitch: number) {
    this.k = 1 - Math.exp((-2 * Math.PI * Math.min(pitch, this.rate * 0.45)) / this.rate)
  }
  run(x: number): number {
    return (this.y += (x - this.y) * this.k)
  }
}

/** Lets a band through and can glide: a state-variable filter (Simper, 2013). Gives low, band and high at once. */
export class Band {
  private g = 0
  private k = 0
  private c = 0
  private one = 0
  private two = 0
  low = 0
  band = 0
  high = 0
  private rate: number
  constructor(rate: number, pitch: number, sharp: number) {
    this.rate = rate
    this.set(pitch, sharp)
  }
  set(pitch: number, sharp: number) {
    this.g = Math.tan((Math.PI * Math.min(pitch, this.rate * 0.45)) / this.rate)
    this.k = 1 / sharp
    this.c = 1 / (1 + this.g * (this.g + this.k))
  }
  run(x: number): number {
    const v3 = x - this.two
    const v1 = this.c * (this.one + this.g * v3)
    const v2 = this.two + this.g * v1
    this.one = 2 * v1 - this.one
    this.two = 2 * v2 - this.two
    this.low = v2
    this.band = v1 * this.k
    this.high = x - this.k * v1 - v2
    return this.band
  }
}

/** Noise with as much of it in every octave, as in most of nature (Kellet's filter). */
export class Pink {
  private b = [0, 0, 0]
  private noise: () => number
  constructor(noise: () => number) {
    this.noise = noise
  }
  run(): number {
    const w = this.noise()
    const b = this.b
    b[0] = 0.99765 * b[0] + w * 0.099046
    b[1] = 0.963 * b[1] + w * 0.2965164
    b[2] = 0.57 * b[2] + w * 1.0526913
    return (b[0] + b[1] + b[2] + w * 0.1848) * 0.22
  }
}

/** A few seconds of noise and of pink noise, made once: reading it back is far cheaper than making more. */
const LONG = 1 << 18
let white: Float32Array | null = null
let pink: Float32Array | null = null
export function noises(): { white: Float32Array; pink: Float32Array; mask: number } {
  if (!white || !pink) {
    const noise = createNoise(4711)
    const from = new Pink(noise)
    white = Float32Array.from({ length: LONG }, noise)
    pink = Float32Array.from({ length: LONG }, () => from.run())
  }
  return { white, pink, mask: LONG - 1 }
}

/** Something that wanders slowly around 0, mostly within -1 to 1; `often` is how fast, per second. */
export class Wander {
  private from = 0
  private to = 0
  private t = 1
  private often: number
  private noise: () => number
  constructor(often: number, noise: () => number) {
    this.often = often
    this.noise = noise
  }
  /** Moves on by this many seconds. */
  run(dt: number): number {
    this.t += dt * this.often
    if (this.t >= 1) {
      this.from = this.to
      this.to = this.noise()
      this.t %= 1
    }
    const e = this.t * this.t * (3 - 2 * this.t)
    return this.from + (this.to - this.from) * e
  }
}

/** A pipe or a gap: what goes in comes out later. */
export class Later {
  private line: Float32Array
  private at = 0
  constructor(samples: number) {
    this.line = new Float32Array(Math.max(1, Math.round(samples)))
  }
  get out(): number {
    return this.line[this.at]
  }
  put(x: number) {
    this.line[this.at] = Math.abs(x) < 1e-15 ? 0 : x
    this.at = (this.at + 1) % this.line.length
  }
}
