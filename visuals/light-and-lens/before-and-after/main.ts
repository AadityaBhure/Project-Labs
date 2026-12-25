import { loadDetailed } from '../../../aboard/the-boat/shared/model.ts'
import type { Extra } from '../../../aboard/the-boat/shared/ship.ts'
import { createDetailedShip } from '../../../aboard/the-boat/shared/ship.ts'
import { show } from '../../../aboard/walking-on-deck/shared/show.ts'
import { createLooks } from '../shared/looks.ts'
import { PATH, TESTS } from '../shared/tests.ts'

let extra: Extra | undefined
void show(TESTS[0].name, {
  tests: TESTS,
  path: PATH,
  looks(context) {
    const looks = createLooks(context)
    extra = looks.extra
    return looks
  },
  async load(detail) {
    const model = await loadDetailed(detail)
    return { model, build: (context) => createDetailedShip(context, model, detail, extra) }
  },
})
