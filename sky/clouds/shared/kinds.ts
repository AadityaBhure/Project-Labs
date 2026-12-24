/* What clouds can be like, and ready-made skies. Heights are in kilometres. */

export interface CloudSettings {
  /** Share of the sky with low cloud over it. */
  cover: number
  /** Whether low cloud is spread evenly, 0, or crowds together with big gaps in between, 1. The amount stays the same. */
  grouped: number
  /** Height of the lowest undersides, how much higher the highest are, and how far clouds reach above that. */
  base: number
  spread: number
  tall: number
  /** 0 is an even sheet, 1 is separate heaps. */
  lumpy: number
  /** Share of the clouds with torn edges and small rags. The others are smooth, as most are over the open sea. */
  ragged: number
  /** Haze under the clouds that shows sunrays, 0 to 1. */
  rays: number
  /** Share of the sky with high, thin cloud, how high it is, and its kind: 0 wisps, 1 veil, 2 ripples. */
  high: number
  highBase: number
  kind: number
}

export const SKIES: { name: string; about: string; clouds: CloudSettings }[] = [
  { name: 'Clear', about: 'No clouds at all.', clouds: { cover: 0, grouped: 0.7, base: 2.4, spread: 1.2, tall: 0.8, lumpy: 1, ragged: 0.2, rays: 0.3, high: 0, highBase: 8, kind: 0 } },
  { name: 'Fair weather', about: 'Small cumulus: warm, damp air rising in bubbles.', clouds: { cover: 0.3, grouped: 0.8, base: 2.4, spread: 1.2, tall: 0.9, lumpy: 1, ragged: 0.25, rays: 0.4, high: 0.15, highBase: 9, kind: 0 } },
  { name: 'Tall heaps', about: 'Cumulus congestus. Showers may follow.', clouds: { cover: 0.42, grouped: 0.55, base: 2.4, spread: 1.2, tall: 3.2, lumpy: 1, ragged: 0.25, rays: 0.7, high: 0.2, highBase: 9, kind: 0 } },
  { name: 'Thunderheads', about: 'Cumulonimbus: heaps that grow until they spread out against the top of the weather.', clouds: { cover: 0.3, grouped: 0.6, base: 2.4, spread: 1.2, tall: 9, lumpy: 1, ragged: 0.4, rays: 0.6, high: 0.35, highBase: 11.5, kind: 1 } },
  { name: 'Broken sheet', about: 'Stratocumulus, which covers about a quarter of the world’s sea.', clouds: { cover: 0.68, grouped: 0.6, base: 2.4, spread: 0.4, tall: 0.5, lumpy: 0.55, ragged: 0.2, rays: 0.8, high: 0, highBase: 8, kind: 0 } },
  { name: 'Overcast', about: 'One grey sheet from horizon to horizon.', clouds: { cover: 1, grouped: 0.3, base: 2.4, spread: 0.2, tall: 0.7, lumpy: 0.1, ragged: 0.15, rays: 0.5, high: 0, highBase: 8, kind: 0 } },
  { name: 'Mares’ tails', about: 'Cirrus: ice falling and drawn into threads by the wind.', clouds: { cover: 0, grouped: 0.7, base: 2.4, spread: 1.2, tall: 0.8, lumpy: 1, ragged: 0.2, rays: 0.5, high: 0.55, highBase: 9.5, kind: 0 } },
  { name: 'Mackerel sky', about: 'Rippled cloud, in cells like fish scales. Rain often comes within a day.', clouds: { cover: 0, grouped: 0.7, base: 2.4, spread: 1.2, tall: 0.8, lumpy: 1, ragged: 0.2, rays: 0.5, high: 0.6, highBase: 6, kind: 2 } },
  { name: 'Ice veil', about: 'Cirrostratus: a thin sheet of ice that rings the sun or moon.', clouds: { cover: 0.08, grouped: 0.8, base: 2.4, spread: 1.2, tall: 0.6, lumpy: 1, ragged: 0.25, rays: 0.5, high: 0.95, highBase: 8, kind: 1 } },
]

/** Two skies, and how far each place has turned from the first to the second. */
export interface Turning {
  clouds: [CloudSettings, CloudSettings]
  /** Clouds keep the size they were given, however their other settings move. */
  scales: [[number, number], [number, number]]
  /** Where the change is heading, x and z. */
  heading: [number, number]
  /** Kilometres the edge has come past the viewer and how gradual it is, or with 0 for that, the share turned everywhere. */
  come: number
  soft: number
  /** The most and the least of the new sky there may be anywhere. */
  most: number
  least: number
  /** How far it has turned where the viewer is. */
  here: number
  /** How fast it goes, from 0 to 1. */
  pace: number
}

/** Heaps are about as far apart as they are tall, and carved from billows to match. */
export function scalesOf({ tall, lumpy }: CloudSettings): [number, number] {
  return [1 + lumpy * (2.5 * tall ** -0.85 - 1), 1 + lumpy * (Math.min(3, Math.max(0.6, 2.4 * tall ** -0.6)) - 1)]
}

export type Way = 'flat' | 'volumetric'

export interface Detail {
  name: string
  /** Pixels of cloud along a pixel of the screen. */
  share: number
  /** Each frame draws one pixel anew in every block of this many by this many. */
  every: 2 | 3 | 4
  steps: number
  sunSteps: number
}

export const DETAILS: Detail[] = [
  { name: 'Low', share: 1 / 3, every: 4, steps: 36, sunSteps: 4 },
  { name: 'Medium', share: 0.5, every: 3, steps: 48, sunSteps: 5 },
  { name: 'High', share: 0.5, every: 2, steps: 72, sunSteps: 6 },
  { name: 'Very high', share: 1, every: 2, steps: 104, sunSteps: 6 },
]
