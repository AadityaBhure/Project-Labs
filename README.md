# Vogelkop27 Labs

Where Vogelkop27 prototypes are built and tested, for [labs.vogelkop27.com](https://labs.vogelkop27.com). Unfinished on purpose.

## Sections

- **Fluid Dynamics** (`/fluid-dynamics/`): water, waves and air. No prototypes yet.

## Run it

Needs [Node.js](https://nodejs.org) 22.13 or later and npm.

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

## Add a prototype

1. Make a folder such as `fluid-dynamics/first-test/` with an `index.html` in it. It becomes a page at `/fluid-dynamics/first-test/` with no configuration.
2. Keep its code in the same folder, so it can be deleted without affecting anything else.
3. List it in `fluid-dynamics/index.html` with the question it tries to answer.

## Licence

[MIT](LICENSE), except for the items in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
