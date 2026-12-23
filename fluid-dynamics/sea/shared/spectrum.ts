/*
 * What a real sea contains: how much energy at each wave length and direction. Every test in this
 * section draws its waves from here, so they all describe the same sea.
 *
 * Wind sea: JONSWAP spectrum with Hasselmann directional spreading. Swell: a narrow peak of a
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
  /** Significant height of the swell from distant storms, m. */
  swellHeight: number
  /** Peak period of the swell, s. */
  swellPeriod: number
  swellAngle: number
}

/** The reference sea for every comparison: a fresh breeze over a long ocean swell. */
export const REFERENCE: SeaState = {
  wind: 9,
  windAngle: Math.PI * 0.6,
  fetch: 150_000,
  swellHeight: 2.5,
  swellPeriod: 13,
  swellAngle: Math.PI / 2,
}

/** Deep water, with surface tension. */
export const frequency = (k: number) => Math.sqrt(GRAVITY * k + CAPILLARY * k ** 3)
const groupSpeed = (k: number) => (GRAVITY + 3 * CAPILLARY * k * k) / (2 * frequency(k))

export const windPeak = (s: SeaState) => 22 * (GRAVITY ** 2 / (s.wind * s.fetch)) ** (1 / 3)

function jonswapShape(omega: number, peak: number, gamma: number): number {
  const sigma = omega <= peak ? 0.07 : 0.09
  const r = Math.exp(-((omega - peak) ** 2) / (2 * sigma ** 2 * peak ** 2))
  return (GRAVITY ** 2 / omega ** 5) * Math.exp(-1.25 * (peak / omega) ** 4) * gamma ** r
}

function logGamma(x: number): number {
  // Stirling's series, after shifting x to where it is accurate.
  let shift = 0
  while (x < 8) shift -= Math.log(x++)
  return shift + (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3)
}

/** cos²ˢ(θ/2), scaled to integrate to 1 over all directions. */
function spread(theta: number, s: number): number {
  const scale = Math.exp((2 * s - 1) * Math.LN2 + 2 * logGamma(s + 1) - logGamma(2 * s + 1)) / Math.PI
  return scale * Math.abs(Math.cos(theta / 2)) ** (2 * s)
}

const SWELL_GAMMA = 6
/** Narrow: real swell has sorted itself by direction on its way here. */
const SWELL_SPREAD = 45

export interface Spectrum {
  state: SeaState
  /** Energy density over the wave-vector plane, m⁴: variance per unit dkx dkz. */
  density(kx: number, kz: number): number
}

export function createSpectrum(state: SeaState): Spectrum {
  const windOmega = windPeak(state)
  const alpha = 0.076 * (state.wind ** 2 / (state.fetch * GRAVITY)) ** 0.22
  const swellOmega = (2 * Math.PI) / state.swellPeriod

  // Scale the swell's shape to the height asked for: height = 4 √variance.
  let area = 0
  const step = swellOmega / 400
  for (let w = step; w < swellOmega * 4; w += step) area += jonswapShape(w, swellOmega, SWELL_GAMMA) * step
  const swellScale = state.swellHeight ** 2 / 16 / area

  const hasselmann = (ratio: number) =>
    ratio <= 1
      ? 6.97 * ratio ** 4.06
      : 9.77 * ratio ** (-2.33 - 1.45 * ((state.wind * windOmega) / GRAVITY - 1.17))

  return {
    state,
    density(kx, kz) {
      const k = Math.hypot(kx, kz)
      if (k < 1e-6) return 0
      const omega = frequency(k)
      const angle = Math.atan2(kz, kx)
      const wind = alpha * jonswapShape(omega, windOmega, 3.3) * spread(angle - state.windAngle, hasselmann(omega / windOmega))
      const swell =
        omega < swellOmega * 4
          ? swellScale * jonswapShape(omega, swellOmega, SWELL_GAMMA) * spread(angle - state.swellAngle, SWELL_SPREAD)
          : 0
      return ((wind + swell) * groupSpeed(k)) / k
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
  const rings = 400
  const angles = 144
  const grow = (to / from) ** (1 / rings)
  for (let i = 0; i < rings; i++) {
    const k = from * grow ** (i + 0.5)
    const dk = from * grow ** i * (grow - 1)
    let ring = 0
    for (let j = 0; j < angles; j++) {
      const a = ((j + 0.5) / angles) * 2 * Math.PI
      ring += spectrum.density(k * Math.cos(a), k * Math.sin(a))
    }
    const variance = ring * ((2 * Math.PI) / angles) * k * dk
    m0 += variance
    slope += variance * k * k
  }
  return { height: 4 * Math.sqrt(m0), slope }
}

/** Mean square slope of the real sea, measured from sun glitter: Cox and Munk, 1954. */
export const measuredSlope = (wind: number) => 0.003 + 0.00512 * wind

/** Fraction of a developed sea covered by whitecaps: Stramska and Petelski, 2003. */
export const measuredFoam = (wind: number) => 5e-5 * Math.max(0, wind - 4.47) ** 3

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

/**
 * Starting amplitudes for one band: for each wave vector, h0(k) and the conjugate of h0(-k), as
 * four numbers. Index n runs 0..N-1 and stands for n or n - N, the usual FFT order.
 */
export function initialAmplitudes(spectrum: Spectrum, band: Band, index: number, resolution: number): Float32Array {
  const N = resolution
  const dk = (2 * Math.PI) / band.size
  const single = new Float32Array(N * N * 2)
  const signed = (n: number) => (n < N / 2 ? n : n - N)
  let expected = 0
  let drawn = 0
  for (let m = 0; m < N; m++) {
    for (let n = 0; n < N; n++) {
      const a = signed(n)
      const b = signed(m)
      const k = Math.hypot(a, b) * dk
      if (k < band.from || k >= band.to || a === -N / 2 || b === -N / 2) continue
      const [re, im] = gaussianPair(a, b, index)
      const size = 0.5 * Math.sqrt(spectrum.density(a * dk, b * dk)) * dk
      expected += 2 * size * size
      drawn += (re * re + im * im) * size * size
      single[(m * N + n) * 2] = re * size
      single[(m * N + n) * 2 + 1] = im * size
    }
  }
  // A long swell lives in a handful of waves, so chance alone could make it a fifth too high or too
  // low. Keep the random pattern but give the band the energy it should have.
  const level = drawn > 0 ? Math.sqrt(expected / drawn) : 1
  for (let i = 0; i < single.length; i++) single[i] *= level

  const out = new Float32Array(N * N * 4)
  for (let m = 0; m < N; m++) {
    for (let n = 0; n < N; n++) {
      const i = m * N + n
      const j = ((N - m) % N) * N + ((N - n) % N)
      out[i * 4] = single[i * 2]
      out[i * 4 + 1] = single[i * 2 + 1]
      out[i * 4 + 2] = single[j * 2]
      out[i * 4 + 3] = -single[j * 2 + 1]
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
export function strongestWaves(amplitudes: Float32Array[], bandList: Band[], resolution: number, count: number): PlaneWave[] {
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
      waves.push({ amplitude: 2 * Math.hypot(re, im), kx, kz, omega: frequency(Math.hypot(kx, kz)), phase: Math.atan2(im, re) })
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
      omega: frequency(k), phase: a * 7,
    })
  }
  return waves
}
