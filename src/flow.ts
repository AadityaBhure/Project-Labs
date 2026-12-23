/*
 * The drawings: thin lines of water, one of them dyed, as in a real flow tank. Both follow
 * exact solutions and both are drawn, not simulated.
 *
 * "stone" is ideal flow around a cylinder. Every streamline is a curve where y (1 - 1 / (x² + y²))
 * is constant, for a cylinder of radius 1. The marks are let go in straight columns and drift at the
 * local speed, so they show where the water hurries and where it waits. The stone can be moved.
 *
 * "wave" is Gerstner's wave. Every drop moves in a circle, and the circles shrink with depth.
 */

import type { Drawing, Stage } from './drawing.ts'
import { handle, mount } from './drawing.ts'

const SPACING = 14
/** Pixels a second, far from the stone. */
const SPEED = 46
const COLUMNS = 92

/** Height of the streamline at x that runs at height `far` a long way upstream. */
function height(x: number, far: number): number {
  let low = Math.sqrt(Math.max(0, 1 - x * x))
  let high = far + 1.2
  for (let i = 0; i < 24; i++) {
    const y = (low + high) / 2
    if (y * (1 - 1 / (x * x + y * y)) < far) low = y
    else high = y
  }
  return (low + high) / 2
}

/** Speed of the water at a point, where 1 is the speed far away. */
function speed(x: number, y: number): number {
  const r2 = x * x + y * y
  const across = 1 - (x * x - y * y) / (r2 * r2)
  const up = (-2 * x * y) / (r2 * r2)
  return Math.max(0.04, Math.hypot(across, up))
}

function stone(stage: Stage): Drawing {
  /** Place of the stone, as shares of the tank. */
  const at: [number, number] = [0.64, 0.52]
  const grip = handle(stage, 'Stone in the stream.', at, rebuild)
  let seconds = 1
  let [width, high, radius] = [1, 1, 1]
  let lines: { path: Path2D; dyed: boolean; x: number[]; y: number[]; time: number[] }[] = []

  function rebuild() {
    const [cx, cy] = [at[0] * width, at[1] * high]
    lines = []
    const count = Math.ceil(high / SPACING)
    const dyed = Math.round(count * 0.48)
    for (let i = 0; i < count; i++) {
      const far = ((i + 0.5) * SPACING - cy) / radius
      const side = far < 0 ? -1 : 1
      const path = new Path2D()
      const line = { path, dyed: i === dyed, x: [] as number[], y: [] as number[], time: [] as number[] }
      let time = 0
      for (let x = -SPACING; x <= width + SPACING; ) {
        const from = (x - cx) / radius
        const y = height(from, Math.max(0.03, Math.abs(far)))
        const last = line.x.length - 1
        if (last >= 0) {
          const step = Math.hypot(x - line.x[last], cy + side * y * radius - line.y[last])
          time += step / (SPEED * speed(from, y))
        }
        line.x.push(x)
        line.y.push(cy + side * y * radius)
        line.time.push(time)
        if (last < 0) path.moveTo(x, line.y[0])
        else path.lineTo(x, line.y[last + 1])
        x += Math.abs(from) < 3 ? 2 : 10
      }
      lines.push(line)
    }
  }

  return {
    resize(w, h) {
      ;[width, high, radius] = [w, h, h / 5.6]
      grip.fit(w, h, radius * 2, radius * 2)
    },
    step: (time) => void (seconds += time),
    draw(pen, { ink, stream, dye }) {
      for (const line of lines) {
        pen.strokeStyle = line.dyed ? dye : stream
        pen.lineWidth = line.dyed ? 3 : 1
        pen.stroke(line.path)
      }
      pen.strokeStyle = ink
      pen.lineWidth = 1.75
      pen.beginPath()
      const every = COLUMNS / SPEED
      for (const { dyed, x, y, time } of lines) {
        if (dyed) continue
        let i = 1
        for (let age = seconds % every; age < time[time.length - 1]; age += every) {
          while (time[i] < age) i++
          const part = (age - time[i - 1]) / (time[i] - time[i - 1])
          const [dx, dy] = [x[i] - x[i - 1], y[i] - y[i - 1]]
          const long = Math.hypot(dx, dy) || 1
          const [px, py] = [x[i - 1] + dx * part, y[i - 1] + dy * part]
          pen.moveTo(px - (dx / long) * 2.5, py - (dy / long) * 2.5)
          pen.lineTo(px + (dx / long) * 2.5, py + (dy / long) * 2.5)
        }
      }
      pen.stroke()
    },
  }
}

function wave(): Drawing {
  let seconds = 1
  let [width, high] = [1, 1]
  return {
    resize(w, h) {
      ;[width, high] = [w, h]
    },
    step: (time) => void (seconds += time),
    draw(pen, { ink, stream, dye }) {
      const long = Math.max(260, Math.min(460, width * 0.3))
      const k = (2 * Math.PI) / long
      // Just short of the height at which this wave would turn sharp and break.
      const size = 0.62 / k
      const turn = seconds * 1.15
      const top = size + 6
      /** Where the drop that rests at (x, depth) is now. */
      const drop = (x: number, depth: number): [number, number] => {
        const r = size * Math.exp(-k * depth)
        return [x + r * Math.sin(turn - k * x), top + depth - r * Math.cos(turn - k * x)]
      }
      const depths: number[] = []
      for (let d = 0; d < high; d += SPACING) depths.push(d)
      for (const depth of depths) {
        pen.beginPath()
        for (let x = -long / 2; x <= width + long / 2; x += 6) pen.lineTo(...drop(x, depth))
        pen.strokeStyle = depth ? stream : dye
        pen.lineWidth = depth ? 1 : 3
        pen.stroke()
      }
      pen.fillStyle = ink
      for (let x = -46; x < width + 92; x += 46) {
        for (const depth of depths.slice(1)) {
          pen.beginPath()
          pen.arc(...drop(x, depth), 1.5, 0, 2 * Math.PI)
          pen.fill()
        }
      }
    },
  }
}

for (const tank of document.querySelectorAll<HTMLElement>('.flow')) mount(tank, tank.dataset.flow === 'wave' ? wave : stone)
