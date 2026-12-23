/*
 * Short tunes that greet the visitor when the sound comes on, and the choice between them: any one of
 * them or none, once a visit or every time. All are our own, about a second long, and play on the
 * strings. Some bring instruments and drums that the strings do not have.
 */

import type { Note, Tune } from './music.ts'
import { line } from './music.ts'
import type { Tones } from './sound.ts'
import { addVoices, remember, remembered } from './sound.ts'

/** Tones that are together as loud as a harp note, or as many times that as asked. */
function even(tones: Tones, loud = 1): Tones {
  const sum = Math.sqrt(tones.reduce((all, [, l]) => all + l * l, 0))
  return tones.map(([ratio, l, fade]) => [ratio, (l * loud) / sum, fade])
}
const row = (count: number, softer: number, fade: number, shorter: number, every = 1): Tones =>
  Array.from({ length: count }, (_, i) => [1 + i * every, (1 + i * every) ** -softer, fade * (1 + i) ** -shorter])
/** Many tones that do not fit together are heard as a hiss. */
const hiss = (count: number, low: number, high: number, fade: number): Tones =>
  Array.from({ length: count }, () => [low * (high / low) ** Math.random(), 0.6 + 0.4 * Math.random(), fade * (0.6 + 0.8 * Math.random())])

addVoices({
  piano: even(row(12, 1.25, 0.75, 0.6)),
  epiano: even([[1, 1, 0.8], [2, 0.25, 0.5], [3, 0.08, 0.3], [14, 0.14, 0.05]]),
  harpsichord: even(row(20, 0.55, 0.45, 0.35), 1.4),
  organ: even([[0.5, 0.4, 0.5], [1, 0.8, 0.5], [2, 0.5, 0.5], [3, 0.3, 0.4], [4, 0.25, 0.4]]),
  stab: even(row(14, 0.9, 0.16, 0.25)),
  square: even(row(9, 1, 0.16, 0, 2), 1.8),
  saw: even(row(18, 1, 0.3, 0.3)),
  drive: even(row(22, 0.6, 0.6, 0.12)),
  chug: even(row(22, 0.6, 0.06, 0.1)),
  bass: even(row(7, 1.1, 0.3, 0.7), 1.5),
  slap: even(row(18, 0.7, 0.2, 0.7), 1.3),
  deep: even([[1, 1, 0.4], [2, 0.3, 0.15], [3, 0.12, 0.06]], 1.9),
  banjo: even(row(18, 0.5, 0.2, 0.4), 1.4),
  sitar: even(row(24, 0.55, 0.7, 0.15)),
  koto: even(row(14, 0.8, 0.5, 0.75)),
  metal: even([[1, 1, 0.9], [1.52, 0.5, 0.6], [2.76, 0.6, 0.4], [4.1, 0.3, 0.2], [5.4, 0.25, 0.12]]),
  kalimba: even([[1, 1, 0.4], [5.4, 0.3, 0.05], [8.9, 0.12, 0.03]]),
  bell: even([[0.5, 0.35, 1.1], [1, 1, 0.9], [1.19, 0.35, 0.7], [2, 0.5, 0.5], [2.74, 0.3, 0.3], [4.1, 0.15, 0.2]]),
  kick: even([[1, 1, 0.1], [1.6, 0.6, 0.035], [3, 0.4, 0.012], [9, 0.2, 0.004]], 2.6),
  snare: even([[1, 1.6, 0.04], ...hiss(50, 4, 36, 0.06)], 1.8),
  hat: even(hiss(40, 3, 7.5, 0.05), 0.55),
  open: even(hiss(40, 3, 7.5, 0.22), 0.6),
  clap: even(hiss(50, 3, 14, 0.07), 1.4),
  wood: even([[1, 1, 0.025], [2.7, 0.5, 0.012]], 1.3),
  tabla: even([[1, 1, 0.2], [2, 0.7, 0.12], [3, 0.4, 0.08], [4.1, 0.2, 0.03]], 1.6),
  boom: even([[1, 1, 0.4], [1.5, 0.6, 0.25], [1.98, 0.5, 0.18], [2.44, 0.3, 0.12], [7, 0.2, 0.01]], 2.6),
})
/** The note each drum is struck at. */
const DRUMS: Record<string, number> = { kick: 33, snare: 57, hat: 96, open: 96, clap: 69, wood: 86, tabla: 53, boom: 36 }

/** One letter a step: x is struck, o is struck softly, anything else is a rest. */
const beat = (voice: string, pattern: string, loud = 0.7): Note[] =>
  [...pattern].flatMap((mark, i): Note[] => (mark === 'x' || mark === 'o' ? [[i, DRUMS[voice], mark === 'x' ? loud : loud * 0.5, voice]] : []))
/** Another instrument for some of the notes. */
const on = (voice: string, notes: Note[]): Note[] => notes.map(([at, note, loud]) => [at, note, loud, voice])
/** Notes together at one moment, rolled if `apart` is more than nothing. */
const chord = (at: number, names: string, loud = 0.5, apart = 0): Note[] =>
  names.split(' ').map((name, i) => [at + i * apart, line(name, 1, loud)[0][1], loud])

/** `step` is in seconds; `key` in semitones above C; without a voice it takes the one chosen for the strings. */
function intro(name: string, step: number, key: number, voice: string | undefined, ...notes: Note[][]): Tune {
  return {
    name, beat: step, key, voice, once: true,
    * parts() {
      yield { notes: notes.flat(), beats: 14 }
    },
  }
}

const INTROS: Record<string, Tune[]> = {
  'On the strings': [
    intro('Quick skip', 0.1, 2, undefined, line('D5 F#5 A5:2 B5 A5 D6', 1, 0.95), line('D3:4 G3:2', 1, 0.6), chord(6, 'D3 A3 D4 F#4', 0.55, 0.25)),
    intro('Rising sweep', 0.045, 0, undefined, line('C4 D4 E4 G4 A4 C5 D5 E5 G5 A5 C6', 1, 0.6), chord(12, 'C4 G4 E5 C6', 0.75, 0.3)),
    intro('Question and answer', 0.11, 7, undefined, line('B4 D5 G5:2 F#5 D5 G5', 1, 0.9), chord(0, 'G3', 0.6), chord(4, 'D3', 0.6), chord(6, 'G3 D4 B4', 0.5, 0.2)),
  ],
  Calm: [
    intro('Ambient', 0.16, 0, 'bell', line('G5 D5 A5 E5', 1.4, 0.9), chord(0, 'C3 G3 D4', 0.7, 0.3)),
    intro('Lullaby', 0.13, 5, 'box', line('A5 C6 F6 E6 C6 F6', 1, 0.95), chord(0, 'F4', 0.6), chord(3, 'C5', 0.6), chord(5, 'F4 A4', 0.6)),
    intro('Soft two notes', 0.16, 0, 'soft', line('G5:2 C6', 1, 1), line('E5:2 E5', 1, 0.6)),
    intro('Dreamy waltz', 0.14, 7, 'epiano', line('D5 F#5 A5 B5:2 F#5', 1, 0.8), chord(0, 'G3 B3', 0.6), chord(3, 'D4 G4', 0.5), chord(5, 'G3', 0.5)),
  ],
  'Classical and jazz': [
    intro('Classical', 0.095, 0, 'piano', line('D5 E5 D5 C5 B4 D5 C5', 1, 0.8), chord(0, 'G2 F3 B3', 0.55), chord(6, 'C2 C3 E4 G4', 0.65)),
    intro('Baroque', 0.07, 0, 'harpsichord', line('C5 B4 C5 D5 E5 D5 E5 F5 G5:2 C5', 1, 0.6), chord(0, 'C3', 0.6), chord(4, 'E3', 0.6), chord(8, 'G2', 0.6), chord(10, 'C3 E4 G4 C5', 0.5, 0.25)),
    intro('Grand film', 0.12, 2, 'bell', beat('boom', 'x..o.x', 0.8), on('drive', line('D3:3 A2:2 D3', 1, 0.35)), line('D4:1.5 F4:1.5 A4:2 D5', 1, 0.6), chord(5, 'D3 A3 F4 A4', 0.45)),
    intro('Jazz', 0.1, 0, 'piano', chord(0, 'F3 C4 E4 A4', 0.55), chord(3, 'F3 B3 E4 A4', 0.55), chord(5, 'E3 B3 D4 G4', 0.65), line('-:2 E5 A5 - D5', 1, 0.8), on('bass', line('D2:3 G2:2 C2', 1, 0.6)), beat('hat', 'x.ox.x', 0.6)),
    intro('Bossa nova', 0.105, 0, 'guitar', chord(0, 'E4 A4 D5', 0.45), chord(3, 'E4 G4 D5', 0.45), chord(6, 'E4 G4 B4 D5', 0.5, 0.12), on('bass', line('A2:3 D3:3 G2', 1, 0.6)), beat('wood', 'x..x..x', 0.35)),
    intro('Gospel', 0.13, 5, 'organ', chord(0, 'Bb2 F4 Bb4 D5', 0.5), chord(2, 'Bb2 G4 Bb4 E5', 0.5), chord(4, 'F2 F4 A4 C5 F5', 0.6), beat('clap', '..x.x', 0.5)),
  ],
  'Guitar and band': [
    intro('Rock', 0.095, 7, 'drive', chord(0, 'E2 B2 E3', 0.5), chord(2, 'G2 D3 G3', 0.5), chord(4, 'A2 E3 A3', 0.5), chord(7, 'E2 B2 E3 G#3', 0.6), beat('kick', 'x.x....x', 0.7), beat('snare', '....x', 0.6), beat('open', 'x......x', 0.6)),
    intro('Metal', 0.065, 7, 'chug', line('E2 E2 E2 F2 E2 E2 Bb2 A2', 1, 0.8), on('drive', chord(9, 'E2 B2 E3', 0.6)), beat('kick', 'xxxxxxxx.x', 0.55), beat('snare', '...x...x', 0.6), beat('open', '.........x', 0.7)),
    intro('Blues', 0.115, 4, 'guitar', line('E4 G4 G#4 B4 D5:0.5 B4:1.5 E4', 1, 0.8), chord(0, 'E2', 0.7), chord(3, 'B2', 0.6), chord(6, 'E2 B3 D4 G#4', 0.55, 0.15)),
    intro('Funk', 0.085, 2, 'slap', line('E2 - E3 D3 - E3 G3 G#3 E2', 1, 0.75), on('stab', [...chord(2, 'G#4 D5 F#5', 0.4), ...chord(8, 'G#4 D5 F#5', 0.5)]), beat('kick', 'x..x....x', 0.65), beat('snare', '....x', 0.6), beat('hat', 'xoxoxoxox', 0.6)),
    intro('Country', 0.075, 7, 'banjo', line('G4 B4 D5 G4 B4 D5 E5 D5 B4 G4', 1, 0.65), on('bass', line('G2:4 D2:5 G2', 1, 0.6)), chord(9, 'G3 D4 G4 B4', 0.45, 0.15)),
    intro('Surf', 0.07, 0, 'guitar', line('A4 A4 G4 G4 F4 F4 E4 E4', 1, 0.75), chord(9, 'E3 G#3 B3 E4', 0.6, 0.15), on('bass', line('A2:2 G2:2 F2:2 E2:3 E2', 1, 0.5)), beat('snare', 'x.x.xoxo.x', 0.45)),
  ],
  Electronic: [
    intro('8-bit game', 0.06, 0, 'square', line('C5 E5 G5 C6 E5 G5 C6 E6 - G6', 1, 0.6), line('C3:2 G3:2 C3:2 G3:3 C4', 1, 0.6), beat('hat', 'x.x.x.x..x', 0.6)),
    intro('Game pick-up', 0.07, 4, 'square', line('E5 C#5 F#5 G#5 C#6 - E6', 1, 0.8), line('E3:4 A3:2 E3', 1, 0.6)),
    intro('House', 0.115, 3, 'piano', chord(0, 'C4 Eb4 G4 C5', 0.55), chord(3, 'Bb3 D4 G4 Bb4', 0.55), chord(6, 'C4 Eb4 G4 C5', 0.6), on('bass', line('C2:3 G2:3 C2', 1, 0.6)), beat('kick', 'x...x..', 0.75), beat('open', '..x...x', 0.6), beat('clap', '....x', 0.4)),
    intro('Techno', 0.075, 3, 'saw', line('C3 C3 C4 C3 Eb3 C3 Bb3 C4 C3', 1, 0.6), beat('kick', 'x...x...x', 0.8), beat('open', '..x...x', 0.6), beat('hat', 'oxoxoxoxo', 0.5)),
    intro('Synthwave', 0.09, 0, 'saw', line('A4 C5 E5 A5 G5 E5 A5', 1, 0.5), on('bass', line('A2 A2 A2 A2 F2 F2 A2', 1, 0.6)), beat('kick', 'x...x', 0.7), beat('snare', '......x', 0.7)),
    intro('Disco', 0.095, 0, 'stab', chord(0, 'A4 C5 E5', 0.45), chord(3, 'A4 C5 E5', 0.4), chord(4, 'G4 B4 D5', 0.45), chord(7, 'A4 C5 E5 A5', 0.6), on('bass', line('A2 A3 A2 A3 G2 G3 G2 A2', 1, 0.55)), beat('kick', 'x...x..x', 0.65), beat('open', '..x...x', 0.6)),
    intro('Lo-fi', 0.12, 0, 'epiano', chord(0, 'F3 A3 C4 E4', 0.6, 0.1), chord(4, 'E3 G3 B3 D4', 0.6, 0.1), line('- - G4 A4 - B4 D5', 1, 0.6), beat('kick', 'x..o.', 0.65), beat('snare', '....x', 0.4), beat('hat', 'x.x.x.o', 0.45)),
    intro('Trap', 0.105, 3, 'bell', line('G5 Eb5 C5 D5:2 G4 C5', 1, 0.6), on('deep', line('C2:4 Ab2:3 C2', 1, 0.6)), beat('clap', '....x', 0.6), beat('hat', 'xoxooxox', 0.6), beat('hat', 'xxxx', 0.4).map(([at, ...rest]) => [5 + at / 2, ...rest])),
  ],
  'Around the world': [
    intro('Reggae', 0.105, 0, 'organ', chord(1, 'A4 C5 E5', 0.4), chord(3, 'A4 C5 E5', 0.4), chord(6, 'G4 B4 D5', 0.45), on('deep', line('A2:2 C3 D3 E3:2 G2', 1, 0.55)), beat('snare', '....x', 0.4), beat('hat', '.x.x..x', 0.6)),
    intro('Salsa', 0.09, 0, 'piano', line('G4 C5 E5 - G4 B4 D5 F5 E5', 1, 0.6), line('G5 C6 E6 - G5 B5 D6 F6 E6', 1, 0.45), on('bass', line('-:3 G2:3 C3:2 C2', 1, 0.6)), beat('wood', 'x..x..x.x', 0.6)),
    intro('Flamenco', 0.075, 0, 'guitar', line('E5 F5 G5 F5 E5 D5 C5 B4', 1, 0.75), chord(0, 'A2', 0.6), chord(4, 'F2 C3', 0.6), chord(8.5, 'E3 B3 E4 G#4 B4 E5', 0.55, 0.3), beat('clap', 'x..x..x.x', 0.35)),
    intro('Celtic', 0.08, 2, 'harp', line('A4 D5 E5 F#5 E5 F#5 A5 B5 A5 D6', 1, 0.8), chord(0, 'D3 A3', 0.6), chord(3, 'G3', 0.5), chord(6, 'A3', 0.5), chord(9, 'D3 A3 F#4', 0.5, 0.2)),
    intro('Raga', 0.095, 0, 'sitar', line('C4 Db4 E4 F4 G4:1.5 F4:0.5 E4 C4', 1, 0.7), chord(0, 'C3 G3', 0.45), chord(6, 'C3 G3 C4', 0.45), beat('tabla', 'x.ox.oox', 0.6)),
    intro('Koto', 0.09, 0, 'koto', line('E5 F5 A5 B5:2 A5 F5 E5', 1, 0.85), chord(0, 'E4', 0.6), chord(4, 'B3', 0.6), chord(7, 'E3 B3 E4', 0.6, 0.2)),
    intro('Gamelan', 0.085, 0, 'metal', line('E5 G5 F5 B5 G5 B5 C6 B5', 1, 0.55), line('E4:2 F4:2 G4:2 -:2 E4', 1, 0.55), chord(8, 'E3 B4 E5', 0.55)),
    intro('Kalimba', 0.085, 7, 'kalimba', line('G4 D5 B4 E5 D5 G5 - B5 G5', 1, 0.95), line('G3:3 D4:3 G3:2 G3', 1, 0.8), beat('wood', 'x..x..x.x', 0.3)),
    intro('Samba', 0.07, 0, 'marimba', line('E5 E5 G5 - A5 G5 - E5 - C6', 1, 0.95), line('C4:3 G4:3 C4:3 C4', 1, 0.8), beat('boom', '...x.....x', 0.45), beat('hat', 'xooxxooxxo', 0.6), beat('wood', 'x.x..x.x.x', 0.35)),
  ],
}

const ALL = Object.values(INTROS).flat()
const NONE = 'None'
const PLAYED = 'intro played'
let chosen = remembered('intro') ?? ALL[0].name
if (chosen !== NONE && !ALL.some(({ name }) => name === chosen)) chosen = ALL[0].name
let always = remembered('intro often') === 'always'
let played = false
try {
  // Lasts through reloads, until the tab is closed.
  played = sessionStorage.getItem(PLAYED) === 'yes'
} catch {
  // Storage is blocked: a reload counts as a new visit.
}

export const intros = {
  /** The one the visitor has chosen, or null for none. */
  get chosen(): Tune | null {
    return ALL.find(({ name }) => name === chosen) ?? null
  },
  /** Whether it should play now that the sound has come on by itself. */
  get due() {
    return chosen !== NONE && (always || !played)
  },
  /** Call when it has played. */
  done() {
    played = true
    try {
      sessionStorage.setItem(PLAYED, 'yes')
    } catch {
      // As above.
    }
  },
}

/** Fills the two lists: which intro, and how often. `changed` runs after another intro is chosen. */
export function introLists(which: HTMLSelectElement, often: HTMLSelectElement, changed: () => void) {
  which.append(new Option(NONE))
  for (const [name, tunes] of Object.entries(INTROS)) {
    const group = document.createElement('optgroup')
    group.label = name
    group.append(...tunes.map((tune) => new Option(tune.name)))
    which.append(group)
  }
  which.value = chosen
  which.addEventListener('change', () => {
    chosen = which.value
    remember('intro', chosen)
    changed()
  })
  often.value = always ? 'always' : 'once'
  often.addEventListener('change', () => {
    always = often.value === 'always'
    remember('intro often', often.value)
  })
}
