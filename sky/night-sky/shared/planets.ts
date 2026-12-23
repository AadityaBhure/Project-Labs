/*
 * Where the planets are, how bright and how large, and the four large moons of Jupiter.
 *
 * Paths come from the Jet Propulsion Laboratory's approximate elements for 1800 to 2050, and the moons
 * from the shorter method in Meeus, Astronomical Algorithms. Directions are among the stars as they stood
 * in 2000: x towards the spring point, z towards the north pole.
 */

import type { Vector } from '../../day-and-night/shared/heavens.ts'
import { dot } from '../../day-and-night/shared/heavens.ts'

const RAD = Math.PI / 180
const sin = (degrees: number) => Math.sin(degrees * RAD)
const cos = (degrees: number) => Math.cos(degrees * RAD)
const TILT = 23.43928
const CENTURY = 36_525
/** Days that light needs to cross the distance from the Earth to the sun. */
const LIGHT = 0.0057755
/** Days since noon on 1 January 2000. */
export const days = (time: number) => time / 86_400_000 - 10_957.5

export const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (v: Vector): Vector => {
  const long = Math.hypot(...v) || 1
  return [v[0] / long, v[1] / long, v[2] / long]
}
/** A direction from right ascension and declination in degrees. */
export const among = (ra: number, dec: number): Vector => [cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec)]

/** Size of the path, its stretch and lean, place along it, nearest point and crossing: at 2000, and change in a century. */
type Path = [number, number, number, number, number, number]
const EARTH: [Path, Path] = [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]]
const PATHS = {
  mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
} satisfies Record<string, [Path, Path]>

export type Planet = keyof typeof PATHS
export const PLANETS = Object.keys(PATHS) as Planet[]

/** Radius at the equator in units of the distance from the Earth to the sun, and the north pole's direction. */
const BODIES: Record<Planet, { radius: number; pole: Vector }> = {
  mercury: { radius: 1.6308e-5, pole: among(281.01, 61.41) },
  venus: { radius: 4.0454e-5, pole: among(272.76, 67.16) },
  mars: { radius: 2.2702e-5, pole: among(317.68, 52.89) },
  jupiter: { radius: 4.7789e-4, pole: among(268.06, 64.5) },
  saturn: { radius: 4.0287e-4, pole: among(40.59, 83.54) },
}

/** Where a path has led after `d` days, seen from the sun, along the ecliptic. */
function follow([start, change]: [Path, Path], d: number): Vector {
  const T = d / CENTURY
  const [a, e, lean, along, nearest, crossing] = start.map((v, i) => v + change[i] * T)
  const mean = (((along - nearest) % 360) + 540) % 360 - 180
  let E = mean + (e / RAD) * sin(mean)
  for (let i = 0; i < 6; i++) E += (mean - (E - (e / RAD) * sin(E))) / (1 - e * cos(E))
  const x = a * (cos(E) - e)
  const y = a * Math.sqrt(1 - e * e) * sin(E)
  const w = nearest - crossing
  const [u, v] = [x * cos(w) - y * sin(w), x * sin(w) + y * cos(w)]
  return [u * cos(crossing) - v * sin(crossing) * cos(lean), u * sin(crossing) + v * cos(crossing) * cos(lean), v * sin(lean)]
}
const toStars = ([x, y, z]: Vector): Vector => [x, y * cos(TILT) - z * sin(TILT), y * sin(TILT) + z * cos(TILT)]

export interface Wanderer {
  id: Planet
  /** Direction among the stars. */
  at: Vector
  /** Distances in units of that from the Earth to the sun. */
  distance: number
  /** Radius as seen, radians. */
  radius: number
  magnitude: number
  /** Share of the disc that is lit. */
  lit: number
  /** Directions: the sun seen from the planet, and the planet's north pole. */
  lamp: Vector
  pole: Vector
  /** How far its north pole leans towards us, as a sine: for Saturn, how open the rings are. */
  open: number
}

export function planet(id: Planet, d: number): Wanderer {
  const earth = follow(EARTH, d)
  let from = follow(PATHS[id], d)
  // We see it where it was when its light set out.
  for (let i = 0; i < 2; i++) from = follow(PATHS[id], d - LIGHT * Math.hypot(...minus(from, earth)))
  const away = minus(from, earth)
  const distance = Math.hypot(...away)
  const sunward = Math.hypot(...from)
  const at = unit(toStars(away))
  const lamp = unit(toStars([-from[0], -from[1], -from[2]]))
  const { radius, pole } = BODIES[id]
  const open = -dot(pole, at)
  const i = Math.acos(Math.min(1, Math.max(-1, -dot(at, lamp)))) / RAD
  const far = 5 * Math.log10(distance * sunward)
  const magnitude = {
    mercury: () => -0.42 + 0.038 * i - 0.000273 * i * i + 2e-6 * i ** 3,
    venus: () => -4.4 + 0.0009 * i + 0.000239 * i * i - 6.5e-7 * i ** 3,
    mars: () => -1.52 + 0.016 * i,
    jupiter: () => -9.4 + 0.005 * i,
    saturn: () => -8.88 + 0.044 * i - 2.6 * Math.abs(open) + 1.25 * open * open,
  }[id]() + far
  return { id, at, distance, radius: Math.asin(radius / distance), magnitude, lit: (1 + cos(i)) / 2, lamp, pole, open }
}

export const MOONS = ['Io', 'Europa', 'Ganymede', 'Callisto']
export interface JupiterNow {
  /** Offsets in Jupiter's radii, to the west and to the north, and whether the planet hides it. */
  moons: { west: number; north: number; hidden: boolean }[]
  /** Which longitude of its cloud map faces us, degrees. */
  facing: number
}

export function jupiterNow(d: number): JupiterNow {
  const V = 172.74 + 0.00111588 * d
  const M = 357.529 + 0.9856003 * d
  const N = 20.02 + 0.0830853 * d + 0.329 * sin(V)
  const J = 66.115 + 0.9025179 * d - 0.329 * sin(V)
  const A = 1.915 * sin(M) + 0.02 * sin(2 * M)
  const B = 5.555 * sin(N) + 0.168 * sin(2 * N)
  const K = J + A - B
  const R = 1.00014 - 0.01671 * cos(M) - 0.00014 * cos(2 * M)
  const r = 5.20872 - 0.25208 * cos(N) - 0.00611 * cos(2 * N)
  const far = Math.sqrt(r * r + R * R - 2 * r * R * cos(K))
  const psi = Math.asin((R / far) * sin(K)) / RAD
  const along = 34.35 + 0.083091 * d + 0.329 * sin(V) + B
  const DS = 3.12 * sin(along + 42.8)
  const DE = DS - 2.22 * sin(psi) * cos(along + 22) - (1.3 * (r - far)) / far * sin(along - 100.5)
  const s = d - far / 173
  const u = [163.8069 + 203.4058646 * s, 358.414 + 101.2916335 * s, 5.7176 + 50.234518 * s, 224.8092 + 21.48798 * s].map((v) => v + psi - B)
  const G = 331.18 + 50.310482 * s
  const H = 87.45 + 21.569231 * s
  const far4 = [5.9057 - 0.0244 * cos(2 * (u[0] - u[1])), 9.3966 - 0.0882 * cos(2 * (u[1] - u[2])), 14.9883 - 0.0216 * cos(G), 26.3627 - 0.1939 * cos(H)]
  const nudge = [0.473 * sin(2 * (u[0] - u[1])), 1.065 * sin(2 * (u[1] - u[2])), 0.165 * sin(G), 0.843 * sin(H)]
  return {
    moons: far4.map((away, i) => {
      const at = u[i] + nudge[i]
      const west = away * sin(at)
      const north = -away * cos(at) * sin(DE)
      return { west, north, hidden: cos(at) < 0 && Math.hypot(west, north * 1.07) < 1 }
    }),
    facing: (((290.28 + 870.1869088 * s + psi - B) % 360) + 360) % 360,
  }
}

/** Turns directions as they stood in 2000 into today's, column by column: the Earth's axis slowly circles. */
export function precession(d: number): Float32Array {
  const T = d / CENTURY
  const [zeta, z, theta] = [0.6406161 * T, 0.6406161 * T, 0.556753 * T]
  const [cx, sx, cz, sz, ct, st] = [cos(zeta), sin(zeta), cos(z), sin(z), cos(theta), sin(theta)]
  return new Float32Array([
    cx * ct * cz - sx * sz, cx * ct * sz + sx * cz, cx * st,
    -sx * ct * cz - cx * sz, -sx * ct * sz + cx * cz, -sx * st,
    -st * cz, -st * sz, ct,
  ])
}

/** Both given column by column. */
export function times(a: Float32Array, b: Float32Array): Float32Array {
  const c = new Float32Array(9)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[i * 3 + j] = a[j] * b[i * 3] + a[3 + j] * b[i * 3 + 1] + a[6 + j] * b[i * 3 + 2]
  return c
}
export const turned = (m: Float32Array, [x, y, z]: Vector): Vector => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z]
export const turnedBack = (m: Float32Array, v: Vector): Vector => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
