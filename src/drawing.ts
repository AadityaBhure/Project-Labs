/*
 * What every moving drawing shares: a canvas that fits its place, rests while it is out of view and
 * holds still for visitors who ask for less motion, and a handle that can be dragged or moved with
 * the arrow keys.
 */

export interface Colours {
  ink: string
  stream: string
  dye: string
}

export interface Drawing {
  resize(width: number, height: number): void
  /** Moves the drawing on by this many seconds. */
  step(seconds: number): void
  draw(pen: CanvasRenderingContext2D, colours: Colours): void
  /** True if it comes to rest by itself, so visitors who want less motion can be shown the end. */
  settles?: boolean
}

export interface Stage {
  tank: HTMLElement
  /** Ends every listener when the drawing is taken away. */
  signal: AbortSignal
  /** Call after the visitor changes something. */
  changed(): void
}

/** Puts a drawing in its place; the returned function takes it away again. */
export function mount(tank: HTMLElement, make: (stage: Stage) => Drawing): () => void {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const pen = canvas.getContext('2d')
  if (!pen) return () => undefined
  tank.append(canvas)
  const over = new AbortController()
  const { signal } = over
  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  let seen = false
  let last = 0
  let next = 0

  function paint() {
    const ratio = Math.min(2, window.devicePixelRatio)
    const style = getComputedStyle(tank)
    pen!.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen!.clearRect(0, 0, tank.clientWidth, tank.clientHeight)
    pen!.lineCap = 'round'
    drawing.draw(pen!, {
      ink: style.getPropertyValue('--ink'), stream: style.getPropertyValue('--stream'), dye: style.getPropertyValue('--dye'),
    })
  }
  function changed() {
    if (still.matches && drawing.settles) for (let i = 0; i < 300; i++) drawing.step(1 / 60)
    paint()
  }
  const drawing = make({ tank, signal, changed })

  function frame(now: number) {
    if (!seen || still.matches) return
    next = requestAnimationFrame(frame)
    drawing.step(Math.min(0.05, Math.max(0, now - last) / 1000))
    last = now
    paint()
  }
  function wake() {
    cancelAnimationFrame(next)
    last = performance.now()
    next = requestAnimationFrame(frame)
  }
  const size = new ResizeObserver(() => {
    const ratio = Math.min(2, window.devicePixelRatio)
    canvas.width = Math.round(tank.clientWidth * ratio)
    canvas.height = Math.round(tank.clientHeight * ratio)
    drawing.resize(tank.clientWidth, tank.clientHeight)
    changed()
  })
  size.observe(tank)
  const view = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting
    if (seen) wake()
  })
  view.observe(tank)
  still.addEventListener('change', wake, { signal })
  window.addEventListener('theme', paint, { signal })

  return () => {
    over.abort()
    size.disconnect()
    view.disconnect()
    cancelAnimationFrame(next)
    tank.replaceChildren()
  }
}

/** Something in the drawing that can be picked up. `at` is its middle, as shares of the tank. */
export function handle({ tank, signal, changed }: Stage, label: string, at: [number, number], moved: () => void = () => undefined) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'handle'
  button.setAttribute('aria-label', `${label} Move it with the arrow keys.`)
  tank.append(button)
  let [width, height, across, down] = [1, 1, 0, 0]

  function put(x: number, y: number) {
    const [mx, my] = [across / 2 / width, down / 2 / height]
    at[0] = Math.min(1 - mx, Math.max(mx, x))
    at[1] = Math.min(1 - my, Math.max(my, y))
    Object.assign(button.style, { left: `${at[0] * width}px`, top: `${at[1] * height}px`, width: `${across}px`, height: `${down}px` })
    moved()
  }
  const move = (x: number, y: number) => {
    put(x, y)
    changed()
  }
  let held: [number, number] | null = null
  button.addEventListener('pointerdown', (e) => {
    button.setPointerCapture(e.pointerId)
    held = [e.clientX - at[0] * width, e.clientY - at[1] * height]
  }, { signal })
  button.addEventListener('pointermove', (e) => {
    if (held) move((e.clientX - held[0]) / width, (e.clientY - held[1]) / height)
  }, { signal })
  for (const end of ['pointerup', 'pointercancel']) button.addEventListener(end, () => (held = null), { signal })
  button.addEventListener('keydown', (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!way) return
    e.preventDefault()
    move(at[0] + (way[0] * 12) / width, at[1] + (way[1] * 12) / height)
  }, { signal })

  return {
    button,
    /** Fits the handle to the tank, then says where it is through `moved`. */
    fit(w: number, h: number, wide: number, high: number) {
      ;[width, height, across, down] = [w, h, wide, high]
      put(at[0], at[1])
    },
  }
}

/** Follows a pointer over the tank, from one place to the next; `left` runs when it goes. */
export function follow({ tank, signal, changed }: Stage, moved: (x: number, y: number, fromX: number, fromY: number) => void, left: () => void = () => undefined) {
  let last: [number, number] | null = null
  tank.addEventListener('pointermove', (e) => {
    const box = tank.getBoundingClientRect()
    const [x, y] = [e.clientX - box.left, e.clientY - box.top]
    if (last) {
      moved(x, y, last[0], last[1])
      changed()
    }
    last = [x, y]
  }, { signal })
  for (const end of ['pointerleave', 'pointercancel', 'pointerup']) {
    tank.addEventListener(end, () => {
      last = null
      left()
    }, { signal })
  }
}
