/* The tests of walking on board, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'simple-boat', name: 'Simple boat', question: 'Does it feel right to walk around a moving boat and use what is on it?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['Walking on deck', '/aboard/walking-on-deck/']]
