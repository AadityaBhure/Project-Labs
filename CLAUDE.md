# CLAUDE.md

Persistent context for Claude Code sessions in this repository.

## What this is

- **Labs** is the testing ground of Vogelkop27, by Aaditya Bhure. Rough prototypes live here; finished work goes to other projects, such as [REALMS](https://github.com/AadityaBhure/Project-Realms).
- **Repository:** https://github.com/AadityaBhure/Project-Labs (public, MIT). **Site:** https://labs.vogelkop27.com.
- The owner sets up Vercel and DNS by hand. Do not deploy, create Vercel projects, or touch DNS.
- Main concepts: Fluid Dynamics, Sky, Aboard, Visuals and Sound (all started), to try what REALMS needs. **Do not build a prototype until the owner asks for it.**
- PC and laptop come first, for Labs and for REALMS. Do not cut visual quality or mechanics to suit phones; they get a reduced version at most. Weak laptop graphics still matter.

## Structure

- Static pages with Vite and strict TypeScript, no framework. `vite.config.ts` turns every folder with an `index.html` into a page at the same address.
- Each prototype keeps all its code in its own folder, such as `fluid-dynamics/first-test/`, and never imports from another prototype. The exception is a set of tests that must be compared fairly: they share `<section>/shared/`, as in `fluid-dynamics/sea/shared/`. Later projects may also use the finished sea without changing how it looks: `whole-sea.ts` draws it, and setting `context.light` before anything is built lights it with another sky, as `sky/day-and-night/` does. In the same way they may use the finished sky and its viewer, as `sky/clouds/` does through `Extension` in `sky/day-and-night/shared/viewer.ts`, and the finished clouds, as `sky/weather/` does through `Turning` and `Between` in `sky/clouds/shared/`. `sky/night-sky/` draws its own stars (`ownStars`) and turns the viewer's eyes through `look` and `gaze`; its data files are packed, with their sources in `THIRD_PARTY_NOTICES.md`. `aboard/` may use both: its boat keeps the sea out of the hull through `context.hollow`, which other pages leave unset. The boat is made by `aboard/walking-on-deck/blender/boat.py`, run with Blender in the background; change that script and run it again, never `shared/boat.bin` by hand, and keep the hull's numbers the same in `shared/hull.ts`. `aboard/the-boat/` is the detailed one: it shares the walking, the things to use and the page around them through `Choices` in `walking-on-deck/shared/show.ts`, so its solids, parts and spots keep the same names and places. Both boats move by `walking-on-deck/shared/yacht.ts`, which works from forces only; after changing it, check speed, turning and rolling in every sea against the table on The boat's page. Its `blender/boat.py` runs `hull.py`, `deck.py`, `house.py`, `below.py`, `gear.py` and `apart.py`, which moves surfaces out of each other's plane so that they do not flicker, then `export.py`, which bakes the light on the graphics card (about three minutes; `-- reuse` keeps the last bake if no shape has changed, `-- quick` makes a rough one). `visuals/light-and-lens/` adds a finishing stage to the finished boat, sea, sky and clouds through `Looks` in `walking-on-deck/shared/show.ts` and `Extra` in `the-boat/shared/ship.ts`: `context.frame` says where the sea is drawn, and `UNDEVELOPED` in front of a light makes `finish()` keep all of its light, which `shared/studio.ts` then turns into a picture. Code between `#ifdef UNDEVELOPED` lines runs only there, so the older pages keep their look. `aboard/switches-and-objects/` adds hands to the detailed boat through `Hands` in `walking-on-deck/shared/show.ts`; pages without them behave as before. Loose things are made with `loose()` in `the-boat/blender/boat.py`, which gives each a weight, a material and a rough shape. What they lie on is in `shared/places.ts`: after moving furniture in Blender, change it there too. `shared/falling.ts` and `touching.ts` do not need a browser, so test them in Node: at rest nothing may move, and in a roll of 30 degrees nothing may leave the boat. `sound/sounds-on-board/` replaces what is heard on the detailed boat through `ears` in `walking-on-deck/shared/show.ts` (`Ears`, which gets a `Scene` for every picture; `What` says what was struck, where and how fast); pages without it keep the simple sounds. The engines (`shared/diesel.ts`) and the water (`water.ts`) run in the sound thread through `worklet.ts`; `struck.ts` and `liquid.ts` make single sounds, `rooms.ts` knows echoes, doors and stairs (`into` is what comes in from outside; `water` is lapping along the planks, `sea` the propellers and blows that shake the hull), and `ears.ts` mixes it all, with every level in `LOUD`. All of these except `ears.ts` run in Node, so check them there as spectrograms and levels; nothing in them may be a recording. `aboard/radio-and-phone/` puts music on the detailed boat: `Band` in `ears.ts` lets a page play its own music from places on board, `Gadget` in `switches-and-objects/shared/hands.ts` is a thing with a screen that is held up and tapped, `added` and `knobs` in `things.ts` give parts a new meaning, and `live` in `Extra` puts canvases on the phone and the dial. Stations must send AAC over https and allow other pages (CORS): live MP3 does not start in Edge, and SomaFM refuses other sites. A prototype brings its own dependencies if it needs them.
- Three levels: Home, a main concept such as Fluid Dynamics, and its projects such as Sea. The pages follow the layouts below.
- List each project in its concept's `index.html`: a picture, its name, the question it tries to answer, and how far it has come. The homepage lists only the names of the main concepts, never projects.
- `src/` holds only what the Labs pages share. A new section folder must be added to `include` in `tsconfig.app.json`.
- TypeScript is held at 6.0 because `typescript-eslint` does not yet support 7.

## Look

- A workshop, plainer than REALMS: one background, one ink, one dye colour. Dark by default, with a light theme behind the button at the top right; the choice is remembered. Tokens for both are in `src/labs.css`, so never write a colour into a page. Every new Labs page needs the short theme script in its head, the button and `src/theme.ts`.
- Archivo throughout; headings condensed and heavy.
- **Home:** the title, one sentence, the names of the main concepts, then the toys (`src/toys.ts`): one at a time, Strings first, each with a few words and one button. They are only for fun, so they need no explanation or findings, and new ones can come from any subject.
- **Sound:** on by default; muting is remembered. Browsers hold it back until the visitor presses something, so until then the button says Press anywhere for sound, and Mute only while sound can really be heard. F5 and Ctrl+R are reloaded by the page itself, which keeps the browser's permission, so sound goes on at once; the browser's reload button still needs a press. The first time it starts in a session, the strings play one short intro of our own (`INTRO` in `src/music.ts`). It has no settings: the owner wants this kept simple. It is made in `src/sound.ts`, never from audio files, comes from what the toy is really doing, and stops when the tab or the toy is out of sight. Offer a choice of voices only where it changes something.
- **Music** for the strings is written as notes in `src/music.ts`, and plays on the strings themselves. Only pieces long out of copyright, or our own; check the notes against a published score.
- Sizes stay calm: body text about 16 px, page titles at most 4rem, content no wider than 72rem. Only the moving drawings run the full width.
- **Concept page:** the way back, the title, one moving drawing of the concept's own subject, then its projects. Fluid Dynamics has water passing a stone; Sky has the sun's paths through the year; Aboard has a boat on a swell with someone walking on it; Visuals has light passing a lens; Sound has a bell heard through a door. Drawings share thin lines, ink marks and one dyed line (`src/flow.ts`, `src/sky-flow.ts`, `src/aboard-flow.ts`, `src/visuals-flow.ts` and `src/sound-flow.ts`, built on `src/drawing.ts`), rest when out of view and hold still for reduced motion.
- **Project page:** the first screen holds the question, the answer so far, one button to try it and a picture. Below it a menu that stays in view, starting with the tests, each with a picture and its question; then how it works, results, limits and sources. How it works opens with a moving drawing of the project's own subject, with one thing to drag where that helps, and a caption that says what it shows (`src/flow.ts` for Sea, `src/sky-flow.ts` for Sky, `src/aboard-flow.ts` for Aboard, `src/visuals-flow.ts` for Visuals, `src/sound-flow.ts` for Sound).
- **Running test:** full screen. Top left, the way back, the test's name and its question; bottom left, the previous and next tests; right, the controls, with measurements folded away. The tests of a project take their list from its `shared/tests.ts`.
- The dye colour marks one thing at a time: the dyed line, the answer, the place in the menu, our own results.
- Prototypes may look however they need to.

## Deployment (global rule)

Nothing pushed may break the Vercel build or the live site.

- Run `npm run ship-check` before every push. Stop the dev server first: a fresh install replaces `node_modules/`.
- `engines.node` names one major version that Vercel offers, such as `26.x`. Never a range or an exact patch.
- File names in links and imports match the real case exactly. Windows forgives a mismatch; the host does not.
- Static pages only: no servers, no secrets, no file over about 1 MB without asking.
- `vercel.json` lets browsers keep everything in `/assets/` for good, since its file names change with the contents. Pages themselves are checked at every visit.
- Shaders are made in the background: `createProgram` only starts one, and `settled` waits for all of them before the first picture. Do not use a program while a page is being built, or the page freezes for seconds on a first visit.
- Do not send bursts of requests to the live site: Vercel then shows this address its security check instead of the page.
- If a browser lacks a feature, the page says so in plain words instead of breaking.

## Git

- Commit and push only when the owner asks. Work goes straight to `main`. Never force push.
- Run `npm run lint` and `npm run build` before committing.
- Never commit secrets or environment files. Record third-party assets in `THIRD_PARTY_NOTICES.md`.
- When automating a browser against a prototype that plays sound, mute it.
