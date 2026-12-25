/* The tests of the sounds on board, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'on-board', name: 'On board', question: 'Can you tell with your eyes shut where you are on the boat, and what she is doing?' },
  { slug: 'engine-room', name: 'Engine room', question: 'Can an engine be made of what happens inside it, instead of recordings?' },
  { slug: 'materials', name: 'Materials', question: 'Do things sound like what they are made of, and like what they land on?' },
  { slug: 'shared-tab', name: 'Shared tab', question: 'Can music from another tab, such as Spotify, play from a speaker on board?' },
]
export const PATH: [string, string][] = [['Sound', '/sound/'], ['Sounds on board', '/sound/sounds-on-board/']]
