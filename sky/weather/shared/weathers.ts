/* What weather is made of here, and ready-made kinds of it. */

import type { CloudSettings } from '../../clouds/shared/kinds.ts'
import { scalesOf, SKIES } from '../../clouds/shared/kinds.ts'

export interface Weather {
  name: string
  about: string
  clouds: CloudSettings
  /** Rain in millimetres an hour, and how much of it keeps to the thick clouds: 0 everywhere, 1 only under them. */
  rain: number
  showery: number
  /** How far one can see through fog or mist, in kilometres, and how high it reaches. */
  sight: number
  fogTop: number
  /** Wind in m/s, swell in metres and seconds, and how far the wind has blown over water, in metres. */
  wind: number
  swell: number
  period: number
  fetch: number
  /** Flashes of lightning a minute, within about ten kilometres. */
  strikes: number
}

/** Clear enough that there is no mist to draw. */
export const CLEAR = 40

const sky = (name: string, own: Partial<CloudSettings> = {}): CloudSettings => ({ ...SKIES.find((s) => s.name === name)!.clouds, ...own })
const calm = { rain: 0, showery: 0, sight: CLEAR, fogTop: 0.3, strikes: 0 }

export const WEATHERS: Weather[] = [
  { ...calm, name: 'Clear', about: 'High pressure: air sinks, and no clouds form.', clouds: sky('Clear', { high: 0.2, highBase: 9.5 }), wind: 4, swell: 1, period: 11, fetch: 60_000 },
  { ...calm, name: 'Fair', about: 'Small clouds and a gentle breeze.', clouds: sky('Fair weather'), wind: 6, swell: 1.25, period: 10, fetch: 120_000 },
  { ...calm, name: 'Fresh breeze', about: 'More cloud, whitecaps, and good sailing.', clouds: sky('Fair weather', { cover: 0.42, tall: 1.3, base: 1.9, high: 0.3 }), wind: 10, swell: 1.75, period: 10, fetch: 300_000 },
  { ...calm, name: 'Grey', about: 'A sheet of cloud from horizon to horizon.', clouds: sky('Overcast', { base: 1.5, spread: 0.3, tall: 0.9, lumpy: 0.2, ragged: 0.3 }), sight: 30, wind: 6, swell: 1.25, period: 10, fetch: 120_000 },
  { ...calm, name: 'Drizzle', about: 'Tiny drops from low, thin cloud.', clouds: sky('Overcast', { base: 0.7, spread: 0.2, tall: 0.8, lumpy: 0.15, ragged: 0.5 }), rain: 1, sight: 5, fogTop: 0.6, wind: 5, swell: 1.25, period: 10, fetch: 90_000 },
  { ...calm, name: 'Showers', about: 'Rain falls from the tall heaps only, with sun in between. Look for rainbows opposite a low sun.', clouds: sky('Tall heaps', { base: 1.2, spread: 0.6, tall: 3.4, cover: 0.45 }), rain: 9, showery: 1, wind: 9, swell: 1.75, period: 10, fetch: 200_000 },
  { ...calm, name: 'Steady rain', about: 'Hours of even rain from a deep sheet of cloud.', clouds: sky('Overcast', { base: 0.9, spread: 0.4, tall: 2.6, lumpy: 0.2, ragged: 0.5 }), rain: 6, showery: 0.15, sight: 11, fogTop: 0.8, wind: 10, swell: 2.25, period: 11, fetch: 250_000 },
  { ...calm, name: 'Thunderstorm', about: 'Clouds up to ten kilometres tall, downpours, gusts and lightning.', clouds: sky('Thunderheads', { base: 0.9, spread: 0.5, tall: 9, cover: 0.86, lumpy: 0.65, ragged: 0.5, high: 0.5 }), rain: 24, showery: 0.8, wind: 14, swell: 2.5, period: 11, fetch: 200_000, strikes: 9 },
  { ...calm, name: 'Gale', about: 'Torn low cloud driven by a wind that streaks the sea with foam.', clouds: sky('Broken sheet', { base: 0.8, spread: 0.6, tall: 2, cover: 0.8, lumpy: 0.6, ragged: 0.9, high: 0.4 }), rain: 5, showery: 1, wind: 19, swell: 4, period: 13, fetch: 400_000 },
  { ...calm, name: 'Sea fog', about: 'Mild, damp air over cold water. The sun may be shining above it.', clouds: sky('Clear', { high: 0.25 }), sight: 0.25, fogTop: 0.14, wind: 3, swell: 0.75, period: 10, fetch: 40_000 },
]

/** What tends to follow what, when the weather changes by itself. */
export const NEXT: number[][] = [[1, 9], [2, 3, 5, 0], [5, 1, 3], [4, 6, 1], [3, 6, 9], [7, 1, 2], [8, 5, 3], [5, 6], [5, 2], [0, 3]]

/** A place between two weathers. */
export function between(a: Weather, b: Weather, part: number): Weather {
  if (part <= 0) return a
  if (part >= 1) return b
  const mix = (x: number, y: number) => x + (y - x) * part
  const clouds = { ...a.clouds }
  for (const key of Object.keys(clouds) as (keyof CloudSettings)[]) clouds[key] = mix(a.clouds[key], b.clouds[key])
  return {
    ...b, clouds,
    rain: mix(a.rain, b.rain), showery: mix(a.showery, b.showery),
    // Sight is lost by ratios: from 40 kilometres to 4 is as big a step as from 4 to 0.4.
    sight: Math.exp(mix(Math.log(a.sight), Math.log(b.sight))), fogTop: mix(a.fogTop, b.fogTop),
    wind: mix(a.wind, b.wind), swell: mix(a.swell, b.swell), period: mix(a.period, b.period), fetch: mix(a.fetch, b.fetch), strikes: mix(a.strikes, b.strikes),
  }
}

export const sizes = (w: Weather) => scalesOf(w.clouds)
