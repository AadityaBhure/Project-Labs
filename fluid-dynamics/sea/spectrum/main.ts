/* Test 2: the whole wave spectrum at once, with a Fourier transform. */

import { createOcean } from '../shared/ocean.ts'
import type { SeaState } from '../shared/spectrum.ts'
import { show } from '../shared/viewer.ts'

show('Spectral sea', (context, first) => {
  let state: SeaState = first
  const scene = {
    surface: createOcean(context, state, { resolution: 256 }),
    sliders: [
      {
        label: 'Grid size', min: 7, max: 9, step: 1, value: 8, show: (power: number) => `${2 ** power} x ${2 ** power}`,
        change(power: number) {
          scene.surface.dispose()
          scene.surface = createOcean(context, state, { resolution: 2 ** power })
        },
      },
    ],
    setState(next: SeaState) {
      state = next
      scene.surface.setState(next)
    },
  }
  return scene
})
