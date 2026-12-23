/* Test 7: can a smooth sheet of water spill and throw spray? The same spectral sea, in a gale. */

import { createOcean } from '../shared/ocean.ts'
import { show } from '../shared/viewer.ts'

show('Breaking waves', (context, state) => {
  const surface = createOcean(context, state, { resolution: 256 })
  return {
    surface,
    tilt: -0.1,
    help: 'Drag to look around. A big wave shows breaking best; curl and spray are under Crests, foam and time.',
  }
}, { wind: 16, fetch: 250_000, swellHeight: 2.5 })
