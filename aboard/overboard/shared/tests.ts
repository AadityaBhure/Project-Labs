/* The tests of falling overboard, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'over-the-side', name: 'Over the side', question: 'Can you go over the side, and get back on board by yourself?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['Overboard', '/aboard/overboard/']]
