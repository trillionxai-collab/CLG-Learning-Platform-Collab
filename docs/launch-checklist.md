# Launch checklist: learn.cannalogic.in

Manual steps. Nothing here is automated. Items marked "confirm" were not verified when this was written; check them in the dashboard.

## Supabase production project

- [ ] Project in ap-south-1 on the **Pro plan** (needed for 1 GB files)
- [ ] Link the CLI to it and apply the migrations: `supabase link`, then `supabase db push`
- [ ] Site URL set to `https://learn.cannalogic.in`
- [ ] Storage, Settings: global file size limit 1 GB (local `supabase/config.toml` already has `1GiB`; the hosted project has its own setting)
- [ ] Auth, Hooks: enable the custom access token hook, `public.custom_access_token_hook`
- [ ] Auth, Bot and Abuse Protection: enable CAPTCHA with Turnstile and enter the Turnstile secret key
- [x] Custom SMTP on: Hostinger mailbox `noreply@cannalogic.in`, host `smtp.hostinger.com` (without it, Supabase only emails org team members and the templates cannot be edited)
- [ ] Email rate limit raised above the default 30/hour (Auth, Rate Limits)
- [ ] The "Magic link or OTP", "Confirm sign up" and "Change email address" templates show only `{{ .Token }}` (local copy: `supabase/templates/code.html`; hosted templates are set in the dashboard)
- [ ] Email provider on; phone provider off until SMS is set up
- [ ] Auth, Sign In / Providers, Email: **Confirm email is ON**. If it is off, anyone with the anon key can call `signUp({ email, password })` and get a session for an address they do not control, skipping the email code step (0c)
- [ ] Auth, Email: OTP length is **6** and OTP expiry is **3600** seconds (the UI accepts exactly 6 digits and the email template says the code expires in 1 hour)
- [ ] Asymmetric JWT signing keys enabled, so `getClaims` verifies tokens locally instead of calling the auth server (confirm where this lives in the dashboard: Project Settings, JWT Keys)
- [ ] First admin made, with no email code: Authentication, Users, Add user, Create new user (email + password, **Auto Confirm User** ticked). Then in the SQL editor: `update profiles set role = 'admin', full_name = 'Admin', signup_completed_at = now() where email = lower('…');` (without `signup_completed_at` the app sends them to the sign-up form). They sign in with that email and password. For an existing account, the role reaches the token at its next refresh, so sign out and in again.

## Cloudflare Turnstile

- [ ] Widget created for `learn.cannalogic.in`
- [ ] Site key set as `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in Vercel
- [ ] Secret key set in Supabase (Auth, Bot and Abuse Protection)

## Email (Hostinger)

- [ ] DKIM turned on for cannalogic.in in Hostinger's email settings, with the record added at GoDaddy (SPF already lists Hostinger; DMARC is `quarantine`, so any other sending service must be added to SPF/DKIM first or its mail goes to spam)
- [ ] Check the mailbox's daily sending limit in hPanel (reportedly about 100 a day on the free email bundled with hosting); move to Brevo or ZeptoMail if sign-ups outgrow it

## WhatsApp codes (client's n8n)

- [ ] `WHATSAPP_OTP_WEBHOOK_URL` set in Vercel to `https://n8n-642200590.kloudbeansite.com/webhook/sent-otp` (the client's workflow; it sends `{phone, otp}` on WhatsApp from their Meta-verified number, `phone` as `+91XXXXXXXXXX`)
- [ ] `PHONE_CODE_SECRET` set in Vercel to a long random value (`openssl rand -hex 32`); codes are stored only as an HMAC with it
- [ ] Ask the client to turn on Header Auth on the n8n Webhook node (name `Authorization`, value `Bearer <secret>`), then set the same secret as `WHATSAPP_OTP_WEBHOOK_SECRET` in Vercel. Until then anyone who finds the URL can send messages from their number
- [ ] Optional: ask the client to make the webhook answer after the WhatsApp step ("When Last Node Finishes") with an error status on failure. Today it answers `Workflow was started` at once, so the app can't tell when WhatsApp fails to deliver
- [ ] Sign up once on production with a real number and check the WhatsApp message arrives

## Cloudinary

- [ ] Client account's cloud name, API key and API secret set in Vercel (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`)
- [ ] Token-based access asked for (Cloudinary support; premium feature). Once on, set `CLOUDINARY_AUTH_TOKEN_KEY` so signed video URLs expire
- [ ] Confirmed with Cloudinary support (email) that cannabis-education content is allowed
- [ ] Usage alerts set in the Cloudinary console (storage, bandwidth, transformations)
- [ ] Moving from the demo Cloudinary account to the client's: change `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` in Vercel and redeploy. Videos uploaded on the demo account stay there, so upload those lessons again (or delete them) after the switch
- [ ] The client's 7 existing videos made private (Rename with `to_type: authenticated`, which breaks their current public links) or uploaded again through the admin page

## Razorpay

- [ ] Live keys created
- [ ] Payment capture set to **automatic**
- [ ] Webhook at `https://learn.cannalogic.in/api/webhooks/razorpay` for `payment.captured`, with its secret (`RAZORPAY_WEBHOOK_SECRET`)
- [ ] Account confirmed approved for the course business
- [ ] Confirm with Razorpay whether account activation needs the Terms, Privacy and Refund pages to be live with real text (it normally does), and whether they want to review the page URLs

## Vercel

- [ ] Project region `bom1`
- [ ] `NEXT_PUBLIC_*` variables are baked into the build, so changing one in Vercel needs a redeploy (a new build), not just a restart
- [ ] Every variable from `.env.example` set for Production (`RAZORPAY_KEY_ID` and `NEXT_PUBLIC_RAZORPAY_KEY_ID` must be the same live key; `NEXT_PUBLIC_SITE_URL=https://learn.cannalogic.in`)
- [ ] Services can be connected one at a time, Supabase first: each variable is checked only when it is used. Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) is enough for sign-in, Discover and the admin pages; Cloudinary (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) is needed for video upload and lesson playback; the sign-in guide video is an optional public URL (`NEXT_PUBLIC_GUIDE_VIDEO_URL`); Razorpay (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) is needed for checkout and the payment webhook; WhatsApp (`WHATSAPP_OTP_WEBHOOK_URL`, `PHONE_CODE_SECRET`) is needed for sign-up and for password reset by mobile
- [ ] `RAZORPAY_API_BASE` and `CLOUDINARY_API_BASE` are **not** set in production (test-only overrides for local mock servers)
- [ ] Node.js 22 (supabase-js needs 22+). `package.json` has `engines.node "22.x"`, which Vercel follows; confirm the project setting (Settings, Build and Deployment, Node.js Version) shows 22.x. Locally, `mise.toml` pins Node 22.22.2
- [ ] Domain `learn.cannalogic.in` added, with a CNAME at GoDaddy
- [ ] Vercel Firewall: a rate-limit rule on POST requests to `/auth` (sign-up, sign-in, password reset)
- [ ] Check whether Supabase Auth's per-IP rate limits see the real client IP when calls come from the server (they may all appear to come from Vercel's IP, so one user could exhaust the limit for everyone)

## Manual end-to-end checks the automated tests could not cover

- [ ] Razorpay test-mode payment, including the real webhook payload (the e2e tests use a stubbed checkout and hand-built webhook bodies)
- [ ] Cloudinary playback events with a real video: confirm a lesson completes 3 seconds before the end
- [ ] Email change on hosted Supabase: confirm whether both codes (old and new address) are required; local config has `double_confirm_changes = true`
- [ ] Certificate print layout (print preview and a saved PDF)

## Legal (client)

- [ ] **Blocker before going live with Razorpay payments:** the client's real text is supplied and published for `content/legal/terms.md`, `privacy.md` and `refund.md` (all three say "Coming soon." for now, including the refund page, so there is no refund policy yet). Razorpay activation normally requires these pages; confirm with Razorpay
- [ ] Decision made on the certificate disclaimer

## Smoke test on production

- [ ] Sign up with a real email
- [ ] Buy with Razorpay test mode first, then ₹199 live
- [ ] Watch a full lesson and confirm it is marked complete

## Later

- [ ] Mobile numbers are verified with WhatsApp codes through the client's n8n (not Supabase SMS), so the Supabase phone provider stays off and no DLT registration is needed
