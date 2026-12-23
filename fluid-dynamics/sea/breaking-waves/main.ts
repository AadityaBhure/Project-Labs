/* Test 7: can a smooth sheet of water spill and throw spray? The same spectral sea, in a gale. */

import { createOcean } from '../shared/ocean.ts'
import { show } from '../shared/viewer.ts'

show('Breaking waves', (context, state) => {
  const surface = createOcean(context, state, { resolution: 256 })
  return {
    surface,
    tilt: -0.1,
    notes: () => ['Crests, foam and time holds the controls for curl and spray. A big wave shows both best.'],
  }
}, { wind: 16, fetch: 250_000, swellHeight: 2.5 })
