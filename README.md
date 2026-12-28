# Sidequest

## Run it on your PC
Before you start:
- Node.js (LTS) must be installed.
- On Windows PowerShell, type `npm.cmd` and `npx.cmd` instead of `npm` and `npx` (PowerShell blocks the plain versions).
- After installing anything, open a NEW terminal (or reload PATH), or the new tool won't be found.
- The Vercel steps (`npx.cmd vercel ...`) need the Vercel account and project from the hosting setup first.
- Test data lives on a separate Neon branch called `dev` (free). Create it in Neon (Vercel, Storage, open the database in Neon, make a branch named `dev` from the main branch) before you run the app, so trips you create on your PC never reach the live site.

In a terminal, in this folder:
1. `npm.cmd install` - downloads the libraries the app uses (first time only).
2. `npx.cmd vercel env pull .env.local` - fetches the app's private settings (the database address and the sign-in settings) into a file git ignores. Needs a one-time `npx.cmd vercel login` and `npx.cmd vercel link` first.
3. Create `.env.development.local` in this folder with one line, `DATABASE_URL=` followed by the `dev` branch's connection address from Neon. `npm.cmd run dev` and `npx.cmd drizzle-kit` use this file first, so your PC works on test data. Never share or commit it.
4. `npx.cmd drizzle-kit migrate` - only when the database tables have changed (a new file appeared in `drizzle/`). It updates the dev database to match. To update the live database instead, you need the owner's OK: `npx.cmd vercel env pull .env.production.local --environment=production`, then run `drizzle-kit migrate` with `DB_ENV_FILE=.env.production.local` set, then delete that file.
5. `npm.cmd run dev` - starts the app.
6. Open http://localhost:3000 in your browser. Use `localhost`, not `127.0.0.1`: Google sign-in only works on `localhost`. Sign in again the first time, since the dev database has its own sign-ins. Stop it with Ctrl+C.

Other checks: `npm.cmd run lint` (style check), `npm.cmd test` (automatic tests), `npm.cmd run test:dev-db` (privacy tests on the `dev` database, using made-up people it deletes afterwards) and `npm.cmd run build` (the same build Vercel does).
On Vercel, previews read `PREVIEW_DATABASE_URL` when it is set, so phone tests use the `dev` database. Set it for Preview only and NEVER on Production, or the live site would read test data.
Chapters 1 to 3 of `LEARNING.md` explain how the pieces fit together.

## Live
Production address: https://sidequest-app-rho.vercel.app/ (updates on every merge into `main`).
