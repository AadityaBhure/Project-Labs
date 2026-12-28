/*
 * One of the yacht's engines, worked out sample by sample: a six-cylinder diesel, its starter, its wet exhaust,
 * its gearbox and its propeller.
 *
 * Nothing here is a tone of its own. A crankshaft turns, and what is heard is what happens at certain angles of it:
 * fuel that catches fire and knocks on the iron block, valves that shut, puffs that run down the exhaust pipe and
 * partly bounce back at its end. The pitch, the throb at low speed and the roar under load follow from that.
 */

import { Band, createNoise, Later, Low, noises, Ringing } from './filters.ts'

export interface Told {
  /** Revolutions a minute, once it runs. */
  rpm: number
  /** How hard it works, 0 to 1. */
  load: number
  /** The starter turns it over. */
  crank: boolean
  /** Fuel is let in. */
  on: boolean
  /** The propeller is in gear. */
  gear: boolean
  /** How far the exhaust is under water, 0 to 1. */
  under: number
}
/** What is heard of one engine at three places: the block itself, the end of the exhaust, and the propeller below. */
export const PARTS = 3

/** Where each cylinder fires in the two turns of a cycle: 1-5-3-6-2-4, evenly spread but never quite. */
export const ORDER = [0, 4, 2, 5, 1, 3]
/** Teeth around the flywheel and on the starter's pinion, and bars on its commutator. */
const [WHEEL, PINION, BARS] = [127, 10, 27]
const CRANKING = 185
/**
 * What the iron rings at, Hz, how fast that dies, and how loud it is. She has quiet engines on soft rubber feet, in a
 * lined box: the deep notes get out, the hard ones between 500 and 3000 Hz, which tire the ear, mostly do not.
 */
const IRON: [number, number, number][] = [
  [92, 170, 1.1], [178, 170, 1], [330, 150, 0.5], [545, 220, 0.36], [810, 290, 0.3], [1180, 380, 0.2], [1640, 480, 0.13], [2230, 600, 0.08], [3050, 760, 0.045], [4300, 950, 0.02],
]
/** Bubbles of water and gas in the mouth of the pipe. */
const GULPS = [[140, 34, 0.55], [245, 52, 0.45], [410, 80, 0.3]]
const BLADES = 4
const TEETH = 29

export class Diesel {
  /** Turns a second now, and how far through a cycle of two turns. */
  turns = 0
  cycle = 0
  /** Which part of it is heard. */
  only: 'all' | 'block' | 'exhaust' | 'gears' | 'starter' = 'all'

  private noise: () => number
  private table = noises()
  private read = 0
  /** How much of something is left after one sample, for things that die in so many seconds. */
  private left: Record<'flare' | 'knock' | 'rattle' | 'tick' | 'clack' | 'spits' | 'stopped', number>
  private told: Told = { rpm: 0, load: 0, crank: false, on: false, gear: false, under: 0 }
  private rpm = 0
  private load = 0
  private under = 0
  private since = 99
  private flare = 0
  private engaged = 0
  private motor = 0
  private whine = 0
  private commutator = 0
  private shaft = 0
  private mesh = 0
  private belt = 0
  private stopped = 0

  private iron: Ringing[]
  private starter: Ringing[]
  private strength: number[]
  /** What happens in a cycle, in order: at which part of it, in which cylinder, and what. */
  private events: { at: number; cylinder: number; what: 'fires' | 'opens' | 'ticks' }[]
  private next = 0
  private hard = [0, 0, 0, 0, 0, 0]
  /** The gas pushing on the pistons, and what leaves through the valves: each rises and falls in two steps. */
  private gas = [0, 0]
  private leaving = [0, 0, 0]
  private knock = 0
  private rattle = 0
  private clack = 0
  private tick = 0
  private heave: Low
  private breath: Band
  private hiss: Band

  private down: Later
  private back: Later
  private dull: Low
  private silencer: Low
  private second: Low
  private mouth = 0
  private slow = 0
  private spit: Band
  private spits = 0
  private drown: Low
  private gulp: Ringing[]
  private churn: Band
  private rumble: Low

  private rate: number
  constructor(rate: number, seed = 1) {
    this.rate = rate
    this.noise = createNoise(seed * 7919 + 13)
    this.read = seed * 77777
    const left = (secs: number) => Math.exp(-1 / (rate * secs))
    this.left = { flare: left(0.55), knock: left(0.0004), rattle: left(0.006), tick: left(0.0005), clack: left(0.0012), spits: left(0.028), stopped: left(0.16) }
    const some = (much: number) => 1 + this.noise() * much
    this.iron = IRON.map(([f, d, a]) => new Ringing(rate, f * some(0.04), d, a))
    this.starter = [[420, 160, 0.8], [980, 210, 1], [1750, 300, 0.8], [2900, 420, 0.6]].map(([f, d, a]) => new Ringing(rate, f * some(0.05), d, a))
    this.strength = ORDER.map(() => some(0.12))
    // The exhaust valve opens while there is still pressure left. Each valve shuts with a tick.
    this.events = ORDER.flatMap((k, cylinder) => {
      const late = k / 6 + this.noise() * 0.0035
      return ([[0, 'fires'], [0.185, 'opens'], [0.52, 'ticks'], [0.79, 'ticks']] as const).map(([after, what]) => ({ at: (late + after + 1) % 1, cylinder, what }))
    }).sort((a, b) => a.at - b.at)
    this.heave = new Low(rate, 100)
    this.breath = new Band(rate, 210, 1.1)
    this.hiss = new Band(rate, 1500, 0.6)
    // Five metres of hose to the stern. Cooling water sprayed into it keeps the gas at some 60 degrees.
    const metres = 5 * some(0.04)
    this.down = new Later((metres / 365) * rate)
    this.back = new Later((metres / 365) * rate)
    this.dull = new Low(rate, 700)
    this.silencer = new Low(rate, 420)
    this.second = new Low(rate, 900)
    this.spit = new Band(rate, 750, 0.7)
    this.drown = new Low(rate, 6000)
    this.gulp = GULPS.map(([f, d, a]) => new Ringing(rate, f, d, a))
    this.churn = new Band(rate, 280, 0.6)
    this.rumble = new Low(rate, 120)
  }

  tell(to: Partial<Told>) {
    Object.assign(this.told, to)
  }

  /** Writes the next samples of the block, the exhaust and the propeller. */
  run(block: Float32Array, exhaust: Float32Array, prop: Float32Array) {
    const { rate, told, iron, starter, hard, gas, leaving, events } = this
    const dt = 1 / rate
    const soon = 1 - Math.exp(-dt / 0.03)
    // A turbo and a heavy flywheel take their time, so the sound swells when the lever moves and does not jump.
    const swells = 1 - Math.exp(-dt / 0.35)
    const { only } = this
    const [some, blocks, pipes, gears, starts] = [only === 'all', only === 'block', only === 'exhaust', only === 'gears', only === 'starter']
    const running = told.on && !told.crank && told.rpm > 60
    if (running && this.since > 50) {
      // It catches: more fuel than it needs, until the governor takes over.
      this.since = 0
      this.flare = 1
    } else if (!running) this.since = 99
    if (!told.crank && !told.on && this.rpm < 1 && this.motor < 0.01) {
      // Nothing turns: nothing to work out.
      for (const o of [block, exhaust, prop]) o.fill(0)
      this.rpm = this.engaged = this.stopped = this.shaft = 0
      this.since = 99
      return
    }
    const { left, table: { white, pink, mask } } = this
    const cranks = told.crank && this.engaged > 0.09
    const follow = 1 - Math.exp(-dt / (cranks ? 0.07 : running ? 0.05 : 0.1))
    const spins = 1 - Math.exp(-dt / (cranks ? 0.02 : 0.16))
    // Slow engines push longer.
    const quick = Math.max(0.35, Math.min(1.6, 900 / Math.max(200, this.rpm)))
    const [swell, blow, tail] = [0.0085 * quick, 0.0021 * Math.sqrt(quick), 0.009 * Math.sqrt(quick)].map((t) => 1 - Math.exp(-dt / t))
    const louder = 0.55 + this.rpm / 4500
    let push = 0
    for (let i = 0; i < block.length; i++) {
      // ---------------------------------------------------------- how fast it turns
      const cranking = told.crank && this.engaged > 0.09
      if (told.crank) {
        if (!this.engaged) this.clack = 1
        this.engaged += dt
      } else this.engaged = 0
      this.load += (told.load - this.load) * swells
      this.under += (told.under - this.under) * soon
      this.since += dt
      this.flare *= left.flare
      const wanted = cranking ? CRANKING : running ? Math.max(told.rpm, 240) + 330 * this.flare : told.rpm
      this.rpm += (wanted - this.rpm) * follow
      // Each piston in turn has to be pushed over the top. Slow engines feel that; fast ones hardly.
      if (i % 8 === 0) push = Math.cos(this.cycle * 6 * 2 * Math.PI + 0.9)
      const uneven = Math.min(0.42, 75 / Math.max(80, this.rpm)) * (cranking ? 0.8 : 0.35)
      this.turns = (this.rpm / 60) * (1 + uneven * push)
      this.cycle += (this.turns / 2) * dt

      // ---------------------------------------------------------- what happens at which angle
      if (this.cycle >= 1) {
        this.cycle -= 1
        this.next -= events.length
      }
      for (; this.next < events.length && (this.next < 0 || events[this.next].at <= this.cycle); this.next++) {
        const { cylinder: c, what } = events[(this.next + events.length) % events.length]
        if (what === 'ticks') this.tick = 0.6 + 0.3 * this.noise()
        else if (what === 'opens') {
          const much = 0.1 + hard[c]
          leaving[0] += much * Math.E
          leaving[2] += much * 0.25
        } else {
          // A cold engine that has only just started misses now and then.
          const misses = !told.on || (cranking && Math.random() > this.engaged * 0.35 - 0.1) || (running && this.since < 1.6 && Math.random() < 0.3 * (1 - this.since / 1.6))
          hard[c] = misses ? 0 : this.strength[c] * (0.34 + 0.66 * this.load) * (1 + this.noise() * 0.14)
          gas[0] += (0.25 + hard[c]) * Math.E
          if (!misses) {
            // Fuel that lights all at once knocks. At idle more of it does so than under load.
            this.knock = this.strength[c] * (0.75 + 0.45 * this.load + 0.45 * Math.min(1, this.flare + 300 / Math.max(300, this.rpm))) * louder * (1 + 0.25 * this.noise())
            this.rattle = Math.max(this.rattle, 0.55)
          }
        }
      }
      gas[0] -= gas[0] * swell
      gas[1] += (gas[0] - gas[1]) * swell
      leaving[0] -= leaving[0] * blow
      leaving[1] += (leaving[0] - leaving[1]) * blow
      leaving[2] -= leaving[2] * tail
      const shove = gas[1]
      const puff = leaving[1] + leaving[2]

      // ---------------------------------------------------------- the block
      const n = white[(this.read += 1) & mask]
      const p = pink[(this.read * 3) & mask]
      let hit = 0
      if (this.knock > 1e-4) {
        hit += this.knock * (1 + 0.5 * n) * 0.62
        this.knock *= left.knock
      }
      hit += this.rattle * n * 0.05
      this.rattle *= left.rattle
      hit += this.tick * n * 0.16 * louder
      this.tick *= left.tick
      let rings = 0
      for (const mode of iron) rings += mode.run(hit * 0.075)
      const alive = Math.min(1, this.rpm / 500)
      const air = this.breath.run(p * (0.4 + shove)) * alive * (0.4 + this.load)
      const spray = this.hiss.run(n) * 0.007 * alive * (0.4 + this.rpm / 2500)
      const heave = this.heave.run(shove)
      this.slow += (heave - this.slow) * dt * 25
      let sound = some || blocks ? rings * 0.6 + (heave - this.slow) * 0.8 + air * 0.55 + spray : 0

      // Belts and gears: teeth that meet many times in a turn, and more plainly the harder they are pressed.
      this.belt = (this.belt + this.turns * 11.3 * dt) % 1
      this.shaft += (((told.gear ? this.turns / 2 : 0) - this.shaft) * dt) / 0.3
      this.mesh = (this.mesh + this.shaft * TEETH * 2 * dt) % 1
      if (some || gears) {
        const turn = Math.sin(this.mesh * 2 * Math.PI)
        // Slanted teeth roll into each other, which leaves a faint tone without overtones.
        sound += turn * (0.002 + 0.004 * this.load) * Math.min(1, this.shaft / 3) + Math.sin(this.belt * 2 * Math.PI) * 0.004 * alive
      }

      // ---------------------------------------------------------- the starter
      let start = 0
      if (this.clack > 1e-3) {
        // The pinion is thrown into the flywheel.
        start += this.clack * n * 1.6
        this.clack *= left.clack
      }
      const speed = cranking ? this.turns : 0
      this.motor += (speed - this.motor) * spins
      if (this.motor > 0.05) {
        // Once it lets go it still spins for a moment, by itself.
        this.whine = (this.whine + this.motor * WHEEL * dt) % 1
        this.commutator = (this.commutator + (this.motor * WHEEL * BARS * dt) / PINION) % 1
        const teeth = 1 - 2 * this.whine
        const strain = 0.5 + 0.5 * Math.max(0, -push)
        const much = Math.min(1, this.motor / 2) * (cranking ? 1 : 0.35)
        start += (teeth * teeth * teeth * 0.3 * (0.4 + strain) + n * 0.08 * strain + Math.sin(this.commutator * 2 * Math.PI) * 0.05) * much
      }
      let clatter = 0
      if (told.crank || this.motor > 0.01) for (const mode of starter) clatter += mode.run(start * 0.06)
      if (some || starts) sound += clatter * 0.36 + start * 0.13
      // When it stops, the last compression pushes it back, and it rocks on its feet.
      if (!told.on && this.rpm < 130 && this.rpm > 2) this.stopped = Math.min(1, this.stopped + dt * 14)
      else this.stopped *= left.stopped
      if (this.stopped > 1e-3 && (some || blocks)) sound += this.stopped * 0.22 * Math.sin(this.cycle * 24 * Math.PI) * Math.min(1, this.rpm / 40)
      block[i] = sound * 0.5

      // ---------------------------------------------------------- the exhaust
      const arrived = this.dull.run(this.down.out)
      const returned = this.back.out
      this.down.put(puff * 0.5 + returned * 0.4)
      this.back.put(-0.62 * arrived)
      // Through a box half full of water, which keeps the sharp edges in.
      const soft = this.second.run(this.silencer.run(arrived))
      const flow = soft - this.mouth
      this.mouth += flow * 0.0065
      // The water comes out in slugs, on the back of each puff.
      if (Math.random() < dt * (14 + this.rpm * 0.02) * (0.4 + Math.max(0, arrived) * 3) * alive) {
        this.spits = Math.max(this.spits, 0.35 + 0.65 * Math.random())
        const size = 0.7 + 0.8 * Math.random()
        GULPS.forEach(([f, d, a], k) => this.gulp[k].set(f * size, d * size, a))
      }
      this.spits *= left.spits
      const wet = this.spit.run(n) * (this.spits * 1.3 + Math.max(0, soft) * 1.1) * alive
      let gulps = 0
      const drowned = this.under
      const gulped = white[(this.read * 5) & mask] * this.spits * (0.05 + 0.3 * drowned)
      for (const mode of this.gulp) gulps += mode.run(gulped)
      if (i % 32 === 0) this.drown.set(3200 * (1 - drowned) ** 2 + 260)
      const out = this.drown.run(flow * 1.15 + wet * (0.5 + 0.3 * this.load)) * (1 - 0.35 * drowned) + gulps * 0.5
      exhaust[i] = some || pipes ? out * 0.8 : 0

      // ---------------------------------------------------------- the propeller
      if (this.shaft < 0.02) {
        prop[i] = 0
        continue
      }
      this.blade = (this.blade + this.shaft * BLADES * dt) % 1
      const pass = 0.5 + 0.5 * Math.cos(this.blade * 2 * Math.PI)
      const fast = Math.min(1.2, this.shaft / 20)
      // Beyond a certain speed the water boils on the blades.
      const boils = Math.max(0, fast - 0.35) ** 1.5
      const churn = this.churn.run(p) * fast * fast * (0.5 + 0.5 * pass) * 0.7 + n * boils * pass * pass * pass * 0.018
      prop[i] = some || gears ? churn + this.rumble.run(pass * fast * (0.4 + this.load) * 0.3) - 0.15 * fast * (0.4 + this.load) * 0.5 : 0
    }
  }
  private blade = 0
}
