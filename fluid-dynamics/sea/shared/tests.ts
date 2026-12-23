/* The sea tests in order, and the signs that each one shows on screen. */

const TESTS = [
  { slug: 'summed-waves', name: 'Summed waves', question: 'How good is the cheap way?' },
  { slug: 'spectrum', name: 'Spectral sea', question: 'What does the whole wave spectrum look like, and cost?' },
  { slug: 'spectrum-webgpu', name: 'Spectral sea on WebGPU', question: 'Is the newer graphics system worth it?' },
  { slug: 'breaking-waves', name: 'Breaking waves', question: 'Can a smooth sheet of water spill and throw spray?' },
  { slug: 'wake', name: 'Wakes and ripples', question: 'What does it take for the water to answer back?' },
  { slug: 'combined', name: 'The combined sea', question: 'Do the winners work together?' },
  { slug: 'benchmark', name: 'Benchmark', question: 'How fast is each one on the device you are using?' },
]

export interface Test {
  slug: string
  name: string
  question: string
}

/**
 * Where the visitor is, what this test asks, and the way to the tests on either side.
 * `path` is the way down from Labs: each page's name and address, the project last.
 */
export function signs(name: string, tests: Test[] = TESTS, path: [string, string][] = [['Fluid Dynamics', '/fluid-dynamics/'], ['Sea', '/fluid-dynamics/sea/']]): string {
  const at = tests.findIndex((test) => test.name === name)
  const home = path[path.length - 1][1]
  const link = (i: number, word: string) => (tests[i] ? `<a href="${home}${tests[i].slug}/"><span>${word}</span> ${tests[i].name}</a>` : '')
  return `
  <header>
    <nav aria-label="Where you are"><a href="/">Labs</a>${path.map(([page, address]) => `<a href="${address}">${page}</a>`).join('')}</nav>
    <h1>${name}</h1>
    <p>${tests[at].question}</p>
  </header>
  <nav class="others" aria-label="Other tests">${link(at - 1, 'Previous')}${link(at + 1, 'Next')}</nav>`
}
