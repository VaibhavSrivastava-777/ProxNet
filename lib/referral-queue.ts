import { seekersHiddenFrom } from "@/lib/referral-broadcast";
import { createAdminClient } from "@/lib/supabase/admin";
import { fitFor } from "@/lib/fit/score";
import { escapeLike } from "@/lib/supabase/escape-like";
import { normalizeCompany, ROLE_WINDOW_DAYS, getCompanyDirectory } from "@/lib/referrals";
import { buildRoleText, embedRoles, MIN_FIT_PERCENT } from "@/lib/referrals-fit";
import { cardSkills, cardSummary } from "@/lib/referrals-card";
import { tenureLabel } from "@/lib/referral-signals";
import { getCompanyOfferBlocks, normalizeRole } from "@/lib/referral-offers";
import { parseEmbedding } from "@/lib/matching/profile-similarity";

const ROLE_LIMIT = 8;
const TOP_PER_ROLE = 3;
const POOL = 200;
const EMBED_PER_REQUEST = 25;

export type QueueCandidate = {
  id: string;
  headline: string;
  summary: string | null;
  skills: string[];
  fit: number | null;
  activelyLooking: boolean;
  tenure: string | null;
  noticePeriod: string | null;
};
export type QueueOpportunity = {
  jobId: string;
  title: string;
  location: string | null;
  url: string | null;
  /** Everyone at or above the minimum fit. Details load when the giver opens the role. */
  matchCount: number;
  bestFit: number | null;
  candidates: QueueCandidate[];
};

/**
 * Giver home: each open role at the giver's company with its best three candidates (fit at or above
 * the minimum). Candidates are anonymous cards, same rules as the candidate finder.
 */
export async function getReferralQueue(giverId: string, company: string) {
  const supabase = createAdminClient();
  const myCompany = normalizeCompany(company);
  const since = new Date(Date.now() - ROLE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const [{ data: jobRows }, { data: people }, blocks, directory] = await Promise.all([
    supabase
      .from("scraped_jobs")
      .select("id, title, location, url, description, role_embedding")
      .ilike("company", escapeLike(company.trim()))
      .gte("posted_at", since)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("users")
      .select("id, company, full_name, job_title, anonymous_summary, tags, referral_embedding, current_role_started_on, notice_period, actively_looking_until")
      .eq("open_to_referrals", true)
      .eq("is_active", true)
      .eq("is_blocked", false)
      .neq("id", giverId)
      .limit(POOL),
    getCompanyOfferBlocks(company),
    getCompanyDirectory(),
  ]);

  // One entry per role: the same posting is often stored under several URLs.
  const seen = new Set<string>();
  const jobs = (jobRows ?? [])
    .filter((j) => {
      const key = `${(j.title ?? "").trim().toLowerCase()}|${(j.location ?? "").trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, ROLE_LIMIT);

  const embeddings = new Map<string, number[] | null>(jobs.map((j) => [j.id as string, parseEmbedding(j.role_embedding)]));
  const missing = jobs.filter((j) => !embeddings.get(j.id as string)).slice(0, EMBED_PER_REQUEST);
  if (missing.length) {
    const vectors = await embedRoles(missing.map((j) => buildRoleText(j.title ?? "", j.description)));
    await Promise.all(
      missing.map((j, i) => {
        const vec = vectors[i];
        if (!vec) return null;
        embeddings.set(j.id as string, vec);
        return supabase.from("scraped_jobs").update({ role_embedding: vec }).eq("id", j.id as string);
      })
    );
  }
  const rankingAvailable = Array.from(embeddings.values()).some(Boolean);

  const companyNames = directory.map((c) => c.name);
  const hiddenFromUs = await seekersHiddenFrom(supabase, giverId);
  const pool = (people ?? []).filter((p) => normalizeCompany(p.company) !== myCompany && !hiddenFromUs.has(p.id));

  const opportunities: QueueOpportunity[] = jobs.map((j) => {
    const roleEmb = embeddings.get(j.id as string) ?? null;
    const titleKey = normalizeRole(j.title as string);
    const ranked = pool
      .filter((p) => !blocks.offered.has(`${p.id}|${titleKey}`))
      .map((p) => ({
        p,
        fit: fitFor({
          roleEmbedding: roleEmb,
          candidateEmbedding: p.referral_embedding,
          candidate: { title: p.job_title, tags: p.tags, summary: p.anonymous_summary },
          role: { title: (j.title as string) ?? "", description: j.description as string | null },
        }),
      }))
      .filter((x) => x.fit !== null && x.fit >= MIN_FIT_PERCENT)
      .sort((a, b) => (b.fit as number) - (a.fit as number));
    return {
      jobId: j.id as string,
      title: (j.title as string) ?? "",
      location: (j.location as string | null) ?? null,
      url: (j.url as string | null) ?? null,
      matchCount: ranked.length,
      bestFit: ranked[0]?.fit ?? null,
      candidates: ranked.slice(0, TOP_PER_ROLE).map(({ p, fit }) => ({
        id: p.id as string,
        headline: p.job_title || "Professional",
        summary: cardSummary(p.anonymous_summary, [p.company, p.full_name, ...companyNames]),
        skills: cardSkills(p.tags).slice(0, 3),
        fit,
        activelyLooking: !!p.actively_looking_until && Date.parse(p.actively_looking_until) > Date.now(),
        tenure: tenureLabel(p.current_role_started_on),
        noticePeriod: p.notice_period ?? null,
      })),
    };
  });

  return { company: company.trim(), rankingAvailable, opportunities };
}
