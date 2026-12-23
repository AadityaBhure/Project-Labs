/* Test 1: a few colours chosen by eye for each height of the sun. */

import { createPaintedSky } from '../shared/skies.ts'
import { show } from '../shared/viewer.ts'

show('Painted sky', createPaintedSky)
