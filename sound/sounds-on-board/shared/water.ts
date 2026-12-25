/*
 * The sea and the wind around the yacht, worked out sample by sample.
 *
 * Moving water is nearly silent. What is heard are the bubbles it traps: each rings at 3 divided by its radius in
 * metres, for as long as a small ball of air in water does, and its pitch rises as it reaches the surface
 * (Minnaert, 1933; van den Doel, 2005). Lapping is dozens of them, a wash is thousands, and those few thousand
 * together are as good as noise with the same colour.
 *
 * Wind is silent too, until it meets something. Behind a wire it sheds a whirl to one side and then the other,
 * 0.2 times its speed over the wire's thickness each second (Strouhal, 1878): the hum of the rigging.
 */

import { Band, createNoise, Low, noises, Wander } from './filters.ts'

export interface Weather {
  /** Speed of the wind as felt on board, m/s. */
  wind: number
  /** How rough the sea is, 0 (calm) to 1 (gale). */
  rough: number
  /** Speed through the water, m/s. */
  speed: number
  /** How fast the water climbs along the port and the starboard side, and at the bow, m/s. */
  sides: [number, number, number]
}
/** Port side, starboard side, bow, stern; the sea around in four directions; the rigging; wind at the ears, left and right. */
export const PLACES = { port: 0, starboard: 1, bow: 2, stern: 3, around: 4, rigging: 8, ears: 9 }
export const OUTPUTS = 11

const MOST = 110
/** Thickness of the wires and ropes aloft, m. */
const WIRES = [0.005, 0.0065, 0.008, 0.012]

export class Water {
  private told: Weather = { wind: 3, rough: 0.1, speed: 0, sides: [0, 0, 0] }
  private rate: number
  private noise: () => number

  // Bubbles, each a ringing pair of numbers that turns and shrinks.
  private x = new Float64Array(MOST)
  private y = new Float64Array(MOST)
  private cos = new Float64Array(MOST)
  private sin = new Float64Array(MOST)
  private pitch = new Float64Array(MOST)
  private rise = new Float64Array(MOST)
  private keep = new Float64Array(MOST)
  private where = new Uint8Array(MOST)
  private wait = new Int32Array(MOST)
  private count = 0

  private table = noises()
  /** Where each place reads its own stretch of the noise. */
  private read = [0, 1, 2, 3, 4, 5].map((k) => k * 40503)
  private slaps: { left: number; hard: number; place: number; body: Low; thud: number }[]
  private wash: Band[]
  private washes: Wander[]
  private far: { body: Low; hiss: Band; swell: Wander; crest: number; rising: number; high: number; low: Low }[]
  private wires: { ring: Band; own: Wander; thick: number }[]
  private rush: Band
  private ears: { low: Low; lower: Low; own: Wander }[]
  private gust: Wander
  private flurry: Wander

  constructor(rate: number, seed = 5) {
    this.rate = rate
    this.noise = createNoise(seed * 104729 + 7)
    const { noise } = this
    this.slaps = [0, 1, 2].map((place) => ({ left: 0.4 + place * 0.3, hard: 0, place, body: new Low(rate, 160), thud: 0 }))
    this.wash = [0, 1, 2, 3].map((k) => new Band(rate, [620, 620, 800, 480][k], 0.45))
    this.washes = [0, 1, 2, 3].map((k) => new Wander(1.7 + 0.4 * k, noise))
    this.far = [0, 1, 2, 3].map((k) => ({ body: new Low(rate, 380), hiss: new Band(rate, 1900, 0.5), swell: new Wander(0.16 + 0.03 * k, noise), crest: 0, rising: 0, high: 0, low: new Low(rate, 1600) }))
    this.wires = WIRES.map((thick, k) => ({ ring: new Band(rate, 200, 16), own: new Wander(0.9 + 0.35 * k, noise), thick }))
    this.rush = new Band(rate, 480, 0.5)
    this.ears = [0, 1].map(() => ({ low: new Low(rate, 130), lower: new Low(rate, 260), own: new Wander(5.5, noise) }))
    this.gust = new Wander(0.35, noise)
    this.flurry = new Wander(2.3, noise)
  }

  tell(to: Partial<Weather>) {
    Object.assign(this.told, to)
  }

  /** One bubble of this radius in metres; `rises` if it is near the surface. */
  bubble(radius: number, loud: number, place: number, rises: number, after = 0) {
    if (this.count === MOST) return
    const i = this.count++
    const decay = 0.13 / radius + 0.0072 * radius ** -1.5
    this.pitch[i] = Math.min(12000, 3 / radius)
    this.rise[i] = rises * decay
    this.keep[i] = Math.exp(-decay / this.rate)
    this.x[i] = 0
    this.y[i] = loud
    this.where[i] = place
    this.wait[i] = after * this.rate
    this.tune(i)
  }
  private tune(i: number) {
    const w = (2 * Math.PI * Math.min(this.pitch[i], 15000)) / this.rate
    this.cos[i] = Math.cos(w) * this.keep[i]
    this.sin[i] = Math.sin(w) * this.keep[i]
  }
  /** A handful of bubbles: small ones are far more common than large ones. */
  private handful(many: number, place: number, loud: number, spread: number, least = 0.0009, most = 0.011) {
    const { noise } = this
    for (; many > 0; many--) {
      if (many < 1 && Math.random() > many) return
      const u = Math.random()
      const radius = (least ** -1.1 + u * (most ** -1.1 - least ** -1.1)) ** (-1 / 1.1)
      this.bubble(radius, loud * (radius / 0.004) ** 0.75 * (0.35 + 0.65 * Math.abs(noise())), place, Math.random() < 0.4 ? 0.1 : 0.01, Math.random() * spread)
    }
  }

  /** Writes the next samples of every place. */
  run(out: Float32Array[]) {
    const { rate, told, x, y, cos, sin, read, table: { white, pink, mask } } = this
    const n = out[0].length
    const dt = n / rate
    for (const o of out) o.fill(0)

    const { rough, speed, sides } = told
    const fast = Math.min(1.3, Math.abs(speed) / 5)
    const blow = Math.max(0, told.wind * (1 + 0.22 * this.gust.run(dt) + 0.1 * this.flurry.run(dt)))

    // ---------------------------------------------------------- water against the planks
    for (const s of this.slaps) {
      const climbing = Math.min(1.4, Math.abs(sides[s.place]))
      // Little waves run into her sides all the time; a few of them slap.
      s.left -= dt * (0.5 + 2.4 * climbing + 1.6 * rough + 1.5 * fast)
      this.handful(dt * (5 + 60 * climbing ** 1.3 + 30 * rough + 60 * fast), s.place, 0.016 + 0.018 * climbing, dt)
      if (s.left < 0) {
        s.left = 0.35 + 1.1 * Math.random()
        s.hard = (0.12 + 0.5 * climbing + 0.3 * rough) * (0.3 + 0.7 * Math.random())
        s.thud = 1
        this.handful(4 + 26 * s.hard, s.place, 0.03 + 0.05 * s.hard, 0.16)
        // The hollow it leaves closes with one deep gulp.
        if (Math.random() < 0.6) this.bubble(0.011 + 0.014 * Math.random(), 0.05 + 0.1 * s.hard, s.place, 0.06, 0.03 + 0.05 * Math.random())
      }
      const buffer = out[s.place]
      const p = read[s.place]
      const [die, shrink] = [Math.exp(-1 / (rate * 0.045)), s.hard]
      if (s.thud > 1e-3) for (let i = 0; i < n; i++) {
        s.thud *= die
        buffer[i] += s.body.run(pink[(p + i) & mask] * s.thud * shrink) * 0.75
      }
    }
    // ---------------------------------------------------------- the wash she makes herself
    for (let k = 0; k < 4; k++) {
      const much = fast ** 1.6 * [0.16, 0.16, 0.34, 0.3][k] * (1 + 0.35 * this.washes[k].run(dt))
      if (much < 1e-4) continue
      const f = this.wash[k]
      f.set([620, 620, 800, 480][k] * (0.7 + 0.5 * fast), 0.45)
      const p = read[k] + 9001
      for (let i = 0; i < n; i++) out[k][i] += f.run(pink[(p + i) & mask]) * much
      this.handful(dt * 170 * fast, k, 0.02 * fast + 0.004, dt)
    }

    // ---------------------------------------------------------- the sea around, and crests that break on it
    const open = 0.1 + 0.9 * rough
    this.far.forEach((f, k) => {
      const place = PLACES.around + k
      if (f.crest <= 0 && Math.random() < dt * 0.45 * rough * rough) [f.crest, f.high] = [1, 0.25 + 0.75 * Math.random() ** 2]
      const e = 1 - f.crest
      const crest = f.crest > 0 ? f.high * Math.min(1, e / 0.22) * Math.min(1, f.crest / 0.6) : 0
      f.crest = Math.max(0, f.crest - dt / 3.4)
      const swell = 1 + 0.5 * f.swell.run(dt)
      const steady = 0.022 * open * swell + 0.075 * rough * swell
      f.body.set(300 + 500 * rough)
      f.hiss.set(1500 + 900 * crest, 0.5)
      f.low.set(1100 + 4200 * crest)
      const p = read[2 + (k % 4)]
      const buffer = out[place]
      const aim = crest * 0.2 * rough
      for (let i = 0; i < n; i++) {
        f.rising += (aim - f.rising) * 0.0006
        buffer[i] = f.body.run(pink[(p + i) & mask]) * steady * 1.6 + f.low.run(f.hiss.run(white[(p + i) & mask]) * (f.rising + steady * 0.12))
      }
    })

    // ---------------------------------------------------------- the wind
    const rigging = out[PLACES.rigging]
    this.wires.forEach((w, k) => {
      const p = read[k] + 5003
      const own = Math.max(0.5, blow * (1 + 0.13 * w.own.run(dt)))
      w.ring.set((0.2 * own) / w.thick, 14)
      // Slow air does not make a wire sing at all.
      const much = Math.max(0, own - 3) ** 2 * 0.00042 * (w.thick / 0.006)
      if (much > 1e-5) for (let i = 0; i < n; i++) rigging[i] += w.ring.run(white[(p + i) & mask]) * much
    })
    this.rush.set(260 + 38 * blow, 0.5)
    const past = Math.min(1.6, (blow / 12) ** 2) * 0.075
    for (let i = 0; i < n; i++) rigging[i] += this.rush.run(pink[(read[4] + i) & mask]) * past
    for (let k = 0; k < 2; k++) {
      const e = this.ears[k]
      const much = Math.min(1.5, (blow / 11) ** 2) * (0.55 + 0.45 * e.own.run(dt)) * 0.8
      const buffer = out[PLACES.ears + k]
      for (let i = 0; i < n; i++) buffer[i] = e.lower.run(e.low.run(pink[(read[5] + k * 7919 + i) & mask] + white[(read[4] + i) & mask] * 0.3)) * much
    }
    for (let k = 0; k < read.length; k++) read[k] = (read[k] + n + (Math.random() < 0.002 ? 977 * k : 0)) & mask

    // ---------------------------------------------------------- the bubbles
    for (let b = this.count - 1; b >= 0; b--) {
      let start = 0
      if (this.wait[b] > 0) {
        start = Math.min(n, this.wait[b])
        this.wait[b] -= start
        if (start === n) continue
      }
      const buffer = out[this.where[b]]
      let [p, q] = [x[b], y[b]]
      const [c, s] = [cos[b], sin[b]]
      for (let i = start; i < n; i++) {
        const t = p * c + q * s
        q = q * c - p * s
        p = t
        buffer[i] += p
      }
      x[b] = p
      y[b] = q
      if (p * p + q * q < 1e-9) {
        const last = --this.count
        for (const list of [x, y, cos, sin, this.pitch, this.rise, this.keep, this.where, this.wait]) list[b] = list[last]
        continue
      }
      this.pitch[b] += this.pitch[b] * this.rise[b] * dt
      this.tune(b)
    }
  }
}
