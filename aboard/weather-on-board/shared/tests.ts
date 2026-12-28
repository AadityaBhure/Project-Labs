/* The tests of weather on board, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'rain-and-shine', name: 'Rain and shine', question: 'Does the weather reach everything on board, and stop at the door?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['Weather on board', '/aboard/weather-on-board/']]
