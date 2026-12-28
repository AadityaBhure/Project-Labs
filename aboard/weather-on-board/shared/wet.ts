/*
 * Rain on the boat. She is looked at from where the rain comes, the way the sun looks at her to find shadows: what
 * the rain can see gets wet, and everything behind it stays dry. The same picture stops drops at the roof, lets them
 * in through an open hatch, and says which windows they run down.
 */

import type { Context, Program } from '../../../fluid-dynamics/sea/shared/gl.ts'
import { bindTexture, createProgram } from '../../../fluid-dynamics/sea/shared/gl.ts'
import type { Pose } from '../../../fluid-dynamics/sea/shared/water.ts'
import type { Shelter } from '../../../sky/weather/shared/drops.ts'
import type { createDetailedShip } from '../../the-boat/shared/ship.ts'
import { PLACE } from '../../the-boat/shared/ship.ts'
import type { Vector } from '../../walking-on-deck/shared/model.ts'
import { createShade } from '../../walking-on-deck/shared/ship.ts'
import { WIPER } from '../../walking-on-deck/shared/things.ts'
import type { Shipped } from './shipped.ts'
import { ACROSS, ALONG, WIDE } from './shipped.ts'

type Ship = ReturnType<typeof createDetailedShip>

/** How fast drops of a usual size fall, m/s. */
const FALLS = 6.5
/** A texture unit of its own. The sky, the weather and the boat fill the first sixteen; every device has at least 32. */
const ABOARD = 16
/** Half as long as a wiper blade (the-boat/blender/house.py). */
const BLADE = 0.34
/** Frames between two pictures. She rolls slowly enough. */
const PAUSE = 5

const SEEN = /* glsl */ `
uniform mat3 uRainWay;       // in the boat's own directions: across the rain, along it, and to where it comes from
vec3 rainAt(vec3 p) {
  vec3 q = (p - vec3(0.0, 2.4, 0.3)) * uRainWay;
  return vec3(q.x, q.y, -q.z) / 17.4 + 0.5;
}
`
const LOOK = /* glsl */ `
precision highp sampler2DShadow;
uniform sampler2DShadow uRainShade;
${SEEN}`

/** What a surface looks like when it is wet, for the boat's own shader. */
const WET = /* glsl */ `
${LOOK}
uniform vec4 uRained;        // how wet things in the open are, rain in mm an hour, seconds, water still running down
uniform vec2 uListing;       // which way water runs over a level deck
uniform sampler2D uAboard;   // seawater on deck: left how deep, how white and which way it runs; right what spray has wetted, and how lately
uniform vec4 uShipped;       // 1 if there is any, seconds, how far the wipers have turned, seconds since they stopped

vec2 aboardAt(vec2 xz) {
  vec2 at = xz / vec2(${WIDE.toFixed(1)}, 14.0) + 0.5;
  return clamp(at, vec2(${(0.5 / ACROSS).toFixed(5)}, ${(0.5 / ALONG).toFixed(5)}), vec2(${(1 - 0.5 / ACROSS).toFixed(5)}, ${(1 - 0.5 / ALONG).toFixed(5)})) * vec2(0.5, 1.0);
}
vec4 shippedAt(vec2 xz) { return texture(uAboard, aboardAt(xz)); }
vec2 sprayedAt(vec2 xz) { return uShipped.x > 0.0 ? texture(uAboard, aboardAt(xz) + vec2(0.5, 0.0)).rg : vec2(0.0); }

float wetHash(vec2 p) { return chances(ivec2(floor(p)), 11).x; }
float wetNoise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x), mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** Share of the rain that gets to a place, with a soft edge: drops splash a little further than they fall. */
float rained(vec3 spot, float soft) {
  vec3 at = rainAt(spot);
  at.z -= 0.0011;
  if (any(lessThan(at.xy, vec2(0.0))) || any(greaterThan(at.xy, vec2(1.0)))) return 1.0;
  float sum = 2.0 * texture(uRainShade, at);
  for (int i = 0; i < 4; i++) sum += texture(uRainShade, at + vec3(vec2(i & 1, i >> 1) * 2.0 - 1.0, 0.0) * soft / 17.4);
  return sum / 6.0;
}

void wetted(vec3 spot, vec3 smoothed, float layer, float far, inout vec3 n, inout vec3 paint, inout float rough, inout float varnish, inout vec3 shine, inout float splash) {
  if (smoothed.y < -0.35) return;
  vec2 sprayed = sprayedAt(spot.xz + smoothed.xz * 0.16);
  float soaked = max(uRained.x, sprayed.x), flows = max(uRained.w, sprayed.y);
  if (soaked <= 0.002) return;
  float reach = rained(spot + smoothed * 0.05, 0.07);
  // A sheet of seawater, which also runs to where no rain falls.
  vec4 sheet = vec4(0.0);
  float under = 0.0;
  if (uShipped.x > 0.0 && smoothed.y > 0.8 && (abs(spot.x) > 0.94 || spot.z < -2.4 || spot.z > 5.44)) {
    float s = -spot.z / 7.0;
    float height = 1.15 + 0.45 * max(0.0, s) * max(0.0, s) + 0.08 * min(0.0, s) * min(0.0, s) - 0.015;
    sheet = shippedAt(spot.xz);
    under = smoothstep(0.0006, 0.004, sheet.x) * (1.0 - smoothstep(0.03, 0.045, abs(spot.y - height)));
    reach = max(reach, under);
  }
  if (reach <= 0.0) return;
  float level = smoothstep(0.55, 0.93, smoothed.y);
  // A wall gets what is blown against it, and a little that runs down from above.
  float lands = mix(max(smoothstep(-0.05, 0.4, dot(smoothed, uRainWay[2])), 0.3), 1.0, level);
  float coarse = wetNoise(spot.xz * 2.3 + spot.y * 1.7), fine = wetNoise(spot.xz * 11.0 + spot.y * 7.0);
  float uneven = 0.65 * coarse + 0.35 * fine;
  // Edges of dry places are ragged, and as she dries, some patches stay wet longer than others.
  reach = clamp(reach + (uneven - 0.5) * 2.4 * reach * (1.0 - reach) * 2.0, 0.0, 1.0);
  float wet = reach * lands * max(under, smoothstep(0.55 * uneven, 0.55 * uneven + 0.4, soaked * 1.02));
  if (wet <= 0.003) return;

  // Water fills the pores of bare wood, cloth and rope, and light that enters comes back darker and richer.
  bool bare = layer > 0.5 && layer < 1.5, cloth = layer > 2.5 && layer < 3.5 || layer > 6.5 && layer < 7.5, metal = layer > 5.5 && layer < 6.5;
  float soaks = bare ? 0.9 : cloth ? 0.85 : metal ? 0.0 : 0.28;
  float bright = max(max(paint.r, paint.g), paint.b) + 1e-4;
  vec3 deep = paint * mix(vec3(1.0), 0.42 * paint / bright + 0.05, soaks);

  // On top a film, thickest where it gathers.
  vec2 lie = spot.xz + uListing * 0.6;
  float pools = level * smoothstep(0.4, 0.58, 0.75 * wetNoise(lie * vec2(3.1, 1.3)) + 0.25 * fine + 0.22 * flows) * soaked;
  pools = max(pools, under);
  // Under standing water wood is darker still.
  paint = mix(paint, deep * (1.0 - 0.3 * pools * soaks), wet);
  float film = wet * (cloth ? 0.12 : bare ? mix(0.22, 1.0, pools) : mix(0.75, 1.0, pools));
  vec3 top = normalize(mix(n, smoothed, mix(0.45, 0.97, pools)));
  if (under > 0.0) {
    film = max(film, under);
    // Deep enough, it has a colour of its own.
    paint = mix(paint, vec3(0.07, 0.115, 0.115), under * (1.0 - exp(-sheet.x * 11.0)));
    // Ripples and foam go along with it. Two copies take turns, so that neither is stretched for long.
    float slopes = 6.0 * min(sheet.x, 0.02) * 50.0;
    vec2 lean = vec2(shippedAt(spot.xz + vec2(0.05, 0.0)).x - shippedAt(spot.xz - vec2(0.05, 0.0)).x, shippedAt(spot.xz + vec2(0.0, 0.05)).x - shippedAt(spot.xz - vec2(0.0, 0.05)).x) / 0.1;
    float lace = 0.0, airy = sheet.y * under;
    for (int i = 0; i < 2; i++) {
      float turn = fract(uShipped.y * 0.9 + 0.5 * float(i)), share = 1.0 - abs(2.0 * turn - 1.0);
      vec2 p = spot.xz - clamp(sheet.zw, -2.5, 2.5) * (turn - 0.5) / 0.9 + 3.7 * float(i);
      float a = wetNoise(p * 13.0), b = wetNoise(p * 33.0 + 5.0);
      lean += share * 0.016 * slopes * vec2(wetNoise(p * 14.0 + vec2(0.35, 0.0)) - wetNoise(p * 14.0 - vec2(0.35, 0.0)), wetNoise(p * 14.0 + vec2(0.0, 0.35)) - wetNoise(p * 14.0 - vec2(0.0, 0.35)));
      // Threads between the bubbles, closed up where there are most.
      float thread = 1.0 - abs(2.0 * mix(a, b, 0.4) - 1.0);
      lace += share * smoothstep(1.02 - 0.64 * airy, 1.26 - 0.44 * airy, thread + 0.4 * wetNoise(p * 83.0 - 9.0) - 0.15);
    }
    top = normalize(mix(top, normalize(vec3(-lean.x, 1.0, -lean.y)), under));
    splash = clamp(lace, 0.0, 1.0) * 0.78 * smoothstep(0.0, 0.08, airy);
  }

  float soften = 1.0 - smoothstep(4.0, 11.0, far);
  if (level > 0.0) {
    vec2 slope = vec2(0.0);
    float lost = 0.0, white = 0.0;
    // Rings of drops, smaller than those at sea because the water is only a skin.
    pelted(spot.xz * 5.0, far * 3.6, slope, lost, white);
    slope /= 1.0 + 2.2 * length(slope);
    top = normalize(top - vec3(slope.x, 0.0, slope.y) * level * mix(0.3, 1.3, pools) * reach);
    splash = max(splash, white * reach * level * (cloth ? 0.15 : 0.5));
  } else if (soften > 0.0 && flows > 0.02) {
    // Little streams down a wall, each in a path of its own.
    vec3 across = normalize(vec3(smoothed.z, 0.0, -smoothed.x) + 1e-5);
    float u = dot(spot, across) / 0.034;
    float lane = floor(u);
    float own = wetHash(vec2(lane, 3.0));
    float bend = 0.55 * (wetNoise(vec2(lane * 7.0, spot.y * 9.0 + own * 40.0)) - 0.5);
    float side = fract(u) - 0.5 - bend * 0.7;
    float runs = step(own, 0.35 + 0.5 * flows) * smoothstep(0.24, 0.0, abs(side));
    float bead = fract(spot.y * (2.2 + 2.0 * own) + uRained.z * (0.35 + 0.8 * own) + own * 9.0);
    runs *= 0.35 + 0.65 * smoothstep(0.55, 0.98, bead);
    top = normalize(top + across * side * runs * 6.0 * soften * flows);
    film = max(film, wet * runs);
  }
  shine = normalize(mix(shine, top, film));
  n = normalize(mix(n, top, 0.5 * film));
  rough = mix(rough, metal ? rough * 0.9 : max(0.12, rough * 0.6), film);
  varnish = max(varnish, film * (metal ? 0.3 : 0.92));
}

/** One layer of drops that sit on the glass: which way each bends light, and how much of the glass they hide. */
vec3 sitting(vec2 q, float cell, int layer, float much) {
  vec2 g = q / cell;
  ivec2 at = ivec2(floor(g));
  vec4 own = chances(at, 20 + layer);
  // Each grows, stays, and is one day swept away or joins another.
  float life = fract(uRained.z * mix(0.02, 0.16, uRained.w) * (0.5 + own.x) + own.y);
  if (own.z > much) return vec3(0.0);
  float size = (0.16 + 0.3 * own.w * own.w) * smoothstep(0.0, 0.1, much - own.z) * smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.94, life);
  vec2 off = fract(g) - 0.5 - (own.xy - 0.5) * (0.9 - 2.0 * size);
  off.y *= off.y > 0.0 ? 0.82 : 1.05;
  float r = length(off) / max(size, 1e-3);
  float edge = fwidth(g.x) / max(size, 0.05);
  return vec3(off / max(size, 1e-3), 1.0) * (1.0 - smoothstep(1.0 - edge, 1.0 + 0.5 * edge, r));
}
/** Drops that grew too heavy, on their way down, each with the wet path it leaves. */
vec3 running(vec2 q, float wide, float much, out float path) {
  path = 0.0;
  float u = q.x / wide;
  float lane = floor(u);
  float own = wetHash(vec2(lane, 7.0)), pace = 0.05 + 0.13 * own;
  const float LONG = 0.62;
  float fall = q.y + uRained.z * pace + 0.022 * sin(uRained.z * (0.9 + own) + own * 30.0) + own * 5.0;
  float turn = floor(fall / LONG);
  if (wetHash(vec2(lane, turn + 50.0)) > much) return vec3(0.0);
  float y = fall - turn * LONG;                         // from the drop's own bottom, upwards
  float bend = 0.3 * (wetNoise(vec2(lane * 5.0, q.y * 13.0)) - 0.5);
  vec2 off = vec2(fract(u) - 0.5 - bend, (y - 0.03) / wide);
  float size = 0.13 + 0.07 * own;
  path = smoothstep(size, size * 0.5, abs(off.x)) * smoothstep(0.02, 0.05, y) * smoothstep(0.42, 0.05, y);
  off.y *= off.y > 0.0 ? 0.55 : 1.0;
  float r = length(off) / size, edge = fwidth(u) / size;
  return vec3(off / size, 1.0) * (1.0 - smoothstep(1.0 - edge, 1.0 + 0.5 * edge, r));
}
vec4 beaded(vec3 spot, vec3 n, vec3 v, bool outside) {
  // The front windows lean back; all of each is wetted by what lands right before it.
  bool front = n.z < -0.8 && spot.z < -2.0 && spot.y > 1.5;
  vec2 sprayed = sprayedAt(front ? vec2(spot.x, -2.53) : spot.xz + n.xz * 0.2);
  float soaked = max(uRained.x, sprayed.x), flows = max(uRained.w, sprayed.y);
  if (soaked < 0.02 || n.y < -0.2) return vec4(0.0);
  // The dials have glass too, but it looks into the cabin.
  if (abs(n.y) < 0.5 && !(abs(spot.x) > 0.88 || front || spot.z > 1.5 && n.z > 0.0)) return vec4(0.0);
  bool flat_ = n.y > 0.7;
  float hit = rained(spot + n * 0.05, 0.05) * (flat_ ? 1.0 : smoothstep(-0.1, 0.45, dot(n, uRainWay[2])));
  // The lee side still gets some, off the roof and out of the eddies.
  // Spray that landed right here also struck the glass, wherever the rain comes from.
  float struck = flat_ ? hit : front ? 1.0 : n.z > 0.5 ? 0.1 : max(hit, 0.6);
  float much = max(max(hit, flat_ ? hit : 0.2) * uRained.x, struck * sprayed.x * 0.85);
  // The wipers: how long ago a blade was here last tells how much has gathered since.
  float smear = 0.0;
  if (front) {
    float middle = 0.66 * clamp(round(spot.x / 0.66), -1.0, 1.0), x = spot.x - middle;
    float down = dot(vec3(middle, 2.5918, -2.1132) - spot, vec3(${WIPER.up.map((v) => v.toFixed(4)).join(', ')}));
    float swung = asin(clamp(-x / ${WIPER.long.toFixed(2)}, -1.0, 1.0));
    float when = acos(clamp(swung / ${WIPER.most.toFixed(5)}, -1.0, 1.0));
    float since = min(mod(uShipped.z - when, 6.2832), mod(uShipped.z + when, 6.2832)) / 4.2 + uShipped.w;
    float off = max(abs(x) - 0.238, abs(down - ${WIPER.long.toFixed(2)} * cos(swung)) - ${BLADE.toFixed(2)});
    float here = 1.0 - smoothstep(-0.003, 0.002, off);
    float back = 1.0 - exp(-since * (0.03 + 0.16 * uRained.w + 0.9 * sprayed.y));
    // What it pushes aside stays along the edges.
    much = min(1.0, much * mix(1.0 + 0.8 * smoothstep(0.03, 0.0, off) * exp(-uShipped.w * 0.1), back, here));
    smear = here * exp(-since * 5.0) * smoothstep(0.35, 0.8, wetNoise(vec2(down * 90.0, floor(uShipped.z) * 7.0))) * step(uShipped.w, 9.0);
  }
  if (much < 0.01 && smear < 0.01) return vec4(0.0);
  vec3 across = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-5, 0.0, 0.0)), up = flat_ ? vec3(0.0, 0.0, 1.0) : cross(n, across);
  vec2 q = vec2(dot(spot, across), dot(spot, up));
  float pixel = max(fwidth(q.x), fwidth(q.y));
  vec3 d = sitting(q, 0.0075, 0, 0.75 * much);
  vec3 more = sitting(q + 3.7, 0.014, 1, 0.6 * much);
  if (more.z > d.z) d = more;
  float path = 0.0;
  if (!flat_) {
    more = running(q, 0.052, 0.75 * much * flows, path);
    d *= 1.0 - path;
    if (more.z > 0.01) d = more;
  }
  float clear = 1.0 - smoothstep(0.0025, 0.007, pixel);
  // Every drop is a small lens that shows what lies beyond it upside down.
  vec3 lens = across * d.x + up * d.y;
  vec3 c;
  if (outside) {
    vec3 bump = normalize(n + 0.9 * lens);
    c = around(reflect(-v, bump), 0.1) * (0.1 + 0.9 * pow(1.0 - max(dot(bump, v), 0.0), 4.0)) + SKYLIGHT * 0.05;
  } else c = around(normalize(-v - 1.15 * lens), 0.12) * (1.0 - 0.55 * smoothstep(0.55, 1.0, length(d.xy)));
  // By night they also gather the light of the lamps, mostly in the lower half, and hide less.
  float lit = clamp(max(uLamps.x, uLamps.y) * uLamps.w, 0.0, 1.0);
  c += vec3(1.0, 0.8, 0.55) * lit * 0.12 * smoothstep(0.5, -0.9, d.y) * smoothstep(0.2, 0.9, length(d.xy));
  float cover = d.z * clear * (outside ? 0.6 : 0.88) * (1.0 - 0.45 * lit);
  vec4 drops = vec4(finish(c) * cover, cover);
  // Too far to tell them apart: a wet pane is a little blurred and pale. So is the path of a drop.
  float haze = much * (1.0 - clear) * 0.16 + path * 0.05 + smear * 0.12;
  // A wave that hits the glass covers it for a moment.
  float milk = 0.0, bright = 0.55;
  if (sprayed.y > 0.25 && struck > 0.0) {
    // It runs down in streaks, white with air, and thins out from above.
    float streaks = 0.62 * wetNoise(vec2(q.x * 31.0, q.y * 3.2 + uShipped.y * 4.0)) + 0.38 * wetNoise(vec2(q.x * 83.0, q.y * 8.0 + uShipped.y * 7.0));
    float strong = smoothstep(0.25, 0.95, sprayed.y);
    // Threads of it are clear and dark, others full of air, so that it shows against the sky too.
    bright = mix(0.24, 0.92, smoothstep(0.25, 0.75, wetNoise(vec2(q.x * 57.0 + 9.0, q.y * 5.0 + uShipped.y * 6.0))));
    milk = 0.5 * struck * strong * smoothstep(0.78 - 0.42 * strong, 1.0 - 0.3 * strong, streaks) * smoothstep(0.0, 0.25, much);
  }
  vec4 veil = vec4(finish(around(-v, 0.6)) * haze, haze);
  veil = veil * (1.0 - milk) + vec4(finish(SKYLIGHT * vec3(0.94, 1.0, 1.04) * bright), 1.0) * milk;
  return drops + (1.0 - cover) * veil;
}
`

export interface Rainfall {
  /** Rain in mm an hour here, and the wind near the sea, m/s. */
  rain: number
  wind: [number, number]
}

export function createWet(context: Context, shipped: Shipped) {
  const { gl } = context
  const program = createProgram(gl, /* glsl */ `
${PLACE}
${SEEN}
void main() { gl_Position = vec4(rainAt(placed()) * 2.0 - 1.0, 1.0); }`, 'void main() {}')
  const SIZE = 1024
  const { shade, frame } = createShade(gl, SIZE)

  const aboard = gl.createTexture()
  const cells = new Float32Array(ACROSS * 2 * ALONG * 4)
  bindTexture(gl, ABOARD, aboard)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, ACROSS * 2, ALONG, 0, gl.RGBA, gl.FLOAT, cells)
  for (const [name, to] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, to)
  gl.activeTexture(gl.TEXTURE0)
  /** How far the wipers have turned, and for how long they have stood still. */
  let wiper = { turn: 0, still: 1e4 }

  let ship: Ship | null = null
  /** Towards where the rain comes from, on board, followed slowly so that wet and dry do not swing with her. */
  let from: Vector = [0, 1, 0]
  const way = new Float32Array([1, 0, 0, 0, 0, 1, 0, 1, 0])
  let [soaked, running, seconds, waited] = [0, 0, 0, 0]
  let rain = 0
  let list: [number, number] = [0, 0]

  const back = (pose: Pose, v: Vector): Vector => [0, 3, 6].map((c) => pose.turn[c] * v[0] + pose.turn[c + 1] * v[1] + pose.turn[c + 2] * v[2]) as Vector
  function bind(p: Program) {
    bindTexture(gl, 0, shade)
    gl.uniform1i(p.at('uRainShade'), 0)
    gl.uniformMatrix3fv(p.at('uRainWay'), false, way)
    gl.uniform4f(p.at('uRained'), soaked, rain, seconds % 1800, running)
    gl.uniform2fv(p.at('uListing'), list)
    bindTexture(gl, ABOARD, aboard)
    gl.uniform1i(p.at('uAboard'), ABOARD)
    gl.uniform4f(p.at('uShipped'), shipped.busy ? 1 : 0, seconds % 1800, wiper.turn % (2 * Math.PI), Math.min(1e4, wiper.still))
  }
  // Drops look in their vertex shader. Asking there for a comparison makes Direct3D lose the graphics device, so they
  // read the plain depth, through a sampler of their own.
  const plain = gl.createSampler()
  for (const [name, to] of [[gl.TEXTURE_COMPARE_MODE, gl.NONE], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.samplerParameteri(plain, name, to)
  const shelter: Shelter = {
    glsl: `uniform sampler2D uRainDepth;
${SEEN}
uniform vec3 uShip;
uniform mat3 uShipTurn;
bool sheltered(vec3 at) {
  vec3 spot = rainAt((at - uShip) * uShipTurn);
  if (any(lessThan(spot.xy, vec2(0.0))) || any(greaterThan(spot.xy, vec2(1.0)))) return false;
  // A hand's breadth early, or one now and then would seem to fall on this side of a wall.
  return texelFetch(uRainDepth, ivec2(spot.xy * float(textureSize(uRainDepth, 0).x)), 0).r < spot.z + 0.007;
}`,
    bind(p) {
      bindTexture(gl, 0, shade)
      gl.bindSampler(0, plain)
      gl.uniform1i(p.at('uRainDepth'), 0)
      gl.uniformMatrix3fv(p.at('uRainWay'), false, way)
      gl.uniform3fv(p.at('uShip'), ship!.pose.at)
      gl.uniformMatrix3fv(p.at('uShipTurn'), false, ship!.pose.turn)
    },
    free: () => gl.bindSampler(0, null),
  }

  return {
    glsl: WET, bind, shelter,
    /** How wet things in the open are, 0 to 1, and how much water still runs off them. */
    get soaked() {
      return soaked
    },
    get running() {
      return running
    },
    set ship(to: Ship) {
      ship = to
    },
    /** At once as wet as after a long time in this rain. */
    settle(mm: number) {
      soaked = mm > 0.05 ? 1 : 0
      running = Math.min(1, (mm / 12) ** 0.6)
      waited = PAUSE
    },
    /** `moves` is how fast she goes over the sea, m/s. */
    step(dt: number, fall: Rainfall, moves: [number, number], wipers: { turn: number; still: number }) {
      wiper = wipers
      if (!ship) return
      rain = fall.rain
      seconds += dt
      // A light rain needs a minute or two to wet everything, a downpour seconds. Drying takes minutes, and wind helps.
      const windy = Math.hypot(...fall.wind)
      if (rain > 0.05) soaked = Math.min(1, soaked + dt * 0.012 * rain ** 0.8)
      else soaked = Math.max(0, soaked - dt * (0.0035 + 0.0006 * windy))
      const flows = Math.min(1, (rain / 12) ** 0.6)
      running += (flows - running) * (1 - Math.exp(-dt / (flows > running ? 4 : 25)))
      if (running < 0.002) running = 0
      const { pose } = ship
      const comes = back(pose, [moves[0] - fall.wind[0], FALLS, moves[1] - fall.wind[1]])
      const long = Math.hypot(...comes)
      const soon = 1 - Math.exp(-dt / 2.5)
      from = from.map((v, i) => v + (comes[i] / long - v) * soon) as Vector
      const down = back(pose, [0, -1, 0])
      list = list.map((v, i) => v + (down[2 * i] - v) * soon) as [number, number]
      if (shipped.busy) {
        const { depth, foam, wet: damp, fresh, vx, vz } = shipped
        for (let j = 0, k = 0; j < ALONG; j++) {
          for (let i = 0; i < ACROSS; i++, k++) {
            const [a, b] = [(j * ACROSS * 2 + i) * 4, (j * ACROSS * 2 + i + ACROSS) * 4]
            cells[a] = depth[k]
            cells[a + 1] = foam[k]
            cells[a + 2] = vx[k]
            cells[a + 3] = vz[k]
            cells[b] = damp[k]
            cells[b + 1] = fresh[k]
          }
        }
        bindTexture(gl, ABOARD, aboard)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ACROSS * 2, ALONG, gl.RGBA, gl.FLOAT, cells)
      }
      if (soaked <= 0 && rain <= 0.03 && !shipped.busy) return void (waited = PAUSE)
      if (++waited < PAUSE) return
      waited = 0
      const l = Math.hypot(...from)
      const [x, y, z] = from.map((v) => v / l)
      // Square to it: one way along the boat, one across.
      const flat = Math.hypot(y, z)
      const a = [0, z / flat, -y / flat]
      const b = [y * a[2] - z * a[1], z * a[0] - x * a[2], x * a[1] - y * a[0]]
      way.set([...a, ...b, x, y, z])
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.viewport(0, 0, SIZE, SIZE)
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.disable(gl.CULL_FACE)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1.5, 2)
      program.use()
      gl.uniformMatrix3fv(program.at('uRainWay'), false, way)
      ship.every(program)
      gl.disable(gl.POLYGON_OFFSET_FILL)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    },
  }
}
export type Wet = ReturnType<typeof createWet>
