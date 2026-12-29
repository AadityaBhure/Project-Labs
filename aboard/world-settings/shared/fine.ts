/*
 * Every single thing that can be changed in a world, one line each. A name such as `clouds.cover` says what it belongs
 * to, before the dot, and what it is there. Needs no browser.
 */

import { GROUPS as SEA } from '../../../fluid-dynamics/sea/shared/options.ts'

export interface Fine {
  key: string
  label: string
  min: number
  max: number
  step: number
  /** What it is if nobody touches it. Without one it follows the weather. */
  usual?: number
  /** Between the setting and the slider's own position, where they differ. */
  toSlider?(value: number): number
  toValue?(position: number): number
  show(value: number): string
  /** It takes a while to get there, so it is only sent when the slider is let go. */
  slow?: boolean
}
/** What was changed, by name. The rest is as usual. */
export type Changes = Record<string, number>

const share = (key: string, label: string, max = 3, min = 0): Fine => ({ key, label, min, max, step: 0.01, usual: 1, show: (v) => (Math.abs(v - 1) < 0.005 ? 'as usual' : v ? `${Math.round(v * 100)}%` : 'none') })
const part = (key: string, label: string, show = (v: number) => `${Math.round(v * 100)}%`): Fine => ({ key, label, min: 0, max: 1, step: 0.01, slow: true, show })
const km = (key: string, label: string, min: number, max: number): Fine => ({ key, label, min, max, step: 0.05, slow: true, show: (v) => `${v < 3 ? v.toFixed(2) : v.toFixed(1)} km` })
/** Small values need finer steps than large ones. */
const log = (min: number, max: number) => ({ min: 0, max: 100, step: 0.5, toSlider: (v: number) => (100 * Math.log(Math.max(v, min) / min)) / Math.log(max / min), toValue: (p: number) => min * (max / min) ** (p / 100) })
const COLOURS: [number, string][] = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [160, 'green'], [200, 'teal'], [250, 'blue'], [290, 'violet'], [345, 'pink'], [360, 'red']]
/** Colours turned round the wheel, from the usual one. */
const colour = (key: string, label: string, from: number): Fine => ({
  key, label, min: -180, max: 180, step: 1, usual: 0,
  show: (v) => (Math.abs(v) < 0.5 ? 'as usual' : COLOURS.find(([to]) => (((from + v) % 360) + 360) % 360 <= to)![1]),
})

/** The sea's own test already knows its settings. Those that weather brings have the weather's names. */
const BROUGHT: Record<string, string> = { wind: 'air.wind', fetch: 'air.fetch', swellHeight: 'air.swell', swellPeriod: 'air.period' }
const USUAL: Record<string, number> = { windAngle: Math.PI * 0.6, align: 1, swellAngle: Math.PI / 2, crossHeight: 0, crossPeriod: 10, crossAngle: 0, depth: 400, gravity: 9.81, sharp: 1, foam: 1, foamLife: 4, curl: 1, spray: 1 }
/** These only change how the water is drawn. */
const AT_ONCE = ['sharp', 'foam', 'foamLife', 'curl', 'spray']
const sea = (group: string): Fine[] => SEA.find((g) => g.name === group)!.options.filter((o) => o.key !== 'pace').map(({ key, ...o }) => ({
  ...o, key: BROUGHT[key] ?? `sea.${key}`, slow: !AT_ONCE.includes(key), ...(key in BROUGHT ? {} : { usual: USUAL[key] }),
  ...(key === 'windAngle' ? { label: 'Wind and clouds go towards' } : {}),
}))

export const FINE: { name: string; about?: string; items: Fine[] }[] = [
  {
    name: 'Place and stars',
    items: [
      { key: 'own.latitude', label: 'Latitude', min: -85, max: 85, step: 1, usual: 18, show: (v) => (Math.abs(v) < 0.5 ? 'equator' : `${Math.abs(Math.round(v))}° ${v > 0 ? 'north' : 'south'}`) },
      share('own.stars', 'Stars and Milky Way', 8),
    ],
  },
  {
    name: 'Clouds',
    about: 'Clouds need a few seconds to change.',
    items: [
      part('clouds.cover', 'Sky covered'),
      part('clouds.grouped', 'Crowded together'),
      km('clouds.base', 'Lowest undersides', 0.4, 5),
      km('clouds.spread', 'Others are higher by up to', 0, 2.5),
      km('clouds.tall', 'Height from bottom to top', 0.3, 10),
      part('clouds.lumpy', 'Shape', (v) => (v < 0.25 ? 'an even sheet' : v < 0.75 ? 'broken' : 'separate heaps')),
      part('clouds.ragged', 'Torn edges'),
      part('clouds.rays', 'Haze that shows sunrays'),
      part('clouds.high', 'Sky with thin, high cloud'),
      km('clouds.highBase', 'How high that is', 5, 13),
      { key: 'clouds.kind', label: 'Its kind', min: 0, max: 2, step: 0.05, slow: true, show: (v) => (v < 0.5 ? 'wisps' : v < 1.5 ? 'a veil' : 'ripples') },
    ],
  },
  {
    name: 'Rain, fog and lightning',
    items: [
      { key: 'air.rain', label: 'Rain', min: 0, max: 10, step: 0.1, slow: true, toSlider: (v) => Math.sqrt(v / 0.6), toValue: (p) => 0.6 * p * p, show: (v) => (v < 0.05 ? 'none' : `${v < 10 ? v.toFixed(1) : Math.round(v)} mm an hour`) },
      part('air.showery', 'Rain keeps to thick clouds'),
      { key: 'air.sight', label: 'One can see', ...log(0.08, 40), slow: true, show: (v) => (v > 39 ? 'to the horizon' : v < 1 ? `${Math.round(v * 100) * 10} m` : `${v.toFixed(1)} km`) },
      { key: 'air.fogTop', label: 'Fog reaches up', min: 0.03, max: 1.2, step: 0.01, slow: true, show: (v) => `${Math.round(v * 1000)} m` },
      { key: 'air.strikes', label: 'Lightning', min: 0, max: 20, step: 0.5, slow: true, show: (v) => (v ? `${v.toFixed(v % 1 ? 1 : 0)} a minute` : 'none') },
    ],
    about: 'Lightning needs clouds more than 3 km tall.',
  },
  { name: 'Wind and waves', items: sea('Wind waves') },
  { name: 'Swell', items: [...sea('Swell'), ...sea('Second swell').map((o) => ({ ...o, label: `Second swell: ${o.label.toLowerCase()}` }))] },
  { name: 'Water and foam', items: [...sea('Water'), ...sea('Crests, foam and time'), share('boat.spray', 'Spray against the boat', 4)] },
  {
    name: 'Northern lights and glow',
    about: 'The first slider lets magic show by day as well.',
    items: [
      { ...share('magic.day', 'Magic in daylight', 1), usual: 0, show: (v) => (v ? `${Math.round(v * 100)}%` : 'none') },
      share('magic.curtains', 'Northern lights', 4),
      colour('magic.hue', 'Their colour', 148),
      share('magic.sea', 'Glow of the sea', 4),
      colour('magic.seaHue', 'Colour of sea and mist', 215),
      share('magic.sparks', 'Sparks in the water', 4),
      share('magic.drifting', 'Creatures in the water', 4),
      share('magic.mist', 'Mist on the sea', 1.8),
      share('magic.quick', 'How fast it all moves', 5),
      share('magic.dusk', 'Darkness that goes with it', 1.6),
    ],
  },
  {
    name: 'Whale and small lights',
    items: [
      share('magic.whale', 'Whale', 3),
      share('magic.whaleSize', 'Its size', 1.6, 0.2),
      share('magic.whaleFar', 'How far away it swims', 2.5, 0.8),
      share('magic.whaleQuick', 'How fast it swims', 4),
      { ...share('magic.lights', 'Small lights', 1), show: (v) => (v ? `${Math.round(v * 150)}` : 'none') },
      share('magic.lightsBright', 'How bright they are', 4),
      share('magic.lightsSize', 'Their size', 3, 0.3),
    ],
  },
  {
    name: 'Boat and eyes',
    items: [
      { key: 'own.wide', label: 'How wide you see', min: 0.5, max: 1.6, step: 0.01, usual: 0.76, toSlider: (v) => 2.1 - v, toValue: (p) => 2.1 - p, show: (v) => `${Math.round((2 * Math.atan(Math.tan(0.42) / v) * 180) / Math.PI)}° up and down` },
      share('own.pace', 'Walking speed', 2.5, 0.3),
      share('own.lamps', 'Lamps on board', 3),
      share('boat.power', 'Push of the propellers', 4, 0.2),
    ],
  },
  {
    name: 'Picture',
    items: [
      share('look.exposure', 'Brightness', 3, 0.3),
      share('look.contrast', 'Contrast', 1.6, 0.5),
      share('look.colour', 'Strength of colour', 2),
      { key: 'look.warm', label: 'Warmer or colder', min: -0.3, max: 0.3, step: 0.01, usual: 0, show: (v) => (Math.abs(v) < 0.005 ? 'as usual' : `${Math.round(Math.abs(v) * 100)}% ${v > 0 ? 'warmer' : 'colder'}`) },
      share('look.follow', 'Eyes adjust to light', 2),
      share('look.glare', 'Glare around lights', 5),
      share('look.air', 'Sun in the cabin air', 5),
      share('look.corners', 'Darker towards the corners', 3),
      share('look.grain', 'Grain', 5),
      share('look.sharp', 'Sharpness', 2),
      { key: 'quality.share', label: 'Pixels drawn', min: 0.4, max: 1, step: 0.05, slow: true, show: (v) => `${Math.round(v * v * 100)}%` },
      { key: 'quality.level', label: 'Detail of clouds', min: 0, max: 3, step: 1, slow: true, show: (v) => ['low', 'medium', 'high', 'very high'][Math.round(v)] },
    ],
    about: 'The last two cost the most. Until you set them, the page finds what your computer can do.',
  },
  {
    name: 'Sound',
    items: [
      share('sound.all', 'Everything', 2),
      share('sound.engines', 'Engines'),
      share('sound.hull', 'Water along the planks'),
      share('sound.around', 'Sea around the boat'),
      share('sound.wind', 'Wind and rigging'),
      share('sound.rain', 'Rain'),
      share('sound.thunder', 'Thunder', 2),
      share('sound.gulls', 'Gulls'),
      share('sound.creaks', 'Creaking wood'),
      share('sound.steps', 'Footsteps'),
      share('sound.clock', 'Clock'),
      share('sound.things', 'Doors, cups and other things'),
      share('sound.horn', 'Horn', 2),
      share('sound.radio', 'Radio and phone', 2),
      share('sound.chord', 'Hum of the northern lights'),
      share('sound.chimes', 'Notes of the small lights'),
      share('sound.whale', 'Song of the whale'),
      share('sound.echo', 'Echo in the cabins'),
    ],
  },
]

export const ALL = new Map(FINE.flatMap((g) => g.items).map((f) => [f.key, f]))
const limit = (f: Fine, p: number) => Math.min(f.max, Math.max(f.min, p))
export const position = (f: Fine, value: number) => limit(f, f.toSlider ? f.toSlider(value) : value)
export const valueAt = (f: Fine, p: number) => (f.toValue ? f.toValue(limit(f, p)) : limit(f, p))

/** What belongs to one thing, by its own names. With `all`, what nobody touched is there too, as usual. */
export function of(changes: Changes, what: string, all = false): Record<string, number> {
  const found: Record<string, number> = {}
  for (const [key, f] of ALL) {
    if (!key.startsWith(`${what}.`)) continue
    const value = changes[key] ?? (all ? f.usual : undefined)
    if (value !== undefined) found[key.slice(what.length + 1)] = value
  }
  return found
}
/** What was kept may be old, or changed by hand. Only known names and sensible values are left. */
export function sensible(found: unknown): Changes {
  if (!found || typeof found !== 'object') return {}
  return Object.fromEntries(Object.entries(found).flatMap(([key, value]) => {
    const f = ALL.get(key)
    return f && typeof value === 'number' && Number.isFinite(value) ? [[key, valueAt(f, position(f, value))]] : []
  }))
}
