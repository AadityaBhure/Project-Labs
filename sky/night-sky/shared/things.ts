/* Everything in the sky that can be found and told about. */

import type { Place, Vector } from '../../day-and-night/shared/heavens.ts'
import { heavens, lift, shipHours } from '../../day-and-night/shared/heavens.ts'
import type { Catalogue } from './catalogue.ts'
import type { Planet } from './planets.ts'
import { among, days, planet, precession, times, turned } from './planets.ts'

export interface Thing {
  id: string
  name: string
  /** What it is, in a few words. */
  kind: string
  about: string
  /** Among the stars, for things that keep their place for a night. The moon does not. */
  at: Vector | null
  /** How wide it looks, degrees. */
  wide: number
  magnitude: number | null
  /** How far away, in words. */
  far: string
  /** Magnification that shows it best. */
  power: number
  /** How much it is worth a look: the higher, the sooner it is offered. */
  worth: number
}

type Famous = Omit<Thing, 'at' | 'magnitude' | 'far' | 'wide' | 'power' | 'worth'> & Partial<Thing> & { star?: number }

const FAMOUS: Famous[] = [
  { id: 'orion-nebula', name: 'Orion Nebula', kind: 'Cloud of gas', at: among(83.82, -5.39), wide: 1, magnitude: 4, far: 'About 1,350 light years', power: 45, worth: 9, about: 'New stars are being born in this cloud, and their light makes the gas glow. By eye it is the middle star of Orion’s sword.' },
  { id: 'andromeda-galaxy', name: 'Andromeda Galaxy', kind: 'Galaxy', at: among(10.685, 41.269), wide: 2.6, magnitude: 3.4, far: 'About 2.5 million light years', power: 22, worth: 8, about: 'The nearest large galaxy, and about the farthest thing eyes can see without help. This light set out before there were modern people.' },
  { id: 'pleiades', name: 'Pleiades', kind: 'Cluster of stars', at: among(56.75, 24.12), wide: 1.8, magnitude: 1.6, far: 'About 440 light years', power: 25, worth: 8.5, about: 'Also called the Seven Sisters. Most people count six by eye. A telescope shows dozens, all born together about 100 million years ago.' },
  { id: 'omega-centauri', name: 'Omega Centauri', kind: 'Ball of stars', at: among(201.697, -47.48), wide: 0.7, magnitude: 3.9, far: 'About 17,000 light years', power: 55, worth: 8, about: 'Some 10 million stars held together by their own pull, the largest such ball around our galaxy.' },
  { id: 'lagoon-nebula', name: 'Lagoon Nebula', kind: 'Cloud of gas', at: among(270.92, -24.38), wide: 1.3, magnitude: 6, far: 'About 4,000 light years', power: 35, worth: 7, about: 'A glowing cloud in the thick of the Milky Way, crossed by a dark lane of dust that gave it its name.' },
  { id: 'galaxy-centre', name: 'Middle of our galaxy', kind: 'Milky Way', at: among(266.417, -29.008), wide: 8, magnitude: 3, far: 'About 27,000 light years', power: 20, worth: 5, about: 'A black hole as heavy as 4 million suns sits here. Dust hides it from our eyes, but not from radio telescopes.' },
  { id: 'large-magellanic-cloud', name: 'Large Magellanic Cloud', kind: 'Small galaxy', at: among(80.89, -69.76), wide: 9, magnitude: 0.9, far: 'About 160,000 light years', power: 20, worth: 6.5, about: 'A small galaxy that travels with ours. Sailors in the south have steered by it for centuries.' },
  { id: 'small-magellanic-cloud', name: 'Small Magellanic Cloud', kind: 'Small galaxy', at: among(13.19, -72.83), wide: 4, magnitude: 2.7, far: 'About 200,000 light years', power: 20, worth: 5.5, about: 'The smaller of the two galaxies that keep ours company in the southern sky.' },
  { id: 'beehive', name: 'Beehive Cluster', kind: 'Cluster of stars', at: among(130.1, 19.67), wide: 1.5, magnitude: 3.7, far: 'About 600 light years', power: 25, worth: 5, about: 'A faint smudge by eye. Galileo was the first to see that it is a swarm of separate stars.' },
  { id: 'double-cluster', name: 'Double Cluster', kind: 'Two clusters of stars', at: among(34.75, 57.14), wide: 1, magnitude: 4, far: 'About 7,500 light years', power: 30, worth: 5, about: 'Two young clusters side by side in Perseus.' },
  { id: 'sirius', star: 32349, name: 'Sirius', kind: 'Star', worth: 6, about: 'The brightest star of the night. It seems so mostly because it is near. Low down, the air makes it flash in many colours.' },
  { id: 'canopus', star: 30438, name: 'Canopus', kind: 'Star', worth: 4, about: 'The second brightest star of the night. Spacecraft have used it to find their direction.' },
  { id: 'betelgeuse', star: 27989, name: 'Betelgeuse', kind: 'Red giant star', worth: 6, far: 'About 500 to 700 light years; it is hard to measure', about: 'In place of our sun it would swallow the paths of the Earth and Mars. It will explode one day, perhaps in 100,000 years.' },
  { id: 'rigel', star: 24436, name: 'Rigel', kind: 'Blue giant star', worth: 4, about: 'Tens of thousands of times brighter than the sun. Compare its blue with the orange of Betelgeuse across Orion.' },
  { id: 'aldebaran', star: 21421, name: 'Aldebaran', kind: 'Orange giant star', worth: 3, about: 'The eye of the Bull. It only seems to belong to the cluster around it, which lies more than twice as far away.' },
  { id: 'antares', star: 80763, name: 'Antares', kind: 'Red giant star', worth: 5, about: 'The heart of the Scorpion. Its name means rival of Mars, for its colour.' },
  { id: 'vega', star: 91262, name: 'Vega', kind: 'Star', worth: 4, about: 'It was the pole star some 14,000 years ago, and will be again, as the Earth’s axis slowly circles.' },
  { id: 'polaris', star: 11767, name: 'Polaris', kind: 'Pole star', worth: 3.5, about: 'It hardly moves while the sky turns around it. Its height above the horizon is close to your latitude, so sailors steered by it.' },
  { id: 'arcturus', star: 69673, name: 'Arcturus', kind: 'Orange giant star', worth: 3.5, about: 'Follow the curve of the Plough’s handle and you arrive here.' },
  { id: 'alpha-centauri', star: 71683, name: 'Alpha Centauri', kind: 'Two stars', power: 200, worth: 6, about: 'The nearest neighbours of our sun that eyes can see. The two suns circle each other in 80 years.' },
  { id: 'acrux', star: 60718, name: 'Acrux', kind: 'Foot of the Southern Cross', worth: 4, about: 'Follow the long arm of the Cross, four and a half times its length, to find the south pole of the sky.' },
  { id: 'albireo', star: 95947, name: 'Albireo', kind: 'Two stars', power: 150, worth: 6, about: 'By eye one star, in the telescope two: one gold and one blue.' },
  { id: 'mizar', star: 65378, name: 'Mizar and Alcor', kind: 'Pair of stars', power: 60, worth: 5, about: 'A pair in the handle of the Plough, and an old test of good eyes: can you see both without the telescope?' },
]

const WANDER: Record<Planet, { name: string; about: string; worth: number; power: number }> = {
  mercury: { name: 'Mercury', worth: 4, power: 600, about: 'It never strays far from the sun, so look low, just after sunset or before sunrise.' },
  venus: { name: 'Venus', worth: 9, power: 250, about: 'The brightest of the planets, wrapped in white cloud. It has phases, as the moon does.' },
  mars: { name: 'Mars', worth: 8.5, power: 800, about: 'Rust gives it its colour. The dark marks here are invented; the white caps are ice.' },
  jupiter: { name: 'Jupiter', worth: 9.5, power: 210, about: 'The largest planet. The dots in line with it are its four big moons. Come back an hour later, and they have moved.' },
  saturn: { name: 'Saturn', worth: 9.8, power: 800, about: 'Its rings are countless pieces of ice, wider than twice the planet but in most places only tens of metres thick.' },
}

const round = (n: number) => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1)
  return (Math.round(n / step) * step).toLocaleString('en')
}
const letters: Record<string, string> = Object.fromEntries('α Alpha β Beta γ Gamma δ Delta ε Epsilon ζ Zeta η Eta θ Theta ι Iota κ Kappa λ Lambda μ Mu ν Nu ξ Xi ο Omicron π Pi ρ Rho σ Sigma τ Tau υ Upsilon φ Phi χ Chi ψ Psi ω Omega'.split(' ').reduce<string[][]>((all, w, i) => (i % 2 ? all[all.length - 1].push(w) : all.push([w]), all), []))

const shade = (bv: number) => (bv < -0.02 ? 'Blue-white' : bv < 0.3 ? 'White' : bv < 0.58 ? 'Yellow-white' : bv < 0.85 ? 'Yellow' : bv < 1.4 ? 'Orange' : 'Red-orange')

/** What one of the listed stars has to tell. */
export function starThing(stars: Catalogue, star: number): Thing {
  const named = stars.nameOf.get(star)
  const constellation = named?.constellation ?? stars.constellationAt(stars.at(star))
  const letter = named?.letter ? named.letter.replace(/^./, (l) => letters[l] ?? l).replace(/(\D)(\d)$/, '$1 $2') : ''
  const formal = letter && constellation ? `${letter} ${constellation.of}` : ''
  const number = `HIP ${stars.number(star)}`
  const distance = stars.distance(star)
  const bv = stars.colour(star)
  const year = new Date().getUTCFullYear()
  const left = distance && distance < 1900 ? Math.round(year - distance) : null
  return {
    id: `star-${stars.number(star)}`,
    name: named?.name || formal || number,
    kind: `${shade(bv)} star${named?.name && formal ? `, ${formal}` : ''}`,
    about: [
      bv > 1.4 ? 'Cooler than the sun, which makes it look red.' : bv > 0.85 ? 'Cooler than the sun.' : bv > 0.58 ? 'About as hot as the sun.' : bv > 0.3 ? 'A little hotter than the sun.' : bv > -0.02 ? 'Much hotter than the sun.' : 'One of the hottest kinds of star.',
      left === null ? '' : distance! < 90 ? `The light you see left it in about ${left}.` : `The light you see set out around the year ${Math.round(left / 10) * 10}.`,
    ].filter(Boolean).join(' '),
    at: stars.at(star), wide: 0, magnitude: stars.magnitude(star),
    far: distance ? `About ${distance < 20 ? distance.toFixed(1) : round(distance)} light years` : 'Over 1,000 light years',
    power: 60, worth: 1,
  }
}

/** Everything with a story of its own. The stars need the list; until it is there they are left out. */
export function famous(stars: Catalogue | null): Thing[] {
  const byNumber = new Map(stars?.named.map((n) => [stars.number(n.star), n.star]))
  return FAMOUS.flatMap((f): Thing[] => {
    if (f.star === undefined) return [f as Thing]
    const star = byNumber.get(f.star)
    if (star === undefined || !stars) return []
    const plain = starThing(stars, star)
    return [{ ...plain, ...f, kind: f.kind === 'Star' ? plain.kind : f.kind }]
  })
}

const DEGREE = Math.PI / 180
export function planetThing(id: Planet, time: number): Thing {
  const w = planet(id, days(time))
  const { name, about, worth, power } = WANDER[id]
  const wide = (2 * w.radius) / DEGREE
  const phase = id === 'venus' || id === 'mercury' ? ` ${Math.round(w.lit * 100)}% of its face is lit now.` : ''
  const rings = id === 'saturn' ? (Math.abs(w.open) < 0.07 ? ' Now we see them almost edge-on.' : ` Now they are tilted ${Math.round(Math.asin(Math.abs(w.open)) / DEGREE)}° towards us.`) : ''
  return {
    id, name, about: about + phase + rings, kind: 'Planet', worth, power, at: w.at, wide, magnitude: w.magnitude,
    far: `${round((w.distance * 149.598))} million km`,
  }
}
export const MOON: Thing = {
  id: 'moon', name: 'The moon', kind: 'Our moon', at: null, wide: 0.52, magnitude: null, far: 'About 384,000 km', power: 70, worth: 9.6,
  about: 'The dark plains are old lava, once taken for seas and still named so. The rays around some craters are dust thrown out when they were struck.',
}

/** Where a thing stands at another moment: its height in degrees as it appears, and its direction here. */
export function standing(thing: Thing, time: number, place: Place): { height: number; towards: Vector } {
  const sky = heavens(time, place)
  if (!thing.at) return { height: sky.moonHeight, towards: sky.moon }
  const towards = turned(times(sky.turn, precession(days(time))), thing.at)
  const h = Math.asin(Math.min(1, Math.max(-1, towards[1]))) / DEGREE
  return { height: h + lift(h), towards }
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
export const bearing = ([x, , z]: Vector) => POINTS[Math.round((((Math.atan2(x, -z) / DEGREE + 360) % 360) / 45)) % 8]

export interface Comings {
  /** Next times it crosses the horizon within a day, if it does. */
  rises: number | null
  sets: number | null
}
export function comings(thing: Thing, time: number, place: Place): Comings {
  const up = (t: number) => standing(thing, t, place).height > 0
  const found: Comings = { rises: null, sets: null }
  const STEP = 600_000
  let before = up(time)
  for (let t = time + STEP; t <= time + 90_000_000 && !(found.rises && found.sets); t += STEP) {
    const now = up(t)
    if (now !== before) {
      let [low, high] = [t - STEP, t]
      while (high - low > 20_000) {
        const middle = (low + high) / 2
        if (up(middle) === now) high = middle
        else low = middle
      }
      if (now) found.rises ??= high
      else found.sets ??= high
    }
    before = now
  }
  return found
}
export const clock = (time: number, place: Place) => {
  const hours = shipHours(time, place.longitude)
  return `${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}`
}
