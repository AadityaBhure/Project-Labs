/*
 * The logbook on the chart desk. It writes down by itself what happens on board, whoever reads it can add a line, and
 * it is still there at the next visit: it is kept in the browser and sent nowhere.
 */

import type { Gadget } from '../../switches-and-objects/shared/hands.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import type { Gaze } from '../../walking-on-deck/shared/show.ts'
import type { Sheet } from './draw.ts'
import { turned } from './tray.ts'

interface Entry {
  /** The day by the calendar, and the hour by the clock on board. */
  day: string
  hours: number
  text: string
  own?: boolean
}
const KEEP = 400
const LONGEST = 160
const [W, H] = [1536, 1176]
const HAND = '"Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Neue", cursive'
/** Where writing begins on a page, how wide it is, and how far lines are apart. */
const PAPER = { left: 74, top: 128, wide: 628, line: 46, lines: 21, words: 104 }

function remembered(): Entry[] {
  try {
    const was = JSON.parse(localStorage.getItem('logbook') ?? '[]') as Entry[]
    return Array.isArray(was) ? was.filter((e) => typeof e.text === 'string' && typeof e.hours === 'number' && typeof e.day === 'string').slice(-KEEP) : []
  } catch {
    return []
  }
}
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const clock = (hours: number) => `${String(Math.floor(hours) % 24).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}`
const spelled = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export function createLogbook(now: () => number, rustle: () => void) {
  const entries = remembered()
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const pen = canvas.getContext('2d')!
  const sheet: Sheet = { canvas, changed: true }
  /** Lines as they stand on the pages: a day, a time with words, or more words. */
  let lines: { kind: 'day' | 'text'; time?: string; text: string; own?: boolean }[] = []
  /** The left page that is open, or the last one if null. */
  let open: number | null = null
  let writing: string | null = null
  let blink = 0
  let shown = ''
  let right = false

  const store = () => {
    try {
      localStorage.setItem('logbook', JSON.stringify(entries))
    } catch {
      // Storage is blocked: the book lasts until the page closes.
    }
  }
  function broken(text: string): string[] {
    pen.font = `29px ${HAND}`
    const out: string[] = []
    let line = ''
    for (const word of text.split(' ')) {
      const longer = line ? `${line} ${word}` : word
      if (line && pen.measureText(longer).width > PAPER.wide - PAPER.words) {
        out.push(line)
        line = word
      } else line = longer
    }
    return [...out, line]
  }
  function arrange() {
    lines = []
    const all = writing === null ? entries : [...entries, { day: today(), hours: now(), text: `${writing}${blink % 1 < 0.5 ? '|' : ' '}`, own: true }]
    all.forEach((e, i) => {
      if (e.day !== all[i - 1]?.day) {
        // A day never begins on the last lines of a page.
        while (lines.length % PAPER.lines > PAPER.lines - 3) lines.push({ kind: 'text', text: '' })
        if (lines.length % PAPER.lines) lines.push({ kind: 'text', text: '' })
        lines.push({ kind: 'day', text: spelled(e.day) })
      }
      broken(e.text).forEach((text, k) => lines.push({ kind: 'text', text, own: e.own, time: k ? undefined : clock(e.hours) }))
    })
  }
  const pages = () => Math.max(1, Math.ceil((lines.length + (writing === null ? 2 : 0)) / PAPER.lines))
  const last = () => Math.floor((pages() - 1) / 2) * 2
  const page = () => Math.min(open ?? last(), last())

  function draw() {
    arrange()
    const first = page()
    const key = JSON.stringify([first, pages(), lines.slice(first * PAPER.lines, (first + 2) * PAPER.lines), writing === null])
    if (key === shown) return
    shown = key
    pen.fillStyle = '#efe6d0'
    pen.fillRect(0, 0, W, H)
    for (const side of [0, 1]) {
      const x = side * (W / 2)
      pen.strokeStyle = 'rgba(70, 105, 140, 0.32)'
      pen.lineWidth = 1.5
      for (let i = 0; i <= PAPER.lines; i++) {
        const y = PAPER.top + i * PAPER.line + 11
        pen.beginPath()
        pen.moveTo(x + 34, y)
        pen.lineTo(x + W / 2 - 34, y)
        pen.stroke()
      }
      pen.strokeStyle = 'rgba(170, 60, 50, 0.4)'
      pen.beginPath()
      pen.moveTo(x + PAPER.left + PAPER.words - 12, 60)
      pen.lineTo(x + PAPER.left + PAPER.words - 12, H - 40)
      pen.stroke()
      pen.fillStyle = 'rgba(80, 60, 40, 0.75)'
      pen.font = '500 22px "Archivo Variable", sans-serif'
      pen.textAlign = side ? 'right' : 'left'
      pen.fillText(String(first + side + 1), x + (side ? W / 2 - 44 : 44), H - 46)
      if (!first && !side) {
        pen.textAlign = 'center'
        pen.font = '650 34px "Archivo Variable", sans-serif'
        pen.fillText('Logbook', x + W / 4, 82)
      }
      pen.textAlign = 'left'
      const here = lines.slice((first + side) * PAPER.lines, (first + side + 1) * PAPER.lines)
      here.forEach((l, i) => {
        const y = PAPER.top + (i + 1) * PAPER.line
        // Ink runs a little unevenly from line to line.
        const lean = Math.sin((first + side) * 7 + i * 2.4) * 1.6
        if (l.kind === 'day') {
          pen.fillStyle = '#23262f'
          pen.font = `bold 29px ${HAND}`
          pen.fillText(l.text, x + PAPER.left + PAPER.words, y + lean, PAPER.wide - PAPER.words)
          return
        }
        pen.fillStyle = l.own ? '#1b3f8a' : '#2a2c33'
        if (l.time) {
          pen.font = `25px ${HAND}`
          pen.fillText(l.time, x + PAPER.left - 36, y + lean, PAPER.words + 10)
        }
        pen.font = `29px ${HAND}`
        pen.fillText(l.text, x + PAPER.left + PAPER.words, y + lean, PAPER.wide - PAPER.words + 14)
      })
      const end = lines.length - (first + side) * PAPER.lines
      if (writing === null && end >= 0 && end < PAPER.lines) {
        pen.fillStyle = 'rgba(90, 90, 90, 0.6)'
        pen.font = `27px ${HAND}`
        pen.fillText('Click here to write a line', x + PAPER.left + PAPER.words, PAPER.top + (end + 1) * PAPER.line)
      }
    }
    sheet.changed = true
  }

  function write(text: string, own = false) {
    entries.push({ day: today(), hours: now(), text, ...(own ? { own } : {}) })
    if (entries.length > KEEP) entries.splice(0, entries.length - KEEP)
    store()
    if (gadget.up) draw()
  }
  function finish(keep: boolean) {
    const text = writing?.trim()
    writing = null
    if (keep && text) write(text, true)
    draw()
  }
  window.addEventListener('keydown', (e) => {
    if (writing === null) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    // While someone writes, no key walks, throws or mutes.
    e.stopImmediatePropagation()
    e.preventDefault()
    if (e.key === 'Enter') return finish(true)
    if (e.key === 'Escape') return finish(false)
    if (e.key === 'Backspace') writing = writing.slice(0, -1)
    else if (e.key.length === 1 && writing.length < LONGEST) writing += e.key
    blink = 0
    draw()
  }, { capture: true })

  const gadget: Gadget = {
    name: 'loose-logbook', up: false, wide: false, far: 0.35, small: 0.65, label: 'E to open the logbook, click to put it down',
    lies({ eye, ahead, right: r, up }: Gaze) {
      const [c, s] = [Math.cos(0.16), Math.sin(0.16)]
      const face = ahead.map((v, i) => -v * c + up[i] * s) as Vector
      const top = up.map((v, i) => v * c + ahead[i] * s) as Vector
      return { at: eye.map((v, i) => v + ahead[i] * 0.33 - up[i] * 0.006) as Vector, q: turned(top, face, r) }
    },
    slide() {},
    touch(up, left) {
      right = left < 0
      return Math.abs(up) < 0.14 && Math.abs(left) < 0.18
    },
    press() {
      if (writing !== null) return
      // Without a pointer of its own it goes on to the next page, and from the last one to a new line.
      const forward = right || !!document.pointerLockElement
      if (forward && page() >= last()) {
        open = null
        writing = ''
        blink = 0
      } else {
        open = Math.max(0, page() + (forward ? 2 : -2))
        rustle()
      }
      draw()
    },
    release() {},
    wheel(up) {
      if (writing !== null) return
      const to = Math.min(last(), Math.max(0, page() - 2 * up))
      if (to !== page()) rustle()
      open = to
      draw()
    },
  }
  let was = false
  return {
    gadget, sheet, entries, write,
    get writing() { return writing !== null },
    get hint(): string {
      if (writing !== null) return writing.length ? 'Enter writes it down, Esc leaves it out' : 'Type your line. Enter writes it down'
      if (page() < last()) return 'Click or scroll to turn the page, E puts the book down'
      return last() ? 'Click to write a line. Scroll to turn back, E puts the book down' : 'Click to write a line, E puts the book down'
    },
    step(dt: number) {
      if (gadget.up !== was) {
        was = gadget.up
        if (was) {
          open = null
          draw()
          rustle()
        } else if (writing !== null) finish(true)
      }
      if (writing === null) return
      const before = blink % 1 < 0.5
      blink += dt
      if (blink % 1 < 0.5 !== before) draw()
    },
  }
}
export type Logbook = ReturnType<typeof createLogbook>
