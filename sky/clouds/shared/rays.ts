/*
 * Sunrays: haze in the air under the clouds, lit where the sun comes through gaps and dark where it does not.
 *
 * Sunlight comes from one direction, so whether a place under the clouds is lit can be read from the shadows
 * the clouds cast on the sea: follow the light on from there until it lands. Each ray is a few looks at that
 * small picture and never goes through the clouds again. Long steps look at blurred copies of it, which
 * leaves neither stripes nor grain. One picture holds the rays of the whole sky, for the eye and for the sea.
 */

import type { Gl } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'

export const RAYS = { wide: 512, high: 128, steps: 24 }
/** Side of the picture of shadows, in pixels. */
const SHADOWS = 256
/** The furthest haze that is looked at, in kilometres. */
const FURTHEST = 45

export interface Shining {
  /** Towards the sun or moon, and the light that comes from there, as shown. */
  lamp: number[]
  beam: number[]
  /** Height of the lowest clouds, in kilometres. */
  under: number
  /** Light that haze takes away in a kilometre near the sea. */
  haze: number
}

export function createRays(gl: Gl, frame: WebGLFramebuffer, shadowed: number) {
  const program = createProgram(gl, FULLSCREEN, /* glsl */ `
uniform sampler2D uShade;
uniform vec3 uLamp;
uniform vec3 uBeam;
uniform vec2 uAir;     // height of the lowest clouds, thickness of the haze
out vec4 colour;
float lobe(float g, float c) { return 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
void main() {
  float round = (gl_FragCoord.x / ${RAYS.wide}.0) * 6.28318530718;
  float row = (gl_FragCoord.y - 0.5) / ${RAYS.high - 1}.0;
  float rise = row * row * 1.57079632679;
  vec3 d = vec3(cos(rise) * sin(round), sin(rise), -cos(rise) * cos(round));
  vec3 l = normalize(vec3(uLamp.x, max(uLamp.y, 0.012), uLamp.z));
  float b = 6360.0 * d.y;
  float end = min(-b + sqrt(b * b + 12720.0 * uAir.x), ${FURTHEST}.0);
  // How fast the place where the light lands moves along the way.
  vec2 lands = d.xz - l.xz * d.y / l.y;
  float usual = textureLod(uShade, vec2(0.5), ${Math.log2(SHADOWS)}.0).r;
  float sum = 0.0, lost = 0.0;
  for (int i = 0; i < ${RAYS.steps}; i++) {
    // Short steps nearby, long ones far away.
    float s = (float(i) + 0.5) / ${RAYS.steps}.0;
    float t = end * s * s, part = 2.0 * end * s / ${RAYS.steps}.0;
    float height = t * d.y + t * t / 12720.0;
    vec2 at = (d.xz * t - l.xz / l.y * height) / ${shadowed}.0;
    vec2 rim = 0.5 - abs(at);
    float blur = log2(max(length(lands) * part * ${(SHADOWS / shadowed).toFixed(3)}, 1.0));
    float lit = textureLod(uShade, at + 0.5, blur).r;
    // Judged mostly against the air a kilometre or two around, as eyes do: that brings out single rays.
    float around = mix(usual, textureLod(uShade, at + 0.5, max(blur, 3.5)).r, 0.9);
    float thick = uAir.y * exp(-height / 1.5) * part;
    lost += thick;
    // Close to the sun all rays share the air right around the viewer. Without it, each stands by itself.
    float apart = smoothstep(0.1, 0.8, length(at) * ${shadowed}.0);
    sum += (lit - around) * apart * smoothstep(0.0, 0.12, min(rim.x, rim.y)) * thick * exp(-lost);
  }
  // Haze throws light mostly forwards, so rays show best towards the sun.
  float c = dot(d, uLamp);
  // Under a low sun a look crosses many rays, which even each other out. Eyes still pick them out.
  sum *= mix(3.0, 1.4, smoothstep(0.03, 0.5, l.y));
  colour = vec4(uBeam * sum * mix(lobe(0.55, c), lobe(0.1, c), 0.35), 1.0);
}`)
  let empty = false
  return {
    draw(shade: WebGLTexture, s: Shining) {
      const none = s.haze < 0.001 || Math.max(...s.beam) < 1e-7
      if (none && empty) return
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      empty = none
      if (none) {
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        return
      }
      gl.viewport(0, 0, RAYS.wide, RAYS.high)
      program.use()
      bindTexture(gl, 10, shade)
      gl.uniform1i(program.at('uShade'), 10)
      gl.uniform3fv(program.at('uLamp'), s.lamp)
      gl.uniform3fv(program.at('uBeam'), s.beam)
      gl.uniform2f(program.at('uAir'), s.under, s.haze)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
  }
}
