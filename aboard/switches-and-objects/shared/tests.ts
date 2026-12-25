/* The tests of switches and objects, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'hands-on', name: 'Hands on', question: 'Does everything on board move, slide and fall as it would at sea?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['Switches and objects', '/aboard/switches-and-objects/']]
