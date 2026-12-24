# Vogelkop27 Labs

Where Vogelkop27 prototypes are built and tested, for [labs.vogelkop27.com](https://labs.vogelkop27.com). Unfinished on purpose.

## Sections

- **Fluid Dynamics** (`/fluid-dynamics/`): water, waves and air.
  - **Sea** (`/fluid-dynamics/sea/`): seven tests of ways to simulate the open sea, with the findings on the page. Wind, swells, depth, gravity, breaking crests, spray and foam can all be changed; `shared/options.ts` holds the settings and ready-made seas.
- **Sky** (`/sky/`): sun, moon, stars, clouds and weather over the same sea.
  - **Day and night** (`/sky/day-and-night/`): two ways of making a sky, with the real sun, moon and stars for any date and place, and the findings on the page.
  - **Clouds** (`/sky/clouds/`): flat or volumetric clouds in that sky, the visitor's choice, with sunrays, shadows on the sea, nine ready-made skies and four levels of detail.
  - **Weather** (`/sky/weather/`): ten kinds of weather, with rain, fog, rainbows and lightning, that turn into one another everywhere at once or as a front from upwind.
  - **Night sky** (`/sky/night-sky/`): the real Milky Way, 61,320 real stars and five planets in their true places, with a telescope and a finder that tells about them.

## Run it

Needs [Node.js](https://nodejs.org) 26, the version the site is built with, and npm.

```sh
npm install
npm run dev
```

Then open <http://localhost:5174>.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Type-check, then build to `dist/` |
| `npm run preview` | Serve the build |
| `npm run lint` | ESLint |
| `npm run ship-check` | Fresh install, lint and build, the way the host does it. Run before every push |

## Add a prototype

1. Make a folder such as `fluid-dynamics/first-test/` with an `index.html` in it. It becomes a page at `/fluid-dynamics/first-test/` with no configuration.
2. Keep its code in the same folder, so it can be deleted without affecting anything else. Tests in one section that must be compared fairly may share code in that section's `shared/` folder, as the sea tests do.
3. List it in `fluid-dynamics/index.html` with a picture and the question it tries to answer. `CLAUDE.md` describes the layout of each kind of page.

## Licence

[MIT](LICENSE), except for the items in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
