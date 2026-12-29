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
- **Aboard** (`/aboard/`): a small boat on that sea, to walk on and live on.
  - **Walking on deck** (`/aboard/walking-on-deck/`): a simple 14-metre yacht, seen through the eyes of someone on board, with doors, lights, a radio, a kettle and a helm that work. Blender builds it from `blender/boat.py`.
  - **The boat** (`/aboard/the-boat/`): the same yacht in full detail, with real wood grain, light that was worked out beforehand and varnish that mirrors the sea. Built by `blender/boat.py` in its own folder.
  - **Switches and objects** (`/aboard/switches-and-objects/`): on that boat, doors, drawers and levers are pulled with the mouse, and 63 loose things can be carried, thrown and spilled. They slide, roll and fall as the yacht moves.
  - **Radio and phone** (`/aboard/radio-and-phone/`): a radio that is tuned by hand to real stations, a phone that plays another browser tab or songs from the computer, a small speaker to carry around the boat, and a television that shows a shared tab.
  - **Weather on board** (`/aboard/weather-on-board/`): the ten weathers of Sky over the boat, with rain that wets what it can reach, spray and water on deck, wipers, thunder that arrives late, and gulls in fair weather.
  - **Fishing** (`/aboard/fishing/`): a cane rod to cast from anywhere on deck, a float on the real waves, and six kinds of fish that pull by their weight and are let go again.
  - **Pastimes** (`/aboard/pastimes/`): an anchor on a chain that holds the boat by its weight, a logbook that writes itself, a game of patience on a tray, and a pan to fry the fish you caught.
  - **Overboard** (`/aboard/overboard/`): jump from the rail or be thrown over it in a gale, swim in the same waves that carry the boat, call her back, and climb out at the stern.
  - **World settings** (`/aboard/world-settings/`): all of it on one boat, with a panel for the hour, how fast time passes, the weather, the swell and the magic, nearly 90 finer settings under Advanced, and worlds to save in the browser.
- **Visuals** (`/visuals/`): light, lenses and colour, to make the same scenes look more real.
  - **Light and lens** (`/visuals/light-and-lens/`): the boat at sea under real clouds with a finishing stage: film-like colour, exposure, glare, shade in corners, light off the water and sharper edges, each with its own switch, before and after side by side.
  - **Mystical** (`/visuals/mystical/`): the same boat on a night of magic: a sea that glows where it is stirred, northern lights, small lights that make way, and a whale made of stars.
- **Sound** (`/sound/`): engines, water, wind and wood, made from how they move instead of from recordings.
  - **Sounds on board** (`/sound/sounds-on-board/`): the boat at sea by ear: two diesels with their starters and wet exhausts, bubbles, wind in the rigging, and things that sound like what they are made of, placed around the listener and echoing in each cabin. One test plays another browser tab from a speaker on board.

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
