/* Test 4: what does it take for the water to answer back? A calm sea, so the wake is easy to see. */

import { createBoat } from '../shared/boat.ts'
import { createOcean } from '../shared/ocean.ts'
import { REFERENCE } from '../shared/spectrum.ts'
import { show } from '../shared/viewer.ts'
import type { WakeKind } from '../shared/wake.ts'
import { createWake } from '../shared/wake.ts'

show('Wakes and ripples', (context) => {
  const calm = { ...REFERENCE, wind: 3, fetch: 8000, swellHeight: 0.15 }
  const surface = createOcean(context, calm, { resolution: 256 })
  let wind = 3
  let kind: WakeKind = 'real'
  let N = 512
  let wake = createWake(context, kind, N, 128)
  const boat = createBoat(context, { speed: 5, keys: true })
  const rebuild = () => {
    wake.dispose()
    wake = createWake(context, kind, N, 128)
  }
  return {
    surface,
    tilt: -0.55,
    toggles: [{ label: 'True deep-water waves', on: true, change(on) { kind = on ? 'real' : 'simple'; rebuild() } }],
    sliders: [{ label: 'Wake grid (256, 512, 1024)', min: 8, max: 10, step: 1, value: 9, change(p) { N = 2 ** p; rebuild() } }],
    wind: () => wind,
    setState(s) {
      wind = Math.max(2, s.wind - 6)
      surface.setState({ ...calm, wind, swellHeight: s.swellHeight * 0.06 })
    },
    simulate(t, dt) {
      boat.update(surface, t, dt)
      const { hull } = boat
      return wake.step(dt, hull, [hull.x - hull.dx * 25, hull.z - hull.dz * 25])
    },
    follow: () => ({ at: [boat.hull.x - boat.hull.dx * 6, 0, boat.hull.z - boat.hull.dz * 6], distance: 34, yaw: boat.heading + 0.5 }),
    draw: (view) => boat.draw(view),
    tap: (x, z) => wake.tap(x, z),
    notes: () => [`Wake ${N} x ${N}, ${wake.passes} passes, ${(wake.memory / 1e6).toFixed(1)} MB`, 'Steer with the arrow keys or WASD. Click the water for a ripple.'],
  }
})
