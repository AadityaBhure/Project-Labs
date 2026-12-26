/*
 * The inside of the radio. Turning the knob moves along the dial. Between two stations there is only noise; close to
 * one the page starts to fetch it, and the noise gives way as the station comes in.
 */

import { BASS, BEAT, CHORDS, MELODY, pitch } from '../../walking-on-deck/shared/sounds.ts'
import type { Station } from './stations.ts'
import { HIGH, LOW, STATIONS } from './stations.ts'

/** MHz: from where a station is fetched, where it is clear, and how far a loose knob still settles onto it. */
const [REACH, CLEAR, SETTLES] = [0.42, 0.13, 0.34]
/** Seconds to wait for a station. */
const PATIENCE = 14

interface Tuned {
  station: Station
  audio: HTMLAudioElement
  from: MediaElementAudioSourceNode
  gain: GainNode
  playing: boolean
  failed: boolean
  since: number
}

export function createReceiver() {
  let at = STATIONS[1].at
  let on = false
  /** Old radios need a moment. */
  let warm = 0
  let context: AudioContext | null = null
  let [mix, noise, own] = [null, null, null] as (GainNode | null)[]
  let tuned: Tuned | null = null
  /** How much of a station is there, and how long the knob has been still. */
  let here = 0
  let still = 1
  let time = 0
  let next = 0
  let beat = 0
  let changed = true

  const nearest = () => STATIONS.reduce((a, b) => (Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a))

  function open(c: AudioContext, box: AudioNode) {
    context = c
    mix = c.createGain()
    noise = c.createGain()
    own = c.createGain()
    // One small speaker: left and right become one.
    mix.channelCount = 1
    mix.channelCountMode = 'explicit'
    noise.gain.value = own.gain.value = 0
    mix.connect(box)
    noise.connect(box)
    own.connect(mix)
    // Hiss, with now and then a crackle.
    const buffer = c.createBuffer(1, c.sampleRate * 5, c.sampleRate)
    const x = buffer.getChannelData(0)
    let slow = 0
    for (let i = 0; i < x.length; i++) {
      const white = Math.random() * 2 - 1
      slow += (white - slow) * 0.35
      x[i] = slow * 0.5 * (1 + 0.35 * Math.sin((2 * Math.PI * 3 * i) / x.length) * Math.sin((2 * Math.PI * 7 * i) / x.length))
    }
    for (let k = 0; k < 40; k++) {
      const from = Math.floor(Math.random() * (x.length - 400))
      const loud = 0.3 + 0.6 * Math.random() ** 3
      for (let i = 0; i < 300; i++) x[from + i] += (Math.random() * 2 - 1) * loud * Math.exp(-i / 60)
    }
    const hiss = c.createBufferSource()
    Object.assign(hiss, { buffer, loop: true })
    hiss.connect(noise)
    hiss.start()
  }

  function drop() {
    if (!tuned) return
    const { audio, from, gain } = tuned
    tuned = null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    from.disconnect()
    gain.disconnect()
  }
  function fetch(station: Station) {
    drop()
    const audio = new Audio()
    audio.crossOrigin = 'anonymous'
    const from = context!.createMediaElementSource(audio)
    const gain = context!.createGain()
    gain.gain.value = 0
    from.connect(gain).connect(mix!)
    const it: Tuned = { station, audio, from, gain, playing: false, failed: false, since: 0 }
    tuned = it
    audio.addEventListener('playing', () => (it.playing = true))
    audio.addEventListener('waiting', () => (it.playing = false))
    for (const e of ['error', 'ended']) audio.addEventListener(e, () => (it.failed = tuned === it))
    audio.src = station.url!
    audio.play().catch(() => undefined)
  }

  /** A few bars ahead of time, so that a busy page does not make it stumble. */
  function play() {
    const c = context!
    if (next < c.currentTime - 0.5) next = c.currentTime + 0.1
    const sound = (when: number, midi: number, long: number, loud: number, rich: number) => {
      const g = c.createGain()
      g.gain.setValueAtTime(0, when)
      g.gain.linearRampToValueAtTime(loud, when + 0.02)
      g.gain.exponentialRampToValueAtTime(loud * 0.4, when + long * 0.45)
      g.gain.exponentialRampToValueAtTime(0.0005, when + long)
      g.connect(own!)
      for (const [times, much] of [[1, 1], [2.001, rich], [3.003, rich * 0.5]]) {
        const [o, a] = [c.createOscillator(), c.createGain()]
        o.frequency.value = pitch(midi) * times
        a.gain.value = much
        o.connect(a).connect(g)
        o.start(when)
        o.stop(when + long + 0.05)
      }
    }
    // The waltz as written, then once more a fifth lower with the melody thinned out by chance.
    const [bars, round] = [BASS.length, Math.floor(beat / MELODY.length) % 2]
    while (next < c.currentTime + 0.25) {
      const bar = Math.floor(beat / 3) % bars
      const high = MELODY[beat % MELODY.length]
      const down = round ? -5 : 0
      if (high && (!round || Math.random() < 0.7)) sound(next, high + down, 1.5, 0.3, 0.34)
      if (beat % 3 === 0) sound(next, BASS[bar] + 12 + down, 1, 0.34, 0.5)
      else for (const k of CHORDS[bar]) sound(next, k + down, 0.42, 0.1, 0.25)
      next += BEAT * (round ? 1.12 : 1)
      beat++
    }
  }

  return {
    open,
    get at() {
      return at
    },
    get warm() {
      return warm
    },
    /** True once after anything on the dial changed. */
    get changed() {
      const was = changed
      changed = false
      return was
    },
    /** The knob is turned by so many MHz. */
    turn(by: number) {
      at = Math.min(HIGH, Math.max(LOW, at + by))
      still = 0
      changed = true
    },
    /** Straight to a station. */
    set(station: Station) {
      at = station.at
      still = 0.3
      changed = true
    },
    get station(): Station | null {
      const s = nearest()
      return Math.abs(s.at - at) < REACH ? s : null
    },
    get state(): 'off' | 'between' | 'coming' | 'playing' | 'silent' {
      if (!on) return 'off'
      const s = this.station
      if (!s) return 'between'
      if (!s.url) return 'playing'
      if (tuned?.station !== s) return 'coming'
      return tuned.failed ? 'silent' : tuned.playing ? 'playing' : 'coming'
    },
    step(dt: number, wanted: boolean) {
      on = wanted
      time += dt
      still += dt
      const was = warm
      warm += Math.sign((on ? 1 : 0) - warm) * Math.min(Math.abs((on ? 1 : 0) - warm), dt / (on ? 0.9 : 0.25))
      changed ||= was !== warm
      if (!context || !mix) return
      const s = nearest()
      const off = s.at - at
      const far = Math.abs(off)
      if (still > 0.35 && far > 1e-3 && far < SETTLES) {
        at += off * (1 - Math.exp(-dt / 0.14))
        changed = true
      }
      if (tuned) {
        tuned.since += dt
        // Not for a moment past it, so that turning back finds it still there.
        if (!on || (tuned.station !== s && far < REACH) || Math.abs(tuned.station.at - at) > 1) drop()
        else if (!tuned.playing && tuned.since > PATIENCE) tuned.failed = true
      }
      if (on && s.url && far < REACH && tuned?.station !== s && still > 0.25) fetch(s)
      const comes = s.url ? tuned?.station === s && tuned.playing && !tuned.failed : true
      const near = Math.min(1, Math.max(0, (REACH - far) / (REACH - CLEAR)))
      const clear = comes ? near * near * (3 - 2 * near) : 0
      here += (clear - here) * (1 - Math.exp(-dt / 0.12))
      const now = context.currentTime
      // Half on a station, it comes and goes.
      const shaky = 1 - (1 - here) * (0.35 + 0.35 * Math.sin(time * 9.1) * Math.sin(time * 5.3 + 1))
      const loud = here * shaky * warm * warm
      tuned?.gain.gain.setTargetAtTime(tuned.station === s ? 2.2 * 10 ** (s.trim / 20) * loud : 0, now, 0.04)
      own!.gain.setTargetAtTime(s.url ? 0 : loud, now, 0.04)
      noise!.gain.setTargetAtTime(0.2 * warm * (1 - 0.985 * here), now, 0.04)
      if (on && !s.url && far < REACH) play()
    },
    /** Live radio cannot wait for anyone: it is let go, and fetched again. */
    rest: drop,
  }
}
export type Receiver = ReturnType<typeof createReceiver>
