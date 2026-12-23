/* Test 1: how good is the cheap way? */

import { REFERENCE } from '../shared/spectrum.ts'
import { createSummed } from '../shared/summed.ts'
import { show } from '../shared/viewer.ts'

show('Summed waves', (context) => {
  let state = REFERENCE
  const scene = {
    surface: createSummed(context, state, 32),
    sliders: [
      {
        label: 'Number of waves', min: 8, max: 128, step: 8, value: 32,
        change(count: number) {
          scene.surface = createSummed(context, state, count)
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
