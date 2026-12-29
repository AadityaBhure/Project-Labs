/* Water over the eyes: foam at first, then a sheet that runs off, after a fall into the sea or a wave in the face. */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { View } from '../../../fluid-dynamics/sea/shared/water.ts'

export function createEyes(context: Context) {
  const { gl } = context
  let program: Program | null = null
  /** 1 when the eyes are full of water, 0 when they are clear, and which water it is. */
  let wet = 0
  let seed = 0
  const start = () => (program ??= createProgram(gl, FULLSCREEN, /* glsl */ `
uniform vec4 uSheet;     // how much, seed, width over height, height in pixels
out vec4 colour;
${lightOf(context).glsl}
float drift(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
void main() {
  vec2 at = gl_FragCoord.xy / uSheet.w;
  float gone = 1.0 - uSheet.x;
  // Foam rises past the eyes while they come up, in lumps and in small bubbles.
  vec2 up = vec2(uSheet.y, uSheet.y * 0.7 - gone * 1.6);
  vec2 p = at * 2.3 + up;
  p += 0.5 * vec2(drift(p * 1.4 + 9.0), drift(p * 1.4 - 4.0));
  float lumps = 0.55 * drift(p) + 0.3 * drift(p * 2.3 + 5.0) + 0.15 * drift(p * 5.1 - 2.0);
  float fine = 0.6 * drift(p * 17.0) + 0.4 * drift(p * 41.0 + 3.0);
  // The water falls off from the top, as a soft uneven edge, and leaves a film that clears.
  float edge = 1.45 - 2.1 * smoothstep(0.12, 0.75, gone) + 0.9 * (lumps - 0.5);
  float sheet = smoothstep(-0.16, 0.2, edge - at.y);
  float foam = smoothstep(0.42 * gone * 2.0, 0.42 * gone * 2.0 + 0.45, lumps * 0.8 + fine * 0.25) * smoothstep(0.62, 0.2, gone);
  float film = 0.16 * smoothstep(0.35, 0.7, lumps) * smoothstep(1.0, 0.55, gone);
  vec3 light = 0.6 * SKYLIGHT + 0.4 * SUNSHINE;
  vec3 c = mix(vec3(0.05, 0.14, 0.155), vec3(0.58, 0.67, 0.7) * (0.72 + 0.4 * fine), foam) * light;
  colour = vec4(finish(c), max(film, sheet * mix(0.42, 0.97, foam)));
}`))
  return {
    prepare: () => void start(),
    get wet() { return wet },
    /** 0 to 1. */
    fill(much: number) {
      if (much <= wet) return
      wet = much
      seed = Math.random() * 40
    },
    clear: () => (wet = 0),
    draw(view: View, dt: number) {
      if (wet <= 0) return
      const p = start()
      gl.disable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      p.use()
      lightOf(context).bind(p)
      gl.uniform4f(p.at('uSheet'), wet, seed, view.width / view.height, view.height)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disable(gl.BLEND)
      gl.depthMask(true)
      gl.enable(gl.DEPTH_TEST)
      wet = Math.max(0, wet - dt / 1.5)
    },
  }
}
