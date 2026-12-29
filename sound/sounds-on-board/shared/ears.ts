/*
 * Everything heard on board, put in its place around the listener.
 *
 * Each sound has a spot on the boat. From there it goes straight to the ears or finds its way through doors and
 * stairs (rooms.ts), and what a cabin throws back is added. With headphones the browser also bends each sound
 * the way a head and two ears do, so it can be told where it comes from, above and behind as well.
 */

import type { Vector } from '../../../aboard/walking-on-deck/shared/model.ts'
import type { Ears, Scene, Tools } from '../../../aboard/walking-on-deck/shared/show.ts'
import type { Sounds, What } from '../../../aboard/walking-on-deck/shared/sounds.ts'
import { BASS, BEAT, CHORDS, createSounds, MELODY, pitch } from '../../../aboard/walking-on-deck/shared/sounds.ts'
import { loudness, running } from '../../../aboard/walking-on-deck/shared/things.ts'
import { boiling, pour, sip, slam, splash } from './liquid.ts'
import type { Space, Way } from './rooms.ts'
import { createRooms, echo, spaceOf } from './rooms.ts'
import type { Under } from './struck.ts'
import { breath, click, creak, ring, rub, step, strike, thing, tick, under, wipe } from './struck.ts'
import { OUTPUTS, PLACES } from './water.ts'
import address from './worklet.ts?worker&url'

type Group = 'engines' | 'sea' | 'things' | 'radio'
const GROUPS: [string, Group[]][] = [['Everything', ['engines', 'sea', 'things', 'radio']], ['Only the engines', ['engines']], ['Only sea and wind', ['sea']], ['Only things on board', ['things', 'radio']]]
/** How loud each kind is, so that together they stand as they would on a real boat. */
export const LOUD = { block: 1.15, exhaust: 0.36, prop: 0.5, hull: 1.1, around: 1.5, rigging: 1.1, ears: 0.5, things: 0.5, wiper: 0.3, steps: 0.32, clock: 0.12, creaks: 0.16, slam: 0.8, radio: 0.9, horn: 1.6 }

/** What can be made louder or softer by itself, and which of the levels above belong to it. */
export const PARTS: Record<string, (keyof typeof LOUD)[]> = {
  all: [], echo: [], engines: ['block', 'exhaust', 'prop'], hull: ['hull', 'slam'], around: ['around'], wind: ['rigging', 'ears'], creaks: ['creaks'],
  steps: ['steps'], clock: ['clock'], things: ['things', 'wiper'], horn: ['horn'], radio: ['radio'], rain: [], thunder: [], gulls: [], chord: [], chimes: [], whale: [],
}

/** How loud all of it is together. */
const FULL = 1.5

const HORN: Vector = [0.42, 2.85, -1.7]
const CLOCK: Vector = [0, 2.25, 1.5]
/** The motor sits behind the panel above the windows. */
const WIPERS: Vector = [-0.2, 2.45, -2.1]
const RADIO: Vector = [0.62, 1.54, 1.38]
const MAST: Vector = [0, 5.4, -3]
const STERN = 6.95
const BOW = -6.7
/** Boards that bend when she works in the waves, and creak. */
const JOINTS: Vector[] = [[-1.1, 2.4, -2], [1.1, 2.4, 1.4], [1.5, 0.6, -3.6], [-1.5, 0.5, -4.4], [1.4, 0.5, 3], [-1.4, 0.6, 4.4], [0.4, 0.5, 0.5], [0, 1.3, -5]]

/** What lies under a place, for something that lands there. */
export function floorAt([x, y, z]: Vector, feel = ''): Under {
  const f = -z
  if (feel === 'soft') return 'cushion'
  if (feel === 'metal') return 'metal'
  if (feel === 'china') return 'china'
  const space = spaceOf([x, Math.max(y, -0.9) + 0.05, z])
  if (space === 'out') return y > 1.62 && f < -1.5 && f > -5.6 && Math.abs(x) < 1.05 ? 'roof' : 'deck'
  if (space === 'house' && y > 1.05 && f > -0.95 && f < -0.3 && x > -0.3 && x < 0.9) return 'table'
  if (space === 'fore' && y > 0.1 && y < 0.35 && f < 4.1) return 'counter'
  if (Math.abs(y - (space === 'house' ? 0.45 : space === 'fore' ? -0.65 : -0.35)) < 0.09) return 'sole'
  if (y < 0.45 && ((space === 'fore' && f < 2.5) || (space === 'aft' && f > -1.7))) return 'steps'
  return y > 1.2 ? 'cupboard' : 'side'
}

/** A place that music comes from. */
export interface Stand {
  at: Vector
  space: Space
  level: number
  /** What goes in here is heard from there. */
  gain: GainNode
  /** Which of `PARTS` it belongs to. */
  part?: string
}
/** Music that a page brings itself, instead of the tune on the radio. */
export interface Band {
  /** Called once, when sound begins. What goes into `box` sounds like the small speaker of the radio, which has the first stand. */
  open(context: AudioContext, box: AudioNode, radio: Stand, stand: (at: Vector, loud: number, near: number) => Stand): void
  step(scene: Scene): void
  /** Whether it plays on while the page is out of sight, because the music is chosen there. */
  readonly stays: boolean
  rest(): void
  wake(): void
  controls(tools: Tools): void
  details(): string[]
}

/** What falls from the sky, if a page has weather. */
export interface Skies {
  /** Called once, when sound begins. What goes into a stand is heard from there; `plain` is for sounds too wide for ears to place. */
  open(context: AudioContext, stand: (at: Vector, space: Space, loud: number, near: number, plain?: boolean) => Stand): void
  step(scene: Scene, here: Space): void
  /** Waves that struck the side since the last picture: where, and how hard, 0 to 1. Emptied once heard. */
  slaps?: { at: Vector; hard: number }[]
  /** A fish was landed, which birds notice. */
  landed?(): void
}

/** Something that goes on sounding, at a place. */
interface Voice {
  at: Vector
  space: Space
  group: Group
  loud: number
  /** Metres from which it grows softer. */
  near: number
  gain: GainNode
  dull: BiquadFilterNode
  panner: PannerNode
  send: GainNode
  /** Too deep or too wide for ears to place, so no time is spent on that. */
  plain: boolean
  /** Now, 0 or more. */
  level: number
  /** Which of `PARTS` it belongs to. Sounds that end soon have none, as their loudness is already right. */
  part?: string
  /** A loop, which is only let in while it is heard: silence costs time too. */
  loop?: AudioBufferSourceNode
  joined?: boolean
}

export function createEars(_model?: unknown, band?: Band, skies?: Skies): Ears {
  const simple = createSounds()
  let own = true
  let muted = false
  let head: PanningModelType = 'HRTF'
  let context: AudioContext | null = null
  let ready = false
  /** Only the band is heard while the page is out of sight. */
  let away = false
  let out: GainNode
  const groups = new Map<Group, GainNode>()
  let shown = GROUPS[0][1]
  /** Shares of the usual loudness, by the names in `PARTS`, and the levels of short sounds that follow from them. */
  let shares: Record<string, number> = {}
  const loud = { ...LOUD }
  const full = () => (muted || !own ? 0 : FULL * (shares.all ?? 1))
  const echoes = new Map<Space, GainNode>()
  let room: GainNode
  const voices = new Map<string, Voice>()
  const spots: Voice[] = []
  let next = 0
  const diesels: AudioWorkletNode[] = []
  let water: AudioWorkletNode | null = null
  let wind: GainNode[] = []
  const buffers = new Map<string, AudioBuffer>()
  const openness = new Map<string, { now: number }>()
  const rooms = createRooms((name) => openness.get(name)?.now ?? 0)
  let ways = rooms.listen('out')
  let here: Space = 'out'
  let eye: Vector = [0, 3, 0]
  let last: Scene | null = null
  /** What is still wanted at the top of the page: things that began since the last picture. */
  let cranks: [number, number][] = []
  let clockwork = 0
  let tock = false
  let creaking = 0
  let rattling = 0
  let halyard = 1
  let slammed = 0
  const strokes: Float32Array[] = []
  let beat = 0
  let note = 0
  let steaming = 0
  let tuned: BiquadFilterNode
  const heights: number[] = [0, 0, 0]
  const climbs: [number, number, number] = [0, 0, 0]
  const swung = new Map<string, number>()
  const swings: Vector = [0, 0, 0]
  let strain = 0

  // ---------------------------------------------------------------- putting it together

  function place(at: Vector, space: Space, group: Group, loud: number, near = 1, plain = false): Voice {
    const c = context!
    const [gain, dull, panner, send] = [c.createGain(), c.createBiquadFilter(), c.createPanner(), c.createGain()]
    dull.type = 'lowpass'
    dull.Q.value = 0.5
    Object.assign(panner, { panningModel: plain ? 'equalpower' : head, distanceModel: 'inverse', refDistance: near, rolloffFactor: 1 })
    gain.gain.value = 0
    send.gain.value = 0
    gain.connect(dull)
    dull.connect(panner).connect(groups.get(group)!)
    dull.connect(send).connect(room)
    const v = { at, space, group, loud, near, gain, dull, panner, send, level: 0, plain }
    aim(v, true)
    return v
  }
  /** Sends a sound the way it has to go to reach the listener. */
  function aim(v: Voice, at_once = false) {
    const c = context!
    const way: Way = ways.get(v.space)!
    const [x, y, z] = way.from ?? v.at
    for (const [p, to] of [[v.panner.positionX, x], [v.panner.positionY, y], [v.panner.positionZ, z]] as const) if (Math.abs(p.value - to) > 0.002) p.value = to
    // What came through a door has already travelled to it, and water along the planks had to come up over her side.
    const before = way.from ? v.near / (v.near + (v.space === 'water' ? 1 : 0.5) * Math.hypot(x - v.at[0], y - v.at[1], z - v.at[2])) : 1
    const to = v.level * v.loud * way.much * before * (v.part ? shares[v.part] ?? 1 : 1)
    // The sea comes in through every plank at once, so what is let in already holds most of its echo.
    const inside = here === 'out' ? 0 : v.group === 'sea' ? 0.14 : 0.42
    const far = Math.hypot(x - eye[0], y - eye[1], z - eye[2])
    const sent = (inside * v.near) / (v.near + Math.max(0, 0.45 * (far - v.near)))
    if (at_once) {
      v.gain.gain.value = to
      v.dull.frequency.value = way.dull
      v.send.gain.value = sent
      return
    }
    if (v.loop && v.joined !== v.level > 1e-3) {
      v.joined = v.level > 1e-3
      if (v.joined) v.loop.connect(v.gain)
      else v.loop.disconnect()
    }
    v.gain.gain.setTargetAtTime(to, c.currentTime, 0.035)
    v.dull.frequency.setTargetAtTime(way.dull, c.currentTime, 0.05)
    v.send.gain.setTargetAtTime(sent, c.currentTime, 0.08)
  }

  async function open() {
    simple.open()
    if (!own) simple.wake()
    if (context) return void (own && context.resume())
    const c = (context = new AudioContext({ latencyHint: 'interactive' }))
    out = c.createGain()
    out.gain.value = full()
    // Only the loudest moments are held back, as ears do for themselves.
    const squash = c.createDynamicsCompressor()
    for (const [p, v] of [[squash.threshold, -14], [squash.knee, 10], [squash.ratio, 6], [squash.attack, 0.004], [squash.release, 0.18]] as const) p.value = v
    out.connect(squash).connect(c.destination)
    for (const g of ['engines', 'sea', 'things', 'radio'] as const) {
      const gain = c.createGain()
      gain.gain.value = shown.includes(g) ? 1 : 0
      gain.connect(out)
      groups.set(g, gain)
    }
    room = c.createGain()
    for (const cabin of ['house', 'fore', 'aft'] as const) {
      const [l, r] = echo(c.sampleRate, cabin)
      const buffer = c.createBuffer(2, l.length, c.sampleRate)
      buffer.copyToChannel(l as Float32Array<ArrayBuffer>, 0)
      buffer.copyToChannel(r as Float32Array<ArrayBuffer>, 1)
      const [into, walls] = [c.createGain(), c.createConvolver()]
      walls.normalize = false
      walls.buffer = buffer
      into.gain.value = 0
      room.connect(into).connect(walls).connect(out)
      echoes.set(cabin, into)
    }
    for (let i = 0; i < 10; i++) spots.push(place([0, 1, 0], 'house', 'things', 1))
    steaming = c.currentTime

    // A small speaker in a wooden box: no deep notes, a hump in the middle and few high ones.
    voices.set('radio', Object.assign(place(RADIO, 'house', 'radio', LOUD.radio, 0.8), { part: 'radio' }))
    tuned = c.createBiquadFilter()
    tuned.type = 'highpass'
    tuned.frequency.value = 190
    let end: AudioNode = tuned
    for (const [type, frequency, gain, Q] of [['peaking', 420, 5, 1.2], ['peaking', 1500, 4, 0.9], ['peaking', 760, -4, 2], ['lowpass', 4200, 0, 0.7]] as const) {
      const f = c.createBiquadFilter()
      f.type = type
      f.frequency.value = frequency
      f.gain.value = gain
      f.Q.value = Q
      end = end.connect(f)
    }
    end.connect(voices.get('radio')!.gain)
    band?.open(c, tuned, voices.get('radio')!, (at, loud, near) => {
      const v = Object.assign(place(at, spaceOf(at), 'radio', loud, near), { part: 'radio' })
      voices.set(`band-${voices.size}`, v)
      return v
    })

    skies?.open(c, (at, space, loud, near, plain) => {
      const v = Object.assign(place(at, space, 'sea', loud, near, plain), { part: 'things' })
      voices.set(`sky-${voices.size}`, v)
      return v
    })

    // Loops, silent until something moves or boils.
    const loop = (name: string, make: () => Float32Array, at: Vector, space: Space, loud: number, group: Group = 'things') => {
      const v = Object.assign(place(at, space, group, loud), { part: 'things' })
      const from = c.createBufferSource()
      Object.assign(from, { buffer: keep(name, make), loop: true })
      from.start()
      v.loop = from
      voices.set(name, v)
      return from
    }
    const rate = c.sampleRate
    rates.set('door', loop('door', () => rub(rate, under('door'), under('side'), true), [1.12, 1.2, -0.5], 'house', 0.9).playbackRate)
    rates.set('rub', loop('rub', () => rub(rate, thing('mug'), under('table'), false), [0, 1, 0], 'house', 0.8).playbackRate)
    rates.set('rolls', loop('rolls', () => rub(rate, thing('lemon'), under('sole'), true), [0, 1, 0], 'house', 0.8).playbackRate)
    loop('sings', () => boiling(rate, false), [-0.74, 0.4, -2.87], 'fore', 0.5)
    loop('boils', () => boiling(rate, true), [-0.74, 0.4, -2.87], 'fore', 0.55)
    loop('flame', () => {
      const x = new Float32Array(2 * rate)
      breath(x, rate, 0, 160, 1500, 0.01, 1000, 0.5)
      return x
    }, [-0.74, 0.28, -2.87], 'fore', 0.05)

    try {
      await c.audioWorklet.addModule(address)
    } catch {
      return // Without the sound thread everything but the engines and the sea is still heard.
    }
    for (const side of [0, 1]) {
      const node = new AudioWorkletNode(c, 'diesel', { numberOfInputs: 0, numberOfOutputs: 3, outputChannelCount: [1, 1, 1], processorOptions: { seed: side + 1 } })
      const x = side ? 0.62 : -0.62
      ;([['block', [x, -0.2, -0.5], 'bilge', LOUD.block, 1.3], ['exhaust', [x * 1.1, 0.1, STERN], 'out', LOUD.exhaust, 1.4], ['prop', [x, -0.85, 5.1], 'sea', LOUD.prop, 1.6]] as [string, Vector, Space, number, number][]).forEach(([name, at, space, loud, near], i) => {
        const v = Object.assign(place(at, space, 'engines', loud, near, name !== 'exhaust'), { part: 'engines' })
        v.level = 1
        node.connect(v.gain, i)
        voices.set(name + side, v)
      })
      diesels.push(node)
    }
    water = new AudioWorkletNode(c, 'water', { numberOfInputs: 0, numberOfOutputs: OUTPUTS, outputChannelCount: Array.from({ length: OUTPUTS }, () => 1) })
    const sea = (name: string, output: number, at: Vector, space: Space, loud: number, near: number) => {
      const v = Object.assign(place(at, space, 'sea', loud, near, name.startsWith('around')), { part: name.startsWith('around') ? 'around' : name === 'rigging' ? 'wind' : 'hull' })
      v.level = 1
      water!.connect(v.gain, output)
      voices.set(name, v)
    }
    sea('port', PLACES.port, [-1.7, 0, 0], 'water', LOUD.hull, 1.6)
    sea('starboard', PLACES.starboard, [1.7, 0, 0], 'water', LOUD.hull, 1.6)
    sea('bow', PLACES.bow, [0, 0.1, BOW], 'water', LOUD.hull, 2.2)
    sea('stern', PLACES.stern, [0, 0, STERN], 'water', LOUD.hull, 2)
    ;([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).forEach(([x, z], i) => sea(`around${i}`, PLACES.around + i, [x * 30, 0, z * 30], 'out', LOUD.around, 30))
    sea('rigging', PLACES.rigging, MAST, 'out', LOUD.rigging, 4)
    wind = [0, 1].map((side) => {
      const [gain, pan] = [c.createGain(), c.createStereoPanner()]
      gain.gain.value = 0
      pan.pan.value = side ? 0.85 : -0.85
      water!.connect(gain, PLACES.ears + side)
      gain.connect(pan).connect(groups.get('sea')!)
      return gain
    })
    ready = true
  }
  const rates = new Map<string, AudioParam>()

  function keep(name: string, make: () => Float32Array): AudioBuffer {
    let b = buffers.get(name)
    if (!b) {
      b = fresh(make())
      buffers.set(name, b)
    }
    return b
  }
  function fresh(samples: Float32Array): AudioBuffer {
    const b = context!.createBuffer(1, samples.length, context!.sampleRate)
    b.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
    return b
  }
  /** Plays something once, from a place on board. */
  function play(samples: Float32Array, loud: number, at: Vector, group: Group = 'things', near = 1, space?: Space, after = 0) {
    if (!context || loud < 1e-3 || context.state !== 'running') return
    const v = spots[next++ % spots.length]
    Object.assign(v, { at, space: space ?? spaceOf([at[0], at[1] + 0.05, at[2]]), group, near, level: 1, loud, part: undefined })
    v.panner.refDistance = near
    v.panner.disconnect()
    v.panner.connect(groups.get(group)!)
    aim(v, true)
    const from = context.createBufferSource()
    from.buffer = fresh(samples)
    from.connect(v.gain)
    from.start(context.currentTime + after)
  }
  const rate = () => context?.sampleRate ?? 48000
  const alive = () => own && !muted && context?.state === 'running'

  // ---------------------------------------------------------------- the horn

  let horn: (() => void) | null = null
  function blow(on: boolean) {
    if (!alive() || !on) {
      horn?.()
      horn = null
      return
    }
    if (horn) return
    const c = context!
    const v = place(HORN, 'out', 'things', loud.horn, 2.2)
    v.level = 1
    aim(v, true)
    // Two trumpets, each a steel tongue that opens and shuts, and a bell that favours some of its overtones.
    const stops = [[311, 0], [370, 0.03]].map(([f, late]) => {
      const many = 22
      const [re, im] = [new Float32Array(many), new Float32Array(many)]
      for (let n = 1; n < many; n++) {
        const at = f * n
        im[n] = (1 / n ** 0.35) * (0.25 + Math.exp(-(((at - 950) / 520) ** 2)) + 0.75 * Math.exp(-(((at - 2350) / 700) ** 2))) * (at > 5200 ? 0.3 : 1)
      }
      const [o, g] = [c.createOscillator(), c.createGain()]
      o.setPeriodicWave(c.createPeriodicWave(re, im))
      const t = c.currentTime + late
      o.frequency.setValueAtTime(f * 0.93, t)
      o.frequency.setTargetAtTime(f, t, 0.022)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.42, t + 0.035)
      o.connect(g).connect(v.gain)
      o.start(t)
      return () => {
        g.gain.cancelScheduledValues(c.currentTime)
        g.gain.setTargetAtTime(0, c.currentTime, 0.028)
        o.frequency.setTargetAtTime(f * 0.95, c.currentTime, 0.04)
        o.stop(c.currentTime + 0.35)
      }
    })
    const away = () => setTimeout(() => {
      v.panner.disconnect()
      v.send.disconnect()
    }, 900)
    horn = () => {
      for (const stop of stops) stop()
      away()
    }
  }

  // ---------------------------------------------------------------- what is asked of it

  const mine = {
    level(name: string, to: number, _rate?: number, what?: What) {
      if (name === 'flame') voices.get('flame')!.level = to
      if (name !== 'rub') return
      const [slides, rolls] = [voices.get('rub')!, voices.get('rolls')!]
      const round = /lemon|bottle|jar|amber|pencil|candle|cup|mug/.test(what?.name ?? '') && (what?.speed ?? 0) > 0.12
      const much = Math.min(1, to * 14)
      slides.level += ((round ? 0.12 : 1) * much - slides.level) * 0.3
      rolls.level += ((round ? 1 : 0) * much - rolls.level) * 0.3
      if (!what?.at || !to) return
      for (const v of [slides, rolls]) Object.assign(v, { at: what.at, space: spaceOf(what.at) })
      for (const n of ['rub', 'rolls']) rates.get(n)!.setTargetAtTime(Math.min(1.7, 0.6 + 0.5 * (what.speed ?? 0.5)), context!.currentTime, 0.06)
    },
    strike(feel: string, _: number, { name = feel, on = '', at = eye, speed = 1 }: What = {}) {
      if (/^(door|cupboard|drawer|hatch)/.test(name)) return play(strike(rate(), under(name.startsWith('door') || name === 'hatch' ? 'door' : 'cupboard'), under('side'), Math.min(2.5, speed)), loud.things * 0.6, at)
      const a = thing(name)
      if (on === 'hand') return play(strike(rate(), a, under('cushion'), 0.4), loud.things, at)
      const b = /^(loose|part)-/.test(on) ? thing(on) : under(floorAt(at, on))
      play(strike(rate(), a, b, Math.min(6, speed)), loud.things, at)
    },
    click({ kind = 'switch', at = eye, name }: What = {}) {
      play(click(rate(), kind), loud.things * 0.55, at)
      if (name !== 'cooker') return
      // Sparks until the gas is alight.
      if (voices.get('flame')!.level) return
      for (const t of [0.12, 0.2, 0.28]) play(click(rate(), 'knob'), loud.things * 0.28, at, 'things', 1, undefined, t)
    },
    wipe(long: number) {
      // Four strokes, made once, take turns: making one takes a third of a picture's time.
      const i = Math.floor(Math.random() * 4)
      play((strokes[i] ??= wipe(rate(), long)), loud.wiper * (0.9 + 0.2 * Math.random()), WIPERS, 'things', 1, 'house')
    },
    splash(_: number, { name, mass = 0.3, at = eye, speed = 4 }: What = {}) {
      if (name === 'tea') return play(pour(rate(), 0.35, 0.3), loud.things * 1.4, at)
      play(splash(rate(), Math.min(0.12, 0.05 * mass ** 0.33 * 1.3), Math.min(1, 0.2 + speed / 9)), loud.things * 1.6, at, 'things', 1.5, 'out')
    },
    pour: ({ at = eye }: What = {}) => play(pour(rate(), 2.2), loud.things * 2.6, at),
    sip({ name, at = eye }: What = {}) {
      if (name !== 'cooker') return play(sip(rate()), loud.things, [eye[0], eye[1] - 0.1, eye[2]], 'things', 1, here)
      // The gas catches.
      const x = new Float32Array(Math.ceil(0.5 * rate()))
      breath(x, rate(), Math.round(0.02 * rate()), 90, 900, 0.025, 0.07, 0.9)
      play(x, loud.things * 0.45, at, 'things', 1, undefined, 0.3)
    },
    step() {},
    slide() {},
    thud: () => play(strike(rate(), under('cupboard'), under('side'), 0.8), loud.things * 0.6, eye),
    clink: () => play(strike(rate(), thing('mug'), under('table'), 0.4), loud.things, eye),
    horn() {
      blow(true)
      setTimeout(() => blow(false), 1500)
    },
    blow,
    slam() {},
    diesel() {},
    radio() {},
    crank: (from: number, until: number) => void cranks.push([from, until]),
  }
  type Named = keyof typeof mine
  /** The new way or the simple one, whichever is chosen. */
  const pass = <K extends Named>(name: K) => ((...args: unknown[]) => {
    if (own) {
      if (name === 'crank' || name === 'blow' || (alive() && voices.size)) (mine[name] as (...a: unknown[]) => void)(...args)
    } else (simple[name] as (...a: unknown[]) => void)(...args)
  }) as Sounds[K]

  // ---------------------------------------------------------------- every picture

  function hear(scene: Scene) {
    if (!context || !voices.size) return
    const { dt, things, body, engines } = scene
    last = scene
    eye = scene.eye
    here = spaceOf(eye)
    for (const [name, it] of things.open) openness.set(name, it)
    ways = rooms.listen(here)
    const now = context.currentTime
    const ear = context.listener
    const [sy, cy, sp, cp] = [Math.sin(scene.yaw), Math.cos(scene.yaw), Math.sin(scene.pitch), Math.cos(scene.pitch)]
    for (const [p, v] of [[ear.positionX, eye[0]], [ear.positionY, eye[1]], [ear.positionZ, eye[2]], [ear.forwardX, -sy * cp], [ear.forwardY, sp], [ear.forwardZ, -cy * cp], [ear.upX, sy * sp], [ear.upY, cp], [ear.upZ, cy * sp]] as const) if (p) p.value = v
    for (const [space, gain] of echoes) gain.gain.setTargetAtTime(space === here ? 0.5 * (shares.echo ?? 1) : 0, now, 0.09)
    if (!alive()) return

    // ---------------------------------------------------------- the engines
    const drive = things.drive
    const on = running(drive)
    if (!drive.engine) cranks = []
    diesels.forEach((node, i) => {
      const e = engines[i]
      const crank = drive.engine && !on[i] && cranks[i] && drive.since > cranks[i][0]
      const mouth = voices.get(`exhaust${i}`)!
      node.port.postMessage({ rpm: e.rpm, load: Math.min(1, e.load), crank: !!crank, on: drive.engine && (on[i] || !!crank), gear: e.gear !== 0, under: Math.min(1, Math.max(0, 0.5 + scene.deep(mouth.at) / 0.24)) })
    })

    // ---------------------------------------------------------- sea and wind
    const blows = Math.hypot(scene.wind[0], scene.wind[2])
    const rough = Math.min(1, Math.max(0, (scene.sea - 2) / 16))
    ;([[-1.7, 0, eye[2]], [1.7, 0, eye[2]], [0, 0.2, BOW]] as Vector[]).forEach((at, i) => {
      const deep = scene.deep(at)
      if (dt > 0) climbs[i] += (Math.min(2, Math.abs(deep - heights[i]) / dt) - climbs[i]) * (1 - Math.exp(-dt / 0.12))
      heights[i] = deep
    })
    water?.port.postMessage({ wind: blows, rough, speed: body.speed, sides: [climbs[0], climbs[1], climbs[2]] })
    if (ready) {
      const z = Math.max(-5, Math.min(5.5, eye[2]))
      voices.get('port')!.at = [-1.6, 0.1, z]
      voices.get('starboard')!.at = [1.6, 0.1, z]
      // At the ears themselves, more on the side that the wind comes from, and none in the lee of a wall.
      const open = here === 'out' ? 1 : 0.5 * Math.max(0, ways.get('out')!.much - 0.3)
      wind.forEach((g, i) => {
        const towards = blows > 0.1 ? ((i ? -1 : 1) * (scene.wind[0] * cy - scene.wind[2] * sy)) / blows : 0
        g.gain.setTargetAtTime(loud.ears * open * (0.62 + 0.38 * towards), now, 0.08)
      })
    }

    // ---------------------------------------------------------- the boat herself
    const spin: Vector = [body.pitch, body.roll, body.vy]
    const jerk = dt > 0 ? spin.reduce((sum, v, i) => sum + Math.abs(v - swings[i]) / dt * [1, 1, 0.12][i], 0) : 0
    spin.forEach((v, i) => (swings[i] = v))
    strain += (Math.min(1.2, jerk * 2.6) - strain) * Math.min(1, dt / 0.4)
    creaking -= dt * strain * 1.1
    if (creaking < 0) {
      creaking = 0.3 + 1.6 * Math.random()
      const at = JOINTS[Math.floor(Math.random() * JOINTS.length)]
      play(creak(rate(), 22 + 60 * Math.random(), 0.18 + 0.5 * Math.random()), loud.creaks * (0.35 + 0.8 * strain * Math.random()), at)
    }
    if (body.slam > 0.25 && now > slammed) {
      slammed = now + 0.9
      play(slam(rate(), Math.min(1, body.slam)), loud.slam, [0, 0, BOW * 0.8], 'sea', 3, 'sea')
    }
    for (const { at, hard } of skies?.slaps?.splice(0) ?? []) play(slam(rate(), 0.5 * Math.min(1, hard)), loud.slam, at, 'sea', 2, 'sea')
    // Cups stir when an engine shakes them at just their pace.
    const shakes = Math.max(...engines.map((e) => Math.exp(-(((e.rpm - 830) / 70) ** 2))))
    if (shakes > 0.3 && (rattling -= dt * shakes) < 0) {
      rattling = 0.05 + 0.3 * Math.random()
      play(strike(rate(), thing('cup'), thing('cup'), 0.05 + 0.05 * Math.random()), loud.things * 0.5, [-0.35, 0.86, -2.5])
    }
    // A rope against the mast, in gusts.
    halyard -= dt * Math.max(0, blows - 6) * 0.12
    if (halyard < 0) {
      halyard = Math.random() < 0.6 ? 0.12 + 0.2 * Math.random() : 1 + 2.5 * Math.random()
      const x = new Float32Array(Math.ceil(0.4 * rate()))
      const much = 0.3 + 0.7 * Math.random()
      for (const [f, d, a] of [[186, 26, 0.5], [412, 38, 0.4], [905, 60, 0.3], [1610, 95, 0.2], [2740, 150, 0.1]]) ring(x, rate(), 0, f * (0.98 + 0.04 * Math.random()), d, a * much, 0.0008)
      play(x, 0.14 * (shares.wind ?? 1), [0, 3.4, -3], 'sea', 1.6, 'out')
    }
    clockwork -= dt
    if (clockwork < 0) {
      clockwork = clockwork < -0.5 ? 0.5 : clockwork + 0.5
      tock = !tock
      play(tick(rate(), tock), loud.clock, CLOCK, 'things', 0.7)
    }

    // ---------------------------------------------------------- steps, doors, the galley
    if (scene.steps) {
      const at: Vector = [eye[0], eye[1] - 1.65, eye[2]]
      play(step(rate(), floorAt(at), scene.hurry ? 1 : 0), loud.steps, [at[0], at[1] + 0.1, at[2]], 'things', 1.4)
    }
    let fastest = 0
    for (const [name, it] of things.open) {
      const speed = dt > 0 ? Math.abs(it.now - (swung.get(name) ?? it.now)) / dt : 0
      swung.set(name, it.now)
      if (!(name.startsWith('door') || name === 'drawer') || speed <= fastest) continue
      fastest = speed
      Object.assign(voices.get('door')!, name === 'drawer' ? { at: [0, 0, 3.6], space: 'aft' } : { at: [name === 'door-port' ? -1.12 : 1.12, 0.8, -0.5], space: here === 'out' ? 'out' : 'house' })
    }
    const door = voices.get('door')!
    door.level += (Math.min(1, fastest * 0.8) - door.level) * Math.min(1, dt * 18)
    rates.get('door')!.setTargetAtTime(0.55 + 0.4 * Math.min(2, fastest), now, 0.05)
    const { heat, on: lit } = things.kettle
    // It sings louder and louder, then nearly falls silent just before it boils.
    voices.get('sings')!.level = lit ? Math.max(0, Math.min(1, (heat - 0.25) * 1.9)) * (heat > 0.88 ? Math.max(0.1, (1 - heat) * 8) : 1) : Math.max(0, heat - 0.7)
    voices.get('boils')!.level = lit ? Math.max(0, (heat - 0.9) * 10) : 0
    if (band) band.step(scene)
    else music(things.radio.on, things.radio.loud)
    skies?.step(scene, here)

    for (const v of voices.values()) aim(v)
    for (const v of spots) if (v.level) aim(v)
  }

  function music(on: boolean, mark: number) {
    const v = voices.get('radio')!
    v.level = on ? loudness(mark) * 2 : 0
    const c = context!
    if (!on) {
      note = 0
      return
    }
    if (note < c.currentTime - 0.5) note = c.currentTime + 0.1
    const sound = (at: number, midi: number, long: number, loud: number, rich: number) => {
      const g = c.createGain()
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(loud, at + 0.02)
      g.gain.exponentialRampToValueAtTime(loud * 0.4, at + long * 0.45)
      g.gain.exponentialRampToValueAtTime(0.0005, at + long)
      g.connect(tuned)
      for (const [times, much] of [[1, 1], [2.001, rich], [3.003, rich * 0.5]]) {
        const [o, a] = [c.createOscillator(), c.createGain()]
        o.frequency.value = pitch(midi) * times
        a.gain.value = much
        o.connect(a).connect(g)
        o.start(at)
        o.stop(at + long + 0.05)
      }
    }
    while (note < c.currentTime + 0.25) {
      const bar = Math.floor(beat / 3) % BASS.length
      const high = MELODY[beat % MELODY.length]
      if (high) sound(note, high, 1.5, 0.3, 0.34)
      if (beat % 3 === 0) sound(note, BASS[bar] + 12, 1, 0.34, 0.5)
      else for (const k of CHORDS[bar]) sound(note, k, 0.42, 0.1, 0.25)
      note += BEAT
      beat++
    }
  }

  /** Who may be heard now: the simple sounds or these. */
  function settle() {
    away = false
    if (context) for (const [g, gain] of groups) gain.gain.setTargetAtTime(shown.includes(g) ? 1 : 0, context.currentTime, 0.06)
    simple.muted = muted || own
    if (own) simple.rest()
    else if (context) simple.wake()
    if (!context) return
    out.gain.setTargetAtTime(full(), context.currentTime, 0.05)
    void (own ? context.resume() : context.suspend())
  }
  simple.muted = true

  return {
    get own() {
      return own
    },
    cranks: [1.55, 3.7],
    open() {
      void open().then(settle)
    },
    get muted() {
      return muted
    },
    set muted(to) {
      muted = to
      settle()
    },
    rest() {
      simple.rest()
      if (band?.stays && context) {
        away = true
        for (const [g, gain] of groups) if (g !== 'radio') gain.gain.setTargetAtTime(0, context.currentTime, 0.3)
        return
      }
      band?.rest()
      void context?.suspend()
    },
    wake() {
      if (!away) band?.wake()
      settle()
    },
    level: pass('level'), strike: pass('strike'), click: pass('click'), splash: pass('splash'), pour: pass('pour'), sip: pass('sip'), step: pass('step'), slide: pass('slide'),
    wipe: pass('wipe'), thud: pass('thud'), clink: pass('clink'), horn: pass('horn'), blow: pass('blow'), slam: pass('slam'), diesel: pass('diesel'), radio: pass('radio'), crank: pass('crank'),
    hear,
    mix(to) {
      shares = to
      for (const [part, names] of Object.entries(PARTS)) for (const name of names) loud[name] = LOUD[name] * (to[part] ?? 1)
      if (context && out) out.gain.setTargetAtTime(full(), context.currentTime, 0.05)
    },
    controls({ choice, tick }: Tools) {
      if (band) band.controls({ choice, tick })
      else choice('Sound', ['New', 'As it was before'], 0, (i) => {
        own = i === 0
        settle()
      })
      if (!band) choice('Hear', GROUPS.map(([name]) => name), 0, (i) => {
        shown = GROUPS[i][1]
        if (context) for (const [g, gain] of groups) gain.gain.setTargetAtTime(shown.includes(g) ? 1 : 0, context.currentTime, 0.06)
      })
      choice('Listen with', ['Headphones', 'Speakers'], 0, (i) => {
        head = i ? 'equalpower' : 'HRTF'
        for (const v of [...voices.values(), ...spots]) if (!v.plain) v.panner.panningModel = head
      })
    },
    details() {
      if (!own || !context) return []
      if (!ready) return ['This browser cannot run sound beside the page, so the engines and the sea stay silent.']
      const where = { out: 'on deck', house: 'in the wheelhouse', fore: 'in the forward cabin', aft: 'in the aft cabin', bilge: '', sea: '', water: '' }[here]
      return [`Sound: ${Math.round(context.sampleRate / 1000)} kHz, ${voices.size} steady sources, heard ${where}`, ...(band?.details() ?? [])]
    },
    ...(import.meta.env.DEV ? { probe: () => ({ context, out, groups, voices, ways, here, last, strain, climbs, rooms, steaming }) } : {}),
  }
}
