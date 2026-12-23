/* The toys on the homepage. They are there for fun and nothing else. */

import type { Drawing, Stage } from './drawing.ts'
import { follow, handle, mount } from './drawing.ts'
import { introLists, intros } from './intros.ts'
import { player, TUNES } from './music.ts'
import { clock, hold, pitched, remember, remembered, sound, strike } from './sound.ts'

interface Toy extends Drawing {
  /** What the button beside the toy says now, and does. */
  action(): string
  act(): void
  /** Lets the visitor hear the sound just chosen. */
  greet(): void
  /** Plays the visitor's chosen intro. */
  welcome?(): void
  music?: ReturnType<typeof player>
}

/** The voice the visitor has chosen for a toy, by its name in sound.ts. */
type Voice = () => string

const FIVE = [0, 2, 4, 7, 9]

/**
 * Strings to run a pointer across. Each one swings in the exact shapes a plucked string does. They are
 * tuned as harpists tune for a sweep: seven strings to the octave, some sharing a note.
 */
function strings(stage: Stage, voice: Voice): Toy {
  const TUNING = [0, 2, 4, 4, 7, 9, 9]
  /** A music box has few tones to a note, so it needs a little more to be heard as well as the others. */
  const strength = () => (voice() === 'box' ? 0.16 : 0.11)
  const SHAPES = 10
  const PULL = 17
  interface Line { x: number; pitch: number; now: Float64Array; quarter: Float64Array; held: { by: number; at: number } | null }
  let lines: Line[] = []
  let [width, height] = [1, 1]
  /** Where a strum has got to, or null when there is none. */
  let strum: number | null = 0
  /** The first strum on a page that has just opened is only for the eyes. */
  let quiet = !sound.on

  const pan = (line: Line) => (2 * line.x) / width - 1

  /** The string for each note above C, as on a harp, where a sharp is played on its natural's string. */
  const LETTER = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]
  let due: { line: Line; by: number; when: number }[] = []
  const music = player(stage.signal, (midi, loud, when, other) => {
    const above = midi - 72 - music.tune!.key
    let i = 7 * Math.floor(above / 12) + LETTER[((above % 12) + 12) % 12] + Math.floor(lines.length / 2)
    // A narrow page has fewer strings, so the rest borrow one an octave away.
    while (i < 0) i += 7
    while (i >= lines.length) i -= 7
    const line = lines[i]
    strike(other ?? voice(), 440 * 2 ** ((midi - 69) / 12), loud * strength(), pan(line), when)
    due.push({ line, by: PULL * loud * (i % 2 ? 1 : -1), when })
  })

  function letGo(line: Line, by: number, at: number, silent = false) {
    line.held = null
    const i = lines.indexOf(line) - Math.floor(lines.length / 2)
    // While music plays, the strings are tuned to its key, so playing along sounds right.
    const pitch = pitched(i, TUNING) * 2 ** ((music.tune?.key ?? 0) / 12)
    if (!silent) strike(voice(), pitch, (strength() * Math.abs(by)) / PULL, pan(line))
    swing(line, by, at)
  }
  function swing(line: Line, by: number, at: number) {
    for (let n = 1; n <= SHAPES; n++) {
      line.now[n - 1] = (2 * by * Math.sin(n * Math.PI * at)) / (n * n * Math.PI * Math.PI * at * (1 - at))
      line.quarter[n - 1] = 0
    }
  }
  function cross(x: number, y: number, from: number, silent = false) {
    const at = Math.min(0.92, Math.max(0.08, y / height))
    for (const line of lines) {
      const by = x - line.x
      if (!line.held && (from - line.x) * by > 0) continue
      if (Math.abs(by) > PULL) letGo(line, Math.sign(by) * PULL, at, silent)
      else line.held = { by, at }
    }
  }
  follow(stage, (x, y, from) => cross(x, y, from), () => {
    for (const line of lines) if (line.held) letGo(line, line.held.by, line.held.at)
  })
  return {
    settles: true,
    action: () => 'Strum',
    act: () => {
      strum = 0
      quiet = false
    },
    greet: () => {
      if (music.tune) return
      strum = 0
      quiet = false
    },
    welcome() {
      if (!intros.chosen) return
      strum = null
      music.play(intros.chosen)
      intros.done()
    },
    music,
    resize(w, h) {
      ;[width, height] = [w, h]
      const count = Math.min(40, Math.max(10, Math.round(w / 34)))
      lines = Array.from({ length: count }, (_, i) => ({
        x: ((i + 0.5) * w) / count, pitch: 2 * Math.PI * (1.9 + (2.6 * i) / count),
        now: new Float64Array(SHAPES), quarter: new Float64Array(SHAPES), held: null,
      }))
    },
    step(seconds) {
      const now = clock()
      if (now !== null && due.length) {
        for (const { line, by, when } of due) if (when <= now && !line.held) swing(line, by, 0.38)
        due = due.filter(({ when }) => when > now)
      }
      if (strum !== null) {
        const to = strum + seconds * Math.max(700, width * 0.9)
        cross(to, height * (0.3 + 0.35 * (to / width)), strum, quiet)
        strum = to > width + 40 ? null : to
      }
      for (const { pitch, now, quarter } of lines) {
        for (let n = 1; n <= SHAPES; n++) {
          const turn = pitch * n * seconds
          const fade = Math.exp(-(0.55 + 0.1 * n * n) * seconds)
          const [a, b] = [now[n - 1], quarter[n - 1]]
          now[n - 1] = (a * Math.cos(turn) + b * Math.sin(turn)) * fade
          quarter[n - 1] = (b * Math.cos(turn) - a * Math.sin(turn)) * fade
        }
      }
    },
    draw(pen, { ink, dye }) {
      const dyed = Math.round(lines.length * 0.64)
      lines.forEach(({ x, now, quarter, held }, i) => {
        pen.beginPath()
        for (let k = 0; k <= 40; k++) {
          const s = k / 40
          let off = 0
          if (held) off = held.by * (s < held.at ? s / held.at : (1 - s) / (1 - held.at))
          else for (let n = 1; n <= SHAPES; n++) off += now[n - 1] * Math.sin(n * Math.PI * s)
          pen.lineTo(x + off, s * height)
        }
        pen.strokeStyle = i === dyed ? dye : ink
        // A ringing string is brighter.
        pen.globalAlpha = i === dyed ? 1 : Math.min(1, 0.55 + Math.hypot(now[0], quarter[0]) / 16)
        // Low strings are thicker, as on a harp.
        pen.lineWidth = i === dyed ? 3 : 2.4 - (1.6 * i) / lines.length
        pen.stroke()
      })
      pen.globalAlpha = 1
    },
  }
}

/** A field of compasses around a magnet. The more they swing, the more of them are heard. */
function compasses(stage: Stage, voice: Voice): Toy {
  const GAP = 27
  interface Needle { x: number; y: number; angle: number; spin: number; pull: number }
  let needles: Needle[] = []
  let [width, height] = [1, 1]
  const at: [number, number] = [0.6, 0.5]
  const magnet = handle(stage, 'Magnet.', at)
  magnet.button.classList.add('handle--magnet')
  let turn = -0.35
  let goal = turn
  /** How far the needles have swung, all together, since one was last heard. */
  let swung = 0
  return {
    settles: true,
    action: () => 'Flip the magnet',
    act: () => (goal += Math.PI),
    greet: () => needles.forEach((needle) => (needle.spin += Math.random() * 12 - 6)),
    resize(w, h) {
      ;[width, height] = [w, h]
      const [across, down] = [Math.ceil(w / GAP), Math.floor(h / GAP)]
      needles = Array.from({ length: across * down }, (_, i) => ({
        x: ((i % across) + 0.5) * (w / across), y: (Math.floor(i / across) + 0.5) * (h / down), angle: i * 2.4, spin: 0, pull: 0,
      }))
      magnet.fit(w, h, 84, 24)
    },
    step(seconds) {
      turn += (goal - turn) * (1 - Math.exp(-seconds * 6))
      magnet.button.style.rotate = `${turn}rad`
      const [mx, my] = [at[0] * width, at[1] * height]
      const [ax, ay] = [Math.cos(turn) * 34, Math.sin(turn) * 34]
      for (const needle of needles) {
        // Two poles: lines leave the dyed end and return to the other.
        const [nx, ny, sx, sy] = [needle.x - mx - ax, needle.y - my - ay, needle.x - mx + ax, needle.y - my + ay]
        const [n, s] = [Math.max(60, nx * nx + ny * ny), Math.max(60, sx * sx + sy * sy)]
        const [bx, by] = [nx / n - sx / s, ny / n - sy / s]
        needle.pull = Math.min(1, Math.hypot(bx, by) * 90)
        const swing = Math.sin(Math.atan2(by, bx) - needle.angle) * (14 + 130 * needle.pull)
        needle.spin = (needle.spin + swing * seconds) * Math.exp(-seconds * 3.2)
        needle.angle += needle.spin * seconds
        swung += Math.abs(needle.spin) * seconds * (0.3 + needle.pull)
        if (swung > 9) {
          swung = 0
          const high = 1 - needle.y / height
          const pitch = voice() === 'tick' ? 1500 + 2200 * high : pitched(Math.floor(high * 11), FIVE)
          strike(voice(), pitch, voice() === 'tick' ? 0.3 : 0.07, (2 * needle.x) / width - 1)
        }
      }
    },
    draw(pen, { ink }) {
      pen.strokeStyle = pen.fillStyle = ink
      pen.lineWidth = 1.6
      for (const { x, y, angle, pull } of needles) {
        const [dx, dy] = [Math.cos(angle) * 8, Math.sin(angle) * 8]
        pen.globalAlpha = 0.28 + 0.72 * Math.sqrt(pull)
        pen.beginPath()
        pen.moveTo(x - dx, y - dy)
        pen.lineTo(x + dx, y + dy)
        pen.stroke()
        pen.beginPath()
        pen.arc(x + dx, y + dy, 2.1, 0, 2 * Math.PI)
        pen.fill()
      }
      pen.globalAlpha = 1
    },
  }
}

/**
 * A row of pendulums, each a little shorter than the last, so they drift in and out of step. Each
 * sounds its note as it swings to the right through its lowest point.
 */
function pendulums(stage: Stage, voice: Voice): Toy {
  const FIRST = 16
  const START = 0.42
  interface Bob { x: number; long: number; pace: number; angle: number; spin: number }
  let bobs: Bob[] = []
  const place = ({ x, long, angle }: Bob): [number, number] => [x + Math.sin(angle) * long, Math.cos(angle) * long]
  follow(stage, (x, y, fromX, fromY) => {
    for (const bob of bobs) {
      const [bx, by] = place(bob)
      // How near the pointer's path came to the bob.
      const [dx, dy] = [x - fromX, y - fromY]
      const part = Math.min(1, Math.max(0, ((bx - fromX) * dx + (by - fromY) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(fromX + dx * part - bx, fromY + dy * part - by) > 16) continue
      bob.spin += Math.min(3, Math.max(-3, (dx * 14) / bob.long))
    }
  })
  return {
    action: () => 'Line them up',
    act: () => bobs.forEach((bob) => Object.assign(bob, { angle: START, spin: 0 })),
    greet: () => undefined,
    resize(w, h) {
      const count = Math.min(26, Math.max(8, Math.round(w / 58)))
      bobs = Array.from({ length: count }, (_, i) => ({
        x: ((i + 0.5) * w) / count, long: (h - 26) * (FIRST / (FIRST + i)) ** 2, pace: (2 * Math.PI * (FIRST + i)) / 50, angle: START, spin: 0,
      }))
    },
    step(seconds) {
      bobs.forEach((bob, k) => {
        const before = bob.angle
        for (let i = 0; i < 4; i++) {
          bob.spin -= bob.pace ** 2 * Math.sin(bob.angle) * (seconds / 4)
          bob.angle += bob.spin * (seconds / 4)
        }
        // Only a hard knock wears off; an ordinary swing goes on.
        if (Math.abs(bob.angle) > START * 1.05) bob.spin *= Math.exp(-seconds * 1.5)
        if (before < 0 && bob.angle >= 0) {
          const across = k / bobs.length
          strike(voice(), pitched(k - Math.floor(bobs.length / 2), FIVE), 0.2 - 0.1 * across, 2 * across - 1)
        }
      })
    },
    draw(pen, { ink, stream, dye }) {
      const dyed = Math.round(bobs.length * 0.6)
      pen.strokeStyle = stream
      pen.lineWidth = 1
      pen.beginPath()
      for (const bob of bobs) {
        pen.moveTo(bob.x, 0)
        pen.lineTo(...place(bob))
      }
      pen.stroke()
      bobs.forEach((bob, i) => {
        pen.fillStyle = i === dyed ? dye : ink
        pen.beginPath()
        pen.arc(...place(bob), 8, 0, 2 * Math.PI)
        pen.fill()
      })
    },
  }
}

/**
 * Light passing a clear ball. It bends and slows by exactly as much as each material makes it. Moving
 * the ball rings it like the rim of a wine glass, higher towards the top.
 */
function light(stage: Stage): Toy {
  const MATERIALS = [{ name: 'glass', slows: 1.52, pitch: 392 }, { name: 'diamond', slows: 2.42, pitch: 784 }, { name: 'water', slows: 1.33, pitch: 196 }]
  const GAP = 9
  const SPEED = 80
  const EVERY = 0.55
  type Point = [number, number]
  let rays: { points: Point[]; times: number[] }[] = []
  let [width, height, radius] = [1, 1, 1]
  let material = 0
  let clock = 0
  const at: [number, number] = [0.36, 0.5]
  const rim = hold(stage.signal, MATERIALS[material].name)
  /** False while the ball is only being fitted to the page. */
  let free = false
  const ball = handle(stage, 'Clear ball.', at, () => {
    trace()
    if (free) ring()
  })
  ball.button.classList.add('handle--clear')

  const ring = () => rim.touch(MATERIALS[material].pitch * 2 ** (1.5 * (0.5 - at[1])), 0.22)

  /** Snell's law: the new direction of a ray that meets a surface facing it. */
  function bend([dx, dy]: Point, [nx, ny]: Point, ratio: number): Point {
    const c = -(dx * nx + dy * ny)
    const k = ratio * c - Math.sqrt(Math.max(0, 1 - ratio * ratio * (1 - c * c)))
    return [ratio * dx + k * nx, ratio * dy + k * ny]
  }
  function trace() {
    const { slows } = MATERIALS[material]
    const [cx, cy] = [at[0] * width, at[1] * height]
    rays = []
    for (let y = GAP / 2; y < height; y += GAP) {
      const points: Point[] = [[-GAP, y]]
      const b = (y - cy) / radius
      let way: Point = [1, 0]
      if (Math.abs(b) < 1) {
        const face: Point = [-Math.sqrt(1 - b * b), b]
        const inside = bend(way, face, 1 / slows)
        const far = -2 * (face[0] * inside[0] + face[1] * inside[1])
        const back: Point = [face[0] + inside[0] * far, face[1] + inside[1] * far]
        way = bend(inside, [-back[0], -back[1]], slows)
        points.push([cx + face[0] * radius, cy + face[1] * radius], [cx + back[0] * radius, cy + back[1] * radius])
      }
      const [x, z] = points[points.length - 1]
      const rest = width + height
      points.push([x + way[0] * rest, z + way[1] * rest])
      const times = [0]
      for (let i = 1; i < points.length; i++) {
        const long = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
        times.push(times[i - 1] + (long / SPEED) * (points.length === 4 && i === 2 ? slows : 1))
      }
      rays.push({ points, times })
    }
  }
  return {
    action: () => `Try ${MATERIALS[(material + 1) % MATERIALS.length].name}`,
    act() {
      material = (material + 1) % MATERIALS.length
      trace()
      rim.become(MATERIALS[material].name)
      ring()
    },
    greet: ring,
    resize(w, h) {
      ;[width, height, radius] = [w, h, h * 0.3]
      free = false
      ball.fit(w, h, radius * 2, radius * 2)
      free = true
    },
    step: (seconds) => void (clock += seconds),
    draw(pen, { ink, stream, dye }) {
      const dyed = Math.round(rays.length * 0.36)
      pen.lineWidth = 1
      pen.strokeStyle = stream
      pen.globalAlpha = 0.55
      pen.beginPath()
      rays.forEach(({ points }, i) => i !== dyed && points.forEach((p, k) => (k ? pen.lineTo(...p) : pen.moveTo(...p))))
      pen.stroke()
      pen.globalAlpha = 1
      // Marks that set out together, drawn across the light: the fronts of its waves.
      pen.strokeStyle = ink
      pen.lineWidth = 1.5
      pen.beginPath()
      for (const { points, times } of rays) {
        let i = 1
        for (let age = clock % EVERY; age < times[times.length - 1]; age += EVERY) {
          while (times[i] < age) i++
          const part = (age - times[i - 1]) / (times[i] - times[i - 1])
          const [[ax, ay], [bx, by]] = [points[i - 1], points[i]]
          const [x, y] = [ax + (bx - ax) * part, ay + (by - ay) * part]
          if (x > width + GAP || y < -GAP || y > height + GAP) break
          const long = Math.hypot(bx - ax, by - ay)
          const [ox, oy] = [(-(by - ay) / long) * 3, ((bx - ax) / long) * 3]
          pen.moveTo(x - ox, y - oy)
          pen.lineTo(x + ox, y + oy)
        }
      }
      pen.stroke()
      pen.strokeStyle = dye
      pen.lineWidth = 3
      pen.beginPath()
      rays[dyed]?.points.forEach((p) => pen.lineTo(...p))
      pen.stroke()
    },
  }
}

/**
 * Sand on a humming plate. Grains are shaken away from where it moves and gather where it rests. A
 * plate's pitch rises with the squares of its pattern's two numbers, so finer patterns hum higher.
 */
function sand(stage: Stage, voice: Voice): Toy {
  const NOTES = [[1, 2], [2, 3], [1, 4], [3, 4], [2, 5], [3, 5], [1, 3]]
  let grains = new Float32Array(0)
  let [width, height] = [1, 1]
  let note = 1
  const hum = hold(stage.signal, voice())
  const rustle = hold(stage.signal, 'rustle')
  const sing = () => hum.keep(26 * (NOTES[note][0] ** 2 + NOTES[note][1] ** 2), 0.09)
  sing()
  follow(stage, (x, y, fromX, fromY) => {
    rustle.touch(3400, Math.min(0.12, Math.hypot(x - fromX, y - fromY) * 0.006))
    for (let i = 0; i < grains.length; i += 2) {
      const [dx, dy] = [grains[i] - x, grains[i + 1] - y]
      const near = 1 - Math.hypot(dx, dy) / 46
      if (near <= 0) continue
      grains[i] += (x - fromX) * near + dx * near * 0.2
      grains[i + 1] += (y - fromY) * near + dy * near * 0.2
    }
  })
  return {
    settles: true,
    action: () => 'Change the note',
    act() {
      note = (note + 1) % NOTES.length
      sing()
    },
    greet: () => hum.become(voice()),
    resize(w, h) {
      ;[width, height] = [w, h]
      grains = Float32Array.from({ length: 2 * Math.min(7000, Math.round((w * h) / 75)) }, (_, i) => Math.random() * (i % 2 ? h : w))
    },
    step(seconds) {
      const [n, m] = NOTES[note]
      const k = Math.PI / height
      const [N, M] = [n * k, m * k]
      const frames = Math.min(3, seconds * 60)
      for (let i = 0; i < grains.length; i += 2) {
        const [x, y] = [grains[i], grains[i + 1]]
        const [cnx, cmx, cny, cmy] = [Math.cos(N * x), Math.cos(M * x), Math.cos(N * y), Math.cos(M * y)]
        const shake = cnx * cmy - cmx * cny
        // Which way the shaking grows; grains hop about and drift the other way.
        const gx = -N * Math.sin(N * x) * cmy + M * Math.sin(M * x) * cny
        const gy = -M * cnx * Math.sin(M * y) + N * cmx * Math.sin(N * y)
        const drift = (-shake * 0.03 * frames) / (gx * gx + gy * gy + 0.0002)
        const hop = 1.5 + Math.abs(shake) * 5 * frames
        const nx = x + Math.min(3, Math.max(-3, gx * drift)) + (Math.random() - 0.5) * hop
        const ny = y + Math.min(3, Math.max(-3, gy * drift)) + (Math.random() - 0.5) * hop
        grains[i] = nx < 0 ? -nx : nx > width ? Math.max(0, 2 * width - nx) : nx
        grains[i + 1] = ny < 0 ? -ny : ny > height ? Math.max(0, 2 * height - ny) : ny
      }
    },
    draw(pen, { ink, dye }) {
      pen.fillStyle = ink
      for (let i = 0; i < grains.length; i += 2) if (i % 40) pen.fillRect(grains[i], grains[i + 1], 1.5, 1.5)
      pen.fillStyle = dye
      for (let i = 0; i < grains.length; i += 40) pen.fillRect(grains[i] - 0.5, grains[i + 1] - 0.5, 2.5, 2.5)
    },
  }
}

/** The voices a visitor can choose between: what each is called, and its name in sound.ts. */
type Voices = [name: string, id: string][]

const TOYS: { id: string; name: string; note: string; make(stage: Stage, voice: Voice): Toy; voices: Voices }[] = [
  { id: 'strings', name: 'Strings', note: 'Run your pointer across them.', make: strings, voices: [['Harp', 'harp'], ['Guitar', 'guitar'], ['Music box', 'box']] },
  { id: 'compasses', name: 'Compasses', note: 'Drag the magnet around.', make: compasses, voices: [['Ticking', 'tick'], ['Glass chimes', 'glass']] },
  { id: 'pendulums', name: 'Pendulums', note: 'Watch them fall out of step, or knock a few.', make: pendulums, voices: [['Marimba', 'marimba'], ['Music box', 'box'], ['Soft bells', 'soft']] },
  // The ball's material is its voice.
  { id: 'light', name: 'Light', note: 'Drag the ball through it.', make: light, voices: [] },
  { id: 'sand', name: 'Sand', note: 'Sweep it away and it comes back.', make: sand, voices: [['Hum', 'hum'], ['Violin bow', 'bow'], ['Organ', 'organ']] },
]

const place = document.querySelector<HTMLElement>('.toy')!
const part = <T extends HTMLElement>(name: string) => place.querySelector<T>(name)!
const tank = part('.flow')
const note = part('.toy__note')
const action = part<HTMLButtonElement>('.toy__action')
const list = part('.toy__list')
const mute = part<HTMLButtonElement>('.toy__mute')
const picker = part<HTMLLabelElement>('.toy__voice')
const select = picker.querySelector('select')!
const musicButton = part<HTMLButtonElement>('.toy__music')
const tuneSelect = part<HTMLSelectElement>('.toy__tune')
const introRow = part('.toy__intro')
const often = part<HTMLLabelElement>('.toy__often')
const hearButton = part<HTMLButtonElement>('.toy__hear')
let leave = () => {}
let current = TOYS[0]
let toy: Toy | null = null
/** What to play when the sound comes on because the visitor asked for it. */
let asked: (() => void) | null = null

/** The chosen voice, or the first one if none was chosen or it no longer exists. */
function voiceOf({ id, voices }: (typeof TOYS)[number]): string {
  const chosen = remembered(`voice ${id}`)
  return voices.some(([, v]) => v === chosen) ? chosen! : (voices[0]?.[1] ?? '')
}

/** Whether music is playing; an intro does not count. */
const playing = () => !!toy?.music?.tune && !toy.music.tune.once

function showSound() {
  mute.textContent = sound.on ? 'Mute' : 'Unmute'
  picker.hidden = !sound.on || !current.voices.length
  musicButton.hidden = tuneSelect.hidden = !toy?.music
  introRow.hidden = !toy?.welcome
  often.hidden = hearButton.hidden = !intros.chosen
  musicButton.textContent = playing() ? 'Stop music' : 'Play music'
}

function play(index: number) {
  leave()
  current = TOYS[index]
  const { id, note: words, make, voices } = current
  let voice = voiceOf(current)
  select.replaceChildren(...voices.map(([name, v]) => new Option(name, v, false, v === voice)))
  select.onchange = () => {
    voice = select.value
    remember(`voice ${id}`, voice)
    toy?.greet()
  }
  tank.dataset.flow = id
  leave = mount(tank, (stage) => {
    const made = make(stage, () => voice)
    toy = made
    action.textContent = made.action()
    action.onclick = () => {
      made.act()
      action.textContent = made.action()
      stage.changed()
    }
    return made
  })
  note.textContent = words
  ;[...list.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)))
  showSound()
}
mute.addEventListener('click', () => {
  asked = sound.on ? null : () => (toy?.welcome && intros.due ? toy.welcome() : toy?.greet())
  sound.set(!sound.on)
  showSound()
})
// Any other press may start a sound that the browser held up. These decide for themselves.
for (const press of ['pointerdown', 'pointerup', 'keydown']) {
  for (const own of [mute, introRow]) own.addEventListener(press, (e) => e.stopPropagation())
}

function playMusic() {
  toy?.music?.play(TUNES[tuneSelect.selectedIndex])
  // Asking for music is asking to hear it.
  if (!sound.on) sound.set(true)
  showSound()
}
tuneSelect.append(...TUNES.map(({ name }) => new Option(name)))
tuneSelect.selectedIndex = Math.max(0, TUNES.findIndex(({ name }) => name === remembered('tune')))
tuneSelect.addEventListener('change', () => {
  remember('tune', tuneSelect.value)
  playMusic()
})
musicButton.addEventListener('click', () => {
  if (!playing()) return playMusic()
  toy?.music?.stop()
  showSound()
})
new IntersectionObserver(([entry]) => sound.rest(!entry.isIntersecting)).observe(tank)

TOYS.forEach(({ name }, i) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = name
  button.addEventListener('click', () => play(i))
  list.append(button)
})
play(0)
/** Plays the chosen intro now, or ends the last one if there is to be none. */
function hear() {
  if (!intros.chosen) {
    if (!playing()) toy?.music?.stop()
  } else if (sound.on) toy?.welcome?.()
  else {
    asked = () => toy?.welcome?.()
    sound.set(true)
  }
  showSound()
}
introLists(part('.toy__which'), often.querySelector('select')!, hear)
hearButton.addEventListener('click', hear)
sound.start(() => {
  const answer = asked
  asked = null
  if (answer) answer()
  else if (intros.due && !playing()) toy?.welcome?.()
  showSound()
})
showSound()
