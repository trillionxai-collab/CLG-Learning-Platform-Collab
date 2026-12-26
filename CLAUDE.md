# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Memory

Read `memory/` at the start of each session and keep it updated as you work:

- `project.md`: what we're building
- `design.md`: Stitch designs and style
- `decisions.md`: decisions, newest first
- `research.md`: key findings on stack, payments, legal
- `progress.md`: next steps, open questions, log

## Stack and commands

Next.js (App Router, `src/`, TypeScript) + Tailwind CSS v4 + Supabase (Postgres, Auth, Storage) + Bunny Stream + Razorpay. Next.js 16 uses `src/proxy.ts` (not `middleware.ts`). Design tokens from Stitch live in `src/app/globals.css` (`@theme`). Env vars are validated lazily in `src/lib/env.ts`; copy `.env.example` to `.env.local`.

- `npm run dev`: dev server on http://localhost:3000
- `npm test`: Vitest, `tests/unit` and `tests/integration`; `tests/unit/purchases.test.ts` and `tests/integration` talk to the local DB, so they need `supabase start` and `.env.local`
- `npm run test:e2e`: Playwright (`tests/e2e`, starts `npm run dev`)
- Payments: the admin's switch is the one row of `payment_settings` (read it with `getPaymentSettings()`, `src/lib/payments.ts`); `has_platform_access()` decides who gets in. Locally it is on at ₹199. `tests/e2e/payments.spec.ts` changes it, so it runs last, alone: `npx playwright test --project=payments --no-deps`
- `npm run db:test`: `supabase test db` (pgTAP)
- `node scripts/time-clicks.mjs`: builds, then times taps against the local DB; `--check` fails unless every page's grey placeholder (`loading.tsx`, `src/components/ui/Skeletons.tsx`) shows at once
- `npm run lint`, `npm run build`
- local DB: `supabase start`; reset with `supabase db reset`

## Deploy

Manual steps are in `docs/launch-checklist.md`. Migrations go to production with `supabase db push` against the linked project. Env vars: every name in `.env.example` is set in Vercel. `RAZORPAY_API_BASE` and `BUNNY_API_BASE` are test-only (local mock servers) and must never be set in production.
