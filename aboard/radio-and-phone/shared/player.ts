/*
 * The music on the phone: a tab or an app that the visitor shares, or songs from their own computer. It is heard from
 * the small wireless speaker, wherever that lies, or from the phone itself once the speaker is lost.
 * Nothing is recorded, and nothing leaves the computer.
 */

import type { Stand } from '../../../sound/sounds-on-board/shared/ears.ts'
import { spaceOf } from '../../../sound/sounds-on-board/shared/rooms.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'

/** What Chrome and Edge understand beyond the common list. */
interface Wishes extends DisplayMediaStreamOptions {
  controller?: { setFocusBehavior(to: 'no-focus-change'): void }
  selfBrowserSurface?: 'exclude'
  surfaceSwitching?: 'include'
  systemAudio?: 'exclude'
  windowAudio?: 'window'
}
export interface Song {
  name: string
  url: string
}

/** Low cut, a hump, a dip and a high cut: what a speaker of that size does. */
const SPEAKER: [BiquadFilterType, number, number, number][] = [['highpass', 85, 0, 0.7], ['peaking', 130, 4, 1], ['peaking', 900, -2, 0.8], ['lowpass', 13000, 0, 0.7]]
/** The two loudspeakers of the television, and what each does to the sound. */
const SIDES: Vector[] = [[-0.1, 0.74, 1.7], [0.78, 0.74, 1.7]]
const TELE: [BiquadFilterType, number, number, number][] = [['highpass', 60, 0, 0.7], ['lowshelf', 180, 3, 0.7], ['highshelf', 7000, -3, 0.7]]
const PHONE: [BiquadFilterType, number, number, number][] = [['highpass', 520, 0, 0.8], ['peaking', 2600, 6, 1], ['peaking', 900, -3, 1], ['lowpass', 9000, 0, 0.7]]

const FILM: MediaTrackConstraints = { frameRate: 30, width: { max: 1920 }, height: { max: 1080 } }

export function createPlayer() {
  let context: AudioContext | null = null
  let [into, lift] = [null, null] as (GainNode | null)[]
  let meter: AnalyserNode | null = null
  let tone: BiquadFilterNode[] = []
  let stand: Stand | null = null
  let small = false
  /** For the television both sides stay apart. */
  let wide: GainNode | null = null
  let sides: Stand[] = []
  let tele = false

  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true })
  let stream: MediaStream | null = null
  let shared: MediaStreamAudioSourceNode | null = null
  /** An app, which cannot be silenced, and how much one that was turned down is turned up again. */
  let app = false
  let boost = 1
  let heard = false
  let quiet = 0
  /** Why the last try to share came to nothing. */
  let trouble = ''

  const audio = new Audio()
  let own: MediaElementAudioSourceNode | null = null
  const songs: Song[] = []
  let song = -1

  /** Held back while the radio plays. */
  let held = true
  let volume = 0.7
  let level = 0
  const samples = new Float32Array(1024)
  const picker = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: 'audio/*', hidden: true })
  picker.addEventListener('change', () => {
    const first = songs.length
    for (const f of picker.files ?? []) songs.push({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) })
    picker.value = ''
    if (songs.length > first && !stream && (audio.paused || song < 0)) play(first)
  })
  for (const e of ['change', 'cancel']) picker.addEventListener(e, () => takeAgain())
  audio.addEventListener('ended', () => play((song + 1) % songs.length))

  /** The mouse is let go for a window of the browser, and taken again afterwards. */
  let caught: Element | null = null
  function letGo() {
    caught = document.pointerLockElement
    document.exitPointerLock()
  }
  function takeAgain() {
    const from = caught
    caught = null
    void Promise.resolve(from?.requestPointerLock()).catch(() => undefined)
  }

  function shape() {
    ;(small ? PHONE : SPEAKER).forEach(([type, frequency, gain, Q], i) => {
      const f = tone[i]
      f.type = type
      f.frequency.value = frequency
      f.gain.value = gain
      f.Q.value = Q
    })
  }
  function open(c: AudioContext, place: (at: Vector, loud: number, near: number) => Stand) {
    context = c
    stand = place([0.7, 1.2, 0.5], 1.05, 1)
    into = c.createGain()
    lift = c.createGain()
    meter = c.createAnalyser()
    meter.fftSize = 1024
    into.channelCount = 1
    into.channelCountMode = 'explicit'
    into.connect(meter)
    tone = [0, 1, 2, 3].map(() => c.createBiquadFilter())
    let end: AudioNode = into.connect(lift)
    for (const f of tone) end = end.connect(f)
    end.connect(stand.gain)
    shape()
    wide = c.createGain()
    const split = c.createChannelSplitter(2)
    wide.channelCount = 2
    wide.channelCountMode = 'explicit'
    wide.connect(split)
    sides = SIDES.map((at, i) => {
      const side = place(at, 0.8, 2.2)
      let last: AudioNode = split
      for (const [type, frequency, gain, Q] of TELE) {
        const f = c.createBiquadFilter()
        f.type = type
        f.frequency.value = frequency
        f.gain.value = gain
        f.Q.value = Q
        if (last === split) split.connect(f, i)
        else last.connect(f)
        last = f
      }
      last.connect(side.gain)
      return side
    })
  }

  function leave(why = '') {
    shared?.disconnect()
    shared = null
    const old = stream
    stream = null
    old?.getTracks().forEach((t) => t.stop())
    video.srcObject = null
    app = heard = tele = false
    boost = 1
    trouble = why
  }
  /**
   * For the television the picture matters: it may come without sound, and moves as smoothly as films do. `instead`
   * asks for something else, and what is shared now goes on until that is chosen.
   */
  async function connect(picture = false, instead = false) {
    if (stream && !instead) return leave()
    if (!navigator.mediaDevices?.getDisplayMedia) return void (trouble = 'This browser cannot share sound. Chrome and Edge on a computer can.')
    if (!context) return
    letGo()
    const known = navigator.mediaDevices.getSupportedConstraints() as { restrictOwnAudio?: boolean }
    const wishes: Wishes = {
      video: picture ? { displaySurface: 'browser', ...FILM } : { displaySurface: 'browser', frameRate: 15 },
      // Untouched: what helps in a call spoils music. Silencing is meant for a tab. For an app, Chrome and Edge would
      // mute the whole computer instead, this page included, unless they are asked to leave out their own sound.
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true, restrictOwnAudio: true } as MediaTrackConstraints,
      selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'exclude', windowAudio: 'window',
    }
    const Controller = (window as unknown as { CaptureController?: new () => NonNullable<Wishes['controller']> }).CaptureController
    if (Controller) {
      wishes.controller = new Controller()
      try {
        wishes.controller.setFocusBehavior('no-focus-change')
      } catch {
        // Then the shared tab comes to the front, and the visitor switches back.
      }
    }
    let got: MediaStream
    try {
      got = await navigator.mediaDevices.getDisplayMedia(wishes)
    } catch (e) {
      if (stream) return
      trouble = (e as Error).name === 'NotAllowedError' ? 'Nothing was shared.' : 'The browser could not share it.'
      return
    } finally {
      takeAgain()
    }
    leave()
    stream = got
    app = got.getVideoTracks()[0]?.getSettings().displaySurface !== 'browser'
    for (const t of got.getTracks()) t.addEventListener('ended', () => stream === got && leave('The sharing has ended.'))
    // Sharing the whole computer would bring back what this page plays, unless it can be left out.
    if (picture && app && !known.restrictOwnAudio) got.getAudioTracks().forEach((t) => (t.stop(), got.removeTrack(t)))
    const sound = got.getAudioTracks().length > 0
    if (!sound && !picture) return leave('Only the picture came, no sound. Choose a tab, and leave its sound switched on.')
    if (!picture && app && !known.restrictOwnAudio) return leave('This version of the browser can only share a tab.')
    video.srcObject = got
    void video.play().catch(() => undefined)
    audio.pause()
    quiet = 0
    held = false
    tele = picture
    if (!sound) return
    shared = context.createMediaStreamSource(got)
    shared.connect(into!)
    shared.connect(wide!)
  }

  /** Moves what the phone shares to the television. */
  async function show() {
    tele = true
    await stream?.getVideoTracks()[0]?.applyConstraints(FILM).catch(() => undefined)
  }

  function play(which = Math.max(0, song)) {
    held = false
    if (stream || !songs.length || !context) return
    own ??= context.createMediaElementSource(audio)
    own.connect(into!)
    if (which !== song) {
      song = which
      audio.src = songs[song].url
    }
    audio.play().catch(() => undefined)
  }

  return {
    open, connect, leave, play, show, video, songs, audio, picker,
    add() {
      letGo()
      picker.click()
    },
    pause() {
      held = true
      audio.pause()
    },
    get playing() {
      return !held && (stream !== null || !audio.paused)
    },
    get sharing() {
      return stream !== null
    },
    /** Whether the television has it. */
    get tele() {
      return tele
    },
    get silent() {
      return stream !== null && !stream.getAudioTracks().length
    },
    get app() {
      return app
    },
    get held() {
      return held
    },
    get heard() {
      return heard && quiet < 3
    },
    get trouble() {
      return trouble
    },
    get song() {
      return song
    },
    get level() {
      return level * boost
    },
    get volume() {
      return volume
    },
    set volume(to: number) {
      volume = Math.min(1, Math.max(0, to))
    },
    /** Where it is heard from, and whether that is the phone itself. */
    step(dt: number, at: Vector, phone: boolean) {
      if (!context || !stand) return
      if (phone !== small) {
        small = phone
        shape()
      }
      stand.at = at
      stand.space = spaceOf(at)
      stand.level = held || tele ? 0 : 1.35 * volume ** 1.6 * (small ? 0.4 : 1)
      for (const s of sides) s.level = held || !tele ? 0 : 1.35 * volume ** 1.6
      const wants = !held && (stream || !audio.paused)
      if (!wants) {
        level *= Math.exp(-dt * 6)
        return
      }
      meter!.getFloatTimeDomainData(samples)
      level = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
      if (level > 3e-5) {
        heard = true
        quiet = 0
      } else quiet += dt
      // An app turned down low is brought back to the loudness of ordinary music, slowly, and never while it is silent.
      if (app && level > 3e-4) boost += (Math.min(40, Math.max(1, 0.12 / level)) - boost) * (1 - Math.exp(-dt / 2.5))
      for (const g of [lift!, wide!]) g.gain.setTargetAtTime(boost, context.currentTime, 0.1)
    },
  }
}
export type Player = ReturnType<typeof createPlayer>
