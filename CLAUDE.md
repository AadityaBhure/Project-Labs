# CLAUDE.md

Persistent context for Claude Code sessions in this repository.

## What this is

- **Labs** is the testing ground of Vogelkop27, by Aaditya Bhure. Rough prototypes live here; finished work goes to other projects, such as [REALMS](https://github.com/AadityaBhure/Project-Realms).
- **Repository:** https://github.com/AadityaBhure/Project-Labs (public, MIT). **Site:** https://labs.vogelkop27.com.
- The owner sets up Vercel and DNS by hand. Do not deploy, create Vercel projects, or touch DNS.
- Two areas: Fluid Dynamics (started) and Shaders and visuals (later). **Do not build a prototype until the owner asks for it.**
- PC and laptop come first, for Labs and for REALMS. Do not cut visual quality or mechanics to suit phones; they get a reduced version at most. Weak laptop graphics still matter.

## Structure

- Static pages with Vite and strict TypeScript, no framework. `vite.config.ts` turns every folder with an `index.html` into a page at the same address.
- Each prototype keeps all its code in its own folder, such as `fluid-dynamics/first-test/`, and never imports from another prototype. The exception is a set of tests that must be compared fairly: they share `<section>/shared/`, as in `fluid-dynamics/sea/shared/`. It brings its own dependencies if it needs them.
- List each prototype in its section's `index.html` with the question it tries to answer.
- `src/` holds only what the Labs pages share. A new section folder must be added to `include` in `tsconfig.app.json`.
- TypeScript is held at 6.0 because `typescript-eslint` does not yet support 7.

## Look

- A workshop, plainer than REALMS: pale bench grey, dark ink, one dye colour. Tokens are in `src/labs.css`.
- Archivo throughout; headings condensed and heavy.
- Prototypes may look however they need to.

## Deployment (global rule)

Nothing pushed may break the Vercel build or the live site.

- Run `npm run ship-check` before every push. Stop the dev server first: a fresh install replaces `node_modules/`.
- `engines.node` names one major version that Vercel offers, such as `26.x`. Never a range or an exact patch.
- File names in links and imports match the real case exactly. Windows forgives a mismatch; the host does not.
- Static pages only: no servers, no secrets, no file over about 1 MB without asking.
- If a browser lacks a feature, the page says so in plain words instead of breaking.

## Git

- Commit and push only when the owner asks. Work goes straight to `main`. Never force push.
- Run `npm run lint` and `npm run build` before committing.
- Never commit secrets or environment files. Record third-party assets in `THIRD_PARTY_NOTICES.md`.
- When automating a browser against a prototype that plays sound, mute it.
