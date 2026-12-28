import { createEars } from '../../../sound/sounds-on-board/shared/ears.ts'
import { createLooks } from '../../../visuals/light-and-lens/shared/looks.ts'
import type { Probes } from '../../switches-and-objects/shared/probes.ts'
import { createProbes } from '../../switches-and-objects/shared/probes.ts'
import { loadDetailed } from '../../the-boat/shared/model.ts'
import type { Extra } from '../../the-boat/shared/ship.ts'
import { createDetailedShip } from '../../the-boat/shared/ship.ts'
import { show } from '../../walking-on-deck/shared/show.ts'
import { createMusic } from '../shared/music.ts'
import { PATH, TESTS } from '../shared/tests.ts'

let extra: Extra | undefined
let probes: Probes
// Its screens are drawn with the page's own letters, so those have to be there first.
await Promise.allSettled([450, 600, 700].map((weight) => document.fonts.load(`${weight} 20px "Archivo Variable"`)))
const music = createMusic()
void show(TESTS[0].name, {
  tests: TESTS,
  path: PATH,
  looks(context) {
    const looks = createLooks(context)
    extra = { ...looks.extra, live: music.live, tv: music.tv(context, looks) }
    const prepare: typeof looks.prepare = (moment) => {
      looks.prepare(moment)
      music.look(moment.view.halfAngle, looks.drawn)
    }
    // The finish is only here to look good; its switches have a test of their own.
    return { ...looks, prepare, controls() {}, key: undefined, keys: [] }
  },
  async load(detail) {
    const model = await loadDetailed(detail)
    // Before the boat is built, which gives the sheets of light away.
    probes = createProbes(model)
    return { model, build: (context) => createDetailedShip(context, model, detail, extra) }
  },
  ears: (model) => createEars(model, music.band),
  hands: (bench) => music.hands(bench, probes),
})
