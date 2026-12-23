/* The cloud tests in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'flat', name: 'Flat clouds', question: 'How good can clouds look without any thickness?' },
  { slug: 'volumetric', name: 'Volumetric clouds', question: 'What does it take for clouds to have a real inside?' },
]
export const PATH: [string, string][] = [['Sky', '/sky/'], ['Clouds', '/sky/clouds/']]
