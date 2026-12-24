/*
 * Music for the strings. The pieces are centuries old and free for anyone to play; they were written
 * out by hand here and arranged for a harp. The last one makes itself up and never ends.
 */

import { clock } from './sound.ts'

/** When it sounds, in beats from the start of its part; which note, as a MIDI number; how loud, up to 1. */
type Note = [at: number, midi: number, loud: number]
interface Part { notes: Note[]; beats: number }

export interface Tune {
  name: string
  /** The voice for its notes, if not the one chosen for the strings. */
  voice?: string
  /** Seconds to a beat. */
  beat: number
  /** The major key whose notes sound well over it, in semitones above C. */
  key: number
  parts(): Iterable<Part>
  /** Ends after its last part instead of starting again. */
  once?: boolean
}

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
/** "F#4" is 66. */
function midi(name: string): number {
  const bend = name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0
  return STEPS[name[0]] + bend + 12 * (Number(name.slice(-1)) + 1)
}

/** Reads notes such as "C5 D5:2 -", each one step long unless it says otherwise; "-" is silence. */
function line(text: string, step: number, loud: number, start = 0, up = 0): Note[] {
  let at = start
  const notes: Note[] = []
  for (const word of text.trim().split(/\s+/)) {
    const [name, long = '1'] = word.split(':')
    if (name !== '-') notes.push([at, midi(name) + up, loud])
    at += Number(long) * step
  }
  return notes
}

/* Bach, Prelude in C, 1722. Each bar is five notes, played low to high and the top three again, twice. */
const PRELUDE = `C4 E4 G4 C5 E5|C4 D4 A4 D5 F5|B3 D4 G4 D5 F5|C4 E4 G4 C5 E5|C4 E4 A4 E5 A5|C4 D4 F#4 A4 D5|B3 D4 G4 D5 G5
|B3 C4 E4 G4 C5|A3 C4 E4 G4 C5|D3 A3 D4 F#4 C5|G3 B3 D4 G4 B4|G3 Bb3 E4 G4 C#5|F3 A3 D4 A4 D5|F3 Ab3 D4 F4 B4|E3 G3 C4 G4 C5
|E3 F3 A3 C4 F4|D3 F3 A3 C4 F4|G2 D3 G3 B3 F4|C3 E3 G3 C4 E4|C3 G3 Bb3 C4 E4|F2 F3 A3 C4 E4|F#2 C3 A3 C4 Eb4|Ab2 F3 B3 C4 D4
|G2 F3 G3 B3 D4|G2 E3 G3 C4 E4|G2 D3 G3 C4 F4|G2 D3 G3 B3 F4|G2 Eb3 A3 C4 F#4|G2 E3 G3 C4 G4|G2 D3 G3 C4 F4|G2 D3 G3 B3 F4
|C2 C3 G3 Bb3 E4`.split('|')
const PRELUDE_END = ['C2 C3 F3 A3 C4 F4 C4 A3 C4 A3 F3 A3 F3 D3 F3 D3', 'C2 B2 G4 B4 D5 F5 D5 B4 D5 B4 G4 B4 D4 F4 E4 D4']

function* prelude(): Generator<Part> {
  for (const bar of PRELUDE) {
    const [a, b, c, d, e] = bar.trim().split(' ')
    const half = [a, b, c, d, e, c, d, e].join(' ')
    yield { notes: line(`${half} ${half}`, 1, 0.6).map(([at, m]) => [at, m, at % 8 === 0 ? 0.85 : 0.6]), beats: 16 }
  }
  for (const bar of PRELUDE_END) yield { notes: line(bar, 1, 0.6), beats: 16 }
  yield { notes: ['C2', 'C3', 'E4', 'G4', 'C5'].map((n, i) => [i * 0.35, midi(n), 0.7]), beats: 24 }
}

/*
 * Pachelbel, Canon in D, about 1690. Three voices play the same tune, each starting eight beats after
 * the one before, over eight low notes that never change.
 */
const GROUND = 'D3 A2 B2 F#2 G2 D2 G2 A2'
const CHORDS = 'F#3 A3 D4 A3|E3 A3 C#4 A3|D3 F#3 B3 F#3|C#3 F#3 A3 F#3|B2 D3 G3 D3|F#3 A3 D4 A3|B3 D4 G4 D4|C#4 E4 A4 E4'.replaceAll('|', ' ')
const VOICE = [
  line('F#5 E5 D5 C#5 B4 A4 B4 C#5', 1, 0.8),
  line('D5 C#5 B4 A4 G4 F#4 G4 E4', 1, 0.7),
  line('D4 F#4 A4 G4 F#4 D4 F#4 E4 D4 B3 D4 A4 G4 B4 A4 G4', 0.5, 0.65),
  line('F#4 D4 E4 C#5 D5 F#5 A5 A4 B4 G4 A4 F#4 D4 D5 D5:1.5 C#5:0.5', 0.5, 0.65),
  line('D5 C#5 D5 D4 C#4 A4 E4 F#4 D4 D5 C#5 B4 C#5 F#5 A5 B5 G5 F#5 E5 G5 F#5 E5 D5 C#5 B4 A4 G4 F#4 E4 G4 F#4 E4', 0.25, 0.6),
  line('D4 E4 F#4 G4 A4 E4 A4 G4 F#4 B4 A4 G4 A4 G4 F#4 E4 D4 B3 B4 C#5 D5 C#5 B4 A4 G4 F#4 E4 B4 A4 B4 A4 G4', 0.25, 0.55),
  line(`A5:2 F#5 G5 A5:2 F#5 G5 A5 A4 B4 C#5 D5 E5 F#5 G5 F#5:2 D5 E5 F#5:2 F#4 G4 A4 B4 A4 G4 A4 F#4 G4 A4
    G4:2 B4 A4 G4:2 F#4 E4 F#4 E4 D4 E4 F#4 G4 A4 B4 G4:2 B4 A4 B4:2 C#5 D5 A4 B4 C#5 D5 E5 F#5 G5 A5`, 0.125, 0.6),
  line('F#5 E5 D5 C#5 B4 A4 B4 C#5', 1, 0.8),
  line('D5 C#5 B4 A4 G4 F#4 G4 E4', 1, 0.7),
]
function* canon(): Generator<Part> {
  const ground = line(GROUND, 1, 0.75)
  for (let turn = -1; turn < VOICE.length + 2; turn++) {
    const voices = [0, 1, 2].flatMap((late) => (VOICE[turn - late] ?? []).map(([at, m, loud]): Note => [at, m, loud * (1 - late * 0.2)]))
    // The broken chords make room once the voices grow busy.
    const chords = turn < 3 || turn > 8 ? line(CHORDS, 0.25, 0.3) : []
    yield { notes: [...ground, ...chords, ...voices], beats: 8 }
  }
  yield { notes: ['D2', 'D3', 'A3', 'F#4', 'D5'].map((n, i) => [i * 0.12, midi(n), 0.7]), beats: 6 }
}

/* Beethoven, Für Elise, 1810: its famous first part. A step is a sixteenth note, six to the bar. */
const ELISE = {
  open: 'E5 D#5 E5 B4 D5 C5|A4:3 C4 E4 A4|B4:3 E4 G#4 B4|C5:3 E4 E5 D#5|E5 D#5 E5 B4 D5 C5|A4:3 C4 E4 A4|B4:3 E4 C5 B4'.replaceAll('|', ' '),
  under: '-:6|A2 E3 A3 -:3|E2 E3 G#3 -:3|A2 E3 A3 -:3|-:6|A2 E3 A3 -:3|E2 E3 G#3 -:3|A2 E3 A3 -:3'.replaceAll('|', ' '),
  middle: 'E5:3 G4 F5 E5|D5:3 F4 E5 D5|C5:3 E4 D5 C5|B4:3 E4 E5 -|- E5 E6 -:2 D#5|E5 -:2 D#5 E5 D#5'.replaceAll('|', ' '),
  below: 'C3 G3 C4 -:3|G2 G3 B3 -:3|A2 E3 A3 -:3|E2 E3 E4 -:2 E4|E5 -:2 D#5 E5 -|- D#5 E5 -:3'.replaceAll('|', ' '),
}
function* elise(): Generator<Part> {
  const open = (last: string): Part => ({ notes: [...line(`${ELISE.open} ${last}`, 1, 0.8), ...line(ELISE.under, 1, 0.55)], beats: 48 })
  const middle: Part = { notes: [...line(ELISE.middle, 1, 0.8), ...line(ELISE.below, 1, 0.55)], beats: 36 }
  yield { notes: line('E5 D#5', 1, 0.7), beats: 2 }
  yield open('A4:4 E5 D#5')
  yield open('A4:3 B4 C5 D5')
  yield middle
  yield open('A4:3 B4 C5 D5')
  yield middle
  yield open('A4:6')
  yield { notes: [], beats: 6 }
}

/* Greensleeves, an English tune from about 1580. A step is an eighth note, six to the bar. */
const SLEEVES = {
  verse: `C5:2 D5 E5:1.5 F5:0.5 E5 D5:2 B4 G4:1.5 A4:0.5 B4 C5:2 A4 A4:1.5 G#4:0.5 A4 B4:2 G#4 E4:2 A4
    C5:2 D5 E5:1.5 F5:0.5 E5 D5:2 B4 G4:1.5 A4:0.5 B4 C5:1.5 B4:0.5 A4 G#4:1.5 F#4:0.5 G#4 A4:6`,
  chorus: `G5:3 G5:1.5 F#5:0.5 E5 D5:2 B4 G4:1.5 A4:0.5 B4 C5:2 A4 A4:1.5 G#4:0.5 A4 B4:2 G#4 E4:3
    G5:3 G5:1.5 F#5:0.5 E5 D5:2 B4 G4:1.5 A4:0.5 B4 C5:1.5 B4:0.5 A4 G#4:1.5 F#4:0.5 G#4 A4:6`,
}
const [AM, G, C, E, TURN] = ['A2 E3 A3 C4 A3 E3', 'G2 D3 G3 B3 G3 D3', 'C3 G3 C4 E4 C4 G3', 'E2 B2 E3 G#3 E3 B2', 'A2 E3 A3 E2 B2 E3']
function* sleeves(): Generator<Part> {
  const verse = line([AM, G, AM, E, AM, G, TURN, AM].join(' '), 1, 0.45)
  const chorus = line([C, G, AM, E, C, G, TURN, AM].join(' '), 1, 0.45)
  yield { notes: line('A4', 1, 0.7), beats: 1 }
  for (const up of [0, 12]) {
    const loud = up ? 0.55 : 0.85
    yield { notes: [...verse, ...line(SLEEVES.verse, 1, loud, 0, up)], beats: 48 }
    yield { notes: [...chorus, ...line(SLEEVES.chorus, 1, 0.85)], beats: 48 }
    // The short note that leads back into the verse.
    if (!up) yield { notes: [...line(AM, 1, 0.4), ...line('A5', 1, 0.5, 5)], beats: 6 }
  }
  yield { notes: line('A2 E3 A3 C4 E4 A4', 1, 0.5), beats: 9 }
}

/* A slow tune that wanders: chosen chords in a chance order, and a melody that mostly moves by step. */
function* wander(): Generator<Part> {
  const chords = ['C2 G2 E3 G3 C4 E4', 'A2 E3 A3 C4 E4 A4', 'F2 C3 A3 C4 F4 A4', 'G2 D3 G3 D4 G4 D4', 'E2 B2 G3 B3 E4 G4', 'D2 A2 F3 A3 D4 F4']
  const next = [[1, 2, 4], [2, 5, 3], [0, 3, 5], [0, 1, 0], [1, 2, 1], [3, 3, 4]]
  const scale = [0, 2, 4, 7, 9].flatMap((s) => [60, 72, 84].map((o) => o + s)).sort((a, b) => a - b)
  let chord = 0
  let step = 6
  for (;;) {
    const names = chords[chord].split(' ')
    const notes = line([...names, names[4], names[3]].join(' '), 1, 0.42)
    let at = Math.random() < 0.25 ? 2 : 0
    while (at < 8) {
      const jump = Math.random() < 0.8 ? 1 : 3
      step += Math.random() < 0.5 + (step - 6) * 0.07 ? -jump : jump
      step = Math.min(13, Math.max(1, step))
      if (Math.random() < 0.82) notes.push([at, scale[step], 0.65 + Math.random() * 0.25])
      at += [1, 2, 2, 3, 4][Math.floor(Math.random() * 5)]
    }
    yield { notes, beats: 8 }
    chord = next[chord][Math.floor(Math.random() * 3)]
  }
}

export const TUNES: Tune[] = [
  { name: 'Prelude in C, Bach', beat: 0.215, key: 0, parts: prelude },
  { name: 'Canon in D, Pachelbel', beat: 1.08, key: 2, parts: canon },
  { name: 'Für Elise, Beethoven', beat: 0.205, key: 0, parts: elise },
  { name: 'Greensleeves', beat: 0.31, key: 0, parts: sleeves },
  { name: 'Wandering, never the same', beat: 0.36, key: 0, parts: wander },
]

/** Greets the visitor when the sound first comes on. Our own, about a second long. */
export const INTRO: Tune = {
  name: 'Intro', beat: 0.095, key: 0, voice: 'piano', once: true,
  * parts() {
    const together = (at: number, names: string, loud: number) => names.split(' ').map((n): Note => [at, midi(n), loud])
    const notes = [...line('D5 E5 D5 C5 B4 D5 C5', 1, 0.7), ...together(0, 'G2 F3 B3', 0.48), ...together(6, 'C2 C3 E4 G4', 0.56)]
    yield { notes, beats: 14 }
  },
}

/**
 * Plays a tune over and over. Notes are handed on a little early, each with the exact moment it is
 * due, so the timing does not depend on how busy the page is. The clock stops with the sound, and the
 * music waits with it.
 */
export function player(signal: AbortSignal, pluck: (midi: number, loud: number, when: number, voice?: string) => void) {
  const AHEAD = 0.15
  let tune: Tune | null = null
  let parts: Iterator<Part> | null = null
  let notes: Note[] = []
  /** When the part being read began, and how long it lasts. */
  let began = 0
  let lasts = 0
  let timer = 0

  function read(now: number) {
    if (!tune) return
    if (!parts) {
      parts = tune.parts()[Symbol.iterator]()
      ;[began, lasts, notes] = [now + 0.2, 0, []]
    }
    // After a long pause of the page, carry on from here instead of rushing to catch up.
    if (notes.length && began + notes[0][0] * tune.beat < now - 0.5) began = now - notes[0][0] * tune.beat
    for (;;) {
      while (notes.length && began + notes[0][0] * tune.beat < now + AHEAD) {
        const [at, note, loud] = notes.shift()!
        // Hands are never quite even.
        const when = began + at * tune.beat + Math.random() * 0.012
        pluck(note, loud * (0.88 + Math.random() * 0.24), Math.max(now, when), tune.voice)
      }
      if (notes.length || began + lasts > now + AHEAD) return
      began += lasts
      const { done, value } = parts!.next()
      if (done) {
        if (tune.once) return stop()
        parts = tune.parts()[Symbol.iterator]()
        lasts = 1.5
        continue
      }
      lasts = value.beats * tune.beat
      notes = [...value.notes].sort((a, b) => a[0] - b[0])
    }
  }
  function stop() {
    clearInterval(timer)
    tune = parts = null
  }
  signal.addEventListener('abort', stop)
  return {
    stop,
    play(next: Tune) {
      stop()
      tune = next
      timer = window.setInterval(() => {
        const now = clock()
        if (now !== null) read(now)
      }, 30)
    },
    /** The tune being played, if there is one. */
    get tune() {
      return tune
    },
  }
}
