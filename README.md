# ProxNet

ProxNet is a two-way referral marketplace. Verified professionals can give referrals to people applying to their company, and job seekers can ask for them, all while staying anonymous until a referral is accepted.

Discovery is by skills, role and experience, not physical location. Givers see an anonymous professional summary, top skills and an estimated fit. They never see a name, photo, location or employer until a referral is accepted and a chat opens.

## Features

### Referrals (current focus)

- **Open to referrals (seekers).** Off by default for new profiles. Turning it on requires a resume or an About section. A preview shows exactly what givers see.
- **Anonymous professional summary.** Written by a model from skills, role and experience. Names, employers, schools, locations and contact details are excluded, and the output is checked and redacted before it is saved. If no summary can be written, the field stays empty and the profile is not ranked.
- **Find a referral.** Search companies and designations, see verified givers at a company, and send a request.
- **Find candidates (givers).** Verified givers pick one of their company's open roles (last 7 days, de-duplicated) or paste a job description. Candidates are ranked by fit, and only those at or above 60% are shown. Each card shows a summary and top five skills, and opens a profile view.
- **Search professionals.** Verified givers can search open-to-referrals professionals by summary, role or skill. Matching runs on the redacted text, so employer names cannot be searched.
- **Offers.** Givers send offers with an optional note (200 characters). Daily and pending caps apply. Offers expire after 7 days. Seekers accept or decline. Accepting opens a chat thread.
- **Tracking and reminders.** Each request shows a status tracker (offered or requested, accepted, submitted, confirmed). Reminders go out at set intervals, and either side can mute them per request.
- **Withdraw.** Either side can withdraw an open request or offer. This releases the one-active-per-company slot and closes the chat.
- **Own company excluded.** The server excludes anyone at the giver's own company, so this cannot be bypassed in the UI.
- **Credits (off).** Referrals are free. The credit flow sits behind `REFERRAL_CREDITS_ENABLED` and is off by default.

### Profile and verification

- **Work-email verification.** A 6-digit code is sent by email (Resend). Free-mail domains are rejected. Your company is set from a known domain, or named once and then locked.
- **Resume and profile text.** Upload a resume. The text is extracted and used for the summary and matching. Deleting the resume rebuilds the summary from what remains.
- **Profile readiness.** After sign-in, a popup lists what is missing for referrals (current role, verified work email, summary, resume), and one in-app notification is written per day while anything is missing.

### Jobs and community

- **Job discovery.** Scheduled scrapers read company career boards (ATS feeds) daily. Job feed, match-rate, suggestions and a jobs chat are built on that data.
- **AI assistance.** Chat, search suggestions and matching endpoints under `app/api/ai`, and job fit checks (`/analyze`).
- **Events, forum, carpool and society pages.** Still in the codebase; they are not part of the referral product.

### Notifications

- In-app notifications (stored in `in_app_notifications`), push notifications through Firebase Cloud Messaging, and email.

### Admin

- `/admin`, with a secure login (`ADMIN_SU_ID` / `ADMIN_SU_PWD`, seeded with `npm run seed:admin`).
- Batch tools: `POST /api/admin/backfill-embeddings` (profile embeddings for matching) and `POST /api/admin/refresh-summaries` (anonymous summaries and referral embeddings). Both are cursor-based, so run them in batches until `done` is true.

### Android

- The `android/` folder contains the Android app wrapper.

## Tech stack

| Area | Technology |
|------|------------|
| Framework | Next.js 16 (App Router, route handlers), React 19, TypeScript 5 |
| Styling | Tailwind CSS 4, design tokens in `app/globals.css` and `DESIGN.md` |
| Auth | Auth.js (next-auth 5 beta) with Google sign-in; credentials provider for admin |
| Database | Supabase (Postgres, Storage for resumes, Realtime for chat), service-role access from server routes |
| AI | OpenAI `gpt-4o-mini` (anonymous summaries, parsing) and `text-embedding-3-small` (matching and fit) |
| Email | Resend |
| Push | Firebase Cloud Messaging (`firebase`, `firebase-admin`) |
| Scraping | Company ATS feeds, Firecrawl for pages that need it |
| Hosting and cron | Vercel (crons in `vercel.json`, Hobby plan: daily schedules only), GitHub Actions for scheduled scraping |
| Maps and analytics | Google Maps, Google Analytics (`NEXT_PUBLIC_GA_MEASUREMENT_ID`) |

## Project structure

```
app/                 Pages and route handlers (app/api/*)
components/          UI, including components/referrals (hub, search, readiness popup)
lib/                 Shared logic: referrals, fit ranking, summaries, auth, notifications
supabase/migrations/ Database migrations, applied in date order
scripts/             Maintenance and audit scripts (ATS discovery, backfills)
android/             Android wrapper
```

## Referral data model (summary)

- `users`: `open_to_referrals` (default on for new users), `professional_bio`, `about`, `resume_text`, `anonymous_summary`, `anonymous_summary_at`, `referral_embedding`, `embedding` (used by matching), `work_email_verified_at`.
- `referral_requests`: `status` (requested, offered, accepted, referral_posted, completed, declined, expired, withdrawn), `direction` (seeker or giver initiated), `role_title`, `note`, `nudged_stages`, `nudges_muted_by`.
- `scraped_jobs`: company job listings. `created_at` is refreshed each time the scraper sees a posting.

Migrations live in `supabase/migrations`. For a clean run of the referral migrations, `supabase/APPLY_PENDING_MIGRATIONS.sql` combines the 2026-12 referral migrations in one transaction. Migrations after it (for example `20261210` and `20261211`) are applied separately.

## Cron jobs

| Path | Schedule (UTC) | Purpose |
|------|----------------|---------|
| `/api/cron/job-digest` | Mon 03:30 | Weekly job digest |
| `/api/cron/referral-nudges` | Thu 03:30 | Referral nudges |
| `/api/cron/referral-timers` | daily 03:15 | Accepted and posted reminders |
| `/api/cron/referral-offer-nudges` | daily 03:20 | Offer expiry and reminders |
| `/api/cron/scrape-user-targets` | daily 00:30 | Scrape target companies |
| `/api/cron/scrape-network-and-competitors` | daily 01:00 | Scrape network companies and competitors |
| `/api/cron/event-reminders` | daily 02:30 | Event reminders |
| `/api/cron/morning-reminders` | daily 03:30 | Morning reminders |
| `/api/cron/purge-jobs` | daily 02:00 | Remove old job listings |
| `/api/cron/daily-admin-digest` | daily 02:30 UTC (08:00 IST) | Referral-focused ProxNet Daily Pulse (funnel, stuck referrals, supply, coverage gaps), sent to the recipients set in the admin Communications tab |

Cron routes accept `CRON_SECRET` as a bearer token, or Vercel's `x-vercel-cron` header.

## Environment variables

Copy `.env.example` to `.env.local` and fill in the values.

| Variable | Used for |
|----------|----------|
| `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `AUTH_SECRET` | Auth.js |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google sign-in |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase |
| `ADMIN_SU_ID`, `ADMIN_SU_PWD` | Admin bootstrap (`npm run seed:admin`) |
| `OPENAI_API_KEY` | Summaries, parsing, embeddings |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Anthropic-backed AI routes |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Verification and notification email |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Push (server) |
| `NEXT_PUBLIC_FIREBASE_*` | Push (client, including `NEXT_PUBLIC_FIREBASE_VAPID_KEY`) |
| `CRON_SECRET` | Authorises cron routes |
| `REFERRAL_CREDITS_ENABLED` | Turns the credit flow on (default off) |
| `FIRECRAWL_API_KEY` | Scraping fallback |
| `GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Maps and geocoding |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Google Analytics |

## Local setup

```bash
npm install
cp .env.example .env.local   # then fill in the values above
npm run seed:admin           # create or update admin credentials
npm run dev                  # http://localhost:3000
```

1. Create a Supabase project. Run the migrations in `supabase/migrations` in date order (or the pending script).
2. Create a Google OAuth client. Add `http://localhost:3000/api/auth/callback/google` as an authorised redirect URI.
3. Create an OpenAI key and a Resend key for the features you want to test.

## Deployment

1. Connect the repository to Vercel and add every variable from the table above.
2. Set `NEXTAUTH_URL` to the production domain, and add the production Google redirect URI.
3. Apply the database migrations to the production Supabase project.
4. After deploying, run the admin batch tools (`/api/admin/refresh-summaries`, then `/api/admin/backfill-embeddings` if needed) until they report `done`.

The Hobby plan allows daily crons only. Keep the schedules in `vercel.json` daily unless you upgrade.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run seed:admin` | Create or update admin credentials |
| `npm run seed:ats` | Seed company ATS configuration |
| `npm run scrape:jobs` | Run the job scraper locally |
| `npm run backfill:bios` | Backfill professional bios |

## Privacy

- Givers see an anonymous summary, top five skills and a fit estimate. Names, photos, locations and employers are hidden until a referral is accepted.
- Summaries are generated without identifiers, then checked and redacted. Names and company names known to ProxNet are replaced if they still appear.
- Search matches on redacted text, so employer names cannot be searched.
- Givers cannot see candidates from their own company.
- Direct database access is blocked for anonymous clients by row-level security. App APIs use the service role on the server.
- Work emails are used only to verify employment. Free-mail domains are rejected.

## Known gaps

- Fit percentages use fixed similarity bounds (`lib/referrals-fit.ts`, `FIT_FLOOR` and `FIT_CEILING`) that have not been calibrated against real offers. Recalibrate once there is outcome data.
- Summary refresh and embedding backfill are manual batch runs, not scheduled jobs.
- Search for professionals is available to verified givers only, not to all seekers.
