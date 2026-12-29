/*
 * The phone: what stands on its screen, and what a finger on it does. The screen is drawn like a page of its own,
 * 360 wide, and laid over the phone that lies on board. Every button notes where it is while it is drawn.
 */

import type { Gadget } from '../../switches-and-objects/shared/hands.ts'
import type { Live } from '../../the-boat/shared/ship.ts'
import type { Player } from './player.ts'
import type { Receiver } from './receiver.ts'

const [WIDE, TALL] = [360, 779]
const PIXELS = 512 / WIDE
/** The glass, m, and how much of its rim still counts. */
const [GLASS, HIGH, RIM] = [0.0705, 0.1525, 0.004]
/** A phone held up is about this far from the eyes, m: further when it is on its side, or it would not fit. */
const [UPRIGHT, SIDEWAYS] = [0.2, 0.2]
const PAPER = '#0d171b'
const CARD = '#1a282d'
const INK = '#eef3f2'
const DIM = '#93a5a9'
const DYE = '#e8638c'

interface Spot {
  x: number
  y: number
  w: number
  h: number
  act?(): void
  /** For things that follow the finger: how far along, 0 to 1. */
  drag?(share: number): void
}
type Page = 'home' | 'tab' | 'songs'

export interface About {
  player: Player
  receiver: Receiver
  /** Hours by the clock on board. */
  hours(): number
  radio(): boolean
  /** Whether the speaker is still on board or afloat. */
  speaker(): boolean
  muted(): boolean
  /** Whether the television has the sound. */
  tv(): boolean
}

export function createPhone({ player, receiver, hours, radio, speaker, muted, tv }: About) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 1108 })
  // Drawn by the processor: handing it from one part of the graphics card to another took ten times as long.
  const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
  const live: Live = { canvas, changed: true, shines: 0 }
  const font = getComputedStyle(document.body).fontFamily
  /** The last picture of the shared tab. It is fetched less often than the screen is drawn. */
  const copy = Object.assign(document.createElement('canvas'), { width: 960, height: 540 })
  const c2 = copy.getContext('2d', { alpha: false, willReadFrequently: true })!
  let taken = 0
  let page: Page = 'home'
  let spots: Spot[] = []
  const finger = { x: WIDE / 2, y: TALL * 0.6, down: false }
  let on: Spot | null = null
  let scroll = 0
  /** Loudness of the last moments, for the line that shows it. */
  const past = new Float32Array(48)
  let [due, idle, asleep] = [0, 0, true]

  const gadget: Gadget = {
    name: 'loose-phone', up: false, wide: false, turns: true, far: UPRIGHT,
    label: 'E to use the phone, click to put it down',
    slide(right, down) {
      // A little further than the hand, as with any mouse.
      const [r, d] = [right, down].map((v) => (v * 1.7 * gadget.far * WIDE) / GLASS)
      finger.x = Math.min(WIDE, Math.max(0, finger.x + (gadget.wide ? -d : r)))
      finger.y = Math.min(TALL, Math.max(0, finger.y + (gadget.wide ? r : d)))
      follow()
    },
    touch(right, up) {
      finger.x = (right / GLASS + 0.5) * WIDE
      finger.y = (0.5 - up / HIGH) * TALL
      follow()
      return Math.abs(right) < GLASS / 2 + RIM && Math.abs(up) < HIGH / 2 + RIM
    },
    press() {
      finger.down = true
      idle = 0
      on = spots.filter((s) => finger.x >= s.x && finger.x < s.x + s.w && finger.y >= s.y && finger.y < s.y + s.h).at(-1) ?? null
      follow()
    },
    release() {
      const s = on
      on = null
      finger.down = false
      if (s?.act && finger.x >= s.x - 12 && finger.x < s.x + s.w + 12 && finger.y >= s.y - 12 && finger.y < s.y + s.h + 12) s.act()
    },
    wheel(up) {
      if (page === 'songs' && player.songs.length > 6) scroll -= up * 40
      else player.volume += up * 0.05
    },
  }
  function follow() {
    if (finger.down) on?.drag?.(Math.min(1, Math.max(0, (finger.x - on.x) / on.w)))
  }
  function go(to: Page) {
    page = to
    scroll = 0
    gadget.wide = false
  }

  // ---------------------------------------------------------------- drawing

  function words(x: number, y: number, size: number, text: string, colour = INK, weight = 450, align: CanvasTextAlign = 'left', most = WIDE) {
    c.font = `${weight} ${size}px ${font}`
    c.textAlign = align
    c.fillStyle = colour
    while (text.length > 2 && c.measureText(text).width > most) text = `${text.replace('…', '').slice(0, -1)}…`
    c.fillText(text, x, y)
  }
  /** Text over several lines; gives back where the next one would start. */
  function lines(x: number, y: number, size: number, text: string, colour = DIM, most = WIDE - 48): number {
    c.font = `450 ${size}px ${font}`
    let line = ''
    for (const word of text.split(' ')) {
      if (c.measureText(`${line} ${word}`).width > most) {
        words(x, y, size, line, colour)
        y += size * 1.4
        line = word
      } else line = line ? `${line} ${word}` : word
      c.font = `450 ${size}px ${font}`
    }
    words(x, y, size, line, colour)
    return y + size * 1.4
  }
  function block(x: number, y: number, w: number, h: number, r: number, colour: string) {
    c.fillStyle = colour
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  const pressed = (x: number, y: number) => on !== null && on.x === x && on.y === y
  function button(x: number, y: number, w: number, h: number, text: string, act: () => void, main = true) {
    block(x, y, w, h, 8, pressed(x, y) ? '#f6a5bf' : main ? DYE : CARD)
    words(x + w / 2, y + h / 2 + 6, 17, text, main ? '#16262c' : INK, 650, 'center', w - 16)
    spots.push({ x, y, w, h, act })
  }
  /** Shapes for play, pause, next and the one before. */
  function sign(kind: 'play' | 'pause' | 'next' | 'before', x: number, y: number, r: number, act: () => void) {
    const spot = { x: x - r * 1.5, y: y - r * 1.5, w: r * 3, h: r * 3, act }
    c.fillStyle = pressed(spot.x, spot.y) ? DYE : INK
    c.beginPath()
    if (kind === 'pause') {
      c.rect(x - r * 0.7, y - r, r * 0.5, r * 2)
      c.rect(x + r * 0.2, y - r, r * 0.5, r * 2)
    } else {
      const s = kind === 'before' ? -1 : 1
      c.moveTo(x - s * r * 0.65, y - r)
      c.lineTo(x + s * r * 0.95, y)
      c.lineTo(x - s * r * 0.65, y + r)
      c.closePath()
      if (kind !== 'play') c.rect(x + s * r * 0.95 - (s < 0 ? r * 0.25 : 0), y - r, r * 0.25, r * 2)
    }
    c.fill()
    spots.push(spot)
  }
  function slider(y: number, share: number, drag: (share: number) => void) {
    const [x, w] = [24, WIDE - 48]
    block(x, y - 3, w, 6, 3, '#33454b')
    block(x, y - 3, Math.max(6, w * share), 6, 3, INK)
    c.beginPath()
    c.arc(x + w * share, y, 9, 0, 7)
    c.fill()
    spots.push({ x, y: y - 18, w, h: 36, drag })
  }
  function loudness(y: number) {
    block(24, y - 1, WIDE - 48, 2, 0, '#33454b')
    c.strokeStyle = DYE
    c.lineWidth = 2.5
    c.beginPath()
    past.forEach((v, i) => {
      const h = Math.min(34, Math.max(0, (20 * Math.log10(v + 1e-6) + 52) * 0.8))
      c.lineTo(24 + ((WIDE - 48) * i) / (past.length - 1), y - 1 - h)
    })
    c.stroke()
  }
  function volume(y: number) {
    words(24, y - 22, 15, 'Volume', DIM)
    slider(y, player.volume, (to) => (player.volume = to))
    words(24, y + 38, 14, muted() ? 'This page is muted. Press M to hear it' : tv() ? 'Plays on the TV in the aft cabin' : speaker() ? 'Plays from the small speaker' : 'The speaker is lost. Plays from the phone', DIM)
  }
  function head(title: string) {
    const back = { x: 0, y: 44, w: 60, h: 56, act: () => go('home') }
    c.strokeStyle = pressed(back.x, back.y) ? DYE : INK
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(34, 62)
    c.lineTo(24, 73)
    c.lineTo(34, 84)
    c.stroke()
    spots.push(back)
    words(56, 81, 24, title, INK, 700)
  }
  const clock = () => `${String(Math.floor(hours()) % 24).padStart(2, '0')}:${String(Math.floor((hours() % 1) * 60)).padStart(2, '0')}`

  function home() {
    words(WIDE / 2, 170, 78, clock(), INK, 700, 'center')
    const row = (y: number, name: string, about: string, act: () => void) => {
      const spot = { x: 20, y, w: WIDE - 40, h: 86, act }
      block(spot.x, y, spot.w, spot.h, 10, pressed(spot.x, y) ? '#2b3d43' : CARD)
      words(38, y + 37, 21, name, INK, 650)
      words(38, y + 62, 15, about, DIM, 450, 'left', WIDE - 76)
      spots.push(spot)
    }
    row(250, 'Connect a tab', 'Spotify or any page that plays music', () => go('tab'))
    row(350, 'My music', 'Songs from your own computer', () => go('songs'))
    const s = receiver.station
    if (radio()) words(WIDE / 2, 484, 15, s ? `The radio is on: ${s.name}` : 'The radio is on', DIM, 450, 'center', WIDE - 40)
    if (player.sharing || player.song >= 0) {
      const text = player.sharing ? (player.app ? 'Shared app' : 'Shared tab') : player.songs[player.song].name
      block(20, 650, WIDE - 40, 70, 10, CARD)
      spots.push({ x: 20, y: 650, w: WIDE - 40, h: 70, act: () => go(player.sharing ? 'tab' : 'songs') })
      words(38, 691, 17, text, INK, 600, 'left', WIDE - 130)
      sign(player.playing ? 'pause' : 'play', WIDE - 54, 685, 12, () => (player.playing ? player.pause() : player.play()))
    }
  }
  function picture(x: number, y: number, w: number, h: number) {
    const { video } = player
    c.fillStyle = '#000'
    c.fillRect(x, y, w, h)
    if (!video.videoWidth) return
    const fit = Math.min(w / video.videoWidth, h / video.videoHeight)
    const [a, b] = [video.videoWidth * fit, video.videoHeight * fit]
    if (performance.now() - taken > 90) {
      taken = performance.now()
      c2.drawImage(video, 0, 0, copy.width, copy.height)
    }
    c.drawImage(copy, x + (w - a) / 2, y + (h - b) / 2, a, b)
  }
  function tab() {
    head(player.sharing && player.app ? 'Shared app' : 'Connect a tab')
    if (!player.sharing) {
      let y = lines(24, 140, 17, 'Play your music in another tab, such as Spotify’s web player. Then choose that tab here.', INK)
      y = lines(24, y + 14, 15, 'The browser asks which tab you mean. That tab goes silent, and the speaker on board plays its music.')
      if (player.trouble) y = lines(24, y + 14, 16, player.trouble, '#f2a48f')
      button(24, y + 16, WIDE - 48, 54, 'Choose a tab', () => void player.connect())
      lines(24, 660, 14, 'Your sound stays on this computer. Nothing is recorded or sent anywhere.')
      return
    }
    picture(12, 112, WIDE - 24, 189)
    spots.push({ x: 12, y: 112, w: WIDE - 24, h: 189, act: () => (gadget.wide = true) })
    words(24, 326, 14, 'Press the picture to turn the phone', DIM)
    const says = player.held ? 'Held back while the radio plays'
      : !player.heard ? 'Connected. No sound arrives yet: press play there, and check that it is not muted'
      : player.app ? 'Playing. An app cannot go silent by itself, so turn it down low, or share its web page instead'
      : 'Playing'
    lines(24, 372, 17, says, INK)
    loudness(474)
    sign(player.playing ? 'pause' : 'play', WIDE / 2, 520, 15, () => (player.playing ? player.pause() : player.play()))
    volume(592)
    words(24, 668, 14, 'Change songs over there, or with your media keys', DIM)
    button(24, 690, WIDE - 48, 46, 'Disconnect', () => player.leave(), false)
  }
  function songs() {
    head('My music')
    const list = player.songs
    if (!list.length) {
      const y = lines(24, 140, 17, 'Choose songs from your computer. They are played from there and not sent anywhere.', INK)
      button(24, y + 16, WIDE - 48, 54, 'Choose songs', player.add)
      lines(24, y + 108, 15, 'The page forgets them when you close it.')
      return
    }
    const [top, bottom, tall] = [112, 440, 52]
    scroll = Math.min(Math.max(0, list.length * tall - (bottom - top)), Math.max(0, scroll))
    c.save()
    c.beginPath()
    c.rect(0, top, WIDE, bottom - top)
    c.clip()
    list.forEach((s, i) => {
      const y = top + i * tall - scroll
      if (y < top - tall || y > bottom) return
      const now = i === player.song
      if (now) block(12, y, WIDE - 24, tall - 4, 6, CARD)
      words(24, y + 31, 17, s.name, now ? DYE : INK, now ? 650 : 450, 'left', WIDE - 48)
      const [from, to] = [Math.max(top, y), Math.min(bottom, y + tall - 4)]
      if (to > from) spots.push({ x: 12, y: from, w: WIDE - 24, h: to - from, act: () => player.play(i) })
    })
    c.restore()
    const { audio } = player
    const long = Number.isFinite(audio.duration) ? audio.duration : 0
    const time = (v: number) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`
    slider(474, long ? audio.currentTime / long : 0, (to) => long && (audio.currentTime = to * long))
    words(24, 502, 13, time(audio.currentTime), DIM)
    words(WIDE - 24, 502, 13, time(long), DIM, 450, 'right')
    const turn = (by: number) => () => player.play((Math.max(0, player.song) + by + list.length) % list.length)
    sign('before', WIDE / 2 - 80, 540, 12, turn(-1))
    sign(player.playing ? 'pause' : 'play', WIDE / 2, 540, 16, () => (player.playing ? player.pause() : player.play()))
    sign('next', WIDE / 2 + 80, 540, 12, turn(1))
    volume(610)
    button(24, 690, WIDE - 48, 46, 'Add songs', player.add, false)
  }

  function draw() {
    c.setTransform(PIXELS, 0, 0, PIXELS, 0, 0)
    c.textBaseline = 'alphabetic'
    c.fillStyle = PAPER
    c.fillRect(0, 0, WIDE, TALL)
    spots = []
    if (gadget.wide && !(page === 'tab' && player.sharing)) gadget.wide = false
    if (gadget.wide) {
      c.save()
      c.transform(0, 1, -1, 0, WIDE, 0)
      picture(0, 0, TALL, WIDE)
      c.restore()
      spots.push({ x: 0, y: 0, w: WIDE, h: TALL, act: () => (gadget.wide = false) })
    } else {
      if (page !== 'home') words(24, 32, 15, clock(), INK, 600)
      block(WIDE - 50, 21, 26, 12, 3, DIM)
      block(WIDE - 48, 23, 17, 8, 1.5, PAPER)
      ;({ home, tab, songs })[page]()
      block(WIDE / 2 - 60, TALL - 16, 120, 5, 2.5, DIM)
    }
    if (gadget.up) {
      c.beginPath()
      c.arc(finger.x, finger.y, finger.down ? 9 : 12, 0, 7)
      c.fillStyle = finger.down ? 'rgb(255 255 255 / 75%)' : 'rgb(255 255 255 / 35%)'
      c.fill()
      c.lineWidth = 1.5
      c.strokeStyle = 'rgb(0 0 0 / 55%)'
      c.stroke()
    }
    live.changed = true
  }

  /**
   * Weak graphics draw the boat with fewer pixels, too few to read small words. Then the screen itself is laid over
   * the phone, while that is held up straight.
   */
  function sharpen(wanted: boolean, halfAngle: number) {
    canvas.hidden = !wanted
    if (!wanted) return
    if (!canvas.parentNode) document.querySelector('canvas')!.after(canvas)
    const high = (HIGH / (gadget.far - 0.0051) / Math.tan(halfAngle)) * (innerHeight / 2)
    canvas.style.cssText = `position: fixed; inset: auto; left: 50%; top: 50%; height: ${high}px; width: ${(high * GLASS) / HIGH}px; border-radius: ${high * 0.045}px; pointer-events: none; transform: translate(-50%, -50%)${gadget.wide ? ' rotate(-90deg)' : ''}`
  }

  return {
    gadget, live, go, sharpen,
    get page() {
      return page
    },
    step(dt: number) {
      gadget.far = gadget.wide ? SIDEWAYS : UPRIGHT
      idle = gadget.up ? 0 : idle + dt
      // Put down, it goes dark after a while, as phones do.
      const wake = idle < 7 ? 1 : 0
      if (!asleep || wake) live.shines += Math.sign(wake - live.shines) * Math.min(Math.abs(wake - live.shines), dt / 0.35)
      asleep = live.shines === 0
      due += dt
      if (asleep || due < (gadget.up ? 1 / 30 : 0.5)) return
      due = 0
      past.copyWithin(0, 1)
      past[past.length - 1] = player.playing ? player.level : 0
      draw()
    },
    ...(import.meta.env.DEV ? { finger, tap: (x: number, y: number) => { Object.assign(finger, { x, y }); gadget.press(); gadget.release() } } : {}),
  }
}
export type Phone = ReturnType<typeof createPhone>
