/* Test 4: what does it take for the water to answer back? A calm sea, so the wake is easy to see. */

import { createBoat } from '../shared/boat.ts'
import { createOcean } from '../shared/ocean.ts'
import type { SeaState } from '../shared/spectrum.ts'
import { show } from '../shared/viewer.ts'
import type { WakeKind } from '../shared/wake.ts'
import { createWake } from '../shared/wake.ts'

show('Wakes and ripples', (context, first) => {
  let state: SeaState = first
  const surface = createOcean(context, state, { resolution: 256 })
  let kind: WakeKind = 'real'
  let N = 512
  let wake = createWake(context, kind, N, 128)
  const boat = createBoat(context, { speed: 5, keys: true })
  const rebuild = () => {
    wake.dispose()
    wake = createWake(context, kind, N, 128)
  }
  return {
    boat,
    surface,
    tilt: -0.55,
    toggles: [{ label: 'True wave speeds', on: true, change(on) { kind = on ? 'real' : 'simple'; rebuild() } }],
    sliders: [{ label: 'Wake grid', min: 8, max: 10, step: 1, value: 9, show: (p) => `${2 ** p} x ${2 ** p}`, change(p) { N = 2 ** p; rebuild() } }],
    setState(next) {
      state = next
      surface.setState(next)
    },
    simulate(t, dt) {
      boat.update(surface, t, dt, state.gravity)
      const { hull } = boat
      return wake.step(dt, hull, [hull.x - hull.dx * 25, hull.z - hull.dz * 25], state)
    },
    follow: () => ({ at: [boat.hull.x - boat.hull.dx * 6, 0, boat.hull.z - boat.hull.dz * 6], distance: 34, yaw: boat.heading + 0.5 }),
    ahead: (s) => [boat.hull.x + boat.hull.dx * boat.hull.speed * s, boat.hull.z + boat.hull.dz * boat.hull.speed * s],
    draw: (view) => boat.draw(view),
    tap: (x, z) => wake.tap(x, z),
    notes: () => [`Wake ${N} x ${N}, ${wake.passes} passes, ${(wake.memory / 1e6).toFixed(1)} MB`],
    help: 'Steer with the arrow keys or WASD. Drag to look around, scroll to zoom, click the water for a ripple.',
  }
}, { wind: 3, fetch: 8000, swellHeight: 0.15 })
