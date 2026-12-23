/*
 * The homepage drawing: ideal flow around a cylinder, from its exact solution. Every streamline
 * is a curve where y (1 - 1 / (x² + y²)) is constant, for a cylinder of radius 1. One is dyed, as
 * in a real flow tank. A still drawing, not a simulation.
 */

/** Wide enough that no screen shape crops the top or bottom. */
const HALF_WIDTH = 24
const HALF_HEIGHT = 2.7
const SPACING = 0.3

/** Height of the streamline at x that runs at height `far` a long way upstream. */
function height(x: number, far: number): number {
  let low = Math.sqrt(Math.max(0, 1 - x * x))
  let high = far + 1.2
  for (let i = 0; i < 40; i++) {
    const y = (low + high) / 2
    if (y * (1 - 1 / (x * x + y * y)) < far) low = y
    else high = y
  }
  return (low + high) / 2
}

function add(parent: SVGElement, name: string, attributes: Record<string, string>) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
  parent.append(node)
}

const drawing = document.querySelector<SVGSVGElement>('.flow')
if (drawing) {
  drawing.setAttribute('viewBox', `${-HALF_WIDTH} ${-HALF_HEIGHT} ${HALF_WIDTH * 2} ${HALF_HEIGHT * 2}`)
  drawing.setAttribute('preserveAspectRatio', 'xMidYMid slice')
  const dyed = SPACING / 2
  for (let far = dyed; height(0, far) < HALF_HEIGHT; far += SPACING) {
    for (const side of [-1, 1]) {
      let d = ''
      for (let x = -HALF_WIDTH; x <= HALF_WIDTH + 0.01; x += 0.1) {
        d += `${d ? 'L' : 'M'}${x.toFixed(2)} ${(side * height(x, far)).toFixed(3)}`
      }
      // SVG's y axis points down, so side -1 is the upper half.
      add(drawing, 'path', far === dyed && side === -1 ? { d, class: 'dyed' } : { d })
    }
  }
  add(drawing, 'circle', { r: '1' })
}
