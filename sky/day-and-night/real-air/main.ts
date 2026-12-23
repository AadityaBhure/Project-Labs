/* Test 2: sunlight and moonlight followed through real air. */

import { createRealSky } from '../shared/skies.ts'
import { show } from '../shared/viewer.ts'

show('Real air', createRealSky)
