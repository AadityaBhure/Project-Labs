/* The sky tests in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'painted', name: 'Painted sky', question: 'How far do a few well-chosen colours go?' },
  { slug: 'real-air', name: 'Real air', question: 'Can real air colour a whole day and night by itself?' },
]
export const PATH: [string, string][] = [['Sky', '/sky/'], ['Day and night', '/sky/day-and-night/']]
