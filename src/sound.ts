/*
 * The sound of the toys, made here rather than played from files. Struck notes are drawn once as a
 * sum of ringing tones and replayed at the pitch needed; held tones are oscillators that keep going.
 * Sound is on unless the visitor has muted it, and that choice is remembered.
 */

/** Each tone inside a note: its pitch against the lowest, its loudness, and seconds to fade. */
type Tones = [ratio: number, loud: number, fade: number][]

const harmonics = (count: number, softer: number, fade: number, shorter: number): Tones =>
  Array.from({ length: count }, (_, i) => [i + 1, (i + 1) ** -softer, fade * (i + 1) ** -shorter])

const STRUCK: Record<string, Tones> = {
  harp: harmonics(8, 1.5, 0.9, 0.8),
  guitar: harmonics(16, 1, 0.7, 0.45),
  piano: harmonics(12, 1.25, 0.75, 0.6),
  box: [[1, 1, 0.7], [3.01, 0.25, 0.3], [6.27, 0.14, 0.09]],
  marimba: [[1, 1, 0.24], [3.93, 0.28, 0.06], [9.5, 0.08, 0.02]],
  soft: [[1, 1, 0.6], [2, 0.12, 0.4]],
  glass: [[1, 1, 0.5], [2.32, 0.4, 0.32], [4.25, 0.2, 0.16], [6.63, 0.1, 0.08]],
  tick: [[1, 1, 0.006], [2.7, 0.7, 0.003]],
}

interface Steady {
  shape?: OscillatorType
  tones: [ratio: number, loud: number][]
  /** How far the pitch wavers, as a share of it, and how often a second. */
  waver?: [number, number]
}

const HELD: Record<string, Steady> = {
  hum: { tones: [[1, 1], [2, 0.3], [3, 0.1]] },
  bow: { shape: 'sawtooth', tones: [[1, 0.45], [1.003, 0.35]], waver: [0.004, 5.2] },
  organ: { tones: [[0.5, 0.4], [1, 0.7], [2, 0.45], [3, 0.25], [4, 0.2], [6, 0.08], [8, 0.08]] },
  glass: { tones: [[1, 1], [2.32, 0.12], [4.25, 0.05]], waver: [0.003, 4.5] },
  diamond: { tones: [[1, 0.8], [2, 0.3], [5.4, 0.12]], waver: [0.002, 7] },
  water: { tones: [[1, 1], [1.5, 0.2]], waver: [0.03, 2.6] },
}

const MOST = 72
let context: AudioContext | null = null
/** Everything passes here on the way out. */
let out: GainNode
let wanted = read('sound') !== 'off'
let away = false
/** True until the sound asked for has really started, which the browser may hold up. */
let due = wanted
let begun = () => {}
let ringing = 0
let burst = { at: -1, count: 0 }
const drawn = new Map<string, AudioBuffer>()
const waiting = new Set<() => void>()

function read(name: string): string | null {
  try {
    return localStorage.getItem(name)
  } catch {
    return null
  }
}

/** Remembers a choice, where the browser allows it. */
export function remember(name: string, value: string) {
  try {
    localStorage.setItem(name, value)
  } catch {
    // Storage is blocked: the choice lasts until the page closes.
  }
}
export const remembered = read

function open(): AudioContext {
  if (context) return context
  context = new AudioContext()
  out = context.createGain()
  out.gain.value = 0
  // Many notes at once are held back instead of crackling.
  const limit = context.createDynamicsCompressor()
  Object.assign(limit.threshold, { value: -16 })
  Object.assign(limit.ratio, { value: 8 })
  // A small room: noise that dies away.
  const room = context.createConvolver()
  const length = Math.round(context.sampleRate * 1.6)
  const echo = context.createBuffer(2, length, context.sampleRate)
  for (const side of [0, 1]) {
    const data = echo.getChannelData(side)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3
  }
  room.buffer = echo
  const wet = context.createGain()
  wet.gain.value = 0.22
  out.connect(limit)
  out.connect(room).connect(wet).connect(limit)
  limit.connect(context.destination)
  waiting.forEach((begin) => begin())
  return context
}

/** Brings the sound in or out to match what is wanted now. */
function settle() {
  const play = wanted && !away && !document.hidden
  if (!context && !play) return
  const { currentTime } = open()
  out.gain.cancelScheduledValues(currentTime)
  out.gain.setTargetAtTime(play ? 0.8 : 0, currentTime, 0.04)
  if (play) {
    // Settles only once the browser allows it, which may be at a later press.
    context!.resume().then(() => {
      if (!due || !wanted || context!.state !== 'running') return
      due = false
      begun()
    }, () => {})
  }
  // Rests once it has faded, so silence costs nothing.
  else setTimeout(() => (!wanted || away || document.hidden) && void context!.suspend(), 250)
}
document.addEventListener('visibilitychange', settle)
// Most browsers let a page make sound only after the visitor has pressed something on it.
for (const press of ['pointerdown', 'pointerup', 'keydown']) {
  window.addEventListener(press, ({ target }) => {
    // A link leads away, so nothing should start for a moment there.
    if (target instanceof Element && target.closest('a')) return
    if (wanted && context?.state !== 'running') settle()
  })
}
// A page that reloads itself may go on making sound at once; one the browser reloads must wait for a press.
// Caught before anything else sees the key, or the sound would start just to be cut off.
window.addEventListener('keydown', (e) => {
  const reload = e.key === 'F5' ? !e.ctrlKey && !e.metaKey : e.key.toLowerCase() === 'r' && (e.ctrlKey || e.metaKey)
  if (!wanted || !reload || e.shiftKey || e.altKey) return
  e.preventDefault()
  e.stopImmediatePropagation()
  location.reload()
}, { capture: true })

export const sound = {
  /** Whether it can be heard: asked for, and allowed by the browser. */
  get on() {
    return wanted && !due
  },
  /** Whether it is asked for, but the browser waits for a press before allowing it. */
  get held() {
    return wanted && due
  },
  /** Tries at once unless the visitor has muted the sound, and calls back each time it has started. */
  start(then: () => void) {
    begun = then
    settle()
  },
  set(on: boolean) {
    wanted = due = on
    remember('sound', on ? 'on' : 'off')
    settle()
  },
  /** Fades out while the toy is out of view. */
  rest(gone: boolean) {
    if (away === gone) return
    away = gone
    settle()
  },
}

function note(voice: string, octave: number): AudioBuffer {
  const key = `${voice} ${octave}`
  const known = drawn.get(key)
  if (known) return known
  const { sampleRate } = context!
  const base = 55 * 2 ** octave
  // High notes die sooner, as on any instrument.
  const keep = voice === 'tick' ? 1 : (220 / base) ** 0.35
  const tones = STRUCK[voice]
  const seconds = Math.min(4, Math.max(...tones.map(([, , fade]) => fade)) * keep * 6)
  const buffer = context!.createBuffer(1, Math.ceil(seconds * sampleRate), sampleRate)
  const data = buffer.getChannelData(0)
  for (const [ratio, loud, fade] of tones) {
    const turn = (2 * Math.PI * base * ratio) / sampleRate
    // Nothing that could rise past what can be heard when the note is replayed higher.
    if (turn > Math.PI / 1.5) continue
    const lose = Math.exp(-1 / (fade * keep * sampleRate))
    let level = loud
    for (let i = 0; i < data.length; i++) {
      data[i] += Math.sin(turn * i) * level
      level *= lose
    }
  }
  const soft = Math.min(data.length / 4, sampleRate * 0.002)
  for (let i = 0; i < soft; i++) data[i] *= i / soft
  for (let i = 1; i <= Math.min(data.length / 4, 1000); i++) data[data.length - i] *= i / 1000
  drawn.set(key, buffer)
  return buffer
}

/** The time notes are due by, or null while there is no sound. */
export const clock = () => (wanted && context?.state === 'running' ? context.currentTime : null)

/** Strikes one note, now or when it is due. `pan` runs from -1, left, to 1, right. */
export function strike(voice: string, pitch: number, loud: number, pan: number, when = 0) {
  if (!wanted || context?.state !== 'running' || ringing >= MOST) return
  const { currentTime } = context
  if (burst.at !== currentTime) burst = { at: currentTime, count: 0 }
  if (++burst.count > 9) return
  const octave = Math.max(0, Math.round(Math.log2(pitch / 55)))
  const source = new AudioBufferSourceNode(context, { buffer: note(voice, octave), playbackRate: pitch / (55 * 2 ** octave) })
  const level = new GainNode(context, { gain: loud })
  const side = new StereoPannerNode(context, { pan: Math.min(1, Math.max(-1, pan)) * 0.7 })
  source.connect(level).connect(side).connect(out)
  ringing++
  source.onended = () => {
    ringing--
    side.disconnect()
  }
  source.start(when)
}

/** A tone or a rustle that can be kept going, or sounded for as long as something moves. */
export function hold(signal: AbortSignal, first: string) {
  let kind = first
  const now = { pitch: 220, loud: 0 }
  let level: GainNode | null = null
  let pitches: { param: AudioParam; ratio: number }[] = []
  let colour: BiquadFilterNode | null = null
  let end = () => {}

  function begin() {
    if (signal.aborted) return
    end()
    const c = context!
    const gain = (level = new GainNode(c, { gain: 0 }))
    const filter = (colour = new BiquadFilterNode(c, { type: kind === 'rustle' ? 'bandpass' : 'lowpass', Q: 0.6 }))
    filter.connect(gain).connect(out)
    const sources: AudioScheduledSourceNode[] = []
    pitches = []
    if (kind === 'rustle') {
      const buffer = c.createBuffer(1, c.sampleRate, c.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const noise = new AudioBufferSourceNode(c, { buffer, loop: true })
      noise.connect(filter)
      sources.push(noise)
    } else {
      const { shape = 'sine', tones, waver } = HELD[kind]
      const sway = waver ? new OscillatorNode(c, { frequency: waver[1] }) : null
      if (sway) sources.push(sway)
      for (const [ratio, loud] of tones) {
        const tone = new OscillatorNode(c, { type: shape, frequency: now.pitch * ratio })
        tone.connect(new GainNode(c, { gain: loud })).connect(filter)
        // In cents, so the waver is the same at every pitch.
        if (sway) sway.connect(new GainNode(c, { gain: 1200 * Math.log2(1 + waver![0]) })).connect(tone.detune)
        pitches.push({ param: tone.frequency, ratio })
        sources.push(tone)
      }
    }
    sources.forEach((source) => source.start())
    end = () => {
      gain.gain.cancelScheduledValues(c.currentTime)
      gain.gain.setTargetAtTime(0, c.currentTime, 0.05)
      sources.forEach((source) => source.stop(c.currentTime + 0.4))
      sources[0].onended = () => gain.disconnect()
    }
    tune()
    gain.gain.setTargetAtTime(now.loud, c.currentTime, 0.12)
  }
  function tune() {
    if (!context) return
    const { currentTime } = context
    for (const { param, ratio } of pitches) param.setTargetAtTime(now.pitch * ratio, currentTime, 0.03)
    colour?.frequency.setTargetAtTime(kind === 'rustle' ? now.pitch : Math.min(12000, now.pitch * 6), currentTime, 0.03)
  }
  waiting.add(begin)
  if (context) begin()
  signal.addEventListener('abort', () => {
    waiting.delete(begin)
    end()
  })
  return {
    /** Keeps it going at this pitch and loudness. */
    keep(pitch: number, loud: number) {
      Object.assign(now, { pitch, loud })
      tune()
      if (context) level?.gain.setTargetAtTime(loud, context.currentTime, 0.06)
    },
    /** Sounds it for a moment, dying away unless it is touched again. */
    touch(pitch: number, loud: number) {
      now.pitch = pitch
      tune()
      if (!context || !level) return
      const { currentTime } = context
      level.gain.cancelScheduledValues(currentTime)
      level.gain.setTargetAtTime(loud, currentTime, 0.05)
      level.gain.setTargetAtTime(0, currentTime + 0.15, 0.35)
    },
    become(next: string) {
      if (next === kind) return
      kind = next
      if (context) begin()
    },
  }
}

/** Steps up a scale that sounds well in any order, counted from the C above middle C. */
export function pitched(step: number, scale: number[]): number {
  const octave = Math.floor(step / scale.length)
  return 523.25 * 2 ** (octave + scale[step - octave * scale.length] / 12)
}
