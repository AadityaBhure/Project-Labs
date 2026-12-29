import { createHands } from '../../../aboard/switches-and-objects/shared/hands.ts'
import type { Probes } from '../../../aboard/switches-and-objects/shared/probes.ts'
import { createProbes } from '../../../aboard/switches-and-objects/shared/probes.ts'
import { loadDetailed } from '../../../aboard/the-boat/shared/model.ts'
import type { Extra } from '../../../aboard/the-boat/shared/ship.ts'
import { createDetailedShip } from '../../../aboard/the-boat/shared/ship.ts'
import { show } from '../../../aboard/walking-on-deck/shared/show.ts'
import { createEars } from '../../../sound/sounds-on-board/shared/ears.ts'
import { createMagic } from '../shared/magic.ts'
import { PATH, TESTS } from '../shared/tests.ts'

let extra: Extra | undefined
let probes: Probes
const magic = createMagic()
void show(TESTS[0].name, {
  tests: TESTS,
  path: PATH,
  looks(context) {
    const looks = magic.looks(context)
    extra = looks.extra
    return looks
  },
  async load(detail) {
    const model = await loadDetailed(detail)
    // Before the boat is built, which gives the sheets of light away.
    probes = createProbes(model)
    return {
      model,
      build(context) {
        magic.prepare()
        return createDetailedShip(context, model, detail, extra)
      },
    }
  },
  ears: (model) => createEars(model, undefined, magic.skies),
  hands: (bench) => createHands(bench, probes),
})
