# CLAUDE.md

Persistent context for Claude Code sessions in this repository.

## What this is

- **Labs** is the testing ground of Vogelkop27, by Aaditya Bhure. Rough prototypes live here; finished work goes to other projects, such as [REALMS](https://github.com/AadityaBhure/Project-Realms).
- **Repository:** https://github.com/AadityaBhure/Project-Labs (public, MIT). **Site:** https://labs.vogelkop27.com.
- The owner sets up Vercel and DNS by hand. Do not deploy, create Vercel projects, or touch DNS.
- The first section is Fluid Dynamics. **Do not build a prototype until the owner asks for it.**

## Structure

- Static pages with Vite and strict TypeScript, no framework. `vite.config.ts` turns every folder with an `index.html` into a page at the same address.
- Each prototype keeps all its code in its own folder, such as `fluid-dynamics/first-test/`, and never imports from another prototype. It brings its own dependencies if it needs them.
- List each prototype in its section's `index.html` with the question it tries to answer.
- `src/` holds only what the Labs pages share. A new section folder must be added to `include` in `tsconfig.app.json`.
- TypeScript is held at 6.0 because `typescript-eslint` does not yet support 7.

## Look

- A workshop, plainer than REALMS: pale bench grey, dark ink, one dye colour. Tokens are in `src/labs.css`.
- Archivo throughout; headings condensed and heavy.
- Prototypes may look however they need to.

## Git

- Commit and push only when the owner asks. Work goes straight to `main`. Never force push.
- Run `npm run lint` and `npm run build` before committing.
- Never commit secrets or environment files. Record third-party assets in `THIRD_PARTY_NOTICES.md`.
- When automating a browser against a prototype that plays sound, mute it.
