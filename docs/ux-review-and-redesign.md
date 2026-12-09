# ProxNet UX Review and Redesign Direction

Date: 2026-12-09 · Owner: Vaibhav · Companion to PRD v2.1 (`docs/prd-job-conversion-flow.md`)
Updated 2026-12-09: open questions answered (section 10); new section 11 on seekers who are between jobs and have no work email.

**What this is based on:** a read of the code on `main` (up to PR #50), screenshots of ProxNet, and Hopr screenshots shared for reference. The live app was not clicked through, so anything about runtime behavior is marked as unverified.

---

## 1. Verdict

The plumbing is strong: verification, anonymous summaries, offers, nudges, fit scoring and a job analyzer all exist. The surface still behaves like a **directory** (companies, then names, then a button), when the customer wants **matches** (a job, a person who can refer me to it, and a reason to act now). Hopr feels professional because every card answers "should I tap this?" on its own. Ours mostly don't.

## 2. What Hopr's card does (and how it maps to ProxNet)

| Hopr card element | What it does for the user | ProxNet equivalent |
|---|---|---|
| Context header: route, time, "Change time" | Anchors every card to one intent | The job: "Java Developer · Dell · Bengaluru", with "Change job" |
| Photo, name, company, green verified tick | Instant trust | Avatar or initials, name (or alias), company logo, verified tick |
| "Wants to leave at / you'll arrive by" | The key fact for the decision | Seeker card: "Open to Java, Spring · notice 30 days". Giver card: "Hiring for Java Developer · posted 4 days ago" |
| Journey strip (walk, drive, walk) | Shows the effort at a glance | Fit strip: "6 of 8 skills match · gap: Kafka" |
| Price, with the original struck through | Shows value | No money is shown in this version. The giver's equivalent is progress: the pipeline count (offered to joined) |
| One strong CTA: "Offer Ride" | One obvious action | "Ask for referral" / "Offer referral" |
| Footer chip: "> 90% match" | Social proof, scannable | "92% fit" plus "Replies in about a day" |
| Promo band: "Share your ride" | Growth inside the list | "Invite a colleague at Dell" |
| Filter chip: "Travelled together" | Fast narrowing | "Verified only", "Posted this week", "Notice under 30 days" |

## 3. Critical findings

Severity: **High** blocks the core value, **Medium** hurts trust or polish, **Low** cosmetic.

**F1 (High). The seeker's main screen is a directory, not matches.**
"Find a referral" shows a grid of company blocks, then a list of people with name, title and a button. There is no job, no fit, no reason to pick one person over another, and the resume is not used. A seeker has to already know what to do.

**F2 (High). The job analyzer is disconnected from the referral step.**
"Check job fit" is a small text link in the Referrals header and opens a separate page. After the analysis, "Request a referral" sends the user to the generic Referrals page, so the job and the company context are lost. The same page still says "You pay 1 credit only if they accept", which contradicts the hub, where credits are off.

**F3 (High). People with a referral already in progress still appear.**
The list API returns every professional at a company except the caller. There is no exclusion for someone you already asked, someone who is already helping you, or someone who declined. Filtering for this was not seen in the list, only for "verified". (Whether the server blocks a duplicate request on submit is unverified.)

**F4 (Medium). Debug information is shown to end users.**
Giver-side empty states print things like "12 open to referrals · 8 scored · 3 below 60% · 2 without a profile embedding · best match 58%", and "Closest matches" appear as "Profile 1 · 62%". That reads as an admin console. It should be admin-only; users need one friendly line.

**F5 (Medium). Rows are dead ends.**
Unverified givers show a disabled "Not verified yet" button. Cards carry no decision facts: no tenure, response time, last active, or referrals completed. Profile photos are hidden unless the person opts in (PR #45), which removes the strongest trust cue Hopr relies on.

**F6 (Medium). The giver has to build the list themselves.**
"Find candidates" stacks two components (a skill search and the role finder) and starts empty until a role is picked. There is no ready list, no pipeline view, and no sense of progress toward a bonus.

**F7 (Medium). Prototype tells.**
- `window.confirm` for "Withdraw this referral?" (a browser dialog)
- Plain "Loading…" text instead of skeleton cards
- An inline notice banner instead of a toast
- The offer note box expands inside the card and pushes the list down
- Company logos fall back to initials
- Navigation is by feature name (Find a referral / Find candidates / Activity), so the user must work out which role they're in

**F8 (Low). Code shape.** `ReferralHub.tsx` is about 1,400 lines in one file. Not user-visible, but it makes consistent UI harder to maintain.

**F9 (High). The primary audience, people who were laid off, hits a wall.**
Verification is built around a current work email, and the profile-completion and readiness checks list "a verified work email" as a gap. People whose company email was suspended cannot get that tick and are nagged for something they cannot do. The reverse also holds: verification is a one-time timestamp with no expiry, so a giver who verified and was later laid off still shows as verified. Details and the fix are in section 11. (Whether the readiness check blocks or only nags is unverified.)

## 4. Does anonymity make sense?

Treat the two sides differently.

| Side | Recommendation | Why |
|---|---|---|
| **Seeker** | **Anonymous by default until they accept an offer.** Keep it. | Job searching is sensitive, especially for people still employed. The hide-from-my-employer rule is essential. |
| **Seeker (active, laid off)** | Offer an opt-in "Actively looking" tag, shown only to verified professionals (decision in section 10). Off by default, never shown to anyone at the seeker's current employer. See section 11 for people with no current employer. | Gives urgency a visible signal for people who want it, without exposing anyone who didn't choose it. |
| **Seeker (active)** | Also offer an opt-in "Show my name to verified professionals". | For people who want maximum visibility, anonymity adds friction. |
| **Giver** | **Not anonymous.** Show company logo, title, tenure and the verified tick. Name or first name and photo by choice, nudged on. | A giver's verified identity is the trust asset. Seekers will not ask a masked stranger. Accountability also reduces spam. |
| **Seeker-initiated request** | The giver should see an **anonymous fit card** (headline, top skills, fit %), not a blank request. | The giver can only decide if they know the candidate fits. |

Reveal rules stay as in the PRD: names appear at acceptance, and the resume is shared only when the seeker chooses.

## 5. Redesign: seeker ("Matches")

**What the seeker wants:** upload a resume once, then see a list of **jobs with insiders who can refer me**, ready to act on.

**Entry: resume is optional, with a clear nudge (decision).**
- The resume is **not required** to sign up or use the app.
- On the landing page (the Referrals home), a banner explains the benefit when no resume is on file: that having a resume lets professionals at companies hiring for your skills **find you and offer referrals**, and lets us show **how well you fit each job**.
- Suggested banner copy: *"Get discovered. Add your resume and professionals at companies hiring for your skills can offer you referrals. Your name stays hidden until you accept."* Actions: **Upload resume** and **Not now** (hide for 7 days, then return).
- Without a resume the seeker still sees open roles and can request referrals, but cards show no fit score, and the seeker does not appear in any giver's candidate list. The banner says so in plain words.
- With a resume, the Referrals home becomes **Matches**.

**Match card (job-first):**

```
 ┌───────────────────────────────────────────┐
 │ [logo] Java Developer              92% fit │
 │ Dell · Bengaluru · posted 4 days ago       │
 │ ✓ Java  ✓ Spring  ✓ Kafka     gap: Azure   │
 │ (o)(o)(o)  3 verified insiders             │
 │ Usually reply in ~1 day                    │
 │ [ Ask for a referral ]     [ Details ]     │
 └───────────────────────────────────────────┘
```

**Rules**
- Matches come from the roles ProxNet already scrapes (the same pool "Find candidates" uses) ranked by resume fit. The scoring and embeddings already exist, so this reverses a direction that's built.
- **In progress strip** at the top: jobs where I already have an active referral. Those jobs and their insiders are removed from the main list.
- Hide an insider who: is already working on a referral for me, declined me in the last 30 days, or is not verified.
- Unverified insiders are never shown as actionable rows. Show "N more joining soon, notify me".
- "Ask for a referral" opens a bottom sheet: pick the insider (or "best match"), preview the message (editable), confirm. No dead ends.
- The analyzer becomes an **"Add a job"** action inside Matches: paste a link and the result is a match card with the same actions.
- Company browsing stays as a secondary view ("Browse by company"), not the front door.

**Structured profile fields (decision).** Collect two optional fields that make cards far more useful:
- **Target roles** (up to 3), used for discovery and for the "Open to ..." line on the candidate card.
- **Notice period** (immediate, 15, 30, 60, 90 days), shown on the candidate card and usable as a giver filter.
Both are optional and appear in the same upload prompt as the resume.

## 6. Redesign: giver ("Referral queue")

**What the giver wants:** a ready list of people to refer so they can reach their bonus faster.

- **Default landing for verified givers.** Auto-select the most recent role at their company and show the top candidates immediately. No empty state before a role is chosen.
- **Candidate card** (Hopr style): headline, years, top skills, fit %, notice period and last active if available, plus the "Actively looking" tag where the candidate opted in, with "Offer referral". One-tap offer with a pre-written note that can be edited.
- **Bulk offer:** "Offer top 5" with a preview, respecting the daily cap.
- **Pipeline header:** Offered 4 · Accepted 2 · Submitted 1 · Joined 0.
- **After accept, a short checklist:** share your referral link or ID → candidate applies → you submit → candidate joins. Each step has a nudge.
- Admin diagnostics (pool counts, unscored profiles) move out of this screen.
- **No bonus-amount field.** We are not collecting or showing any money figure in this version (decision in section 10). Progress is shown through the pipeline count only.

## 7. Visual system and polish

- **One layout rhythm.** 16 px page padding, 12 px between cards, one corner radius, one elevation level. Today spacing varies between screens.
- **Type scale.** Name in semibold, one secondary line, one tertiary line. Avoid more than three text levels per card.
- **One primary action color** for CTAs, one success green reserved for "verified", and fit chips colored by band (green 80+, amber 60 to 79).
- **Company logos from the work-email domain (decision).** Extract the domain from the verified work email, store it against the company, and fetch the logo from that domain, cached. Skip free-mail domains (gmail, outlook and similar) and fall back to initials when no logo is found. Because the domain comes from a verified email, it is reliable for matching a person to a company.
- **Skeleton cards** while loading, toasts for results, and bottom sheets for confirmations and offer notes. Replace `window.confirm`.
- **Empty states** with a short line, an icon and one action ("No matches yet. Add a job.").
- **Header and profile** carry the soft lilac treatment already used on the profile page, for a consistent identity.
- **Navigation by intent.** Replace the three feature-named tabs with a clear mode switch: "Get referred" and "Refer someone", defaulting by what the user does (verified givers land on the queue; others on Matches). Keep Activity as a separate tab.
- **Dark and light parity,** as the app already supports both themes.
- **Accessibility:** touch targets of at least 44 px, contrast checks on the fit chips.

## 8. Roadmap

**Quick wins (1 to 2 weeks)**
1. Fix stale credit copy in the analyzer; make "Request a referral" pre-fill the company and role.
2. Exclude in-progress, recently declined and unverified insiders from lists.
3. Move diagnostics to admin; replace with one friendly empty-state line.
4. Replace `window.confirm` with a bottom sheet; replace "Loading…" with skeletons.
5. Redesign person cards with verified tick, tenure, response time and fit chip.
6. Company logos from the work-email domain.
7. Make "Check job fit" a visible primary action.
8. Resume banner on the Referrals home, with the discoverability copy.
9. **Giver verification freshness:** re-verify the work email every 90 days and add an "I've left this company" action (section 11).
10. **"Currently employed?" fork at sign-up** with a between-jobs path that skips the work-email step and removes the nag (section 11).

**Core (3 to 4 weeks)**
11. Matches feed from resume, with the In progress strip.
12. Giver "Referral queue" default landing with pipeline header.
13. Offer and request bottom sheets with message preview.
14. Optional structured fields: target roles and notice period.
15. Opt-in "Actively looking" tag with the employer-hide rule.
16. **Seeker trust ladder** with positive labels, and request caps by tier (section 11).
17. **Shared-history chip and one-tap vouch** (section 11).

**Next**
18. Bulk offer and the post-accept checklist.
19. Response-rate and last-active signals; giver reputation badge.
20. Optional former-employee verification (old-email code or reviewed letter).

## 9. Measures

- Time from sign-up to first match card seen (target: same session).
- Share of seekers who add a resume after seeing the banner, and how that changes with the banner copy.
- Share of seekers with a resume who send at least one request in week one.
- Request-to-accept rate, before and after the card redesign.
- Share of verified givers who send an offer in their first session.
- Share of seekers opting into "Actively looking", and their offer-acceptance rate.
- Repeat requests to people already working on a referral (should drop to zero).
- Between-jobs users: share reaching their first request in the first session, and request-to-accept rate by trust tier.
- Vouch rate: share of accepted referrals that came with a vouch, and the accept-rate difference versus no vouch.
- Verified givers whose verification is older than 90 days (should fall to near zero once re-verification ships).

## 10. Decisions on the open questions (answered 2026-12-09)

| # | Question | Decision |
|---|---|---|
| 1 | Is a resume mandatory? | **No, optional.** The landing page shows a banner explaining that a resume makes you easier to discover for job opportunities. See section 5. |
| 2 | Collect notice period and expected role as structured fields? | **Yes.** Optional fields, shown on candidate cards and usable as filters. See section 5. |
| 3 | Optional private bonus field for givers? | **No.** No money figure is collected or shown. Removed from section 6 and the roadmap. |
| 4 | Which logo source? | **Extract the domain from the work email and use that.** See section 7. |
| 5 | "Actively looking" tag for laid-off seekers? | **Yes**, as an opt-in, off by default, hidden from the seeker's current employer. See section 4. |

**New questions from those decisions**
1. When a seeker has no resume, what order should roles appear in (newest first, or by company popularity)?
2. Which logo service or approach do we use when fetching from a domain, and what is the fallback if it fails or is unreliable?
3. What does the banner do after repeated dismissals: stop after N times, or keep returning weekly?
4. Should the "Actively looking" tag expire automatically (for example after 30 days) so stale tags don't mislead givers?

## 11. Seekers who are between jobs (no work email)

**The problem.** Laid-off professionals are the primary seeker audience, and they cannot get a verified tick because their work email is suspended. The tick proves a giver *currently works somewhere*. A seeker needs a different kind of trust.

**Two issues, one fix**
- **Seekers are blocked or nagged.** The readiness and profile-completion checks treat a verified work email as a gap (unverified whether it blocks or only nags).
- **Stale givers stay "verified".** Verification is stored as one timestamp with no expiry, so someone laid off after verifying still appears as a verified giver. In a period of frequent layoffs this quietly erodes every giver's credibility.

**1. Ask "Currently employed?" at sign-up**
```
 Where are you right now?
 ( ) Currently employed   → verify work email
 ( ) Between jobs         → last employer, end date, resume
```
- **Between jobs:** no work-email step and no nag. Profile completeness is calculated without it.
- Their company shows as **"Ex-Dell"** and they are never listed as a giver in that company's directory.
- The hide-from-my-employer rule applies to a *current* employer only. A between-jobs user has none, and ex-colleagues are welcome to see them.

**2. A trust ladder instead of verified / unverified**

| Rung | How a seeker gets it | Label on the card |
|---|---|---|
| 1 | Signed in with Google | Member |
| 2 | Resume added, last employer and dates filled | Profile complete |
| 3 | A verified professional confirms they worked with them | **Vouched by a Dell professional** |
| 4 (optional) | Old work email code while it still works, or an experience letter reviewed | **Verified former employee** |

Never show the word "Unverified" for a seeker. Every rung is a positive label.

**3. Use shared history**
- Show a chip when a seeker and a giver share a past employer: "You both worked at TCS".
- On that chip, the giver can tap **"I worked with them"**, which counts as a vouch. For layoff groups this is the strongest channel, because ex-colleagues who landed elsewhere are the best givers.
- Only verified givers can vouch, with a weekly limit per giver to prevent vouch farming.

**4. Guardrails instead of gatekeeping**
- Cap pending requests at about **3** until the seeker has a resume or a vouch, then raise the cap (proposed default, to calibrate).
- Givers always see the anonymous fit card, so fit does most of the vetting.
- Rate limits and block/report from the PRD still apply.

**5. Signal without stigma**
- Cards show **"Immediate joiner"** (from notice period) and the opt-in **"Actively looking"** tag.
- Do **not** print "laid off" on public cards. If someone wants to add context, make it optional free text.

**6. Less anonymity friction for this group**
With no current employer to hide from, make "Show my name to verified professionals" a one-tap choice during onboarding, not buried in settings.

**7. Keep givers' verification fresh**
- Re-verify the work email every **90 days** (a short code to the same address).
- Add an **"I've left this company"** button on the profile. It removes the verified tick, hides the person from giver lists, and flags any in-progress referral so the other side is told.
- A giver who lost their job becomes a seeker with one tap, keeping their history.

**Open questions**
1. What grace period before an unverified giver is hidden (for example 7 days after a failed re-check)?
2. Who may vouch, and how many vouches does a seeker need for rung 3 (one is enough to start)?
3. For rung 4, is document review in scope, given the privacy burden of storing letters? A code-only option may be enough at first.
