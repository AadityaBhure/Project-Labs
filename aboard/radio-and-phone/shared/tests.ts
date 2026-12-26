/* The tests of radio and phone, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'music-on-board', name: 'Music on board', question: 'Can you play the music you like on board, from things you can touch?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['Radio and phone', '/aboard/radio-and-phone/']]
