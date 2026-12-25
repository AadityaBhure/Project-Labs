import { show } from '../../walking-on-deck/shared/show.ts'
import { loadDetailed } from '../shared/model.ts'
import { createDetailedShip } from '../shared/ship.ts'
import { PATH, TESTS } from '../shared/tests.ts'

void show('On board', {
  tests: TESTS,
  path: PATH,
  async load(detail) {
    const model = await loadDetailed(detail)
    return { model, build: (context) => createDetailedShip(context, model, detail) }
  },
})
