/*
 * Rain and fog between the clouds and the sea.
 *
 * Both hide what lies behind them and glow a little themselves. That is worked out once a frame for a
 * small picture and then looked up by everything that is drawn: in one part for every direction of the
 * sky, in another for every distance over the sea. Rain falls from the very clouds that are drawn, so
 * showers hang under them and drift along with them.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram, FULLSCREEN } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Between, Lighting } from '../../clouds/shared/clouds.ts'
import { CLOUDS } from '../../clouds/shared/shape.ts'
import type { Weather } from './weathers.ts'
import { CLEAR } from './weathers.ts'

/** Pixels around the sky; rows for directions, for distances, for sunlit rain, and one for the viewer's own place. */
const WIDE = 512
const UP = 128
const AWAY = 64
const BOW = 64
const HIGH = UP + AWAY + BOW + 1
/** The furthest rain that is looked at, in kilometres. */
const FURTHEST = 28

export interface Flash {
  at: [number, number, number]
  strong: number
}

export interface Air {
  from: Weather
  to: Weather
  /** Wind near the sea, m/s. */
  wind: [number, number]
}

const GLSL = /* glsl */ `
#define VEILED
uniform sampler2D uVeil;
uniform vec4 uWet;       // rain on the viewer in mm an hour, seconds, whether there is any rain or fog, strength of rainbows
uniform vec4 uFlash;     // towards the lightning, and its strength
uniform vec3 uFlashTint;
#define lightened (uFlash.w * uFlashTint)

vec2 inVeil(vec3 d) {
  vec2 s = spot(vec3(d.x, max(d.y, 0.0), d.z), ${UP}.0);
  return vec2(s.x, s.y * ${(UP / HIGH).toFixed(6)});
}
float sunny() {
  if (uWet.z < 0.5) return 1.0;
  // Fog throws most light onwards, so more arrives than a straight look through it would tell.
  return pow(textureLod(uVeil, inVeil(SUN), 0.0).a, 0.6);
}
vec3 flashed(vec4 c, vec3 d) {
  if (uFlash.w <= 0.0) return c.rgb;
  float near = max(dot(d, uFlash.xyz), 0.0);
  return c.rgb + c.a * lightened * (0.1 + 0.7 * pow(near, 6.0) + 3.0 * pow(near, 60.0));
}
/** Drops send sunlight back at 42 degrees from the point opposite the sun, each colour at its own angle, and weaker at 51. */
vec3 rainbow(vec3 d) {
  float away = acos(clamp(-dot(d, SUN), -1.0, 1.0)) * 57.29578;
  if (away > 56.0) return vec3(0.0);
  vec2 at = inVeil(d);
  // The bow is much finer than the picture, so only the amount of sunlit rain comes from there.
  float lit = textureLod(uVeil, vec2(at.x, (${UP + AWAY}.5 + (at.y * ${HIGH}.0 - 0.5) / ${UP - 1}.0 * ${BOW - 1}.0) / ${HIGH}.0), 0.0).r;
  if (lit < 0.001) return vec3(0.0);
  vec3 first = (away - vec3(42.35, 41.6, 40.75)) / 0.62, second = (away - vec3(50.4, 51.6, 53.1)) / 1.0;
  vec3 c = exp(-first * first) + 0.2 * exp(-second * second);
  // The sky is brighter inside the bow.
  c += 0.16 * smoothstep(42.4, 38.0, away);
  return uWet.w * lit * SUNLIGHT * c;
}
vec3 aired(vec3 c, vec3 d) {
  if (uWet.z < 0.5) return c;
  vec4 v = textureLod(uVeil, inVeil(d), 0.0);
  return c * v.a + v.rgb + (1.0 - v.a) * 0.25 * lightened + rainbow(d);
}
float hidden(vec3 d) { return uWet.z < 0.5 ? 0.0 : 1.0 - textureLod(uVeil, inVeil(d), 0.0).a; }
vec3 veil(vec3 c, vec3 off) {
  if (uWet.z < 0.5) return c;
  float far = pow(clamp(length(off.xz) * 0.001 / ${FURTHEST}.0, 0.0, 1.0), 1.0 / 3.0);
  vec4 v = textureLod(uVeil, vec2(atan(off.x, -off.z) / 6.28318530718, (${UP}.5 + far * ${AWAY - 1}.0) / ${HIGH}.0), 0.0);
  return c * v.a + v.rgb + (1.0 - v.a) * 0.25 * lightened;
}

vec4 chances(ivec2 at, int n) {
  uvec2 q = uvec2(at + 32768);
  uint h = q.x * 1597334677u ^ q.y * 3812015801u ^ uint(n) * 2798796415u;
  h = (h ^ (h >> 15u)) * 2246822519u;
  uvec4 r = uvec4(h, h * 16807u + 7u, h * 48271u + 13u, h * 69621u + 29u);
  return vec4((r ^ (r >> 13u)) >> 8u) / 16777216.0;
}
/** Rings where drops land, and the small splash in the middle of each. */
void pelted(vec2 at, float far, inout vec2 slope, inout float rough, out float splash) {
  splash = 0.0;
  if (uWet.x < 0.05) return;
  float hard = min(1.0, uWet.x / 25.0);
  rough += 0.012 * sqrt(hard);
  float near = 1.0 - smoothstep(9.0, 26.0, far);
  if (near <= 0.0) return;
  for (int i = 0; i < 3; i++) {
    float size = 0.3 + 0.13 * float(i);
    vec2 g = at / size + float(i) * vec2(3.7, 8.1);
    ivec2 cell = ivec2(floor(g));
    vec4 own = chances(cell, i);
    float beat = uWet.y * (1.5 + 0.7 * own.x) + 9.0 * own.y;
    vec4 now = chances(cell, i + 3 + 7 * int(mod(floor(beat), 4096.0)));
    if (now.z > 0.12 + 0.88 * sqrt(hard)) continue;
    float age = fract(beat);
    vec2 to = (fract(g) - 0.32 - 0.36 * now.xy) * size;
    float r = length(to) + 1e-4;
    float x = (r - 0.03 - 0.26 * size * age) / 0.017;
    float fade = (1.0 - age) * (1.0 - age) * near;
    slope += to / r * (0.55 * fade * x * exp(-x * x) * 1.6);
    splash = max(splash, 0.8 * near * step(age, 0.13) * smoothstep(0.022 + 0.012 * now.w, 0.006, r) * step(now.w, 0.35 + hard));
  }
}
`

export function createVeil({ gl }: Context) {
  const picture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, picture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, WIDE, HIGH)
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const frame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0)

  const program = createProgram(gl, FULLSCREEN, /* glsl */ `
#define CHANGING
${CLOUDS}
uniform sampler2D uShade;
uniform float uShaded;
uniform vec3 uBeam;
uniform vec3 uAround;
uniform vec4 uFalls[2];  // rain in mm an hour, how much it keeps to thick clouds, fog's loss of light in a kilometre, its height
uniform float uTurn;      // moves every look a little from frame to frame
uniform vec2 uSlant;     // how far wind carries rain for every kilometre it falls
out vec4 colour;
/** Light lost in a kilometre of rain (Carbonneau). Half of what drops take away only bends by a hair, so the eye does not miss it. */
#define LOST(rain) (0.6 * 0.248 * pow(max(rain, 0.0), 0.67))

/** How bright it is under the cloud here: less where that is thick. */
float brightness;
/** Rain in mm an hour at a place, and light lost to fog there in a kilometre. The last value is how much air one look stands for. */
vec2 airAt(vec2 q, float height, vec2 wide) {
  // Rain seen here left its cloud further upwind.
  vec2 above = q - uSlant * max(uAbout.x - height, 0.0);
  weatherAt(above);
  float field = lowField(above, clamp(log2(wide.x * 8.0), 1.5, 5.0));
  float inside = within(field, uLow.x, 0.4);
  brightness = mix(1.2, 0.55, smoothstep(0.1, 1.5, inside));
  // It thins out towards the cloud, and gently, or far rain would show stripes.
  float soft = max(0.16, 0.8 * wide.y);
  float falling = smoothstep(under + soft, under - soft, height);
  // Rain falls from the thick middle of a cloud, in streaks where it is heaviest.
  float streaks = textureLod(uMap, vec3((above - uDrift) / 13.0, 1.0), clamp(log2(wide.x * 39.0), 0.5, 6.0)).a;
  float soaked = 2.2 * smoothstep(0.35, 1.25, inside) * (0.4 + 1.2 * streaks);
  // The old rain stops before the clouds change much, and the new rain waits until there are clouds for it.
  float rain = uFalls[0].x * mix(1.0, soaked, uFalls[0].y) * (1.0 - smoothstep(0.0, 0.5, turned))
             + uFalls[1].x * mix(1.0, soaked, uFalls[1].y) * smoothstep(0.45, 1.0, turned);
  rain *= (0.15 + 0.6 * uneven + 1.1 * streaks) * falling;
  // Even a cloudburst has its limits.
  float most = 2.0 * mix(uFalls[0].x, uFalls[1].x, turned);
  rain = most * (1.0 - exp(-rain / max(most, 0.001)));
  float share = turnedAt(q);
  float fog = exp(mix(log(uFalls[0].z + 0.02), log(uFalls[1].z + 0.02), share)) - 0.02;
  if (fog > 0.001) {
    float top = mix(uFalls[0].w, uFalls[1].w, share);
    vec4 wide = textureLod(uMap, vec3((q - uDrift) / 11.0, 1.0), 1.0), fine = textureLod(uMap, vec3((q - uDrift).yx / 2.3, 1.0), 1.0);
    top *= 0.6 + 0.5 * wide.g + 0.3 * fine.g;
    fog *= (0.35 + 0.8 * wide.g + 0.5 * fine.g) * (1.0 - smoothstep(0.5 * top, top, height));
  }
  return vec2(rain, fog);
}

void main() {
  int row = int(gl_FragCoord.y);
  if (row == ${HIGH - 1}) { colour = vec4(airAt(vec2(0.0), 0.002, vec2(0.05, 0.0)), 0.0, 0.0); return; }
  float round = (gl_FragCoord.x / ${WIDE}.0) * 6.28318530718;
  bool along = row >= ${UP} && row < ${UP + AWAY}, bow = row >= ${UP + AWAY};
  float part = along ? float(row - ${UP}) / ${AWAY - 1}.0 : bow ? float(row - ${UP + AWAY}) / ${BOW - 1}.0 : float(row) / ${UP - 1}.0;
  float rise = along ? 0.0 : part * part * 1.57079632679;
  vec3 d = vec3(cos(rise) * sin(round), sin(rise), -cos(rise) * cos(round));
  float roof = max(max(uLows[0].y + uRises[0].x, uLows[1].y + uRises[1].x), max(uFalls[0].w, uFalls[1].w));
  float end = along ? part * part * part * ${FURTHEST}.0 : min(rising(d, roof), ${FURTHEST}.0);
  vec3 l = normalize(vec3(uLamp.x, max(uLamp.y, 0.03), uLamp.z));
  float c = dot(d, uLamp);
  float usual = textureLod(uShade, vec2(0.5), 8.0).r;
  vec3 sum = vec3(0.0);
  float left = 1.0, lit = 0.0;
  int steps = along ? 14 : 24;
  // Looks taken at the same steps every frame would leave stripes, so they shift and the frames are blended.
  float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn);
  for (int i = 0; i < steps; i++) {
    float s = (float(i) + shift) / float(steps);
    float t = end * s * s, long_ = 2.0 * end * s / float(steps);
    float height = along ? 0.003 : heightAt(d, t);
    vec2 q = d.xz * t;
    vec2 air = airAt(q, height, vec2(long_, along ? 0.0 : long_ * d.y));
    float rain = LOST(air.x);
    float loss = rain + air.y;
    if (loss < 0.0005) continue;
    vec2 lands = (q - l.xz / l.y * height) / uShaded;
    float rim = min(0.5 - abs(lands.x), 0.5 - abs(lands.y));
    float sun = mix(usual, textureLod(uShade, lands + 0.5, 2.0).r, smoothstep(0.0, 0.05, rim));
    float here = exp(-loss * long_);
    lit += left * (1.0 - here) * sun * rain / loss;
    // Sunlight has fog and rain to cross before it gets here.
    float onto = exp(-0.3 * air.y * max(mix(uFalls[0].w, uFalls[1].w, turned) - height, 0.0) / max(l.y, 0.12) - 0.5 * rain * min(max(uAbout.x - height, 0.0) / l.y, 9.0));
    // Fog throws light forwards; what bounces about in it comes from all round.
    // Under thick cloud less of that light is left than out in the open.
    vec3 glow = uAround * mix(1.0, 0.6 * brightness * (0.6 + 0.4 * sun), rain / loss) + uBeam * sun * onto * mix(1.0, 0.65, rain / loss) * (0.75 * mix(lobe(0.72, c), lobe(0.1, c), 0.6) + 0.02);
    sum += left * (1.0 - here) * glow;
    left *= here;
    if (left < 0.003) break;
  }
  colour = bow ? vec4(lit, 0.0, 0.0, 1.0) : vec4(min(sum, vec3(60000.0)), left);
}`)

  // What falls on the viewer is read back late, so that nothing waits for it.
  const pocket = gl.createBuffer()
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pocket)
  gl.bufferData(gl.PIXEL_PACK_BUFFER, 16, gl.STREAM_READ)
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  let waiting: WebGLSync | null = null
  const read = new Float32Array(4)
  const now = { rain: 0, fog: 0 }
  let air: Air | null = null
  let flash: Flash = { at: [0, 1, 0], strong: 0 }
  let any = false
  /** What was drawn last, to blend with while nothing jumps. */
  let lately: { lamp: number[]; glow: number } | null = null
  let turn = 0
  let glow = 1
  let seconds = 0

  const falls = (w: Weather) => [w.rain, w.showery, w.sight >= CLEAR ? 0 : 3.912 / w.sight, w.fogTop]

  function look(dt: number) {
    if (waiting && gl.clientWaitSync(waiting, 0, 0) !== gl.TIMEOUT_EXPIRED) {
      gl.deleteSync(waiting)
      waiting = null
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pocket)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, read)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    }
    const soon = 1 - Math.exp(-dt / 0.5)
    if (read.every(Number.isFinite)) {
      now.rain += ((any ? read[0] : 0) - now.rain) * soon
      now.fog += ((any ? read[1] : 0) - now.fog) * soon
    }
    if (waiting || !any) return
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pocket)
    gl.readPixels(0, HIGH - 1, 1, 1, gl.RGBA, gl.FLOAT, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    waiting = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  }

  const between: Between = {
    glsl: GLSL,
    bind(p: Program) {
      bindTexture(gl, 4, picture)
      gl.uniform1i(p.at('uVeil'), 4)
      gl.uniform4f(p.at('uWet'), now.rain, seconds % 3600, any ? 1 : 0, 0.52)
      gl.uniform4f(p.at('uFlash'), ...flash.at, flash.strong)
      // Real lightning blinds at night. Here it stays gentle: a whole screen that flashes white is unpleasant, and unsafe for some.
      const strong = Math.max(0.3 * glow, 0.085)
      gl.uniform3f(p.at('uFlashTint'), 0.86 * strong, 0.92 * strong, 1.12 * strong)
    },
    step(lighting: Lighting) {
      glow = lighting.glow
      seconds += lighting.dt
      if (!air) return
      const { from, to, wind } = air
      any = [from, to].some((w) => w.rain > 0.01 || w.sight < CLEAR)
      if (!any) lately = null
      if (any) {
        const { lamp, dt } = lighting
        const same = lately && lamp[0] * lately.lamp[0] + lamp[1] * lately.lamp[1] + lamp[2] * lately.lamp[2] > 0.9994 && Math.abs(Math.log(glow / lately.glow)) < 0.3
        lately = { lamp, glow }
        turn = (turn + 0.61803399) % 1
        gl.disable(gl.DEPTH_TEST)
        if (same) gl.enable(gl.BLEND)
        else gl.disable(gl.BLEND)
        gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA)
        gl.blendColor(0, 0, 0, 1 - Math.exp(-dt / 0.25))
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
        gl.viewport(0, 0, WIDE, HIGH)
        program.use()
        lighting.bindClouds(program)
        bindTexture(gl, 3, lighting.shade)
        gl.uniform1i(program.at('uShade'), 3)
        gl.uniform1f(program.at('uTurn'), turn)
        gl.uniform1f(program.at('uShaded'), lighting.shaded)
        gl.uniform3fv(program.at('uBeam'), lighting.beam)
        gl.uniform3fv(program.at('uAround'), lighting.around)
        gl.uniform4fv(program.at('uFalls[0]'), [...falls(from), ...falls(to)])
        // Drops fall at about 6 m/s, and wind is weaker below than where the clouds are.
        gl.uniform2f(program.at('uSlant'), wind[0] * 0.06, wind[1] * 0.06)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.disable(gl.BLEND)
      }
      look(lighting.dt)
    },
  }
  return {
    between,
    /** Rain in mm an hour on the viewer, and light lost to fog there in a kilometre. */
    now,
    set(next: Air) {
      air = next
    },
    light(next: Flash) {
      flash = next
    },
    size: [WIDE, HIGH],
  }
}
export type Veil = ReturnType<typeof createVeil>
