/*
 * The colour of clear air, worked out from what air is made of: molecules that scatter blue light
 * most, a little haze near the sea, and ozone high up. The method is Hillaire's ("A Scalable and
 * Production Ready Sky and Atmosphere Rendering Technique", 2020), and so are the numbers for haze.
 *
 * Molecules and ozone are counted at 620, 550 and 462 nanometres, near the middle of a screen's red,
 * green and blue. The usual 680 and 440 lie at the edges of what we see and turn dusk purple.
 *
 * Light is counted in shares of the sun's light above the air, which is about 133,000 lux.
 */

export type Colour = [number, number, number]

export const SUN_LUX = 133_000
const GROUND = 6360
const TOP = 6460
/** Kilometres above the sea. */
const EYE = 0.005
const RAYLEIGH: Colour = [8.4e-3, 13.56e-3, 27.2e-3]
const HAZE = 3.996e-3
const HAZE_LOST = 4.44e-3
const OZONE: Colour = [2.2e-3, 1.88e-3, 0.39e-3]
const G = 0.8
/** Share of light the sea sends back up. */
const SEA = 0.06

const T_WIDE = 128
const T_HIGH = 48
const M_WIDE = 48
const M_HIGH = 16

export const luminance = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

/** Scattering by molecules and by haze, and everything lost, per kilometre at a height. */
function stuff(height: number, out: Float64Array) {
  const thin = Math.exp(-height / 8)
  const haze = Math.exp(-height / 1.2)
  const ozone = Math.max(0, 1 - Math.abs(height - 25) / 15)
  for (let i = 0; i < 3; i++) {
    out[i] = RAYLEIGH[i] * thin
    out[4 + i] = out[i] + HAZE_LOST * haze + OZONE[i] * ozone
  }
  out[3] = HAZE * haze
}

/** Distance to the top of the air from radius r in a direction whose cosine with "up" is mu. */
const toTop = (r: number, mu: number) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + TOP * TOP))
/** Cosine of the lowest direction that still clears the Earth. */
const edge = (r: number) => -Math.sqrt(Math.max(0, 1 - (GROUND / r) ** 2))
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export interface Air {
  /** Tables for the graphics card: light left after crossing the air, and light scattered many times. */
  through: { data: Float32Array; width: number; height: number }
  many: { data: Float32Array; width: number; height: number }
  /** Share of the sun's light that arrives directly from a height in degrees, disc and all. */
  direct(height: number): Colour
  /** Light from the whole sky on a flat sea, for a sun at this height. */
  fromSky(height: number): Colour
  /** Brightness of the sky in a direction, for checks. */
  look(rise: number, aside: number, sunHeight: number): Colour
}

export function createAir(): Air {
  const across = Math.sqrt(TOP * TOP - GROUND * GROUND)
  const here = new Float64Array(7)

  // Light left after crossing the air to space, from any height in any direction (Bruneton's layout).
  const through = new Float32Array(T_WIDE * T_HIGH * 4)
  for (let y = 0; y < T_HIGH; y++) {
    const rho = (across * y) / (T_HIGH - 1)
    const r = Math.sqrt(rho * rho + GROUND * GROUND)
    for (let x = 0; x < T_WIDE; x++) {
      const near = TOP - r
      const d = near + (x / (T_WIDE - 1)) * (rho + across - near)
      const mu = d <= 0 ? 1 : Math.max(-1, Math.min(1, (across * across - rho * rho - d * d) / (2 * r * d)))
      let [a, b, c] = [0, 0, 0]
      const steps = 40
      for (let i = 0; i < steps; i++) {
        const t = ((i + 0.5) / steps) * d
        stuff(Math.sqrt(r * r + t * t + 2 * r * mu * t) - GROUND, here)
        a += here[4]
        b += here[5]
        c += here[6]
      }
      const o = (y * T_WIDE + x) * 4
      through[o] = Math.exp((-a * d) / steps)
      through[o + 1] = Math.exp((-b * d) / steps)
      through[o + 2] = Math.exp((-c * d) / steps)
      through[o + 3] = 1
    }
  }

  const read = (table: Float32Array, wide: number, high: number, u: number, v: number, out: Float64Array) => {
    const x = Math.min(1, Math.max(0, u)) * (wide - 1)
    const y = Math.min(1, Math.max(0, v)) * (high - 1)
    const [x0, y0] = [Math.min(wide - 2, x | 0), Math.min(high - 2, y | 0)]
    const [fx, fy] = [x - x0, y - y0]
    const o = (y0 * wide + x0) * 4
    for (let i = 0; i < 3; i++) {
      const low = table[o + i] * (1 - fx) + table[o + 4 + i] * fx
      const top = table[o + wide * 4 + i] * (1 - fx) + table[o + wide * 4 + 4 + i] * fx
      out[i] = low * (1 - fy) + top * fy
    }
  }
  /** Sunlight reaching radius r when the sun's direction has cosine mu; none in the Earth's shadow. */
  function arriving(r: number, mu: number, out: Float64Array) {
    const low = edge(r)
    const seen = smooth(low - 0.0047, low + 0.0047, mu)
    if (seen <= 0) return void out.fill(0)
    const rho = Math.sqrt(Math.max(0, r * r - GROUND * GROUND))
    const near = TOP - r
    read(through, T_WIDE, T_HIGH, (toTop(r, Math.max(mu, low)) - near) / (rho + across - near), rho / across, out)
    for (let i = 0; i < 3; i++) out[i] *= seen
  }

  // Light that has already bounced once or more, assumed to arrive evenly from all sides.
  const many = new Float32Array(M_WIDE * M_HIGH * 4)
  const sun = new Float64Array(3)
  const DIRECTIONS = 48
  for (let y = 0; y < M_HIGH; y++) {
    const r = GROUND + Math.max(0.01, ((TOP - GROUND) * y) / (M_HIGH - 1))
    for (let x = 0; x < M_WIDE; x++) {
      const mu = sunCosine(x / (M_WIDE - 1))
      const flat = Math.sqrt(1 - mu * mu)
      const twice = [0, 0, 0]
      const again = [0, 0, 0]
      for (let n = 0; n < DIRECTIONS; n++) {
        // Even spread over the sphere.
        const up = 1 - (2 * (n + 0.5)) / DIRECTIONS
        const round = n * 2.399963
        const wide = Math.sqrt(1 - up * up)
        const towards = wide * Math.cos(round) * flat + up * mu
        const down = r * r * (up * up - 1) + GROUND * GROUND
        const hits = up < 0 && down >= 0
        const d = hits ? -r * up - Math.sqrt(down) : toTop(r, up)
        const left = [1, 1, 1]
        const steps = 18
        for (let i = 0; i < steps; i++) {
          const t = ((i + 0.5) / steps) * d
          const at = Math.sqrt(r * r + t * t + 2 * r * up * t)
          stuff(at - GROUND, here)
          arriving(at, (r * mu + t * towards) / at, sun)
          for (let c = 0; c < 3; c++) {
            const scattered = here[c] + here[3]
            const pass = Math.exp((-here[4 + c] * d) / steps)
            const share = (left[c] * scattered * (1 - pass)) / here[4 + c]
            twice[c] += (share * sun[c]) / (4 * Math.PI)
            again[c] += share
            left[c] *= pass
          }
        }
        if (hits) {
          const at = (r * mu + d * towards) / GROUND
          arriving(GROUND + 0.001, at, sun)
          for (let c = 0; c < 3; c++) twice[c] += (left[c] * sun[c] * Math.max(0, at) * SEA) / Math.PI
        }
      }
      const o = (y * M_WIDE + x) * 4
      // The fourth root, so that the last of twilight survives in half-precision numbers.
      for (let c = 0; c < 3; c++) many[o + c] = (twice[c] / DIRECTIONS / (1 - again[c] / DIRECTIONS)) ** 0.25
      many[o + 3] = 1
    }
  }

  const bounced = new Float64Array(3)
  function look(rise: number, aside: number, sunHeight: number): Colour {
    const r = GROUND + EYE
    const up = Math.sin((rise * Math.PI) / 180)
    const mu = Math.sin((sunHeight * Math.PI) / 180)
    const towards = Math.cos((rise * Math.PI) / 180) * Math.cos((sunHeight * Math.PI) / 180) * Math.cos((aside * Math.PI) / 180) + up * mu
    const d = toTop(r, up)
    const rayleigh = (3 / (16 * Math.PI)) * (1 + towards * towards)
    const haze = ((3 / (8 * Math.PI)) * (1 - G * G) * (1 + towards * towards)) / ((2 + G * G) * (1 + G * G - 2 * G * towards) ** 1.5)
    const sum: Colour = [0, 0, 0]
    const left = [1, 1, 1]
    const steps = 32
    let before = 0
    for (let i = 0; i < steps; i++) {
      const after = d * ((i + 1) / steps) ** 2
      const t = (before + after) / 2
      const long = after - before
      before = after
      const at = Math.sqrt(r * r + t * t + 2 * r * up * t)
      const cosine = (r * mu + t * towards) / at
      stuff(at - GROUND, here)
      arriving(at, cosine, sun)
      read(many, M_WIDE, M_HIGH, sunPlace(cosine), (at - GROUND) / (TOP - GROUND), bounced)
      for (let c = 0; c < 3; c++) {
        const pass = Math.exp(-here[4 + c] * long)
        const glow = sun[c] * (here[c] * rayleigh + here[3] * haze) + bounced[c] ** 4 * (here[c] + here[3])
        sum[c] += (left[c] * glow * (1 - pass)) / here[4 + c]
        left[c] *= pass
      }
    }
    return sum
  }

  // Skylight on a flat sea against the sun's height, close together around sunset.
  const LOWEST = -20
  const at = (i: number) => (i <= 60 ? LOWEST + i * 0.5 : 10 + (i - 60) * 4)
  const heights = Array.from({ length: 81 }, (_, i) => at(i))
  const sky = heights.map((height) => {
    const sum: Colour = [0, 0, 0]
    // Equal shares of sine squared are equal shares of light on a flat surface.
    for (let i = 0; i < 6; i++) {
      const rise = (Math.asin(Math.sqrt((i + 0.5) / 6)) * 180) / Math.PI
      for (let j = 0; j < 8; j++) {
        const c = look(rise, (j + 0.5) * 22.5, height)
        for (let k = 0; k < 3; k++) sum[k] += (c[k] * Math.PI) / 48
      }
    }
    return sum.map((v) => Math.log(Math.max(v, 1e-14))) as Colour
  })

  return {
    through: { data: through, width: T_WIDE, height: T_HIGH },
    many: { data: many, width: M_WIDE, height: M_HIGH },
    look,
    direct(height) {
      // The sun's disc is half a degree wide, so it leaves bit by bit.
      const sum: Colour = [0, 0, 0]
      for (const part of [-0.2, -0.1, 0, 0.1, 0.2]) {
        if (height + part <= 0) continue
        arriving(GROUND + EYE, Math.sin(((height + part) * Math.PI) / 180), sun)
        for (let c = 0; c < 3; c++) sum[c] += sun[c] / 5
      }
      return sum
    },
    fromSky(height) {
      if (height <= LOWEST) return [0, 0, 0]
      let i = 0
      while (i < heights.length - 2 && heights[i + 1] < height) i++
      const part = Math.min(1, (height - heights[i]) / (heights[i + 1] - heights[i]))
      return sky[i].map((v, c) => Math.exp(v + (sky[i + 1][c] - v) * part)) as Colour
    },
  }
}

/** The sun's place across the table of many bounces, closest together around the horizon. */
function sunPlace(cosine: number) {
  return 0.5 + 0.5 * Math.sign(cosine) * Math.sqrt(Math.abs(cosine))
}
function sunCosine(place: number) {
  const s = place * 2 - 1
  return Math.sign(s) * s * s
}

/** The same path through the air, for the graphics card; uThrough and uMany hold the tables. */
export const AIR = /* glsl */ `
uniform sampler2D uThrough;
uniform sampler2D uMany;
const float GROUND = ${GROUND.toFixed(1)};
const float TOP = ${TOP.toFixed(1)};
const float ACROSS = ${Math.sqrt(TOP * TOP - GROUND * GROUND).toFixed(4)};

vec2 inside(vec2 place, vec2 size) { return (0.5 + clamp(place, 0.0, 1.0) * (size - 1.0)) / size; }

vec3 arriving(float r, float mu) {
  float rho2 = max(0.0, (r - GROUND) * (r + GROUND));
  float low = -sqrt(rho2) / r;
  float seen = smoothstep(low - 0.0047, low + 0.0047, mu);
  if (seen <= 0.0) return vec3(0.0);
  mu = max(mu, low);
  float near = TOP - r;
  float d = -r * mu + sqrt(max(0.0, r * r * (mu * mu - 1.0) + TOP * TOP));
  float rho = sqrt(rho2);
  return seen * textureLod(uThrough, inside(vec2((d - near) / (rho + ACROSS - near), rho / ACROSS), vec2(${T_WIDE}.0, ${T_HIGH}.0)), 0.0).rgb;
}

vec3 bounced(float r, float mu) {
  vec2 at = vec2(0.5 + 0.5 * sign(mu) * sqrt(abs(mu)), (r - GROUND) / (TOP - GROUND));
  vec3 root = textureLod(uMany, inside(at, vec2(${M_WIDE}.0, ${M_HIGH}.0)), 0.0).rgb;
  root *= root;
  return root * root;
}

/** Light from direction d when \`lamp\` shines from outside the air with strength 1. */
vec3 throughAir(vec3 d, vec3 lamp) {
  float r = GROUND + ${EYE};
  float far = -r * d.y + sqrt(r * r * (d.y * d.y - 1.0) + TOP * TOP);
  float towards = dot(d, lamp);
  float rayleigh = 0.0596831 * (1.0 + towards * towards);
  float haze = 0.1193662 * ${(1 - G * G).toFixed(4)} * (1.0 + towards * towards) / (${(2 + G * G).toFixed(4)} * pow(${(1 + G * G).toFixed(4)} - ${(2 * G).toFixed(4)} * towards, 1.5));
  vec3 sum = vec3(0.0), left = vec3(1.0);
  float before = 0.0;
  for (int i = 0; i < 32; i++) {
    float share = float(i + 1) / 32.0;
    float after = far * share * share;
    float t = 0.5 * (before + after);
    float at = sqrt(r * r + t * t + 2.0 * r * d.y * t);
    float mu = (r * lamp.y + t * towards) / at;
    float height = at - GROUND;
    vec3 thin = vec3(${RAYLEIGH.join(', ')}) * exp(-height / 8.0);
    float dust = exp(-height / 1.2);
    vec3 lost = thin + ${HAZE_LOST} * dust + vec3(${OZONE.join(', ')}) * max(0.0, 1.0 - abs(height - 25.0) / 15.0);
    vec3 pass = exp(-lost * (after - before));
    vec3 glow = arriving(at, mu) * (thin * rayleigh + ${HAZE} * dust * haze) + bounced(at, mu) * (thin + ${HAZE} * dust);
    sum += left * glow * (1.0 - pass) / lost;
    left *= pass;
    before = after;
  }
  return sum;
}
`
