/*
 * Things to do on board when nothing has to be done: lie at anchor, write in the logbook, play patience, and fry a
 * fish. The chain is worked out in anchor.ts, the cards in patience.ts, the book in logbook.ts; draw.ts draws them.
 */

import type { Context } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Skies } from '../../../sound/sounds-on-board/shared/ears.ts'
import type { Finished } from '../../../visuals/light-and-lens/shared/looks.ts'
import type { Also } from '../../fishing/shared/draw.ts'
import type { Fish } from '../../fishing/shared/fish.ts'
import { described, KINDS } from '../../fishing/shared/fish.ts'
import type { Kitchen } from '../../fishing/shared/fishing.ts'
import type { AbleHands } from '../../switches-and-objects/shared/hands.ts'
import type { Probes } from '../../switches-and-objects/shared/probes.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Bench, Gaze, Hands } from '../../walking-on-deck/shared/show.ts'
import type { Target } from '../../walking-on-deck/shared/things.ts'
import { enter } from '../../walking-on-deck/shared/walker.ts'
import { BED, CHAIN, createAnchor, ROLLER } from './anchor.ts'
import type { Drawing, Lies, Puff, Shown } from './draw.ts'
import { createDrawing } from './draw.ts'
import { createLogbook } from './logbook.ts'
import { withPastimes } from './sounds.ts'
import { createTray } from './tray.ts'

/** The winch and the chain on the foredeck, and the anchor in its roller (the-boat/blender/deck.py). */
const WINCH = { low: [-0.2, 1.5, -6.37] as Vector, high: [0.2, 1.76, -5.98] as Vector }
const DECK_CHAIN = { low: [-0.1, 1.53, -6.72] as Vector, high: [0.12, 1.72, -6.37] as Vector }
const STEM = { low: [-0.16, 1.3, -7.28] as Vector, high: [0.16, 1.74, -6.72] as Vector }
const REACH = 2.5
/** Too fast to let an anchor go, m/s. */
const SLOW = 0.8
/** Where the chain runs before it goes over the side. */
const ON_DECK: Vector[] = [[0.034, 1.634, -6.76], [0.008, 1.632, -6.95], [0, 1.628, -7.05]]
/** Seconds that one side of a fish needs. In a real pan it is about four minutes. */
const FRIES = 26
const LIGHT = 'Now light the cooker'
/** What the other hand can still do while one carries a fish. */
const SPARE_HAND = /^(door|hatch|switch|cooker|sofa|bow-sofa|bed|bow-seat|stern-bench|cupboard|drawer)/
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

const add = (a: Vector, b: Vector, much = 1): Vector => [a[0] + b[0] * much, a[1] + b[1] * much, a[2] + b[2] * much]
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vector): Vector => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

interface Half {
  /** Flesh and skin: 1 is golden, 2 is burnt. */
  done: [number, number]
  fleshUp: boolean
  /** Turned over: 1 when it is done. */
  over: number
}

export function createPastimes(weather: { skies: Skies; readonly name: string }) {
  const anchor = createAnchor()
  const sounds = withPastimes(weather.skies)
  let bench: Bench
  let hands: AbleHands
  let probes: Probes
  let drawing: Drawing
  let gaze: Gaze = { eye: [0, 2, 0], ahead: [0, 0, 1], right: [-1, 0, 0], up: [0, 1, 0] }
  let status: HTMLElement | null = null
  let bow: Vector | null = null
  let said = { text: '', left: 0 }
  const say = (text: string, secs = 5) => (said = { text, left: secs })

  const book = createLogbook(() => bench?.things.going.hours ?? 12, () => sounds.leaf(gaze.eye))
  const tray = createTray({
    out: (minutes) => book.write(`Patience came out${minutes > 1 ? ` after ${Math.round(minutes)} ${minutes < 1.5 ? 'minute' : 'minutes'}` : ''}.`),
    sound: (what) => (what === 'shuffle' ? sounds.shuffle(gaze.eye) : sounds.card(gaze.eye, what === 'turn')),
  })

  /** The fish in the hand, and the one in the pan. */
  let carried: Fish | null = null
  let pan: { fish: Fish; halves: Half[]; fresh: number } | null = null
  let hot = 0
  let puffs: (Puff & { v: Vector; age: number; life: number; most: number })[] = []
  let owed = 0

  const out = (v: Vector): Vector => {
    const m = bench.ship.pose.turn
    return [0, 1, 2].map((r) => m[r] * v[0] + m[r + 3] * v[1] + m[r + 6] * v[2]) as Vector
  }
  const place = (v: Vector): Vector => add(out(v), bench.ship.pose.at as Vector)
  const aboard = (p: Vector): Vector => {
    const { turn: m, at } = bench.ship.pose
    const d = add(p, at as Vector, -1)
    return [0, 3, 6].map((c) => m[c] * d[0] + m[c + 1] * d[1] + m[c + 2] * d[2]) as Vector
  }
  /** Where a part is drawn: its middle and its own three directions, on board. */
  const drawn = (name: string) => {
    const m = bench.ship.matrices.get(name)!
    return { at: [m[12], m[13], m[14]] as Vector, x: [m[0], m[1], m[2]] as Vector, y: [m[4], m[5], m[6]] as Vector, z: [m[8], m[9], m[10]] as Vector }
  }

  // ---------------------------------------------------------------- the anchor

  function atTheWinch(from: Vector, way: Vector): Target | null {
    const near = ([low, high]: Vector[]) => enter(from, way, low, high)
    const [winch, links, stem] = [near([WINCH.low, WINCH.high]), near([DECK_CHAIN.low, DECK_CHAIN.high]), near([STEM.low, STEM.high])]
    const far = Math.min(winch, links, stem)
    if (far > REACH || bench.walker.sight(from, way) < far - 0.45) return null
    const target = (label: string, act?: () => void, part = 'part-chain'): Target => ({ name: 'anchor', part, far, label, act })
    if (anchor.state === 'up') {
      const fast = Math.hypot(bench.body.vx, bench.body.vz)
      if (fast > SLOW) return target(`Too fast to anchor: ${(fast * 1.944).toFixed(1)} knots`)
      return target('Drop the anchor', () => {
        anchor.drop(bow!)
        bench.sounds.click({ kind: 'lever', at: [0, 1.6, -6.16] })
      }, 'part-anchor')
    }
    if (anchor.state === 'coming') return target(`The anchor is coming up, ${Math.ceil(anchor.chain)} m to go`)
    // In front of the winch's drum it is the chain that is meant.
    const down = (1.6 - from[1]) / way[1]
    if (Math.min(links, stem) < winch || (down > 0 && from[2] + way[2] * down < -6.4)) {
      if (anchor.state === 'falling') return target('The anchor is on its way down')
      return anchor.until < CHAIN.all ? target(`Let out more chain. ${Math.round(anchor.chain)} m are out`, () => anchor.more(15)) : target(`All the chain is out, ${CHAIN.all} m`)
    }
    return target('Haul in the anchor', () => {
      anchor.haul()
      bench.sounds.click({ kind: 'switch', at: [0, 1.6, -6.16] })
    })
  }
  function hangs(dt: number) {
    const { ship, tow, water } = bench
    const now = place(ROLLER)
    const v = bow && dt > 0 ? (now.map((c, i) => (c - bow![i]) / dt) as Vector) : ([0, 0, 0] as Vector)
    bow = now
    anchor.step(dt, now, Math.hypot(...v) < 25 ? v : [0, 0, 0], water(now[0], now[2]))
    tow.ahead = -ROLLER[2]
    tow.up = ROLLER[1]
    tow.force = [...anchor.force]
    for (const { sign } of anchor.heard.splice(0)) {
      if (sign === 'splash') bench.sounds.splash(0.8, { name: 'anchor', mass: 30, at: aboard(anchor.at), speed: 5 })
      else if (sign === 'bottom') say(`It is on the bottom, ${BED} m down. Now she drifts back on her chain`)
      else if (sign === 'held') {
        say('The anchor holds')
        book.write(`Anchored in ${BED} metres, with ${Math.round(anchor.until)} metres of chain.`)
      } else if (sign === 'drags') {
        say(anchor.until < CHAIN.all ? 'The anchor drags. More chain would hold her better' : 'The anchor drags', 8)
        book.write('The anchor drags.')
      } else if (sign === 'home') {
        sounds.clunk([0, 1.6, -7])
        book.write('Anchor up.')
      }
    }
    const runs = Math.abs(anchor.runs)
    sounds.level('chain', runs > 0.05 && anchor.state !== 'up' ? Math.min(1, 0.25 + 0.4 * runs) : 0)
    sounds.level('winch', anchor.state === 'coming' ? 1 : 0)

    // On its way it hangs from the chain, crown down. In its roller it lies flat.
    if (anchor.state === 'up') {
      ship.move('part-anchor')
      ship.hidden.delete('part-anchor')
      ship.elsewhere?.delete('part-anchor')
    } else {
      const at = aboard(anchor.at)
      const far = Math.hypot(...add(at, ROLLER, -1))
      const e = Math.min(1, far / 0.45)
      const turn = e * e * (3 - 2 * e)
      ship.move('part-anchor', { shift: add(add(at, ROLLER, -1), [0, -0.12 * turn, -0.2 * turn]), axis: [1, 0, 0], angle: (-Math.PI / 2) * turn })
      if (anchor.at[1] < water(anchor.at[0], anchor.at[2]) - 0.6) ship.hidden.add('part-anchor')
      else ship.hidden.delete('part-anchor')
      const light = new Float32Array(12)
      probes.at([0, 3.2, -7], light)
      light[3] = Math.min(1, far)
      ship.elsewhere?.set('part-anchor', light)
    }
    const gone = anchor.chain % 0.072
    ship.move('part-chain', { shift: [-0.0056 * (gone / 0.072), 0, -gone] })
  }
  /** The chain that can be seen, from the deck down, as points at even steps. */
  const curve: Vector[] = Array.from({ length: 28 }, () => [0, 0, 0])
  function chain(): Shown['chain'] {
    if (anchor.state === 'up' || !bow) return null
    anchor.line(bow, 10, curve)
    const all = [...ON_DECK.map(place), ...curve]
    const lengths = [0]
    for (let i = 1; i < all.length; i++) lengths.push(lengths[i - 1] + Math.hypot(...add(all[i], all[i - 1], -1)))
    const long = lengths[lengths.length - 1]
    const many = Math.max(8, Math.ceil(long / 0.12))
    let k = 0
    const points = Array.from({ length: many + 1 }, (_, i) => {
      const s = (long * i) / many
      while (k < all.length - 2 && lengths[k + 1] < s) k++
      const t = (s - lengths[k]) / (lengths[k + 1] - lengths[k] || 1)
      return add(all[k], add(all[k + 1], all[k], -1), Math.min(1, t))
    })
    return { points, long, paid: anchor.chain }
  }

  // ---------------------------------------------------------------- the fish, the pan and the coffee

  function lay() {
    if (!carried) return
    pan = { fish: carried, halves: [0, 1].map(() => ({ done: [0, 0], fleshUp: true, over: 1 })), fresh: 1 }
    carried = null
    sounds.card(hands.lying('loose-pan').at, false)
    if (!hands.fire) say(LIGHT)
  }
  function inThePan(): Omit<Target, 'name'> | null {
    if (!pan) return null
    const { halves } = pan
    const below = Math.min(...halves.map((h) => h.done[h.fleshUp ? 1 : 0]))
    const above = Math.min(...halves.map((h) => h.done[h.fleshUp ? 0 : 1]))
    const cooks = hands.cooks('loose-pan')
    const name = KINDS[pan.fish.kind].name.toLowerCase()
    if (Math.min(below, above) > 0.8) {
      return {
        label: Math.max(below, above) > 1.75 ? `Eat the ${name}. It is rather black` : `Eat the ${name}`, act: () => {
          halves.pop()
          sounds.card(gaze.eye, false)
          if (halves.length) return say('That tastes good', 3)
          const burnt = Math.max(below, above) > 1.75
          say(burnt ? 'Well. It was food' : 'A fish that was in the sea this evening. Nothing tastes better', 6)
          book.write(burnt ? `Burnt the ${name}. Ate it all the same.` : `Fried ${name} for supper.`)
          pan = null
        },
      }
    }
    if (below > 0.8) {
      return {
        label: 'Turn the fish', act: () => {
          for (const h of halves) Object.assign(h, { fleshUp: !h.fleshUp, over: 0 })
          pan!.fresh = 1
          sounds.card(hands.lying('loose-pan').at, true)
        },
      }
    }
    return { label: !cooks ? 'The fish is still raw. The pan has to stand on the lit cooker' : below < 0.4 ? 'It sizzles' : 'Nearly time to turn it' }
  }
  function cooks(dt: number) {
    const at = hands.lying('loose-pan')
    hot += ((hands.cooks('loose-pan') ? 1 : 0) - hot) * (1 - Math.exp(-dt / (hands.cooks('loose-pan') ? 3 : 14)))
    if (hot > 0.05 && said.text === LIGHT) said.left = 0
    if (pan) {
      pan.fresh = Math.max(0, pan.fresh - dt / 6)
      for (const h of pan.halves) {
        h.over = Math.min(1, h.over + dt / 0.45)
        h.done[h.fleshUp ? 1 : 0] = Math.min(2.2, h.done[h.fleshUp ? 1 : 0] + (dt / FRIES) * hot)
      }
      // A pan that is thrown or tipped over keeps nothing in it.
      if (at.away || drawn('loose-pan').y[1] < 0.35) {
        pan = null
        say('There goes supper')
      }
    }
    sounds.level('pan', pan ? hot * (0.5 + 0.5 * pan.fresh) : 0, at.at)
    const { moka, mug, kettle } = bench.things
    sounds.level('coffee', moka.on && moka.heat > 0.6 && moka.heat < 1 ? Math.min(1, (moka.heat - 0.6) * 5) : 0, hands.lying('loose-moka').at)

    // Steam from what is hot, as far as it could be seen.
    const from: [Vector, number, number][] = []
    const top = (name: string, up: number): Vector => {
      const d = drawn(name)
      return add(d.at, d.y, up)
    }
    if (pan && hot > 0.3) from.push([top('loose-pan', 0.03), 9 * hot, 0.06])
    if (moka.heat > 0.7) from.push([top('loose-moka', 0.09), 4, 0.03])
    if (mug.tea) from.push([top('part-mug', 0.075), 3, 0.035])
    if (kettle.on && kettle.heat > 0.8) from.push([top('part-kettle', 0.13), 8, 0.05])
    for (const p of puffs) {
      p.age += dt
      p.at = add(p.at, p.v, dt)
      p.v = add(p.v, [Math.sin(p.seed * 50 + p.age * 3) * 0.05, 0, Math.cos(p.seed * 70 + p.age * 2.6) * 0.05], dt)
      const t = p.age / p.life
      p.size += dt * 0.055
      p.thick = p.most * Math.min(1, t * 5) * (1 - t) ** 1.5
    }
    puffs = puffs.filter((p) => p.age < p.life)
    owed += dt
    if (owed < 0.05) return
    for (const [spot, often, wide] of from) {
      if (Math.hypot(...add(spot, gaze.eye, -1)) > 5 || puffs.length > 44 || Math.random() > often * owed) continue
      const [a, r] = [Math.random() * 6.28, Math.random() * wide]
      puffs.push({ at: add(spot, [Math.cos(a) * r, 0, Math.sin(a) * r]), v: [0, 0.13 + 0.07 * Math.random(), 0], size: 0.018 + wide * 0.3, thick: 0, seed: Math.random(), age: 0, life: 1.6 + Math.random(), most: 0.3 })
    }
    owed = 0
  }
  function also(): Also[] {
    const list: Also[] = []
    if (!bench || !hands) return list
    const { lamps } = bench.ship
    if (carried) {
      // By the gills, at the right hand.
      const flat = unit([gaze.ahead[0], 0, gaze.ahead[2]])
      const side: Vector = [-flat[2], 0, flat[0]]
      const at = add(add(add(gaze.eye, flat, 0.5), side, 0.25), [0, -1, 0], 0.17)
      const here = new Float32Array(12)
      probes.at(at, here)
      const z: Vector = unit(add([0, -1, 0], side, 0.05 * Math.sin(performance.now() / 700)))
      const x = unit(cross(cross(z, add(flat, side, 0.35)), z).map((v) => -v) as Vector)
      list.push({ fish: carried, whole: true, at: place(at), axes: [out(x), out(cross(z, x)), out(z)], long: carried.long, done: [0, 0], here, lamps })
    }
    if (pan) {
      const p = drawn('loose-pan')
      const here = new Float32Array(12)
      probes.at(add(p.at, [0, 0.12, 0]), here)
      pan.halves.forEach((h, i) => {
        const e = h.over * h.over * (3 - 2 * h.over)
        const angle = (h.fleshUp ? 0 : Math.PI) + (1 - e) * Math.PI
        const [c, s] = [Math.cos(angle), Math.sin(angle)]
        const lean = i ? 0.12 : -0.1
        const [z, w] = [add(p.z.map((v) => v * Math.cos(lean)) as Vector, p.x, Math.sin(lean)), add(p.x.map((v) => v * Math.cos(lean)) as Vector, p.z, -Math.sin(lean))]
        const high = 0.0062 + 0.0085 * (1 - c) + 0.07 * Math.sin(Math.PI * h.over) * (h.over < 1 ? 1 : 0)
        const at = add(add(add(p.at, p.x, i ? 0.033 : -0.031), p.z, i ? 0.006 : -0.004), p.y, high)
        list.push({ fish: pan!.fish, whole: false, at: place(at), axes: [out(add(w.map((v) => v * c) as Vector, p.y, s)), out(add(p.y.map((v) => v * c) as Vector, w, -s)), out(z)], long: 0.138, done: h.done, here, lamps })
      })
    }
    return list
  }
  const kitchen: Kitchen = {
    get free() { return !carried && !pan },
    keep(fish) {
      carried = fish
      say('Take it down to the galley and lay it in the pan. F lets it go', 9)
    },
    landed: (fish, longest) => book.write(`Caught a fish: ${described(fish)}${longest ? '. The longest so far' : ''}.`),
    also,
  }

  // ---------------------------------------------------------------- what the book writes by itself

  let begun = false
  let known = ''
  let steady = 0
  let leg = { on: false, still: 0, secs: 0, miles: 0 }
  function blowing(): string {
    const { x, z } = bench.wind()
    const from = (Math.atan2(-x, z) * 180) / Math.PI
    return `wind ${Math.round(Math.hypot(x, z) * 1.944)} knots from the ${WINDS[((Math.round(from / 45) % 8) + 8) % 8]}`
  }
  function watch(dt: number) {
    if (!begun) return
    if (!known) {
      known = weather.name
      book.write(`Came on board. ${known}, ${blowing()}.`)
    }
    steady = weather.name === known ? 0 : steady + dt
    if (steady > 25) {
      known = weather.name
      steady = 0
      book.write(`${known} now, ${blowing()}.`)
    }
    const { things, body } = bench
    const fast = Math.hypot(body.vx, body.vz) * 1.944
    const goes = things.drive.engine && fast > 1.2
    leg.still = goes ? 0 : leg.still + dt
    if (goes) leg.on = true
    if (leg.on && goes) {
      leg.secs += dt
      leg.miles += (fast * dt) / 3600
    }
    if (leg.on && leg.still > 25) {
      if (leg.secs > 60) book.write(`Under way for ${leg.secs < 90 ? 'a minute' : `${Math.round(leg.secs / 60)} minutes`}, ${leg.miles.toFixed(leg.miles < 1 ? 2 : 1)} miles.`)
      leg = { on: false, still: 0, secs: 0, miles: 0 }
    }
  }
  function tell() {
    if (!status) return
    const { state } = anchor
    const text = state === 'up' ? 'The anchor is up. Its winch is on the foredeck.'
      : state === 'coming' ? `The anchor is coming up, ${Math.ceil(anchor.chain)} m of chain to go.`
      : state === 'falling' ? 'The anchor is going down.'
      : `At anchor in ${BED} m, ${Math.round(anchor.chain)} m of chain out, pulling with ${Math.round(anchor.pull / 9.81 / 10) * 10} kg.`
    if (status.textContent !== text) status.textContent = text
  }

  const shown: Shown = { chain: null, cards: null, book: null, puffs: [], here: new Float32Array(12), hot: new Float32Array(12), lamps: new Float32Array(4) }
  const lies = (name: string, reads: 'forward' | 'starboard', above = 0): Lies => {
    const { at, x, y, z } = drawn(name)
    const [right, up] = reads === 'forward' ? [x, z.map((v) => -v) as Vector] : [z, x]
    return { at: place(add(at, y, above)), right: out(right), up: out(up), face: out(y) }
  }
  let lift = 0

  return {
    skies: sounds.skies,
    kitchen,
    /** A fish is in the hands. */
    get holding() { return carried !== null },
    lose: () => void (carried = null),
    get anchored() { return anchor.state !== 'up' },
    note: (text: string) => book.write(text),
    gadgets: [book.gadget, tray.gadget],
    looks(context: Context, base: Finished): Finished {
      drawing = createDrawing(context)
      const draw = base.draw!.bind(base)
      const controls = base.controls.bind(base)
      return Object.create(base, Object.getOwnPropertyDescriptors({
        draw(view, time, dt) {
          const { ship, water } = bench
          const flat = drawn('loose-tray')
          const cards = !ship.hidden.has('loose-tray') && ((tray.gadget.lift ?? 0) > 0 || (flat.y[1] > 0.4 && Math.hypot(...add(flat.at, gaze.eye, -1)) < 5))
          shown.chain = chain()
          shown.cards = cards ? { lies: lies('loose-tray', 'forward', 0.0008), flats: tray.flats(), sheet: tray.sheet } : null
          shown.book = lift > 0.02 ? { lies: lies('loose-logbook', 'starboard'), open: lift, sheet: book.sheet } : null
          shown.puffs = puffs.map((p) => ({ ...p, at: place(p.at) }))
          shown.lamps = ship.lamps
          probes.at(lift > 0.02 ? drawn('loose-logbook').at : flat.at, shown.here)
          if (puffs.length) probes.at(puffs[0].at, shown.hot)
          drawing.draw(view, ship.hollow, shown, { lamp: ship.lamps[1] * ship.lamps[3], sea: bow ? water(bow[0], bow[2]) : -1e3 })
          draw(view, time, dt)
        },
        controls(tools) {
          controls(tools)
          status = Object.assign(document.createElement('p'), { className: 'help' })
          document.querySelector('form')!.append(status, Object.assign(document.createElement('p'), { className: 'help', textContent: 'Cards lie on the saloon table, the logbook on the chart desk. The pan and the coffee pot are in the galley.' }))
          tell()
        },
      } satisfies Partial<Finished>)) as Finished
    },
    /** Makes the programs before the first picture. */
    prepare: () => drawing.prepare(),
    hands(with_: Bench, own: AbleHands, light: Probes): Hands {
      bench = with_
      hands = own
      probes = light
      const { things } = bench
      const { aim, press, key, step: carry, keys, throws, pulls } = own
      const usual = (t: Target | null) => !!t && SPARE_HAND.test(t.name)
      Object.assign(own, {
        aim(...[from, way, other]: Parameters<Hands['aim']>): Target | null {
          begun = true
          const found = aim.call(own, from, way, other)
          if (tray.gadget.up) return tray.hint ? { name: 'said', label: tray.hint, low: true } : null
          if (book.gadget.up) return { name: 'said', label: book.hint, low: true }
          if (own.busy || (own.closer ?? 0) > 2 || things.gliding || things.person.doing === 'scope') return found
          const spoken = said.left > 0 ? { name: 'said', label: said.text } : null
          const pressing = found?.act && found.name !== 'held'
          if (carried) {
            if (found?.part === 'loose-pan') return { ...found, name: 'pan', label: `Cut the ${KINDS[carried.kind].name.toLowerCase()} in two and lay it in the pan`, act: lay }
            return pressing && usual(found) ? found : spoken
          }
          if (found?.part === 'loose-pan') {
            const now = inThePan()
            if (now) return { ...found, name: 'pan', ...now, act: now.act }
          }
          if (found?.name === 'held') return spoken ?? found
          if (!pressing && things.person.doing !== 'helm' && from[2] < -3) {
            const winch = atTheWinch(from, way)
            if (winch) return !winch.act && spoken ? spoken : winch
          }
          return pressing ? found : spoken ?? found
        },
        press(target: Parameters<Hands['press']>[0]) {
          if (target?.name === 'anchor' || target?.name === 'pan') {
            target.act?.()
            return true
          }
          if (carried && !own.busy && !usual(target)) return true
          return press.call(own, target)
        },
        pulls: (target: Parameters<Hands['pulls']>[0]) => (carried && !usual(target) ? false : pulls.call(own, target)),
        throws() {
          if (!carried) return throws.call(own)
          say('Back it goes', 3)
          carried = null
          sounds.card(gaze.eye, true)
        },
        key(code: string, down: boolean) {
          if (down && tray.gadget.up && tray.key(code)) return true
          if (carried && down && code === 'KeyF') {
            own.throws()
            return true
          }
          return key.call(own, code, down)
        },
        step(...[dt, now]: Parameters<Hands['step']>) {
          gaze = now
          carry.call(own, dt, now)
          if (said.left > 0) said.left -= dt
          book.step(dt)
          tray.step(dt)
          const up = book.gadget.lift ?? 0
          lift = Math.max(0, up * up * (3 - 2 * up))
          if (lift > 0.02) bench.ship.hidden.add('loose-logbook')
          else if (!own.lying('loose-logbook').away) bench.ship.hidden.delete('loose-logbook')
          if (dt > 0) {
            hangs(dt)
            cooks(dt)
            watch(dt)
          }
          tell()
        },
        keys: [...keys, ['E, with cards or logbook', 'hold them up, or put them down'], ['Z and N, with cards', 'take a move back, deal again']] as [string, string][],
      })
      if (import.meta.env.DEV) {
        Object.assign(window, {
          __pastimes: {
            anchor, book, tray, kitchen, also, chain, lay, inThePan, probes, shown,
            get carried() { return carried },
            get pan() { return pan },
            get said() { return said },
            get puffs() { return puffs },
          },
        })
      }
      return own
    },
  }
}
