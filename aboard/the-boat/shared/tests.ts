/* The tests of the boat itself, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'on-board', name: 'On board', question: 'How real can a wooden yacht look on an ordinary computer?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['The boat', '/aboard/the-boat/']]
