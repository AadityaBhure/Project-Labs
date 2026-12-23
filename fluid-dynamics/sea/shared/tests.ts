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

/** Where the visitor is, what this test asks, and the way to the tests on either side. */
export function signs(name: string): string {
  const at = TESTS.findIndex((test) => test.name === name)
  const link = (i: number, word: string) => (TESTS[i] ? `<a href="/fluid-dynamics/sea/${TESTS[i].slug}/"><span>${word}</span> ${TESTS[i].name}</a>` : '')
  return `
  <header>
    <nav aria-label="Where you are"><a href="/">Labs</a><a href="/fluid-dynamics/">Fluid Dynamics</a><a href="/fluid-dynamics/sea/">Sea</a></nav>
    <h1>${name}</h1>
    <p>${TESTS[at].question}</p>
  </header>
  <nav class="others" aria-label="Other tests">${link(at - 1, 'Previous')}${link(at + 1, 'Next')}</nav>`
}
