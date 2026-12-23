/* The night sky tests in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'names', name: 'Names in the sky', question: 'Is it easier when every star tells you its name?' },
  { slug: 'telescope', name: 'Through the telescope', question: 'Is it calmer to leave the sky alone until you look through a telescope?' },
]
export const PATH: [string, string][] = [['Sky', '/sky/'], ['Night sky', '/sky/night-sky/']]
