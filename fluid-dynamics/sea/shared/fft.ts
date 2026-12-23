/*
 * Fast Fourier transform on the graphics card with ordinary drawing passes (Stockham's ordering,
 * four values combined per pass). Several N x N grids can sit side by side in one wide target, and
 * each RGBA texture carries two complex numbers.
 */

import type { Context, Program, Target } from './gl.ts'
import { FULLSCREEN, bindTexture, createProgram, createTarget } from './gl.ts'

const fragment = (radix: number, textures: number) => /* glsl */ `
uniform sampler2D uFrom[${textures}];
uniform int uN;
uniform int uSpan;    // size of the pieces already transformed
uniform bool uAcross;
uniform float uSign;  // +1 inverse, -1 forward
${Array.from({ length: textures }, (_, i) => `layout(location = ${i}) out vec4 to${i};`).join('\n')}

vec4 turn(vec4 v, vec2 w) {
  return vec4(v.x * w.x - v.y * w.y, v.x * w.y + v.y * w.x, v.z * w.x - v.w * w.y, v.z * w.y + v.w * w.x);
}

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  int grid = here.x / uN;
  int i = uAcross ? here.x - grid * uN : here.y;
  int whole = uSpan * ${radix};
  int from = (i / whole) * uSpan + i % uSpan;
  float angle = uSign * 6.28318530718 * float(i % whole) / float(whole);
  ${Array.from({ length: textures }, (_, t) => `to${t} = vec4(0.0);`).join(' ')}
  for (int j = 0; j < ${radix}; j++) {
    int at = from + j * (uN / ${radix});
    ivec2 cell = uAcross ? ivec2(at + grid * uN, here.y) : ivec2(here.x, at);
    vec2 w = vec2(cos(angle * float(j)), sin(angle * float(j)));
    ${Array.from({ length: textures }, (_, t) => `to${t} += turn(texelFetch(uFrom[${t}], cell, 0), w);`).join('\n    ')}
  }
}`

export interface Fft {
  /** Draw the input into either of these. The result always ends in the one it started from. */
  targets: [Target, Target]
  run(direction: 'forward' | 'inverse', from?: 0 | 1): Target
  passes: number
  dispose(): void
}

export function createFft(context: Context, N: number, grids: number, textures: number, format: number, largestRadix = 4): Fft {
  const { gl } = context
  const steps: { radix: number; span: number }[] = []
  let span = 1
  while (span < N) {
    // An odd power of two needs a single halving step to make up the difference.
    const radix = largestRadix === 4 && Math.log2(N / span) % 2 === 0 ? 4 : 2
    steps.push({ radix, span })
    span *= radix
  }
  const programs = new Map<number, Program>()
  for (const { radix } of steps) if (!programs.has(radix)) programs.set(radix, createProgram(gl, FULLSCREEN, fragment(radix, textures)))
  const targets: [Target, Target] = [createTarget(gl, N * grids, N, format, textures), createTarget(gl, N * grids, N, format, textures)]

  return {
    targets,
    passes: steps.length * 2,
    run(direction, from = 0) {
      let at: number = from
      gl.viewport(0, 0, N * grids, N)
      for (const across of [1, 0]) {
        for (const { radix, span } of steps) {
          const program = programs.get(radix)!
          program.use()
          gl.uniform1iv(program.at('uFrom'), Array.from({ length: textures }, (_, i) => i))
          gl.uniform1i(program.at('uN'), N)
          gl.uniform1i(program.at('uSpan'), span)
          gl.uniform1i(program.at('uAcross'), across)
          gl.uniform1f(program.at('uSign'), direction === 'inverse' ? 1 : -1)
          targets[at].textures.forEach((t, i) => bindTexture(gl, i, t))
          at = 1 - at
          gl.bindFramebuffer(gl.FRAMEBUFFER, targets[at].frame)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
      }
      return targets[at]
    },
    dispose() {
      programs.forEach((p) => p.dispose())
      targets.forEach((t) => t.dispose())
    },
  }
}
