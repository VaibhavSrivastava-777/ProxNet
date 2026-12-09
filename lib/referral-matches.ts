import { createAdminClient } from "@/lib/supabase/admin";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { getExcludedGiverIds, normalizeCompany, ROLE_WINDOW_DAYS } from "@/lib/referrals";
import { buildRoleText, embedRoles, fitForCandidate, MIN_FIT_PERCENT } from "@/lib/referrals-fit";
import { getGiverSignals, replyTimeLabel } from "@/lib/referral-signals";
import { parseEmbedding } from "@/lib/matching/profile-similarity";

export const MATCH_LIMIT = 20;
const JOB_POOL = 80;
/** Role embeddings created per request, so one page load cannot run up the embedding bill. */
const EMBED_PER_REQUEST = 25;
const ACTIVE_STATUSES = ["requested", "accepted", "referral_posted"];

export type Match = {
  jobId: string;
  title: string;
  company: string;
  location: string | null;
  url: string | null;
  postedAt: string | null;
  fit: number | null;
  insiderCount: number;
  replyTime: string | null;
  logoUrl: string | null;
  /** Members at this company who have not verified yet ("N more joining soon"). */
  joiningSoon: number;
  /** The seeker asked to be told when someone verified joins this company. */
  interested: boolean;
};

export type InProgress = { company: string; status: string; requestId: string };

/**
 * Matches feed for a seeker (UX review section 5). Roles come from the scraped pool, ranked by
 * resume fit when a resume exists. Only roles with verified insiders are listed. Companies with an
 * active referral (in progress) and insiders the seeker declined recently are left out.
 */
export async function getMatchesForSeeker(seekerId: string) {
  const supabase = createAdminClient();

  const { data: seeker } = await supabase
    .from("users")
    .select("company, referral_embedding, resume_url, resume_text")
    .eq("id", seekerId)
    .single();
  const seekerCompany = normalizeCompany(seeker?.company);
  const hasResume = !!(seeker?.resume_url || seeker?.resume_text);
  const seekerEmbedding = parseEmbedding(seeker?.referral_embedding);

  const [excluded, { data: activeRequests }, { data: insiders }, { data: jobRows }] = await Promise.all([
    getExcludedGiverIds(seekerId),
    supabase
      .from("referral_requests")
      .select("id, company, status, giver_id")
      .eq("seeker_id", seekerId)
      .in("status", ACTIVE_STATUSES)
      .limit(100),
    supabase
      .from("users")
      .select("id, company, work_email_verified_at, employment_status")
      .not("company", "is", null)
      .eq("is_active", true)
      .eq("is_blocked", false)
      .neq("id", seekerId)
      .limit(5000),
    supabase
      .from("scraped_jobs")
      .select("id, title, company, location, url, posted_at, description, role_embedding")
      .gte("posted_at", new Date(Date.now() - ROLE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString())
      .order("posted_at", { ascending: false })
      .limit(JOB_POOL),
  ]);

  // In progress: one active referral per company, so every role there is already handled.
  const inProgressCompanies = new Set((activeRequests ?? []).map((r) => normalizeCompany(r.company)));
  const inProgress: InProgress[] = (activeRequests ?? []).map((r) => ({
    company: (r.company as string) ?? "",
    status: r.status as string,
    requestId: r.id as string,
  }));

  // Verified insiders per company, minus anyone the seeker should not be offered (declined, or already working on it).
  // Unverified members are counted separately ("joining soon"). Between-jobs members are never givers.
  const insiderIdsByCompany = new Map<string, string[]>();
  const joiningByCompany = new Map<string, number>();
  for (const u of insiders ?? []) {
    if (u.employment_status === "between_jobs" || excluded.has(u.id as string)) continue;
    const key = normalizeCompany(u.company);
    if (!key) continue;
    if (isWorkEmailFresh(u.work_email_verified_at)) {
      insiderIdsByCompany.set(key, [...(insiderIdsByCompany.get(key) ?? []), u.id as string]);
    } else {
      joiningByCompany.set(key, (joiningByCompany.get(key) ?? 0) + 1);
    }
  }

  const { data: interestRows } = await supabase
    .from("company_interest")
    .select("company_key")
    .eq("user_id", seekerId)
    .limit(500);
  const interestKeys = new Set((interestRows ?? []).map((r) => r.company_key as string));

  // Roles need a verified insider now, or unverified members who are joining (so the seeker can ask to be told).
  const jobs = (jobRows ?? []).filter((j) => {
    const key = normalizeCompany(j.company);
    return key && key !== seekerCompany && !inProgressCompanies.has(key) && (insiderIdsByCompany.get(key)?.length ?? 0) > 0;
  });

  // Fill missing role embeddings (cached on the job row) when the seeker has a resume to score against.
  const roleEmbeddings = new Map<string, number[] | null>();
  for (const j of jobs) roleEmbeddings.set(j.id as string, parseEmbedding(j.role_embedding));
  if (seekerEmbedding) {
    const missing = jobs.filter((j) => !roleEmbeddings.get(j.id as string)).slice(0, EMBED_PER_REQUEST);
    if (missing.length) {
      const vectors = await embedRoles(missing.map((j) => buildRoleText(j.title ?? "", j.description)));
      await Promise.all(
        missing.map((j, i) => {
          const vec = vectors[i];
          if (!vec) return null;
          roleEmbeddings.set(j.id as string, vec);
          return supabase.from("scraped_jobs").update({ role_embedding: vec }).eq("id", j.id as string);
        })
      );
    }
  }

  // Logos: the stored logo, else the verified company domain (same rule as the referral directory).
  const { data: companyRows } = jobs.length
    ? await supabase.from("companies").select("name_key, logo_url, domain").limit(5000)
    : { data: [] as { name_key: string; logo_url: string | null; domain: string | null }[] };
  const logoByKey = new Map(
    (companyRows ?? []).map((c) => {
      const domain = c.domain?.trim().toLowerCase();
      return [c.name_key, c.logo_url || (domain ? `https://logos.hunter.io/${domain}` : null)] as const;
    })
  );

  const allInsiderIds = jobs.flatMap((j) => insiderIdsByCompany.get(normalizeCompany(j.company)) ?? []);
  const signals = await getGiverSignals(supabase, Array.from(new Set(allInsiderIds)));

  const scored: Match[] = jobs.map((j) => {
    const key = normalizeCompany(j.company);
    const ids = insiderIdsByCompany.get(key) ?? [];
    const times = ids.map((id) => signals.get(id)?.medianResponseHours).filter((h): h is number => typeof h === "number");
    const median = times.length ? times.sort((a, b) => a - b)[Math.floor(times.length / 2)] : null;
    return {
      jobId: j.id as string,
      title: (j.title as string) ?? "",
      company: (j.company as string) ?? "",
      location: (j.location as string | null) ?? null,
      url: (j.url as string | null) ?? null,
      postedAt: (j.posted_at as string | null) ?? null,
      fit: seekerEmbedding ? fitForCandidate(roleEmbeddings.get(j.id as string) ?? null, seekerEmbedding) : null,
      insiderCount: ids.length,
      replyTime: replyTimeLabel(median),
      logoUrl: logoByKey.get(key) ?? null,
      joiningSoon: joiningByCompany.get(key) ?? 0,
      interested: interestKeys.has(key),
    };
  });

  // Ranked by fit when scored; otherwise newest first. Below the fit minimum is hidden.
  const matches = scored
    .filter((m) => m.fit === null || m.fit >= MIN_FIT_PERCENT)
    .sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1) || (b.postedAt ?? "").localeCompare(a.postedAt ?? ""))
    .slice(0, MATCH_LIMIT);

  return { hasResume, rankingAvailable: seekerEmbedding !== null, matches, inProgress };
}
