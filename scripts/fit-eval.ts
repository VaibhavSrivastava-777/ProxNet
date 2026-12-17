import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

import { createAdminClient } from "../lib/supabase/admin";
import { buildRoleText, embedRoles, fitForCandidate, MIN_FIT_PERCENT, FIT_FLOOR, FIT_CEILING } from "../lib/referrals-fit";
import { parseEmbedding } from "../lib/matching/profile-similarity";
import { blendFit } from "../lib/fit/score";
import { atThreshold, auc, histogram, mean, type Scored } from "../lib/fit-metrics";

/**
 * Does the fit score predict what happens to a referral? Read-only.
 *
 * For every referral that got an answer, recompute the candidate's fit for the role and compare it with the outcome:
 *   positive = the professional accepted (status accepted, referral_posted or completed)
 *   negative = declined or expired
 * Open and withdrawn referrals are skipped. Referrals with no role title cannot be scored and are skipped.
 *
 * Run: npm run fit:eval
 * Note: acceptance depends on many things besides fit (timing, giver responsiveness), so read AUC as a signal, not a grade.
 */
async function run() {
  const supabase = createAdminClient();
  console.log(`Fit band: ${FIT_FLOOR} to ${FIT_CEILING} cosine, minimum shown ${MIN_FIT_PERCENT}%\n`);

  const { data: reqs, error } = await supabase
    .from("referral_requests")
    .select("id, seeker_id, company, role_title, status, direction, accepted_at")
    .in("status", ["accepted", "referral_posted", "completed", "declined", "expired"])
    .not("role_title", "is", null)
    .limit(5000);
  if (error) throw error;
  const rows = (reqs ?? []).filter((r) => (r.role_title as string)?.trim());
  console.log(`Answered referrals with a role title: ${rows.length}`);
  if (rows.length === 0) return;

  const seekerIds = Array.from(new Set(rows.map((r) => r.seeker_id as string)));
  const { data: seekers } = await supabase.from("users").select("id, referral_embedding, job_title, tags, about, resume_text").in("id", seekerIds);
  const embeddingOf = new Map((seekers ?? []).map((u) => [u.id as string, parseEmbedding(u.referral_embedding)]));
  const profileOf = new Map((seekers ?? []).map((u) => [u.id as string, u]));

  // Role text: the matching scraped posting when there is one (title and description), else the title alone.
  const companies = Array.from(new Set(rows.map((r) => (r.company as string).trim())));
  const jobsByCompany = new Map<string, { title: string; description: string | null; role_embedding: unknown }[]>();
  const descriptionOf = (idx: number) => roleDescriptions[idx];
  const roleDescriptions: (string | null)[] = [];
  for (const c of companies) {
    const { data } = await supabase.from("scraped_jobs").select("title, description, role_embedding").ilike("company", c).limit(300);
    jobsByCompany.set(c.toLowerCase(), (data ?? []) as { title: string; description: string | null; role_embedding: unknown }[]);
  }
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const scored: (Scored & { direction: string; hadPosting: boolean; blended: number })[] = [];
  let noEmbedding = 0;
  const pending: { idx: number; text: string }[] = [];
  const roleVectors: (number[] | null)[] = [];

  rows.forEach((r, idx) => {
    const title = (r.role_title as string).trim();
    const job = (jobsByCompany.get((r.company as string).trim().toLowerCase()) ?? []).find((j) => norm(j.title) === norm(title));
    const cached = job ? parseEmbedding(job.role_embedding) : null;
    roleVectors[idx] = cached;
    roleDescriptions[idx] = job?.description ?? null;
    if (!cached) pending.push({ idx, text: buildRoleText(title, job?.description ?? null) });
  });

  // Embed the roles that have no stored vector, 50 at a time.
  for (let i = 0; i < pending.length; i += 50) {
    const chunk = pending.slice(i, i + 50);
    const vecs = await embedRoles(chunk.map((c) => c.text));
    chunk.forEach((c, j) => (roleVectors[c.idx] = vecs[j]));
  }

  rows.forEach((r, idx) => {
    const fit = fitForCandidate(roleVectors[idx], embeddingOf.get(r.seeker_id as string) ?? null);
    if (fit === null) {
      noEmbedding += 1;
      return;
    }
    const title = (r.role_title as string).trim();
    const hadPosting = !!(jobsByCompany.get((r.company as string).trim().toLowerCase()) ?? []).find((j) => norm(j.title) === norm(title));
    const profile = profileOf.get(r.seeker_id as string);
    const blended = blendFit(
      fit,
      { title: profile?.job_title as string | null, tags: profile?.tags as string[] | null, summary: profile?.about as string | null, resumeText: profile?.resume_text as string | null },
      { title, description: descriptionOf(idx) }
    ).fit;
    scored.push({ blended, fit, positive: !!r.accepted_at || ["accepted", "referral_posted", "completed"].includes(r.status as string), direction: (r.direction as string) ?? "seeker_initiated", hadPosting });
  });

  console.log(`Scored: ${scored.length}   Not scorable (no profile or role embedding): ${noEmbedding}`);
  const report = (label: string, set: typeof scored) => {
    const pos = set.filter((s) => s.positive).map((s) => s.fit);
    const neg = set.filter((s) => !s.positive).map((s) => s.fit);
    const a = auc(set);
    console.log(`\n== ${label} ==  n=${set.length} (accepted ${pos.length}, declined/expired ${neg.length})`);
    console.log(`AUC: ${a === null ? "n/a (need both outcomes)" : a.toFixed(3)}   mean fit accepted: ${mean(pos)?.toFixed(1) ?? "n/a"}   declined/expired: ${mean(neg)?.toFixed(1) ?? "n/a"}`);
    console.log("Score distribution:", histogram(set.map((s) => s.fit)).filter((b) => b.count).map((b) => `${b.from}-${b.to}: ${b.count}`).join(" | "));
    for (const cutoff of [40, 50, MIN_FIT_PERCENT, 70, 80]) {
      const t = atThreshold(set, cutoff);
      console.log(`  cutoff ${String(cutoff).padStart(2)}: keeps ${t.kept}, accepted share ${t.precision === null ? "n/a" : (t.precision * 100).toFixed(0) + "%"}, accepted kept ${t.recall === null ? "n/a" : (t.recall * 100).toFixed(0) + "%"}`);
    }
  };
  // Same referrals, scored two ways. A higher AUC means the score separates accepted from declined better.
  const asBlend = (set: typeof scored): typeof scored => set.map((s) => ({ ...s, fit: s.blended }));
  report("All, similarity only (current)", scored);
  report("All, blended (REFERRAL_FIT_MODE=blend)", asBlend(scored));
  report("All", scored);
  report("Giver-initiated offers", scored.filter((s) => s.direction === "giver_initiated"));
  report("Seeker-initiated requests", scored.filter((s) => s.direction !== "giver_initiated"));
  report("Roles found in scraped postings (full description)", scored.filter((s) => s.hadPosting));
  report("Title only (no matching posting)", scored.filter((s) => !s.hadPosting));
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
