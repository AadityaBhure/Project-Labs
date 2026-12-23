/* Test 2: the whole wave spectrum at once, with a Fourier transform. */

import { createOcean } from '../shared/ocean.ts'
import { REFERENCE } from '../shared/spectrum.ts'
import { show } from '../shared/viewer.ts'

show('Spectral sea', (context) => {
  let state = REFERENCE
  const scene = {
    surface: createOcean(context, state, { resolution: 256 }),
    sliders: [
      {
        label: 'Grid size (128, 256, 512)', min: 7, max: 9, step: 1, value: 8,
        change(power: number) {
          scene.surface.dispose()
          scene.surface = createOcean(context, state, { resolution: 2 ** power })
        },
      },
    ],
    setState(next: typeof state) {
      state = next
      scene.surface.setState(next)
    },
  }
  return scene
})
