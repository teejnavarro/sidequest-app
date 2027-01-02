# Sidequest

Sidequest is a web app for friends planning a trip together: ideas, the schedule, flight and hotel details, and shared costs in one place. It is built for Filipino travel groups, so you settle up with GCash, Maya or a bank transfer.

**Try it: https://sidequest-app-rho.vercel.app/** (sign in with Google)

## Screenshots

<p>
<img src="src/app/_home/shots/03-ideas.png" width="200" alt="Ideas tab with Island hopping approved and three thumbs up">
<img src="src/app/_home/shots/04-schedule.png" width="200" alt="Schedule tab with a card for each day of the trip and what is planned in it">
<img src="src/app/_home/shots/06-costs.png" width="200" alt="Costs tab saying you're owed 6,400 pesos, with 24,700 pesos logged in 7 costs">
<img src="src/app/_home/shots/07-pay.png" width="200" alt="Pay page saying Jo pays Bea 550 pesos, with Bea's GCash name, number and QR code">
</p>

These show a made-up demo trip.

## What it does

- **Trips and people:** each trip is its own space. Friends join with one link, and someone who won't sign up can be added as a guest and take over that spot later. The owner can remove members, hand the trip over or delete it.
- **Ideas:** add places and things to do, search and filter them, vote, and approve the ones you're doing.
- **Schedule:** one card per day. Place items at an exact time, a part of the day or the full day, and drag them to another day.
- **Bookings:** flights and stays land on the right days, each flight in its airport's local time. Prices feed an estimated cost per person.
- **Costs:** split evenly or by what each person had, in pesos or another currency, with a photo of the receipt if you like. Deleted costs can be restored, and the list downloads as a CSV.
- **Settling up:** Sidequest works out the fewest payments. Open one to see the other person's GCash, Maya or bank details and QR code, then record it as paid.
- **Privacy:** only a trip's members can open it (an invite link shows a short preview before sign-in). Payment details are visible only to people currently in a trip with you, a payment receipt only to the payer and receiver, and you can delete your account.

## Tech, and why

| Used | Why |
|---|---|
| Next.js and TypeScript | One project holds both the screens and the server code, with types checked across the two |
| Tailwind CSS | Colors and type follow one [design guide](docs/design.md), styled next to the markup |
| Postgres on Neon, with Drizzle | Trips and money are related records. Neon's free plan wakes itself after idle time, and Drizzle describes the tables in TypeScript and writes the SQL for each change |
| Better Auth with Google | No passwords to store. It replaced the planned Auth.js, which had moved to security fixes only |
| Vercel, with private Vercel Blob | Free hosting that deploys from GitHub. Images open only after the app checks who is asking |
| Vitest | Tests for the rules that must not break, such as money and privacy |

## How it's built and tested

AI agents (Claude Code) planned, wrote and tested much of the code, with a person approving every step.

Three decisions worth a look:

- **Privacy inside the query.** Reading or changing a trip's data checks that you're allowed to in the database query itself, usually that you're a member. The invite link is the deliberate exception: whoever has it can see a short preview and, once signed in, join.
- **Money in whole numbers.** Costs and payments are stored in the smallest unit (centavos for pesos), never as decimals.
- **Balances are never stored.** They are worked out from the costs and payments on each visit, so they can't drift out of date.

Testing is run by hand: unit tests, privacy tests against a separate development database, and, for features, a check on a phone using a staging copy before they go live.

More to read: [LEARNING.md](LEARNING.md) explains each part in plain words, [docs/BRIEF.md](docs/BRIEF.md) says what is being built and what is still planned, and [FOUNDRY.md](FOUNDRY.md) is the project diary.

## Run it on your PC
If this is not your Vercel project, you need your own Neon database, Google sign-in client and (for images) private Vercel Blob store. Instead of step 2, copy `.env.example` to `.env.local` and fill it in (it lists the main settings), then run step 4 once to create the tables.

Before you start:
- Node.js (LTS) must be installed.
- On Windows PowerShell, type `npm.cmd` and `npx.cmd` instead of `npm` and `npx` (PowerShell blocks the plain versions).
- After installing anything, open a NEW terminal (or reload PATH), or the new tool won't be found.
- The Vercel steps (`npx.cmd vercel ...`) need the Vercel account and project from the hosting setup first.
- Test data lives on a separate Neon branch called `dev` (free). Create it in Neon (Vercel, Storage, open the database in Neon, make a branch named `dev` from the main branch) before you run the app, so trips you create on your PC never reach the live site.

In a terminal, in this folder:
1. `npm.cmd install` - downloads the libraries the app uses (first time only).
2. `npx.cmd vercel env pull .env.local` - fetches the app's private settings (the database address and the sign-in settings) into a file git ignores. Needs a one-time `npx.cmd vercel login` and `npx.cmd vercel link` first.
3. Create `.env.development.local` in this folder with `DATABASE_URL=` followed by the `dev` branch's connection address from Neon. To add images on your PC, give it a second line, `BLOB_READ_WRITE_TOKEN=` followed by the token of your private Blob store. To save payment details, add a third line, `PAYMENT_KEYS=` followed by the test key that Vercel Preview uses (`.env.example` shows its shape and how to make one), never the live key. `npm.cmd run dev` and `npx.cmd drizzle-kit` use this file first, so your PC works on test data. Never share or commit it.
4. `npx.cmd drizzle-kit migrate` - only when the database tables have changed (a new file appeared in `drizzle/`). It updates the dev database to match. To update the live database instead, you need the owner's OK: `npx.cmd vercel env pull .env.production.local --environment=production`, then run `drizzle-kit migrate` with `DB_ENV_FILE=.env.production.local` set, then delete that file.
5. `npm.cmd run dev` - starts the app.
6. Open http://localhost:3000 in your browser. Use `localhost`, not `127.0.0.1`: Google sign-in only works on `localhost`. Sign in again the first time, since the dev database has its own sign-ins. Stop it with Ctrl+C.

Other checks: `npm.cmd run lint` (style check), `npm.cmd test` (automatic tests), `npm.cmd run test:dev-db` (privacy tests on the `dev` database, using made-up people it deletes afterwards) and `npm.cmd run build` (the same build Vercel does).
On Vercel, previews read `PREVIEW_DATABASE_URL` when it is set, so phone tests use the `dev` database. Set it for Preview only and NEVER on Production, or the live site would read test data.
Chapters 1 to 3 of `LEARNING.md` explain how the pieces fit together.
