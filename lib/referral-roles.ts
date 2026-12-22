import type { SupabaseClient } from "@supabase/supabase-js";
import { fitFor } from "@/lib/fit/score";
import { parseEmbedding } from "@/lib/matching/profile-similarity";
import { ROLE_WINDOW_DAYS } from "@/lib/referrals";
import { buildRoleText, embedRoles, MIN_FIT_PERCENT } from "@/lib/referrals-fit";
import { escapeLike } from "@/lib/supabase/escape-like";

const TOP = 3;
const JOB_POOL = 60;
/** Role embeddings created per request, so one page load cannot run up the embedding bill. */
export const EMBED_PER_REQUEST = 25;

export type Opp = { id: string; title: string; location: string | null; url: string | null; fit: number };
export type Job = {
  id: string;
  title: string | null;
  location: string | null;
  url: string | null;
  description: string | null;
  role_embedding: unknown;
};
export type Candidate = {
  referral_embedding: unknown;
  job_title: string | null;
  tags: string[] | null;
  anonymous_summary: string | null;
};

/** How well one person fits one role, or null when either has nothing to compare. */
export function roleFit(job: Job, vectors: Map<string, number[] | null>, person: Candidate): number | null {
  return fitFor({
    roleEmbedding: vectors.get(job.id) ?? null,
    candidateEmbedding: person.referral_embedding,
    candidate: { title: person.job_title, tags: person.tags, summary: person.anonymous_summary },
    role: { title: job.title ?? "", description: job.description },
  });
}

/** Recent open roles at one company, one entry per role (the same posting is often stored under several URLs). */
export async function loadRoles(supabase: SupabaseClient, company: string): Promise<Job[]> {
  const since = new Date(Date.now() - ROLE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: jobRows } = await supabase
    .from("scraped_jobs")
    .select("id, title, location, url, description, role_embedding")
    .ilike("company", escapeLike(company.trim()))
    .gte("posted_at", since)
    .order("created_at", { ascending: false })
    .limit(JOB_POOL);

  const seen = new Set<string>();
  return ((jobRows ?? []) as Job[]).filter((j) => {
    const key = `${(j.title ?? "").trim().toLowerCase()}|${(j.location ?? "").trim().toLowerCase()}`;
    if (!j.title || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Role vectors by job id, filling missing ones (cached on the job row) within a shared budget. */
export async function roleVectors(supabase: SupabaseClient, jobs: Job[], budget: { left: number }): Promise<Map<string, number[] | null>> {
  const vectors = new Map<string, number[] | null>();
  for (const j of jobs) vectors.set(j.id, parseEmbedding(j.role_embedding));
  const missing = jobs.filter((j) => !vectors.get(j.id)).slice(0, Math.max(0, budget.left));
  if (missing.length) {
    budget.left -= missing.length;
    const made = await embedRoles(missing.map((j) => buildRoleText(j.title ?? "", j.description)));
    await Promise.all(
      missing.map((j, i) => {
        const vec = made[i];
        if (!vec) return null;
        vectors.set(j.id, vec);
        return supabase.from("scraped_jobs").update({ role_embedding: vec }).eq("id", j.id);
      })
    );
  }
  return vectors;
}

/** Best-fitting roles for one person, best first. Roles under `min` are left out. */
export function topFits(jobs: Job[], vectors: Map<string, number[] | null>, person: Candidate, min = MIN_FIT_PERCENT): Opp[] {
  return jobs
    .map((j) => ({
      id: j.id,
      title: j.title as string,
      location: j.location ?? null,
      url: j.url ?? null,
      fit: roleFit(j, vectors, person),
    }))
    .filter((r): r is Opp => r.fit !== null && r.fit >= min)
    .sort((a, b) => b.fit - a.fit)
    .slice(0, TOP);
}
