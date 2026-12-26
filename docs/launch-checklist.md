# Launch checklist: partner.cannalogic.in

Manual steps. Nothing here is automated. Items marked "confirm" were not verified when this was written; check them in the dashboard.

## Supabase production project

- [ ] Project in ap-south-1 on the **Pro plan** (needed for 1 GB files)
- [ ] Link the CLI to it and apply the migrations: `supabase link`, then `supabase db push` (this also raises the `thumbnails` bucket limit to 5 MB, migration `20261211120000_thumbnail_sources`)
- [ ] Release of the account work: `supabase db push --dry-run` must list exactly `20261223000000`, `20261225000000` and `20261225120000`. Anything else: stop. Push these **before** the deploy (the new pages need them)
- [ ] Release of the payment switch: `supabase db push --dry-run` must list exactly `20261226000000` and `20261226010000`. Anything else: stop. Push these **before** the deploy (the new pages need the settings row; the pages already live keep working with it). Payments start **off** and everyone who already has an account stays free for good
- [ ] Site URL set to `https://partner.cannalogic.in`
- [ ] Storage, Settings: global file size limit 1 GB (local `supabase/config.toml` already has `1GiB`; the hosted project has its own setting)
- [ ] Auth, Hooks: enable the custom access token hook, `public.custom_access_token_hook`
- [x] Custom SMTP on: Hostinger mailbox `noreply@cannalogic.in`, host `smtp.hostinger.com` (without it, Supabase only emails org team members and the templates cannot be edited)
- [ ] Email rate limit raised above the default 30/hour (Auth, Rate Limits)
- [ ] The "Magic link or OTP", "Confirm sign up" and "Change email address" templates show only `{{ .Token }}` (local copy: `supabase/templates/code.html`; hosted templates are set in the dashboard)
- [ ] Email provider on; phone provider off until SMS is set up
- [ ] Auth, Emails, Security notifications: turn on **Email address changed**, subject `Your Cannalogic email address was changed`, body as in `supabase/templates/email_changed.html` (it must not show the new address). Then change a test account's verified email on production and check the old address gets it. After lost-email recovery the app sends the same notice itself, so test that too (see `SMTP_*` under Email)
- [ ] Auth, Sign In / Providers, Email: **Allow new users to sign up is OFF**. Accounts are created only by the server, after the WhatsApp code; with it on, anyone with the anon key could create accounts through Supabase directly. Turn it off only **after** the single-page sign-up is deployed (the old sign-up pages need it on)
- [ ] Auth, Email: OTP length is **6** and OTP expiry is **3600** seconds (the UI accepts exactly 6 digits and the email template says the code expires in 1 hour)
- [x] Asymmetric JWT signing keys enabled, so `getClaims` verifies tokens locally instead of calling the auth server (checked on the live project 2026-12-26)
- [ ] First admin made, with no email code: Authentication, Users, Add user, Create new user (email + password, **Auto Confirm User** ticked). Then in the SQL editor: `update profiles set role = 'admin', full_name = 'Admin', signup_completed_at = now(), email_verified_at = now() where email = lower('…');` (without `signup_completed_at` the app sends them to the sign-up form). They sign in with that email and password. For an existing account, the role reaches the token at its next refresh, so sign out and in again. Use a separate account for admin work: an admin has no learner pages and is not listed in Users. The admin changes their email or mobile under Admin profile, Email & Mobile.

## Sign-up abuse

- [ ] **Before sharing the site with real learners** (skipped for the first deploy, the user, 2026-12-26): in Cloudflare, create a Turnstile widget (mode Managed, region Rest of World) for `partner.cannalogic.in`, set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel, and redeploy. The CAPTCHA is on only when both are set. Without them codes are still sent, and a script could send codes to many different numbers
- [ ] With no CAPTCHA, a script can also guess reset codes: 4 digits and 10 tries a day per number is a 1 in 1,000 chance per account per day, so about one account a day once there are 1,000. Before real learners join: the CAPTCHA above, or 6-digit codes (check the client's WhatsApp template first)
- [ ] Supabase's own CAPTCHA protection (Auth, Attack Protection) stays **off**: our server does the check, and the switch would break sign-in
- [ ] The privacy text names Cloudflare Turnstile
- [ ] Auth, Sign In / Providers, Email: **Secure password change** is ON (local `config.toml` has it), so a session older than a day cannot set a new password straight through Supabase
- [ ] (Later; the user said no rate limit for now, 2026-12-24.) Decide a rate limit on the sign-up request in the Vercel firewall. WhatsApp sends to a chosen number need the CAPTCHA; the other limit is 10 codes a day per number. Check that the Vercel plan allows a rate-limit rule.
- [ ] Every existing production profile has `email_verified_at` set (the migration `20261223000000_email_verified` backfills them); check with `select count(*) from profiles where email_verified_at is null;`

## Email (Hostinger)

- [ ] In Vercel: `SMTP_HOST` = `smtp.hostinger.com`, `SMTP_PORT` = `465`, `SMTP_USER` = `noreply@cannalogic.in`, `SMTP_PASSWORD` = that mailbox's password (the same login as in Supabase). The app uses it to tell the old address after a lost-email change; without it nothing is sent and production logs `SMTP_HOST is not set`
- [ ] DKIM turned on for cannalogic.in in Hostinger's email settings, with the record added at GoDaddy (SPF already lists Hostinger; DMARC is `quarantine`, so any other sending service must be added to SPF/DKIM first or its mail goes to spam)
- [ ] Check the mailbox's daily sending limit in hPanel (reportedly about 100 a day on the free email bundled with hosting); move to Brevo or ZeptoMail if sign-ups outgrow it

## WhatsApp codes (client's n8n)

- [ ] `WHATSAPP_OTP_WEBHOOK_URL` set in Vercel to `https://n8n-642200590.kloudbeansite.com/webhook/sent-otp` (the client's workflow; it sends `{phone, otp}` on WhatsApp from their Meta-verified number, `phone` as `+91XXXXXXXXXX`)
- [ ] `PHONE_CODE_SECRET` set in Vercel to a long random value (`openssl rand -hex 32`); codes are stored only as an HMAC with it
- [ ] Ask the client to turn on Header Auth on the n8n Webhook node (name `Authorization`, value `Bearer <secret>`), then set the same secret as `WHATSAPP_OTP_WEBHOOK_SECRET` in Vercel. Until then anyone who finds the URL can send messages from their number
- [ ] Optional: ask the client to make the webhook answer after the WhatsApp step ("When Last Node Finishes") with an error status on failure. Today it answers `Workflow was started` at once, so the app can't tell when WhatsApp fails to deliver
- [ ] Sign up once on production with a real number and check the WhatsApp message arrives

## Bunny Stream library

- [ ] Embed view token authentication on
- [ ] MediaCage Basic on (CDN token authentication stays off: Bunny doesn't allow it together with DRM)
- [ ] Direct play off; MP4 fallback and "Serve original files" off; resolutions 240p to 720p
- [ ] Allowed referrer `partner.cannalogic.in`
- [ ] "Keep original files" on
- [ ] India coverage in the Standard network
- [ ] Confirmed with Bunny support (email) that cannabis-education content is allowed

## Before turning payments on

Payments are off until the admin turns them on (Admin Profile, Payments card). While they are off, everyone who signs up gets every course and stays free for good. Do all of these first:

- [ ] Live keys created and set in Vercel for Production, then redeployed: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Without all three the switch cannot be turned on; with a test key the card says that no real money is collected
- [ ] Payment capture set to **automatic**
- [ ] Webhook at `https://partner.cannalogic.in/api/webhooks/razorpay` for `payment.captured`, with its secret (`RAZORPAY_WEBHOOK_SECRET`)
- [ ] Account confirmed approved for the course business
- [ ] Confirm with Razorpay whether account activation needs the Terms, Privacy and Refund pages to be live with real text (it normally does), and whether they want to review the page URLs

## Vercel

- [ ] Project region `bom1`
- [ ] `NEXT_PUBLIC_*` variables are baked into the build, so changing one in Vercel needs a redeploy (a new build), not just a restart
- [ ] Every variable from `.env.example` set for Production (`RAZORPAY_KEY_ID` and `NEXT_PUBLIC_RAZORPAY_KEY_ID` must be the same live key; `NEXT_PUBLIC_SITE_URL=https://partner.cannalogic.in`)
- [ ] Services can be connected one at a time, Supabase first: each variable is checked only when it is used. Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) is enough for sign-in, Discover and the admin pages; Bunny (`BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`, `BUNNY_TOKEN_KEY`) is needed for video upload, lesson playback and the sign-in guide video; Razorpay (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) is needed only before payments are turned on; WhatsApp (`WHATSAPP_OTP_WEBHOOK_URL`, `PHONE_CODE_SECRET`) is needed for sign-up and for password reset by mobile
- [ ] `RAZORPAY_API_BASE` and `BUNNY_API_BASE` are **not** set in production (test-only overrides for local mock servers)
- [ ] Node.js 22 (supabase-js needs 22+). `package.json` has `engines.node "22.x"`, which Vercel follows; confirm the project setting (Settings, Build and Deployment, Node.js Version) shows 22.x. Locally, `mise.toml` pins Node 22.22.2
- [x] Domain `partner.cannalogic.in` added, with a CNAME at GoDaddy (live 2026-12-25; the CNAME and HTTPS already work)
- [ ] Vercel Firewall: a rate-limit rule on POST requests to `/auth` (sign-up, sign-in, password reset)
- [ ] Check whether Supabase Auth's per-IP rate limits see the real client IP when calls come from the server (they may all appear to come from Vercel's IP, so one user could exhaust the limit for everyone)

## Manual end-to-end checks the automated tests could not cover

- [ ] Razorpay test-mode payment, including the real webhook payload (the e2e tests use a stubbed checkout and hand-built webhook bodies)
- [ ] Bunny playback progress events (Player.js) with a real library: confirm a lesson completes 3 seconds before the end
- [ ] Email change on hosted Supabase: confirm whether both codes (old and new address) are required; local config has `double_confirm_changes = true`
- [ ] On a real iPhone and a real Android phone: a tapped course starts its video with sound; Resources and "...more" open while the video keeps playing; "Up next" shows when a video ends in fullscreen
- [ ] On both phones: "Download certificate" saves the PDF, and "Share certificate" opens the share menu and sends the PDF on WhatsApp
- [ ] Leave a video paused for more than an hour, then press play: the video link lasts one hour, so check that it carries on

## Legal (client)

- [ ] **Blocker before going live with Razorpay payments:** the client's real text is supplied and published for `content/legal/terms.md`, `privacy.md` and `refund.md` (all three say "Coming soon." for now, including the refund page, so there is no refund policy yet). Razorpay activation normally requires these pages; confirm with Razorpay
- [ ] Decision made on the certificate disclaimer

## Smoke test on production

- [ ] Sign up with a real email
- [ ] While payments are off: a new account sees no price or lock, and `/checkout` goes to My Courses
- [ ] After turning payments on: buy with Razorpay test mode first, then once live at the real fee
- [ ] Watch a full lesson and confirm it is marked complete

## Later

- [ ] Mobile numbers are verified with WhatsApp codes through the client's n8n (not Supabase SMS), so the Supabase phone provider stays off and no DLT registration is needed
