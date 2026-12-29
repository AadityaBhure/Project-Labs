/* The tests of pastimes, in order. */

import type { Test } from '../../../fluid-dynamics/sea/shared/tests.ts'

export const TESTS: Test[] = [
  { slug: 'a-quiet-evening', name: 'A quiet evening', question: 'Is there enough to do on board when nothing has to be done?' },
]
export const PATH: [string, string][] = [['Aboard', '/aboard/'], ['Pastimes', '/aboard/pastimes/']]
