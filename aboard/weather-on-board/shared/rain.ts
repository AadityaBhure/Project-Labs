/*
 * The sound of rain, made of drops. Each drop is one small knock, as strong as a drop of its size, and what it
 * lands on gives the knock its voice: a thin roof drums, a deck of thick teak pats, glass ticks, and the sea hisses,
 * because there the drops are too many and too far to tell apart. Runs in Node too.
 */

import { Band, createNoise, Low, noises, Ringing } from '../../../sound/sounds-on-board/shared/filters.ts'

export const OUT = { roof: 0, deck: 1, glass: 2, port: 3, starboard: 4, drips: 5 }
export const OUTS = 6

export interface Fall {
  /** Rain in mm an hour. */
  rain: number
  /** How much water runs off the roof, 0 to 1. */
  running: number
  /** The wind as it is felt on board, m/s. */
  wind: number
  /** Spray that lands now on deck and on the windows, and that falls back into the sea, each 0 to 1. */
  deck?: number
  glass?: number
  sea?: number
}

/** Something drops land on: how many a second on it at 1 mm an hour, and what rings when they do. */
interface Ground {
  many: number
  /** Pitch, how fast it dies out, how loud. */
  rings: [number, number, number][]
  /** How long a knock lasts, seconds: water is soft, so a drop is a duller hammer on wood than on glass. */
  soft: number
  loud: number
}
const GROUNDS: Ground[] = [
  // Canvas over thin planks between beams 40 cm apart.
  { many: 150, rings: [[175, 90, 0.1], [285, 110, 0.24], [430, 150, 0.42], [670, 210, 0.6], [1090, 330, 0.75], [1750, 560, 0.8], [2900, 1000, 0.6]], soft: 0.00016, loud: 0.17 },
  // Thick teak on frames, heard from above, with the slap of the water itself.
  { many: 120, rings: [[340, 220, 0.14], [720, 340, 0.3], [1500, 660, 0.55], [2900, 1200, 0.75], [5200, 2100, 0.8]], soft: 0.00006, loud: 0.22 },
  { many: 26, rings: [[880, 210, 0.4], [1650, 300, 0.6], [2700, 420, 0.7], [4300, 640, 0.5]], soft: 0.00011, loud: 0.2 },
]

class Pelted {
  private rings: Ringing[]
  private soft: Low
  private wash: Band
  private ground: Ground
  private noise: () => number
  private rate: number
  private at = 0
  private left = 0
  constructor(rate: number, ground: Ground, noise: () => number, at: number) {
    this.rate = rate
    this.ground = ground
    this.noise = noise
    this.at = at
    this.rings = ground.rings.map(([p, d, l]) => new Ringing(rate, p, d, l))
    this.soft = new Low(rate, 1 / (2 * Math.PI * ground.soft))
    this.wash = new Band(rate, ground.rings[2][0], 0.6)
  }
  run(out: Float32Array, rain: number, gust: number) {
    const { ground, noise, rate } = this
    out.fill(0)
    if (rain < 0.02) {
      // Let what rang die out without sums that never end.
      this.left = 0
      return
    }
    const { white, mask } = noises()
    // Heavier rain has more drops, and bigger ones.
    const many = ground.many * rain ** 0.7 * gust
    const told = Math.min(many, 1400)
    const big = 0.5 + 0.28 * rain ** 0.21
    // The drops past counting run together into one even sound.
    const rest = Math.sqrt(Math.max(0, many - told) / rate) * big ** 3 * 1.3
    for (let i = 0; i < out.length; i++) {
      let x = 0
      if (--this.left <= 0) {
        // Sizes as they are in rain: many small drops, few large ones. The push of a drop goes with its mass and speed.
        const size = big * (0.45 - 0.42 * Math.log(1 - 0.9995 * Math.abs(noise())))
        x = Math.min(4.5, size ** 3) * (noise() > 0 ? 1 : -1)
        this.left += Math.max(1, (-Math.log(1 - 0.9999 * Math.abs(noise())) * rate) / told)
      }
      this.at = (this.at + 1) & mask
      x += rest * white[this.at]
      x = this.soft.run(x)
      let y = 0.35 * this.wash.run(x)
      for (const r of this.rings) y += r.run(x)
      out[i] = y * ground.loud
    }
  }
}

export class Rain {
  private now: Fall = { rain: 0, running: 0, wind: 0 }
  private to: Fall = { rain: 0, running: 0, wind: 0 }
  private rate: number
  private noise = createNoise(77)
  private grounds: Pelted[]
  private hiss: { at: number; one: Band; two: Low }[]
  private drips: { left: number; ring: Ringing; low: Ringing }[]
  private spray = { deck: 0, glass: 0, sea: 0 }
  private gust = 1
  private aim = 1
  private turn = 0
  constructor(rate: number) {
    this.rate = rate
    this.grounds = GROUNDS.map((g, i) => new Pelted(rate, g, createNoise(301 + i), i * 60_013))
    this.hiss = [0, 1].map((i) => ({ at: 20_011 + i * 91_003, one: new Band(rate, 3600, 0.35), two: new Low(rate, 9000) }))
    this.drips = Array.from({ length: 7 }, (_, i) => ({ left: (0.1 + 0.2 * i) * rate, ring: new Ringing(rate, 900 + 210 * i, 260, 0.8), low: new Ringing(rate, 330 + 37 * i, 150, 0.5) }))
  }
  tell(to: Partial<Fall>) {
    Object.assign(this.to, to)
  }
  /** Fills one block for each of OUT. */
  run(outs: Float32Array[]) {
    const { now, to, rate } = this
    const long = outs[0].length
    const soon = 1 - Math.exp(-long / rate / 0.4)
    for (const k of ['rain', 'running', 'wind'] as const) now[k] += (to[k] - now[k]) * soon
    // Rain comes in waves, more so in wind.
    this.turn -= long / rate
    if (this.turn <= 0) {
      this.turn = 0.5 + Math.abs(this.noise()) * 1.6
      this.aim = 1 + this.noise() * Math.min(0.5, 0.12 + 0.025 * now.wind)
    }
    this.gust += (this.aim - this.gust) * (1 - Math.exp(-long / rate / 0.5))
    const { gust } = this
    // Spray comes at once and is over in a second. A clump of it lands as hard as a cloudburst.
    const { spray } = this
    for (const k of ['deck', 'glass', 'sea'] as const) {
      const wanted = to[k] ?? 0
      spray[k] += (wanted - spray[k]) * (1 - Math.exp(-long / rate / (wanted > spray[k] ? 0.03 : 0.12)))
    }
    this.grounds[0].run(outs[OUT.roof], now.rain + 25 * spray.deck ** 2, gust)
    this.grounds[1].run(outs[OUT.deck], now.rain + 220 * spray.deck, gust)
    // Rain only reaches upright glass when wind carries it there.
    this.grounds[2].run(outs[OUT.glass], now.rain * Math.min(1.2, 0.08 + now.wind / 12) + 260 * spray.glass, gust)

    const { white, mask } = noises()
    const loud = (now.rain < 0.02 ? 0 : 0.05 * now.rain ** 0.45 * gust) + (spray.sea > 0.01 ? 0.16 * spray.sea : 0)
    this.hiss.forEach((h, side) => {
      const out = outs[OUT.port + side]
      if (!loud) return void out.fill(0)
      for (let i = 0; i < long; i++) {
        h.at = (h.at + 1) & mask
        out[i] = h.two.run(h.one.run(white[h.at])) * loud * 2.4
      }
    })

    // What runs off the roof falls a metre and a half, now here, now there.
    const out = outs[OUT.drips]
    out.fill(0)
    if (now.running < 0.01) return
    for (const d of this.drips) {
      for (let i = 0; i < long; i++) {
        let x = 0
        if (--d.left <= 0) {
          x = 0.4 + 0.6 * Math.abs(this.noise())
          d.left = (0.06 + 0.9 * Math.abs(this.noise()) * (1.05 - now.running) + 0.1 / (now.running + 0.05) * Math.abs(this.noise())) * rate
          d.ring.set(700 + 1500 * Math.abs(this.noise()), 240, 0.8)
        }
        out[i] += (d.ring.run(x) + d.low.run(x)) * 0.16
      }
    }
  }
}
