# PRD v2.1: ProxNet Two-Way Referral Marketplace

Status: Draft v2.1 · Date: 2026-12-09 · Owner: Vaibhav
Supersedes: v1 (3 Dec) "End-to-End Job Conversion Flow". v2.1 adds Epic H (seekers between jobs), verification freshness (F5) and the trust ladder. See the decision log.

---

## 1. Summary

ProxNet connects professionals who can refer with professionals who want to be referred. The same person can be both: a Dell engineer with a Java opening on their team is a **giver** today and a **seeker** when they next change jobs.

Two entry points, one marketplace:

- **Giver-initiated ("Find candidates").** An employee picks an open role at their company, sees ranked, anonymous candidates with an AI fit score, and sends referral offers. The giver's own company referral bonus is the incentive. ProxNet pays nothing.
- **Seeker-initiated ("Find a referral").** A seeker pastes a job link, gets an AI strengths/gaps analysis and a ready referral message, and asks a verified insider at that company.

Monetization is **B2B later**: companies pay for good candidates who joined through ProxNet. There are no payouts and no referral credits in this version.

## 2. Problem

- A referral is a hard need but a rare one for any single seeker. Layoffs make it urgent right now, but a request that costs a seeker credits and depends on a stranger's goodwill is a weak reason to join or return.
- Givers have no reason to respond. Waiting for requests is passive, so supply stalls.
- Employees who have open roles already want good candidates (their company pays a referral bonus) but have no efficient way to find them.
- The primary seekers, people who were laid off, have no work email, so a verification model built on a current work email leaves them with no way to show credibility.

## 3. Goals and non-goals

**Goals**
1. Give givers a reason to open the app: finding candidates for their own team's openings.
2. Give seekers inbound offers, not cold requests.
3. Close the loop: every offer or request ends in a confirmed referral submitted, or a clear decline/expiry.
4. Build a visible, searchable candidate pool around a few target companies, which is the proof needed for B2B.
5. A clean, calm UI that follows the My Profile reference (section 9).
6. Let people who are between jobs build trust without a work email, and keep every giver's verification current.

**Non-goals (this version)**
- Payouts, cash-outs, or credits earned/charged for referrals.
- A resume builder or a general job board.
- Employer self-serve tools or ATS integration (Phase 3).
- Neighborhood-radius features beyond an optional city/area filter.

## 4. Personas

| Persona | Situation | Wants |
|---|---|---|
| **Giver** (e.g. Dell engineer) | Employed, has an open role on their team, company pays a referral bonus | Quick, trustworthy candidates; low effort; no spam |
| **Active seeker, between jobs** | Laid off or searching openly; **no current work email** | Referrals fast, from people who will actually respond; a way to show credibility |
| **Stealth seeker** | Employed, quietly exploring | Anonymity; never visible to their own employer |

One account can hold all three roles. The profile shows "what I can do" (refer) and "what I'm doing" (open to referrals) as two independent settings. Employment status (**currently employed** or **between jobs**) is a separate, explicit field.

## 5. Core concepts

**Open role.** A job the giver wants to fill. Either picked from ProxNet's scraped jobs for their company or added by pasting a link. Fit scores are computed against this role.

**Anonymous candidate card.** What givers see before a seeker consents: skills, years of experience, role headline, city, fit score, strengths, trust label. No name, photo, or current employer.

**Offer.** A giver's invitation to a candidate for a specific role. The seeker can accept or decline.

**Reveal.** The explicit step where a seeker shares their name and resume so the giver can submit them through the company portal.

**Referral thread.** The chat plus status tracker that follows an offer/request through to the outcome.

**Employment status.** `employed` or `between_jobs`, with last employer and end date for the latter. Drives who is listed as a giver and which trust path applies.

**Trust ladder (seekers).** Replaces a verified/unverified switch with positive tiers:

| Rung | How a seeker gets it | Label |
|---|---|---|
| 1 | Signed in with Google | Member |
| 2 | Resume added, last employer and dates filled | Profile complete |
| 3 | A verified professional confirms they worked together | Vouched by a [Company] professional |
| 4 (optional) | Old work email code, or an experience letter reviewed | Verified former employee |

The word "Unverified" is never shown for a seeker.

### Anonymity levels

| Level | Who sees what | Trigger |
|---|---|---|
| L0 Card | Skills, years, role headline, city, fit %, trust label. Never name, photo, employer. | Seeker is "Open to referrals" |
| L1 Chat | Alias chat plus the fit summary for that role | Seeker accepts an offer / giver accepts a request |
| L2 Reveal | Name and resume | Seeker taps "Share my details" |

**Hard rule:** a seeker is never shown to givers at their **current** employer (and its listed subsidiaries where known), at any level. A between-jobs seeker has no current employer, so the rule does not apply; ex-colleagues may see them.

## 6. User stories

Priority: **P0** = launch, **P1** = next, **P2** = later.

### Epic A: Profile and visibility

**A1 (P0) One-time resume upload**
As a seeker, I upload my resume once so I can be matched and analyzed without re-uploading.
- Accepts PDF/DOCX; text extracted and stored; skills and experience parsed.
- I can replace or delete it at any time; deletion removes the file, parsed data and embeddings.
- Consent text states how the resume is used and who can ever see it.
- The resume is **optional**. When none is on file, a banner on the Referrals home explains that a resume lets professionals find me and offer referrals, with "Upload resume" and "Not now" (hidden for 7 days).

**A2 (P0) Open to referrals toggle**
As a seeker, I turn on "Open to referrals" and choose which roles/skills to be discoverable for.
- Shows exactly what givers will see (L0 card preview).
- Optional structured fields: target roles (up to 3) and notice period.

**A3 (P0) Profile page in the reference style**
As a professional, I see a clean profile with my photo, name, verified company, and two stat cards.
- Verified tick appears only after work-email verification (givers). Between-jobs users see their trust label instead.
- Stat cards: "Referrals made" and "On ProxNet for" (see section 9 for variations).

**A4 (P0) Hide from my employer**
As a stealth seeker, I am never visible to anyone at my current company.
- Matching is by verified or self-declared employer; blocked at query level, not just in the UI.

**A5 (P1) Block and report**
As any user, I can block someone or report an offer as spam.

### Epic B: Giver finds candidates

**B1 (P0) Pick or add an open role**
As a giver, I choose a role from my company's open jobs, or paste a job link, so candidates are ranked for it.
- Verified givers only (work email, re-verified every 90 days, see F5).
- Shows the role title, location and a link.
- If the link can't be read, I can paste the job description text.

**B2 (P0) Ranked anonymous candidates**
As a giver, I see candidates ranked by fit for my chosen role.
- Each card: headline, years of experience, top 3 matching skills, fit %, city, notice period, trust label, "Open to offers" tag (and "Actively looking" where the candidate chose it).
- Filters: skills, years, city, notice period.
- Candidates below a minimum fit score (default 60%) are hidden.

**B3 (P0) Send a referral offer**
As a giver, I tap "Offer referral" on a candidate for my chosen role.
- Optional short note (max 200 chars).
- Cap: 10 offers per giver per day (proposed default; adjustable).
- Cannot send a second offer to the same candidate for the same role.

**B4 (P1) Quick search by skill**
As a giver, I type "java" and get matches immediately across my filters, even without picking a role.
- Fit % shows as "general" without a role; ranking improves once a role is chosen.

**B5 (P1) Save and shortlist**
As a giver, I can save candidates and come back later.

### Epic C: Seeker receives and responds

**C1 (P0) Offer inbox**
As a seeker, I see offers with company, role, giver's verified title and the note.
- The giver shows as "Verified at Dell, Software Engineer" until I accept. Name stays anonymous at L0/L1 depending on giver settings.

**C2 (P0) Accept or decline**
As a seeker, I can accept or decline with one tap.
- Accept opens the referral thread (L1).
- Decline is silent to the giver (no reason shown).
- Pending offers expire after 7 days.

**C3 (P0) Pending offer cap**
As a seeker, I am protected from floods: max 5 new offers pending at once; extras queue.

**C4 (P1) Reveal control**
As a seeker, I choose when to share my name and resume (L2) and can see exactly what is shared.

### Epic D: Seeker asks for a referral (existing flow, upgraded)

**D1 (P0) Paste a job link, get a fit analysis**
As a seeker, I paste a job link and see strengths, gaps, missing keywords and an overall fit.
- Works against my stored resume; no re-upload.
- Free by default; see section 7.

**D2 (P0) Referral message generator**
As a seeker, I get a short, editable referral message with one-tap copy, usable on LinkedIn, WhatsApp, or a company portal.
- Includes a ProxNet link so a recipient who isn't a member can respond in one step (growth loop).

**D3 (P0) Find insiders at that company**
As a seeker, right after the analysis I see verified professionals at that company and can request a referral from one or several.
- Insiders already working on a referral for me, or who declined me in the last 30 days, are not shown.
- If none exist: show the copy-paste message and an "Invite someone at [company]" action.

**D4 (P1) Resume tweaks for this role**
As a seeker, I get specific edit suggestions for this job.

### Epic E: Close the loop

**E1 (P0) Referral thread with status**
As either party, I see a simple status tracker: Offered/Requested → Accepted → Referral submitted → Confirmed → Outcome.

**E2 (P0) Giver confirms submission**
As a giver, I mark "Submitted" and can add the portal reference/ID (optional).
- Seeker is notified and asked to confirm.

**E3 (P0) Seeker confirms**
As a seeker, I confirm "I received the referral/application confirmation".

**E4 (P0) Nudges for both sides**
- Offer unanswered at 24h and 5 days → nudge seeker; expires at 7 days.
- Accepted but not submitted at 48h → nudge giver, and again at 5 days.
- Submitted but not confirmed at 3 days → nudge seeker.
- Max two nudges per stage per person; users can mute per thread.

**E5 (P1) Outcome follow-up**
As a seeker, 7 days after submission I'm asked "Any update?" (No response / Interview / Offer / Joined / Rejected). As a giver, I'm told when the outcome is positive.

**E6 (P1) Application tracker**
Every analyzed or referred job becomes an item in my tracker with status and reminders. (Builds on the existing application pipeline.)

### Epic F: Trust and safety

**F1 (P0) Verified-only givers.** Only work-email-verified users can send offers or accept requests.
**F2 (P0) Rate limits and spam controls.** Daily offer cap, minimum fit score, per-pair cooldown.
**F3 (P0) Data deletion.** Delete account removes resume, parsed profile, embeddings and threads per the existing delete flow.
**F4 (P1) Giver reputation.** Response rate and referrals completed shown as a badge, never as a public leaderboard.

**F5 (P0) Verification freshness**
As a seeker, I want every giver's "verified" tick to mean they work there now.
- Givers re-verify their work email every **90 days** with a short code to the same address.
- A giver whose verification lapses loses the tick, disappears from giver lists, and any in-progress referral is flagged to the other side.
- Givers have an **"I've left this company"** action. It removes the tick, hides them from lists, flags in-progress referrals, and offers to switch them to the between-jobs path in one tap, keeping their history.
- Grace period before hiding after a failed re-check: to be decided (see open questions).

### Epic G: B2B readiness (Phase 3)

**G1 (P2) Referral attribution.** Each referral stores company, role, referral ID and outcome, so hires can be attributed to ProxNet.
**G2 (P2) Company dashboard.** A company sees candidates sourced, referrals submitted, interviews and hires from ProxNet.
**G3 (P2) Success-fee billing.** Pay-per-hire or per-qualified-candidate pricing, validated with a first design partner.

### Epic H: Seekers between jobs

**H1 (P0) Employment fork at sign-up**
As a new user, I say whether I am currently employed or between jobs.
- Employed: work-email verification as today.
- Between jobs: last employer and end date plus optional resume; no work-email step.

**H2 (P0) No work-email nag**
As a between-jobs user, I am never prompted or blocked for a work email.
- Profile completeness and readiness checks exclude the work-email requirement for this status.

**H3 (P0) Ex-employer display and giver exclusion**
As a between-jobs user, my last employer shows as "Ex-[Company]" and I am never listed as a giver for that company.

**H4 (P0) Trust ladder labels**
As a seeker, my card shows a positive trust label (Member, Profile complete, Vouched, Verified former employee) and never "Unverified".

**H5 (P1) Shared history and one-tap vouch**
As a seeker, I see a "You both worked at [Company]" chip with givers who share a past employer.
As a verified giver, I can tap "I worked with them" to vouch.
- Only verified givers can vouch; weekly vouch limit per giver; vouches are visible as "Vouched by a [Company] professional" and the giver is not named until accept.

**H6 (P1) Optional former-employee verification**
As a seeker, I can add a "Verified former employee" label via an old work-email code while it still works, or a reviewed experience letter (letter option subject to the privacy review in the open questions).

**H7 (P0) Request caps by trust tier**
As the platform, I limit pending requests to about 3 until a seeker has a resume or a vouch, then raise the cap (defaults to be calibrated).

**H8 (P0) Signals without stigma**
As a seeker, I can show "Immediate joiner" (from notice period) and opt into "Actively looking".
- The word "laid off" is not shown on cards; optional free-text context only.
- The "Actively looking" tag is off by default and hidden from my current employer where one exists.
- Proposed: the tag expires after 30 days with a renewal prompt, so stale tags don't mislead givers (to confirm).

**H9 (P0) One-tap name visibility**
As a between-jobs seeker, I can choose "Show my name to verified professionals" during onboarding.

## 7. Credits and money (decision)

- **No credits on referrals.** Offers, requests and accepted referrals are free to both sides.
- **No payouts.** The giver's reward is their company's referral bonus. No bonus-amount field is collected or shown.
- **Existing wallet stays**, used only for heavy AI work (for example deep job analysis) if usage costs require it. Default: keep fit analysis free for early users and revisit after cost data.
- **Engineering implication:** the current flow charges the seeker 1 credit on accept and pays the giver 1 credit on confirm (`lib/referrals.ts`, `REFERRAL_CREDIT_COST = 1`). Put this behind a feature flag set to 0 and stop the giver reward, rather than deleting the code.

## 8. Referral states

| Status | Meaning | Set by |
|---|---|---|
| `offered` (new) | Giver sent an offer to a seeker | Giver |
| `requested` | Seeker asked a giver (existing) | Seeker |
| `declined` | Either side declined | Recipient |
| `expired` (new) | No response in 7 days | System |
| `accepted` | Both sides agreed; thread open | Recipient |
| `referral_posted` | Giver submitted | Giver |
| `completed` | Seeker confirmed | Seeker |
| `interview` / `offer` / `joined` / `no_response` (new, P1) | Outcome | Seeker |

Add `direction` (giver_initiated / seeker_initiated), `role_id` (the open role) and `referral_ref` (optional portal ID) to `referral_requests`.

New user fields for Epic H and F5: `employment_status` (employed / between_jobs), `last_employer`, `employment_end_date`, `work_email_verified_at` re-check date, and a `vouches` table (voucher, seeker, shared employer, created_at).

## 9. UI and UX

### Principles (from the reference Profile screen)
- **One idea per screen.** Lots of white space, large touch targets, few elements.
- **Soft, friendly header.** A pale lilac-to-white gradient with a very subtle pattern behind the profile photo (the design system already has a lilac block color, `#c5b0f4`, used here as a light tint).
- **Large rounded-square photo, centered.** Name below, company with a green verified tick.
- **Rounded stat cards in pairs.** Short label, one number, light illustration or icon.
- **Pill buttons, hairline borders** (`#e6e6e6`), semantic green for verified (`#1ea64a`), black ink on white. Supports the app's dark theme with the same structure.
- **Do not copy** the reference app's illustrations, logo or name. Use ProxNet's own icons.

See the companion document `docs/ux-review-and-redesign.md` for the full review, Match card, giver queue, visual system and the between-jobs flow.

### Navigation
Keep the bottom bar (Referrals, Profile). Inside Referrals, replace the current three tabs with:

`Find a referral` · `Find candidates` · `Activity`

`Activity` replaces "Requests for me" and "My requests": two sections, "For you" (offers and requests to answer) and "Sent".

### Screen 1: My Profile

```
 <  My Profile                    [ Edit ]
 ┌──────────── lilac gradient ───────────┐
 │            ┌──────────┐               │
 │            │  photo   │               │
 │            └──────────┘               │
 └───────────────────────────────────────┘
            Vaibhav Srivastava
          [building] Dell  (green tick)

 ┌────────────────┐ ┌────────────────┐
 │ Referrals made │ │ On ProxNet for │
 │ 3              │ │ < 1 month      │
 └────────────────┘ └────────────────┘

 Open to referrals           [ toggle ]
 My resume                   Uploaded >
 Visibility                  Hidden from Dell >
```

- Stat cards for a seeker-heavy user can swap to "Offers received" and "Applications".
- A between-jobs user sees "Ex-Dell" and a trust label (for example "Profile complete") in place of the verified tick.
- Everything else lives behind simple rows; no dense forms on this screen.

### Screen 2: Find candidates (giver)

```
 Find candidates
 Role:  [ Java Developer · Bengaluru  v ]
 Search skills...            [ Filters ]

 ┌───────────────────────────────────┐
 │ Senior Java Developer             │
 │ 6 yrs · Bengaluru · Immediate      │
 │ Java · Spring · Kafka             │
 │ Vouched by a Dell professional     │
 │ 82% fit          [ Offer referral ]│
 └───────────────────────────────────┘
 (repeat; anonymous, no name/photo)
```

- Empty state: "Add a role to see matched candidates."
- Offer button shows remaining daily offers in small text.

### Screen 3: Offer sheet and candidate detail

Bottom sheet over the list: role summary, strengths, gaps, an optional note field (200 chars), and "Send offer".

### Screen 4: Activity and referral tracker

```
 Activity         [ For you ] [ Sent ]

 Offer from a verified Dell engineer
 Java Developer · 2 days left
 [ Decline ]            [ Accept ]

 Referral · Java Developer · Dell
 ●──●──●──○──○
 Accepted  Submitted  Confirmed  Outcome
```

- Same tracker component for both roles, with copy adapted ("Submit referral" for the giver, "Confirm received" for the seeker).

### Screen 5: Sign-up fork

```
 Where are you right now?
 ( ) Currently employed   → verify work email
 ( ) Between jobs         → last employer, end date, resume
```

### Empty, loading, error states
Each screen has a one-line explanation and one primary action. No dead ends: "No candidates yet" offers "Invite colleagues" as the action.

## 10. Growth loops

1. **Referral message carries a ProxNet link.** A non-member insider can open it, verify via work email and respond in one step.
2. **Need-triggered invite.** After an analysis shows no insider at the target company, offer "Invite someone at [company]".
3. **Giver pull.** Givers return whenever their team opens a role. That is the frequency driver.
4. **Cluster seeding.** Seed one company cluster at a time inside one city, aiming for density, not breadth.
5. **Ex-colleague loop.** A laid-off group's ex-colleagues who landed elsewhere become givers and vouchers for the rest of the group, and each one placed becomes a giver for the next person.

## 11. Success metrics

North-star: **confirmed referrals submitted per week.**

| Area | Metric | Hypothesis target (to calibrate) |
|---|---|---|
| Seeker supply | Searchable candidates per target company | 200+ across the first 3 companies |
| Giver activation | % of verified givers sending 1+ offer in 14 days | 30% |
| Match quality | Offer acceptance rate | 25%+ |
| Loop closure | Accepted offers reaching "submitted" within 7 days | 50%+ |
| Retention | Givers returning when a new role is posted | track weekly |
| Safety | Spam reports per 100 offers | under 2 |
| Trust | Verified givers with verification older than 90 days | near zero |
| Between-jobs seekers | Share reaching a first request in the first session; accept rate by trust tier | track from launch |
| Vouching | Share of accepted referrals with a vouch; accept-rate lift versus none | track from launch |
| B2B proof | Referrals leading to interviews | track from first 20 |

## 12. Phasing

**Phase 0 (foundations, 2 to 3 weeks)**
Profile redesign (A3), resume upload and Open to referrals (A1, A2, A4), flag credits to 0 (section 7), Activity tab, **sign-up fork and no work-email nag (H1, H2, H3), verification freshness (F5)**.

**Phase 1 (core loop, 3 to 4 weeks)**
Open role picker, ranked anonymous candidates, offers, seeker inbox, status tracker and nudges (B1 to B3, C1 to C3, E1 to E4, F1 to F3), **trust ladder labels, request caps, signals and name visibility (H4, H7, H8, H9)**.

**Phase 2 (seeker value)**
Job-link fit analysis, message generator with ProxNet link, insider finder, outcomes, application tracker (D1 to D4, E5, E6, B4, B5), **shared history and vouching, optional former-employee verification (H5, H6)**.

**Phase 3 (B2B)**
Attribution, company dashboard, a design-partner pilot (for example HP), success-fee pricing (G1 to G3).

**Gate before Phase 3:** a visible pool (about 200 searchable profiles around 2 to 3 companies) and at least 20 confirmed referrals.

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Cold start moves to the seeker pool | Target the recently laid off; one cluster at a time; pair with the fit-analysis hook |
| Givers spam offers | Daily cap, minimum fit score, per-pair cooldown, seeker-side caps and filters |
| Stealth seekers exposed | Employer block at query level; L0 hides identity; clear consent copy |
| Can't see actual hires (portal is external) | Giver and seeker confirmations, optional referral ID, later ATS link |
| B2B is slow and unproven | Build the pool first; run one pilot before any enterprise sales effort |
| Employer rules on referrals | Review policies; position as sourcing, not payment for referrals |
| Resume data sensitivity | Explicit consent, deletion, minimal retention, no resume at L0 |
| Fit score trust | Show reasons (strengths, gaps), not only a number |
| Stale "verified" givers who were laid off | 90-day re-verification and an "I've left" action (F5) |
| False "between jobs" claims | Trust ladder with caps by tier; fit card vetting; block and report |
| Vouch farming or collusion | Only verified givers vouch; weekly vouch limit; vouch shown by company, not name |
| Stigma from a "laid off" label | Show "Immediate joiner" and opt-in "Actively looking"; never print "laid off" |

## 14. Open questions

1. What cities and companies form the first cluster (Bengaluru, Dell and which others)?
2. How do we verify a seeker's current employer to enforce the hide rule (self-declared vs verified)?
3. ~~Do we show givers a "recently laid off" flag?~~ Resolved: no such label; use "Immediate joiner" and the opt-in "Actively looking" tag (H8).
4. Minimum fit score and offer caps: are 60% and 10/day right?
5. Which company becomes the B2B design partner, and what would they pay per hire?
6. Should seeker-initiated requests also be free, or keep a small cost for spam control?
7. Grace period before a giver whose re-verification failed is hidden (for example 7 days)?
8. How many vouches move a seeker to the "Vouched" rung (one to start)?
9. Is document review (experience letters) in scope for former-employee verification, given the privacy burden, or code-only at first?
10. Should the "Actively looking" tag expire automatically after 30 days?

## 15. Current-state inventory (from the repo)

Files and tables that already exist and are the starting point. Based on file names, commit history and a quick read of `main` (up to PR #50); behavior was not audited.

- **Referrals:** `ReferralHub.tsx`, `ReferralSearch.tsx`, `lib/referrals.ts`, `referral_requests` table with statuses including offered, requested, accepted, referral_posted, completed, expired and withdrawn. Offers, nudges and reminders exist as cron routes.
- **Verification:** work-email verification (`20261202_work_email_verification`), stored as a one-time `work_email_verified_at` timestamp with a one-account-per-email rule. **No expiry or re-verification.** Profile-completion and readiness checks list a verified work email as a requirement. There is no employment-status field.
- **Giver-initiated flow:** "Find candidates" with a role picker, anonymous summaries, "Open to referrals" (on by default) and offers.
- **Seeker analysis:** `/analyze` job-fit page and `/api/job-analysis`.
- **Jobs and AI:** `DeepConversionModal.tsx`, `ReferralPitchModal.tsx`, `ColdOutreachModal.tsx`, `lib/jobs/skill-matching.ts`, embeddings backfill.
- **Tracker:** `ApplicationPipeline.tsx`, `20260917_job_application_tracker` migration.
- **Wallet:** `lib/wallet.ts`; credits are being removed from the UI.
- **Design system:** `DESIGN.md` (monochrome with pastel color blocks, hairlines, pill buttons).
- **Profile:** redesigned summary with photo, name, company and two stat cards.

## 16. Decision log

| Topic | v1 (3 Dec) | v2 (5 Dec) | v2.1 (9 Dec) |
|---|---|---|---|
| Primary entry | Seeker pastes job, then referral | Two entry points; giver-initiated added | Unchanged |
| Giver incentive | Credits earned from seeker | Company referral bonus; no ProxNet payout | No bonus-amount field either |
| Fit analysis | 1 credit after 3 free | Free by default; revisit with cost data | Unchanged |
| Revenue | Credits | B2B success fee (Phase 3) | Unchanged |
| Growth | Generic | Message with ProxNet link, need-triggered invites, cluster seeding | Adds the ex-colleague loop |
| UI | Not specified | Clean profile-style UI | Full review in the companion UX doc |
| Resume | Required for analysis | Uploaded once | **Optional**, with a discoverability banner |
| Seeker trust | Not specified | Verified-only givers | **Trust ladder** for seekers; **between-jobs path**; no "Unverified" label |
| Giver verification | One-time work-email check | One-time work-email check | **Re-verified every 90 days**, plus an "I've left" action |
| Laid-off signal | Not specified | "Recently laid off" flag as an open question | **No "laid off" label**; "Immediate joiner" and opt-in "Actively looking" |
