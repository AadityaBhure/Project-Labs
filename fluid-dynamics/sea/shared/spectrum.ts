/*
 * What a real sea contains: how much energy at each wave length and direction. Every test in this
 * section draws its waves from here, so they all describe the same sea.
 *
 * Wind sea: JONSWAP spectrum with Hasselmann directional spreading, settling into the fully grown
 * sea of Pierson and Moskowitz, 1964, once the wind has blown over enough water. Swell: a narrow peak of a
 * chosen height and period. Equations follow Horvath, "Empirical directional wave spectra for
 * computer graphics", 2015. No graphics code here.
 *
 * Axes: x and z on the water, y up. Metres, seconds, radians.
 */

export const GRAVITY = 9.81
/** Surface tension over density, m³/s². Matters only below about 5 cm. */
const CAPILLARY = 0.074 / 1000

export interface SeaState {
  /** Wind speed 10 m up, m/s. */
  wind: number
  /** Direction the wind blows towards, radians from +x to +z. */
  windAngle: number
  /** Distance the wind has blown over, m. */
  fetch: number
  /** How strongly wind waves line up with the wind: 1 is what is measured at sea. */
  align: number
  /** Significant height of the swell from distant storms, m. */
  swellHeight: number
  /** Peak period of the swell, s. */
  swellPeriod: number
  swellAngle: number
  /** A second swell, from another storm. */
  crossHeight: number
  crossPeriod: number
  crossAngle: number
  /** Water depth, m. */
  depth: number
  gravity: number
}

/** Deeper than this, no wave here feels the bottom. */
export const DEEP = 400

/** The reference sea for every comparison: a fresh breeze over a long ocean swell. */
export const REFERENCE: SeaState = {
  wind: 9,
  windAngle: Math.PI * 0.6,
  fetch: 150_000,
  align: 1,
  swellHeight: 2.5,
  swellPeriod: 13,
  swellAngle: Math.PI / 2,
  crossHeight: 0,
  crossPeriod: 10,
  crossAngle: 0,
  depth: DEEP,
  gravity: GRAVITY,
}

/** Deep water on Earth, with surface tension. */
export const frequency = (k: number) => Math.sqrt(GRAVITY * k + CAPILLARY * k ** 3)

export interface Dispersion {
  /** Angular frequency of a wave with wavenumber k. */
  omega(k: number): number
  /** Speed at which its energy travels. */
  group(k: number): number
  /** Sideways over up-and-down movement: 1 in deep water, more where the bottom flattens the orbits. */
  stretch(k: number): number
}

export function dispersion({ gravity, depth }: Pick<SeaState, 'gravity' | 'depth'>): Dispersion {
  const deep = depth >= DEEP
  const bottom = (k: number) => (deep ? 1 : Math.tanh(Math.min(20, k * depth)))
  const omega = (k: number) => Math.sqrt((gravity * k + CAPILLARY * k ** 3) * bottom(k))
  return {
    omega,
    group(k) {
      const t = bottom(k)
      const feel = deep ? 0 : (gravity * k + CAPILLARY * k ** 3) * depth * (1 - t * t)
      return ((gravity + 3 * CAPILLARY * k * k) * t + feel) / (2 * omega(k))
    },
    stretch: (k) => 1 / Math.max(0.05, bottom(k)),
  }
}

/** Peak frequency x wind speed / gravity in a sea that can grow no further: its waves outrun the wind. */
const GROWN = 0.855

/**
 * The shape of the wind sea. JONSWAP describes seas that are still growing and has no end to it, so
 * its peak is eased into that of a fully grown sea. How sharply it eases was chosen to follow the
 * wave heights of Groen and Dorrestein, 1976; that the peak's extra height fades meanwhile is assumed.
 */
export function windSea({ wind, fetch, gravity }: Pick<SeaState, 'wind' | 'fetch' | 'gravity'>) {
  const run = (gravity * fetch) / wind ** 2
  const young = 22 * run ** (-1 / 3)
  const age = (young ** 6 + GROWN ** 6) ** (1 / 6)
  return {
    peak: (age * gravity) / wind,
    alpha: Math.max(0.0081, 0.076 * run ** -0.22),
    gamma: 1 + 2.3 * Math.min(1, (age - GROWN) / 0.5),
  }
}

function jonswapShape(omega: number, peak: number, gamma: number, gravity: number): number {
  const sigma = omega <= peak ? 0.07 : 0.09
  const r = Math.exp(-((omega - peak) ** 2) / (2 * sigma ** 2 * peak ** 2))
  return (gravity ** 2 / omega ** 5) * Math.exp(-1.25 * (peak / omega) ** 4) * gamma ** r
}

function logGamma(x: number): number {
  // Stirling's series, after shifting x to where it is accurate.
  let shift = 0
  while (x < 8) shift -= Math.log(x++)
  return shift + (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3)
}

/** Scales cos²ˢ(θ/2) so that it integrates to 1 over all directions. */
const spreadScale = (s: number) =>
  Math.exp((2 * s - 1) * Math.LN2 + 2 * logGamma(s + 1) - logGamma(2 * s + 1)) / Math.PI

const SWELL_GAMMA = 6
/** Narrow: real swell has sorted itself by direction on its way here. */
const SWELL_SPREAD = 45
/** Significant height cannot stay above about this share of the depth: the waves break. */
const DEPTH_LIMIT = 0.55

/** One family of waves. Its energy at (k, θ) is energy(k) x ((1 + cos(θ - angle)) / 2)^power(k). */
export interface WaveSystem {
  angle: number
  energy(k: number): number
  power(k: number): number
}

export interface Spectrum extends Dispersion {
  state: SeaState
  systems: WaveSystem[]
  /** Energy density over the wave-vector plane, m⁴: variance per unit dkx dkz. */
  density(kx: number, kz: number): number
}

export function createSpectrum(state: SeaState): Spectrum {
  const { gravity, depth } = state
  const law = dispersion(state)
  const systems: WaveSystem[] = []

  const { peak: windOmega, alpha, gamma } = windSea(state)
  // Shallow water holds less energy: the TMA correction of Bouws and others, 1985.
  const shallow = (omega: number) => {
    if (depth >= DEEP) return 1
    const w = omega * Math.sqrt(depth / gravity)
    return w <= 1 ? 0.5 * w * w : w < 2 ? 1 - 0.5 * (2 - w) ** 2 : 1
  }
  const lineUp = (k: number) => {
    const ratio = law.omega(k) / windOmega
    const s =
      ratio <= 1
        ? 6.97 * ratio ** 4.06
        : 9.77 * ratio ** (-2.33 - 1.45 * ((state.wind * windOmega) / gravity - 1.17))
    return Math.min(120, Math.max(0.02, s * state.align))
  }
  systems.push({
    angle: state.windAngle,
    energy(k) {
      const omega = law.omega(k)
      return (alpha * jonswapShape(omega, windOmega, gamma, gravity) * shallow(omega) * spreadScale(lineUp(k)) * law.group(k)) / k
    },
    power: lineUp,
  })

  for (const [asked, period, angle] of [
    [state.swellHeight, state.swellPeriod, state.swellAngle],
    [state.crossHeight, state.crossPeriod, state.crossAngle],
  ]) {
    const height = depth >= DEEP ? asked : Math.min(asked, DEPTH_LIMIT * depth)
    if (height <= 0) continue
    const peak = (2 * Math.PI) / period
    // Scale the shape to the height asked for: height = 4 √variance.
    let area = 0
    const step = peak / 400
    for (let w = step; w < peak * 4; w += step) area += jonswapShape(w, peak, SWELL_GAMMA, gravity) * step
    const scale = ((height ** 2 / 16) * spreadScale(SWELL_SPREAD)) / area
    systems.push({
      angle,
      energy(k) {
        const omega = law.omega(k)
        return omega < peak * 4 ? (scale * jonswapShape(omega, peak, SWELL_GAMMA, gravity) * law.group(k)) / k : 0
      },
      power: () => SWELL_SPREAD,
    })
  }

  return {
    ...law, state, systems,
    density(kx, kz) {
      const k = Math.hypot(kx, kz)
      if (k < 1e-6) return 0
      let sum = 0
      for (const system of systems) {
        const facing = (1 + (kx * Math.cos(system.angle) + kz * Math.sin(system.angle)) / k) / 2
        sum += system.energy(k) * Math.max(0, facing) ** system.power(k)
      }
      return sum
    },
  }
}

export interface Moments {
  /** Significant wave height, m: about what a sailor would call the wave height. */
  height: number
  /** Mean square slope. */
  slope: number
}

/** Integrates the spectrum between two wavenumbers. */
export function moments(spectrum: Spectrum, from = 0.002, to = 400): Moments {
  let m0 = 0
  let slope = 0
  const rings = 500
  const grow = (to / from) ** (1 / rings)
  for (let i = 0; i < rings; i++) {
    const k = from * grow ** (i + 0.5)
    const dk = from * grow ** i * (grow - 1)
    // Every system's directions integrate to 1, once its scale is included.
    for (const system of spectrum.systems) {
      const variance = (system.energy(k) / spreadScale(system.power(k))) * k * dk
      m0 += variance
      slope += variance * k * k
    }
  }
  return { height: 4 * Math.sqrt(m0), slope }
}

/** Mean square slope of the real sea, measured from sun glitter: Cox and Munk, 1954. */
export const measuredSlope = (wind: number) => 0.003 + 0.00512 * wind

/**
 * Fraction of the sea covered by whitecaps, both breaking and fading: Callaghan and others, 2008, from
 * photographs of the open Atlantic. It was fitted up to 23 m/s; past that, cover grows only gently.
 */
export const measuredFoam = (wind: number) =>
  wind < 10.18 ? 3.18e-5 * Math.max(0, wind - 3.7) ** 3 : 4.82e-6 * (Math.min(wind, 23.09) + 1.98) ** 3 + 0.006 * Math.max(0, wind - 23.09)

/* ---- Tiles: the spectrum cut into bands, each on its own repeating square. ---- */

export interface Band {
  /** Side of the repeating square, m. */
  size: number
  /** Wavenumbers this band carries. */
  from: number
  to: number
}

/** Sizes share no common multiple, so the combined sea repeats only over enormous distances. */
export const BAND_SIZES = [1499, 211, 31, 4.7]

export function bands(resolution: number, sizes = BAND_SIZES): Band[] {
  let from = 1e-6
  return sizes.map((size, i) => {
    const nyquist = (Math.PI * resolution) / size
    const to = i + 1 < sizes.length ? (6 * 2 * Math.PI) / sizes[i + 1] : nyquist * 0.98
    const band = { size, from, to: Math.min(to, nyquist * 0.98) }
    from = band.to
    return band
  })
}

/** Two normally distributed numbers that depend only on the indices, whatever the resolution. */
function gaussianPair(n: number, m: number, band: number): [number, number] {
  let h = Math.imul(n + 4096, 0x9e3779b1) ^ Math.imul(m + 4096, 0x85ebca77) ^ Math.imul(band + 1, 0xc2b2ae3d)
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
    h ^= h >>> 15
    return (h >>> 0) / 4294967296
  }
  next()
  const r = Math.sqrt(-2 * Math.log(Math.max(1e-9, next())))
  const a = 2 * Math.PI * next()
  return [r * Math.cos(a), r * Math.sin(a)]
}

const drawn = new Map<string, Float32Array>()

/** The random part of one band. It never changes, so altering the sea reshapes it instead of replacing it. */
function randomPart(index: number, N: number): Float32Array {
  const key = `${index} ${N}`
  let found = drawn.get(key)
  if (!found) {
    found = new Float32Array(N * N * 2)
    for (let m = 0; m < N; m++) {
      for (let n = 0; n < N; n++) found.set(gaussianPair(n < N / 2 ? n : n - N, m < N / 2 ? m : m - N, index), (m * N + n) * 2)
    }
    drawn.set(key, found)
  }
  return found
}

const TABLE = 512

/**
 * Starting amplitudes for one band: for each wave vector, h0(k) and the conjugate of h0(-k), as
 * four numbers. Index n runs 0..N-1 and stands for n or n - N, the usual FFT order.
 */
export function initialAmplitudes(spectrum: Spectrum, band: Band, index: number, resolution: number): Float32Array {
  const N = resolution
  const dk = (2 * Math.PI) / band.size
  const random = randomPart(index, N)
  const single = new Float32Array(N * N * 2)
  const low = Math.max(band.from, dk * 0.99)
  const range = Math.log((band.to * 1.001) / low)
  // Everything that depends only on wave length is worked out once per length.
  const tables = spectrum.systems.map((system) => {
    const energy = new Float32Array(TABLE + 1)
    const power = new Float32Array(TABLE + 1)
    for (let i = 0; i <= TABLE; i++) {
      const k = low * Math.exp((range * i) / TABLE)
      energy[i] = Math.sqrt(system.energy(k))
      power[i] = system.power(k) / 2
    }
    return { energy, power, x: Math.cos(system.angle), z: Math.sin(system.angle) }
  })
  let expected = 0
  let got = 0
  for (let m = 0; m < N; m++) {
    const b = m < N / 2 ? m : m - N
    for (let n = 0; n < N; n++) {
      const a = n < N / 2 ? n : n - N
      const length = Math.sqrt(a * a + b * b)
      const k = length * dk
      if (k < band.from || k >= band.to || length === 0 || a === -N / 2 || b === -N / 2) continue
      const place = Math.min(TABLE - 1e-3, Math.max(0, (Math.log(k / low) / range) * TABLE))
      const i = Math.floor(place)
      const f = place - i
      let density = 0
      for (const t of tables) {
        const root = t.energy[i] + (t.energy[i + 1] - t.energy[i]) * f
        if (root < 1e-12) continue
        const facing = (1 + (a * t.x + b * t.z) / length) / 2
        if (facing > 0) density += (root * facing ** (t.power[i] + (t.power[i + 1] - t.power[i]) * f)) ** 2
      }
      const size = 0.5 * Math.sqrt(density) * dk
      const at = (m * N + n) * 2
      single[at] = random[at] * size
      single[at + 1] = random[at + 1] * size
      expected += 2 * size * size
      got += single[at] ** 2 + single[at + 1] ** 2
    }
  }
  // A long swell lives in a handful of waves, so chance alone could make it a fifth too high or too
  // low. Keep the random pattern but give the band the energy it should have.
  const level = got > 0 ? Math.sqrt(expected / got) : 1
  const out = new Float32Array(N * N * 4)
  for (let m = 0; m < N; m++) {
    for (let n = 0; n < N; n++) {
      const i = m * N + n
      const j = ((N - m) % N) * N + ((N - n) % N)
      out[i * 4] = single[i * 2] * level
      out[i * 4 + 1] = single[i * 2 + 1] * level
      out[i * 4 + 2] = single[j * 2] * level
      out[i * 4 + 3] = -single[j * 2 + 1] * level
    }
  }
  return out
}

export interface PlaneWave {
  amplitude: number
  kx: number
  kz: number
  omega: number
  phase: number
}

/** The strongest individual waves in a set of bands: cos(k·x - ωt + phase). */
export function strongestWaves(amplitudes: Float32Array[], bandList: Band[], resolution: number, count: number, omega = frequency): PlaneWave[] {
  const waves: PlaneWave[] = []
  bandList.forEach((band, b) => {
    const dk = (2 * Math.PI) / band.size
    for (let i = 0; i < resolution * resolution; i++) {
      const re = amplitudes[b][i * 4]
      const im = amplitudes[b][i * 4 + 1]
      if (re === 0 && im === 0) continue
      const n = i % resolution
      const m = Math.floor(i / resolution)
      const kx = (n < resolution / 2 ? n : n - resolution) * dk
      const kz = (m < resolution / 2 ? m : m - resolution) * dk
      waves.push({ amplitude: 2 * Math.hypot(re, im), kx, kz, omega: omega(Math.hypot(kx, kz)), phase: Math.atan2(im, re) })
    }
  })
  return waves.sort((a, b) => b.amplitude - a.amplitude).slice(0, count)
}

/**
 * A fixed number of waves chosen to carry the whole spectrum between them: equal steps of wave
 * length, each given all the energy of its slice. The fair way to pick waves for a cheap sea.
 */
export function representativeWaves(spectrum: Spectrum, count: number, to = 20): PlaneWave[] {
  const from = 0.008
  const waves: PlaneWave[] = []
  const grow = (to / from) ** (1 / count)
  const angles = 72
  for (let i = 0; i < count; i++) {
    const [a, b] = gaussianPair(i, 7, 9)
    const pick = Math.atan2(a, b) / (2 * Math.PI) + 0.5
    const low = from * grow ** i
    const k = low * grow ** (0.25 + 0.5 * pick)
    const density = Array.from({ length: angles }, (_, j) => {
      const angle = (j / angles) * 2 * Math.PI
      return spectrum.density(k * Math.cos(angle), k * Math.sin(angle))
    })
    const total = density.reduce((sum, d) => sum + d, 0)
    // Draw the direction at random in proportion to the energy travelling that way.
    let target = ((i * 0.618034 + pick * 0.3) % 1) * total
    let j = 0
    while (j < angles - 1 && (target -= density[j]) > 0) j++
    const angle = (j / angles) * 2 * Math.PI
    const variance = total * ((2 * Math.PI) / angles) * k * low * (grow - 1)
    waves.push({
      amplitude: Math.sqrt(2 * variance), kx: k * Math.cos(angle), kz: k * Math.sin(angle),
      omega: spectrum.omega(k), phase: a * 7,
    })
  }
  return waves
}
