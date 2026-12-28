/* The tests of fishing, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'a-line-out', name: 'A line out', question: 'Is it worth sitting still for a fish?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['Fishing', '/aboard/fishing/']]
