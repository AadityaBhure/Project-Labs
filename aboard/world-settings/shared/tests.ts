/* The tests of changing the world, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'your-world', name: 'Your world', question: 'Can you make the sea, the sky and the hour your own while you are on board?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['World settings', '/aboard/world-settings/']]
