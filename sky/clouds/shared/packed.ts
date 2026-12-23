/*
 * Lets a painter hand over colour and distance in one picture, which a tiny program then splits in two.
 *
 * Chromium on Windows makes a program that fills two pictures a second time when it is first used, and
 * everything stands still for that long: about a second for a cloud painter.
 */

import type { Gl } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'

/** What a painter needs: it ends with `hand(colour, far)`. */
export const HAND = /* glsl */ `
out uvec4 handed;
void hand(vec4 colour, vec2 far) { handed = uvec4(packHalf2x16(colour.rg), packHalf2x16(colour.ba), packHalf2x16(far), 0u); }
`

export function createSplitter(gl: Gl) {
  const program = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform highp usampler2D uHanded;
layout(location = 0) out vec4 colour;
layout(location = 1) out vec2 far;
void main() {
  uvec4 h = texelFetch(uHanded, ivec2(gl_FragCoord.xy), 0);
  colour = vec4(unpackHalf2x16(h.x), unpackHalf2x16(h.y));
  far = unpackHalf2x16(h.z);
}`)
  return {
    target(wide: number, high: number) {
      const texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, wide, high)
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST)
      const frame = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
      return { texture, frame }
    },
    /** Splits into the frame that is bound, within the viewport and scissors that are set. */
    split(from: WebGLTexture) {
      program.use()
      bindTexture(gl, 10, from)
      gl.uniform1i(program.at('uHanded'), 10)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
  }
}

export type Splitter = ReturnType<typeof createSplitter>
