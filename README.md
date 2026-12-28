# Cannalogic Learning Platform

The course platform for [cannalogic.in](https://cannalogic.in), live at [partner.cannalogic.in](https://partner.cannalogic.in). It works on phones and computers.

- **Learners** sign up with a WhatsApp code, watch video lessons, download resources and earn a certificate for each finished course.
- **Admins** manage courses, videos, resources and learners under `/admin`, and turn payments on or off.
- **Affiliates** are the next phase. A demo with sample data is on the `affiliate-demo` branch.

## Built with

| Part | Used for |
|---|---|
| Next.js 16 (App Router, TypeScript), Tailwind CSS v4 | The website, hosted on Vercel |
| Supabase | Database, sign-in and file storage |
| Bunny Stream | Lesson videos |
| Razorpay | The one-time platform fee, when payments are on |
| n8n webhook | Sending WhatsApp codes |

## Run it on your computer

You need Node 22 (`mise.toml` pins the version), Docker and the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```bash
npm install
supabase start                # local database, sign-in and storage
cp .env.example .env.local    # then fill it in, see below
npm run dev                   # http://localhost:3000
```

Copy the three Supabase values in `.env.local` from `supabase status`. They are enough for signing in and browsing. The other services are checked only when used, so add their keys when you need them.

The local database comes with sample courses and two accounts, both with the password `password123`:

| Account | Email |
|---|---|
| Admin | `admin@test.local` |
| Learner | `learner@test.local` |

`supabase db reset` wipes the local database and loads the sample data again.

## Env files

| File | Purpose | In git |
|---|---|---|
| `.env.example` | Every setting, explained, with no values | Yes |
| `.env.local` | Local development; the only file the app and tests load | No |
| `.env.live.local` | Optional private copy of the live values, for reference; never loaded | No |

The live site reads its settings from Vercel.

**Be careful with real services.** If `.env.local` has a real Bunny library, deleting a video locally deletes it for everyone. If it has the real WhatsApp webhook, signing up locally sends real messages.

## Tests

The tests create and delete data, so `NEXT_PUBLIC_SUPABASE_URL` in `.env.local` must be the local database (`127.0.0.1`).

| Command | What it checks |
|---|---|
| `npm run lint` | Code style |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run test:e2e` | The whole site in a browser (Playwright) |
| `npm run db:test` | Database rules and functions (pgTAP) |
| `node scripts/time-clicks.mjs --check` | Every page shows its placeholder at once when tapped |

Stop your own dev server before `npm run test:e2e`. Otherwise the tests use that server with its real keys, instead of starting one with stand-in services.

## Where things are

```
src/app/(auth)      sign in, sign up, reset password
src/app/(learner)   learner pages
src/app/(legal)     terms, privacy, refund
src/app/admin       admin pages
src/app/api         watch progress and the Razorpay webhook
src/components      shared interface parts
src/lib             data access and business rules
src/proxy.ts        who may open which page
content/legal       text of the legal pages
supabase            migrations, sample data, database tests
tests               unit, integration and browser tests
```

## Release

Pushing to `main` deploys the live site through Vercel. If a change includes a database migration, run `supabase db push --dry-run`, check the list, then run `supabase db push` before you push the code. Never edit a migration that is already live; add a new one.

The full go-live list is in [docs/launch-checklist.md](docs/launch-checklist.md).
