/* The real stars and their names. */

import type { Vector } from '../../day-and-night/shared/heavens.ts'
import starsAt from './data/stars.bin?url'
import wordsAt from './data/words.json?url'
import { among } from './planets.ts'

export interface Constellation {
  id: string
  name: string
  english: string
  /** "of" the constellation, as in Alpha Lyrae. */
  of: string
  rank: number
  at: Vector[]
  /** Lines from star to star. */
  lines: Vector[][]
  /** Closed borders, as right ascension and declination in turn. */
  border: number[][]
}

export interface Named {
  /** Place in the list of stars. */
  star: number
  name: string
  /** Greek letter or number, as "α" or "61". */
  letter: string
  constellation: Constellation | null
}

export interface Catalogue {
  count: number
  /** Direction, then magnitude, then colour: five numbers for each star, brightest first. */
  data: Float32Array
  magnitude(star: number): number
  /** Difference between blue and yellow light: below 0 blue, above 1.4 red. */
  colour(star: number): number
  at(star: number): Vector
  /** Light years, or null where it was not measured well. */
  distance(star: number): number | null
  /** Its number in the Hipparcos list. */
  number(star: number): number
  named: Named[]
  nameOf: Map<number, Named>
  constellations: Constellation[]
  constellationAt(v: Vector): Constellation | null
}

interface Words {
  constellations: Record<string, { name: string; english: string; of: string; rank: number; at: number[][]; lines: number[][]; border: number[][] }>
  stars: [number, string, string, string | null][]
}

const pairs = (flat: number[]) => Array.from({ length: flat.length / 2 }, (_, i) => among(flat[i * 2], flat[i * 2 + 1]))

/** Whether a place lies inside a border, walking around it without a break at 0 hours. */
function inside(ra: number, dec: number, border: number[]): boolean {
  const x: number[] = []
  for (let i = 0; i < border.length; i += 2) {
    const last = x.length ? x[x.length - 1] : border[0]
    x.push(border[i] - 360 * Math.round((border[i] - last) / 360))
  }
  for (const turn of [-360, 0, 360]) {
    let within = false
    for (let i = 0, j = x.length - 1; i < x.length; j = i++) {
      const [a, b] = [border[i * 2 + 1], border[j * 2 + 1]]
      if (a > dec !== b > dec && ra + turn < ((x[j] - x[i]) * (dec - a)) / (b - a) + x[i]) within = !within
    }
    if (within) return true
  }
  return false
}

export async function loadCatalogue(): Promise<Catalogue> {
  const get = async (url: string) => {
    const answer = await fetch(url)
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`)
    return answer
  }
  const [bytes, words] = await Promise.all([
    get(starsAt).then(async (a) => new Uint8Array(await a.arrayBuffer())),
    get(wordsAt).then((a) => a.json() as Promise<Words>),
  ])
  const count = bytes.length / 13
  const wide = (from: number, i: number) => (bytes[from * count + i] << 16) | (bytes[(from + 1) * count + i] << 8) | bytes[(from + 2) * count + i]
  const data = new Float32Array(count * 5)
  const byNumber = new Map<number, number>()
  for (let i = 0; i < count; i++) {
    const v = among((wide(0, i) / 16_777_216) * 360, (wide(3, i) / 16_777_215) * 180 - 90)
    data.set([...v, bytes[6 * count + i] / 24 - 2, bytes[7 * count + i] / 80 - 0.5], i * 5)
    byNumber.set(wide(10, i), i)
  }
  const constellations: Constellation[] = Object.entries(words.constellations).map(([id, c]) => ({
    id, name: c.name, english: c.english, of: c.of, rank: c.rank, border: c.border,
    at: c.at.map(([ra, dec]) => among(ra, dec)), lines: c.lines.map(pairs),
  }))
  const byId = new Map(constellations.map((c) => [c.id, c]))
  const constellationAt = ([x, y, z]: Vector) => {
    const ra = (Math.atan2(y, x) * 180) / Math.PI
    const dec = (Math.asin(Math.min(1, Math.max(-1, z))) * 180) / Math.PI
    // The two around the poles have no edge there to be inside of.
    return constellations.find((c) => c.id !== 'UMi' && c.border.some((b) => inside(ra, dec, b))) ?? byId.get(dec > 60 ? 'UMi' : 'Oct') ?? null
  }
  const at = (star: number): Vector => [data[star * 5], data[star * 5 + 1], data[star * 5 + 2]]
  const named = words.stars.flatMap(([number, name, letter, id]): Named[] => {
    const star = byNumber.get(number)
    return star === undefined ? [] : [{ star, name, letter, constellation: (id && byId.get(id)) || constellationAt(at(star)) }]
  }).sort((a, b) => a.star - b.star)
  return {
    count, data, named, constellations, constellationAt, at,
    magnitude: (star) => data[star * 5 + 3],
    colour: (star) => data[star * 5 + 4],
    distance(star) {
      const parallax = ((bytes[8 * count + star] << 8) | bytes[9 * count + star]) / 80
      return parallax >= 1.6 ? 3261.56 / parallax : null
    },
    number: (star) => wide(10, star),
    nameOf: new Map(named.map((n) => [n.star, n])),
  }
}
