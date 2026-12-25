import { createLooks } from '../../../visuals/light-and-lens/shared/looks.ts'
import { loadDetailed } from '../../the-boat/shared/model.ts'
import type { Extra } from '../../the-boat/shared/ship.ts'
import { createDetailedShip } from '../../the-boat/shared/ship.ts'
import { show } from '../../walking-on-deck/shared/show.ts'
import { createHands } from '../shared/hands.ts'
import type { Probes } from '../shared/probes.ts'
import { createProbes } from '../shared/probes.ts'
import { PATH, TESTS } from '../shared/tests.ts'

let extra: Extra | undefined
let probes: Probes
void show(TESTS[0].name, {
  tests: TESTS,
  path: PATH,
  looks(context) {
    const looks = createLooks(context)
    extra = looks.extra
    // The finish is only here to look good; its switches have a test of their own.
    return { ...looks, controls() {}, key: undefined, keys: [] }
  },
  async load(detail) {
    const model = await loadDetailed(detail)
    // Before the boat is built, which gives the sheets of light away.
    probes = createProbes(model)
    return { model, build: (context) => createDetailedShip(context, model, detail, extra) }
  },
  hands: (bench) => createHands(bench, probes),
})
