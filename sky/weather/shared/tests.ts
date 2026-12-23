/* The weather tests in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'everywhere', name: 'Everywhere at once', question: 'Can the whole sky turn from one weather into another without a jump?' },
  { slug: 'fronts', name: 'Weather that arrives', question: 'Is it better to see the weather coming?' },
]
export const PATH: [string, string][] = [['Sky', '/sky/'], ['Weather', '/sky/weather/']]
