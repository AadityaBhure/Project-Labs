/* The final technique: every winner from the other tests, working together. */

import { createBoat } from '../shared/boat.ts'
import { createBow } from '../shared/bow.ts'
import { createOcean } from '../shared/ocean.ts'
import type { SeaState } from '../shared/spectrum.ts'
import { createSpray } from '../shared/spray.ts'
import { phone, show } from '../shared/viewer.ts'
import { createWake } from '../shared/wake.ts'

/** Best first. A device that cannot hold 60 frames a second moves down the list. */
const LEVELS = [
  { name: 'full', sea: 256, wake: 512 },
  { name: 'lighter wake', sea: 256, wake: 256 },
  { name: 'light', sea: 128, wake: 256 },
]

show('The combined sea', (context, first) => {
  let state: SeaState = first
  let level = phone ? 2 : 0
  let surface = createOcean(context, state, { resolution: LEVELS[level].sea })
  let wake = createWake(context, 'real', LEVELS[level].wake, 128)
  const bow = createBow(context)
  const spray = createSpray(context, phone ? 3000 : 16000)
  const boat = createBoat(context, { speed: 4, keys: true })
  boat.heading = 0.5
  let lift = 0

  function setLevel(next: number) {
    const from = LEVELS[level]
    const to = LEVELS[next]
    level = next
    if (to.sea !== from.sea) {
      surface.dispose()
      surface = createOcean(context, state, { resolution: to.sea })
    }
    if (to.wake !== from.wake) {
      wake.dispose()
      wake = createWake(context, 'real', to.wake, 128)
    }
  }

  return {
    boat,
    get surface() {
      return surface
    },
    tilt: -0.2,
    setState(next) {
      state = next
      surface.setState(next)
    },
    lighten() {
      if (level === LEVELS.length - 1) return false
      setLevel(level + 1)
      return true
    },
    simulate(t, dt) {
      boat.update(surface, t, dt, state.gravity)
      bow.update(boat, t, dt, state.gravity, (x, z) => surface.height(x, z, t))
      spray.emit(bow, t, dt)
      lift += (boat.y - lift) * (1 - Math.exp(-dt * 1.5))
      const { hull } = boat
      return wake.step(dt, hull, [hull.x - hull.dx * 25, hull.z - hull.dz * 25], state)
    },
    follow: () => ({ at: [boat.hull.x, lift + 1.6, boat.hull.z], distance: 19, yaw: boat.heading + 0.7 }),
    draw: (view) => boat.draw(view),
    after(view, t) {
      bow.draw(view, t)
      spray.draw(view, t, [Math.cos(state.windAngle) * state.wind * 0.6, Math.sin(state.windAngle) * state.wind * 0.6])
    },
    ahead: (s) => [boat.hull.x + boat.hull.dx * boat.hull.speed * s, boat.hull.z + boat.hull.dz * boat.hull.speed * s],
    sliders: [{ label: 'Boat speed', min: 0, max: 7.5, step: 0.5, value: 4, unit: 'm/s', change: (v) => { boat.cruise = v; boat.auto = true } }],
    tap: (x, z) => wake.tap(x, z),
    help: 'Steer with the arrow keys or WASD. Drag to look around, scroll to zoom, click the water for a ripple.',
    notes: () => [`Detail: ${LEVELS[level].name}`],
  }
})
