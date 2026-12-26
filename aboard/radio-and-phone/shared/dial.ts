/* The dial of the radio, drawn anew when the needle moves or the light behind it comes up. */

import type { Live } from '../../the-boat/shared/ship.ts'
import type { Receiver } from './receiver.ts'
import { HIGH, LOW, STATIONS } from './stations.ts'

const [WIDE, TALL] = [1024, 247]
const [FROM, TO] = [46, 978]
const place = (at: number) => FROM + ((TO - FROM) * (at - LOW)) / (HIGH - LOW)

export function createDial(receiver: Receiver) {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDE, height: TALL })
  const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
  const live: Live = { canvas, changed: true, shines: 0 }
  const font = getComputedStyle(document.body).fontFamily

  function draw() {
    const glow = receiver.warm
    const back = c.createRadialGradient(WIDE / 2, TALL * 1.1, 40, WIDE / 2, TALL * 0.6, WIDE * 0.6)
    back.addColorStop(0, glow > 0 ? `rgb(${37 + 70 * glow} ${33 + 42 * glow} ${28 + 10 * glow})` : '#25211c')
    back.addColorStop(1, '#25211c')
    c.fillStyle = back
    c.fillRect(0, 0, WIDE, TALL)
    c.strokeStyle = c.fillStyle = '#f3d9a0'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(FROM, 172)
    c.lineTo(TO, 172)
    for (let i = 0; i <= 40; i++) {
      const x = place(LOW + i / 2)
      c.moveTo(x, 172)
      c.lineTo(x, i % 4 ? 162 : 150)
    }
    c.stroke()
    c.textAlign = 'center'
    c.font = `600 28px ${font}`
    for (let f = LOW; f <= HIGH; f += 2) c.fillText(String(f), place(f), 212)
    c.font = `650 29px ${font}`
    c.fontStretch = 'condensed'
    STATIONS.forEach((s, i) => {
      const [x, y] = [place(s.at), 46 + 38 * (i % 3)]
      c.fillStyle = s.url ? '#f7ead0' : '#f0b3a0'
      const half = c.measureText(s.short).width / 2
      c.fillText(s.short, Math.min(WIDE - half - 12, Math.max(half + 12, x)), y)
      c.fillRect(x - 1, 134, 3, 12)
    })
    c.fontStretch = 'normal'
    const x = place(receiver.at)
    c.fillStyle = 'rgb(0 0 0 / 45%)'
    c.fillRect(x, 14, 9, TALL - 28)
    c.fillStyle = '#f2553d'
    c.fillRect(x - 3, 10, 6, TALL - 20)
    live.changed = true
  }

  return {
    live,
    step() {
      live.shines = 1.15 * receiver.warm ** 2
      if (receiver.changed) draw()
    },
  }
}
