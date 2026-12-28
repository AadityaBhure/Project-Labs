/* Water that runs off the edge of the wheelhouse roof and falls past the doors, most of it on the side she leans to. */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { lightOf } from '../../../fluid-dynamics/sea/shared/light.ts'
import type { Pose, View } from '../../../fluid-dynamics/sea/shared/water.ts'

const COUNT = 220
/** The edge of the roof (blender/house.py): half its width, its height there, and where it begins and ends. */
const EDGE = { x: 1.185, y: 2.655, ahead: -2.38, behind: 1.62 }

export function createDrips(context: Context) {
  const { gl } = context
  let program: Program | null = null
  const empty = gl.createVertexArray()
  function start(): Program {
    const light = lightOf(context)
    return (program ??= createProgram(gl, /* glsl */ `
uniform mat4 uView;
uniform vec3 uEye;
uniform vec3 uLens;    // height over width, zoom, half the height in pixels
uniform vec3 uShip;
uniform mat3 uShipTurn;
uniform vec4 uFlow;    // seconds, how much, and the wind on board
out vec2 vAt;
out vec4 vKind;
float chance(uint n) {
  n = (n ^ (n >> 15u)) * 2246822519u;
  n = (n ^ (n >> 13u)) * 3266489917u;
  return float((n ^ (n >> 16u)) >> 8u) / 16777216.0;
}
vec3 fallen(vec3 from, vec2 blown, float t) { return from + vec3(blown.x, 0.0, blown.y) * 0.35 * t * t + (vec3(0.0, -4.9 * t * t, 0.0) * uShipTurn); }
void main() {
  uint n = uint(gl_InstanceID) * 2654435761u;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vKind = vec4(0.0);
  // Three quarters along the sides, the rest at the back.
  bool side = (gl_InstanceID & 3) != 0;
  float aside = (gl_InstanceID & 4) != 0 ? 1.0 : -1.0;
  vec3 from = side ? vec3(aside * ${EDGE.x}, ${EDGE.y}, mix(${EDGE.ahead.toFixed(2)}, ${EDGE.behind.toFixed(2)}, chance(n)))
                   : vec3(mix(-1.15, 1.15, chance(n)), ${EDGE.y} + 0.02, ${(EDGE.behind + 0.02).toFixed(2)});
  // Wind takes them along, but not through the wall behind them.
  vec2 blown = side ? vec2(aside * max(aside * uFlow.z, 0.0), uFlow.w) : vec2(uFlow.z, max(uFlow.w, 0.0));
  // Down, as the boat sees it, tells which edge lies lowest.
  vec3 down = vec3(0.0, -1.0, 0.0) * uShipTurn;
  float lean = side ? down.x * aside : down.z;
  float most = uFlow.y * clamp(0.55 + 6.0 * lean, 0.05, 1.3);
  float beat = uFlow.x * (0.55 + 0.9 * chance(n + 1u)) + 7.0 * chance(n + 2u);
  uint turn = n + uint(floor(beat)) * 7919u;
  if (chance(turn) > most) return;
  float age = fract(beat) / (0.55 + 0.9 * chance(n + 1u));
  // It hangs for a moment and swells before it lets go.
  float t = age - 0.12;
  // Those at the back land on the roof of the aft cabin, the others on the side decks.
  if (t > (side ? 0.54 : abs(from.x) > 1.05 ? 0.5 : 0.37)) return;
  vec3 spot = t < 0.0 ? from + vec3(0.0, -0.004, 0.0) : fallen(from, blown, t), before = t < 0.02 ? spot + vec3(0.0, 0.006, 0.0) : fallen(from, blown, max(t - 0.016, 0.0));
  vec3 p = uShip + uShipTurn * spot, q = uShip + uShipTurn * before;
  vec4 a = uView * vec4(p, 1.0), b = uView * vec4(q, 1.0);
  if (a.w < 0.25 || b.w < 0.25) return;
  vec2 way = (a.xy / a.w - b.xy / b.w) * vec2(1.0 / uLens.x, 1.0);
  way = length(way) > 1e-5 ? normalize(way) : vec2(0.0, 1.0);
  vec4 at = mix(b, a, vAt.y * 0.5 + 0.5);
  float wide = 0.0024;
  float drawn = max(wide, 0.7 * at.w / (uLens.y * uLens.z));
  at.xy += (vec2(-way.y, way.x) * vAt.x + way * vAt.y) * drawn * uLens.y * vec2(uLens.x, 1.0);
  gl_Position = at;
  vKind = vec4(min(1.0, 1.5 * wide / drawn), p - uEye);
}`, /* glsl */ `
in vec2 vAt;
in vec4 vKind;
out vec4 colour;
${light.glsl}
void main() {
  float ahead = max(dot(normalize(vKind.yzw), SUN), 0.0);
  // Bright at the bottom, where a drop shows the sky upside down.
  vec3 c = SKYLIGHT * vec3(0.40, 0.46, 0.52) * (1.0 - 0.45 * vAt.y) + SUNLIGHT * sunny() * (0.1 + 0.9 * pow(ahead, 8.0));
  float cover = vKind.x * (1.0 - vAt.x * vAt.x) * smoothstep(1.0, 0.6, abs(vAt.y));
  colour = vec4(finish(c), 0.75 * cover);
}`))
  }

  return {
    /** Starts making the shaders now, so that the page does not wait for them later. The light must be known. */
    prepare: () => void start(),
    /** `flows` is how much water runs off, 0 to 1; `wind` that felt on board, in the boat's own directions. */
    draw(view: View, pose: Pose, t: number, flows: number, wind: [number, number]) {
      if (flows < 0.02) return
      const light = lightOf(context)
      const program = start()
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      program.use()
      light.bind(program)
      gl.uniformMatrix4fv(program.at('uView'), false, view.viewProjection)
      gl.uniform3fv(program.at('uEye'), view.eye)
      gl.uniform3f(program.at('uLens'), view.height / view.width, 1 / Math.tan(view.halfAngle), view.height / 2)
      gl.uniform3fv(program.at('uShip'), pose.at)
      gl.uniformMatrix3fv(program.at('uShipTurn'), false, pose.turn)
      gl.uniform4f(program.at('uFlow'), t % 1800, flows, wind[0], wind[1])
      gl.bindVertexArray(empty)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, COUNT)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    },
  }
}
