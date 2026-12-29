/*
 * A night of magic on the finished boat. It wraps the looks and brings its own sounds; the boat, the sea and the sky
 * are the same as in the other tests, and are themselves again when it is switched off.
 */

import type { Vector } from '../../../aboard/walking-on-deck/shared/model.ts'
import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Skies, Stand } from '../../../sound/sounds-on-board/shared/ears.ts'
import type { Finished } from '../../light-and-lens/shared/looks.ts'
import { createLooks } from '../../light-and-lens/shared/looks.ts'
import { createDrawing } from './draw.ts'
import { createLights, NEAR } from './lights.ts'
import { call, chime, chord, LOW, notes, RATE } from './song.ts'
import { createSpell, GLOWING, LIT, NEAREST, TASTE } from './spell.ts'
import type { Swimming } from './whale.ts'
import { LONG, START, swim } from './whale.ts'

/** How loud each is, next to the sea and the engines in ears.ts. */
export const LOUD = { chord: 0.16, chimes: 0.16, whale: 0.55 }
/** Seconds in which magic comes and goes. */
const TURNS = 2.5

/** `begins` is how much magic there is to begin with, 0 to 1. */
export function createMagic(begins = 1) {
  let wanted = begins
  /** What it goes back to when it is switched on again. */
  let last = begins || 1
  /** How much light fog takes in every metre. */
  let lost = 0
  let hides = 1
  let thick = 0
  let ready = () => {}
  /** From 0 to 1, and less in daylight. */
  let much = 0
  let told = 0
  let ticked: HTMLInputElement | null = null
  const small = createLights()
  let taste = TASTE
  let whale: Swimming | null = null
  let faced = 0
  let seconds = START

  function set(to: number) {
    wanted = Math.min(1, Math.max(0, to))
    if (wanted) last = wanted
    if (ticked) ticked.checked = wanted > 0
  }

  /** Without other looks to lie over it is a clear night, so that nothing hides the sky. */
  function looks(context: Context, over?: Finished): Finished {
    const plain = over ?? createLooks(context, undefined, 0)
    const magic = createSpell(context)
    const { spell } = magic
    const { sky } = plain
    const light = magic.enchanted(sky.light)
    let drawing: ReturnType<typeof createDrawing> | null = null
    /** Where the boat rests, without its heaving. */
    const rests = [0, 0, 0]
    let begun = false

    // Drawn with the light that is made above, so it can only be built once the page has it.
    ready = () => void (drawing ??= createDrawing(context))

    return Object.create(plain, Object.getOwnPropertyDescriptors({
      ...(over ? {} : { times: ['Milky Way', 'Full moon', 'Blue hour', 'Sunset', 'First light'] }),
      sky: Object.create(sky, { light: { value: light } }) as typeof sky,
      extra: {
        ...plain.extra,
        glsl: `${plain.extra.glsl}\n${LIT}`,
        mirrored: `${plain.extra.mirrored}\n${GLOWING}`,
        bind(p) {
          plain.extra.bind(p)
          magic.bind(p)
        },
      },
      prepare(moment) {
        plain.prepare(moment)
        const { dt, ship, things, sun, view, measure } = moment
        ready()
        const { pose } = ship
        if (!begun) {
          rests.splice(0, 3, pose.at[0], 0, pose.at[2])
          faced = view.yaw
          begun = true
          if (!over) things.lights.cabin = true
        }
        // The whale follows the boat, but not every wave under it.
        const follows = 1 - Math.exp(-dt / 3)
        for (const i of [0, 2]) rests[i] += (pose.at[i] - rests[i]) * follows
        told += Math.sign(wanted - told) * Math.min(Math.abs(wanted - told), dt / TURNS)
        const dark = Math.max(taste.day, Math.min(1, Math.max(0, (0.06 - sun) / 0.2)))
        much = told * told * (3 - 2 * told) * dark * dark * (3 - 2 * dark)
        spell.much = much
        spell.open = hides
        spell.fog = thick
        spell.taste = taste
        spell.t += dt * taste.quick
        seconds += dt * taste.whaleQuick

        whale = swim(seconds, faced)
        for (const i of [0, 2]) whale.at[i] *= taste.whaleFar
        const low = whale.at[1]
        spell.visitor = [whale.at[0] + rests[0], whale.at[2] + rests[2], much * Math.min(1.5, taste.whale) * Math.exp(-((Math.max(0, low - 3) / 13) ** 2)) * Math.min(1, Math.max(0, (low + 34) / 20)), 15]

        Object.assign(small.taste, { many: taste.lights, bright: taste.lightsBright })
        small.step(dt, spell.t, things.eye, pose)
        const near = small.lights.slice(0, NEAR).map((l) => ({ l, d: Math.hypot(...l.aboard.map((v, i) => v - things.eye[i])) - 2 * l.bright })).sort((a, b) => a.d - b.d)
        for (let i = 0; i < NEAREST; i++) {
          const { l, d } = near[i]
          // One that joins the nearest does so from nothing, so that no light jumps.
          const joins = Math.min(1, Math.max(0, near[NEAREST].d - d))
          spell.near.set([...l.aboard, 0.10 * l.bright * joins * much], i * 4)
          spell.tints.set(l.tint, i * 3)
        }
        // Darker than a full moon would be, so that small lights count.
        plain.grade({ exposure: 2.15 - 0.6 * much * taste.dusk })
        measure('sky', () => magic.paint())
      },
      draw(view, t, dt) {
        plain.draw?.(view, t, dt)
        if (much <= 0 || !drawing || !whale) return
        if (taste.whale > 0) drawing.whale(view, whale, rests, much * taste.whale, t, lost, taste.whaleSize)
        if (taste.lights > 0) drawing.lights(view, small.lights, much, lost, taste.lightsSize)
      },
      controls(tools) {
        if (over) return plain.controls(tools)
        ticked = tools.tick('Magic', wanted > 0, (on) => set(on ? last : 0))
      },
      key(code) {
        if (code !== 'KeyV') return false
        set(wanted ? 0 : last)
        return true
      },
      keys: [['V', 'with and without magic']],
      lighten: () => magic.lighten() || plain.lighten(),
      ...(import.meta.env.DEV ? { magic: { spell, small, lights: small.lights, set: (to: boolean | number) => { set(Number(to)); told = wanted }, at: (s: number) => (seconds = s), get whale() { return whale } } } : {}),
    } satisfies Partial<Finished> & Record<string, unknown>)) as Finished
  }

  // ---------------------------------------------------------------- sounds

  const skies: Skies = (() => {
    let context: AudioContext | null = null
    /** Made one at a time, because each takes some milliseconds. */
    const todo: (() => void)[] = []
    const chimes: AudioBuffer[] = []
    const bowls: { stand: Stand; until: number }[] = []
    const calls: AudioBuffer[] = []
    let sings: Stand | null = null
    let chords: Stand[] = []
    let next = 6
    const kept = (samples: Float32Array, rate = RATE) => {
      const buffer = context!.createBuffer(1, samples.length, rate)
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
      return buffer
    }
    function play(buffer: AudioBuffer, into: Stand, loop = false) {
      const from = context!.createBufferSource()
      Object.assign(from, { buffer, loop })
      from.connect(into.gain)
      from.start()
    }
    return {
      open(c, stand) {
        context = c
        const part = (name: string, it: Stand) => Object.assign(it, { part: name })
        chords = [-1, 1].map((side) => part('chord', stand([side * 24, 9, 0], 'out', LOUD.chord, 60, true)))
        for (const s of chords) s.level = 0
        for (let i = 0; i < 3; i++) bowls.push({ stand: part('chimes', stand([0, 2, 0], 'out', LOUD.chimes, 1.6)), until: 0 })
        sings = part('whale', stand([0, 30, -90], 'out', LOUD.whale, 60))
        sings.level = 0
        for (let i = 0; i < notes; i++) todo.push(() => chimes.push(kept(chime(i))))
        for (let i = 0; i < 4; i++) todo.push(() => calls.push(kept(call())))
        for (const side of [0, 1] as const) todo.push(() => play(kept(chord(side), LOW), chords[side], true))
      },
      step({ dt, body }) {
        if (!context) return
        todo.shift()?.()
        for (const s of chords) s.level = much
        for (const { note, at } of small.met.splice(0)) {
          const free = bowls.find((b) => b.until < context!.currentTime)
          if (!free || !chimes[note] || much < 0.2) continue
          Object.assign(free.stand, { at, level: much })
          free.until = context.currentTime + 2.6
          play(chimes[note], free.stand)
        }
        if (!sings || !whale) return
        const [x, y, z] = whale.at
        const [s, c] = [Math.sin(body.heading), Math.cos(body.heading)]
        sings.at = [x * c - z * s, y, x * s + z * c] as Vector
        // Under the water it is still heard, softer.
        sings.level = much * Math.min(1, Math.max(0.35, (y + LONG / 6) / 12))
        if ((next -= dt) > 0 || !calls.length || much < 0.2 || taste.whale <= 0) return
        next = 26 + 22 * Math.random()
        play(calls[Math.floor(Math.random() * calls.length)], sings)
      },
    }
  })()

  return {
    looks, skies, set,
    /** What someone changed by hand; the rest is as usual. */
    taste: (to: Partial<typeof TASTE>) => void (taste = { ...TASTE, ...to }),
    /** How much is asked for, 0 to 1. By day less of it shows. */
    get wanted() { return wanted },
    /** What it was before it was switched off. */
    get last() { return last },
    /** How much shows now. */
    get much() { return much },
    /** Makes the programs before the first picture, once the page has its light. */
    prepare: () => ready(),
    /** What is between the eyes and the magic: how much of the sky is covered, 0 to 1, and how far one sees, in km. */
    air(cover: number, sight: number) {
      hides = 1 - 0.8 * cover
      lost = sight >= 40 ? 0 : 0.003912 / sight
      // As with sight itself, ratios count: 4 km is halfway between clear air and 400 m.
      thick = Math.min(1, Math.max(0, Math.log(40 / sight) / Math.log(100))) ** 1.5
    },
  }
}
