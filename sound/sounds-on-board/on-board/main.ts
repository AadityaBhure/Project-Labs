import { createHands } from '../../../aboard/switches-and-objects/shared/hands.ts'
import type { Probes } from '../../../aboard/switches-and-objects/shared/probes.ts'
import { createProbes } from '../../../aboard/switches-and-objects/shared/probes.ts'
import { loadDetailed } from '../../../aboard/the-boat/shared/model.ts'
import type { Extra } from '../../../aboard/the-boat/shared/ship.ts'
import { createDetailedShip } from '../../../aboard/the-boat/shared/ship.ts'
import { show } from '../../../aboard/walking-on-deck/shared/show.ts'
import { createLooks } from '../../../visuals/light-and-lens/shared/looks.ts'
import { createEars } from '../shared/ears.ts'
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
  ears: createEars,
  hands: (bench) => createHands(bench, probes),
})
