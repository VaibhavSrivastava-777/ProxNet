import { publicName, type NameVisibilitySource } from "@/lib/name-visibility";
import { createAdminClient } from "@/lib/supabase/admin";
import { fitFor } from "@/lib/fit/score";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { getExcludedGiverIds, normalizeCompany, ROLE_WINDOW_DAYS } from "@/lib/referrals";
import { normalizeRole } from "@/lib/referral-offers";
import { buildRoleText, embedRoles, MIN_FIT_PERCENT } from "@/lib/referrals-fit";
import { getGiverSignals, replyTimeLabel } from "@/lib/referral-signals";
import { escapeLike } from "@/lib/supabase/escape-like";
import { WORK_EMAIL_REVERIFY_DAYS } from "@/lib/work-email-freshness";
import { parseEmbedding } from "@/lib/matching/profile-similarity";

export const MATCH_LIMIT = 20;
const JOB_POOL = 300;
/** Role embeddings created per request, so one page load cannot run up the embedding bill. */
const EMBED_PER_REQUEST = 25;
const ACTIVE_STATUSES = ["requested", "accepted", "referral_posted"];

export type MatchPerson = { id: string; /** Null when hidden. */ name: string | null; title: string | null; verified: boolean };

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
  domain: string | null;
  /** Up to three people at the company, verified first. Unverified members cannot give a referral yet. */
  people: MatchPerson[];
  /** Members at this company who have not verified yet ("N more joining soon"). */
  joiningSoon: number;
  /** The seeker asked to be told when someone verified joins this company. */
  interested: boolean;
};

export type InProgress = { company: string; status: string; requestId: string };

/**
 * Matches feed for a seeker (UX review section 5). Roles come from the scraped pool, ranked by
 * resume fit when a resume exists. Only roles with verified insiders are listed. Roles with an
 * active referral (in progress) and insiders the seeker declined recently are left out.
 */
export async function getMatchesForSeeker(seekerId: string, opts: { offset?: number; limit?: number } = {}) {
  const offset = Math.max(0, opts.offset ?? 0);
  const limit = Math.min(MATCH_LIMIT, Math.max(1, opts.limit ?? 8));
  const supabase = createAdminClient();

  const { data: seeker } = await supabase
    .from("users")
    .select("company, referral_embedding, resume_url, resume_text, job_title, tags, about")
    .eq("id", seekerId)
    .single();
  const seekerCompany = normalizeCompany(seeker?.company);
  const hasResume = !!(seeker?.resume_url || seeker?.resume_text);
  const seekerEmbedding = parseEmbedding(seeker?.referral_embedding);

  const [excluded, { data: activeRequests }, { data: insiders }] = await Promise.all([
    getExcludedGiverIds(seekerId),
    supabase
      .from("referral_requests")
      .select("id, company, status, role_title")
      .eq("seeker_id", seekerId)
      .in("status", ACTIVE_STATUSES)
      .limit(100),
    supabase
      .from("users")
      .select("id, company, full_name, visibility, job_title, work_email_verified_at, employment_status")
      .not("company", "is", null)
      .gte("work_email_verified_at", new Date(Date.now() - WORK_EMAIL_REVERIFY_DAYS * 86400000).toISOString())
      .eq("is_active", true)
      .eq("is_blocked", false)
      .neq("id", seekerId)
      .limit(2000),
  ]);

  // Jobs are read only for companies that have a verified professional, so the query stays small and fast.
  const verifiedNames = Array.from(new Set((insiders ?? []).map((u) => ((u.company as string) ?? "").trim()).filter(Boolean)));
  const { data: jobRows } = verifiedNames.length
    ? await supabase
        .from("scraped_jobs")
        .select("id, title, company, location, url, posted_at, description, role_embedding")
        .or(verifiedNames.map((n) => `company.ilike.${escapeLike(n)}`).join(","))
        .gte("posted_at", new Date(Date.now() - ROLE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString())
        .order("posted_at", { ascending: false })
        .limit(JOB_POOL)
    : { data: [] as Record<string, unknown>[] };

  // In progress: only the role already asked about is left out, not the whole company.
  const roleKey = (company: string | null, title: string | null) => `${normalizeCompany(company)}|${normalizeRole((title ?? "").slice(0, 80))}`;
  const inProgressRoles = new Set((activeRequests ?? []).filter((r) => r.role_title).map((r) => roleKey(r.company, r.role_title)));
  const inProgress: InProgress[] = (activeRequests ?? []).map((r) => ({
    company: (r.company as string) ?? "",
    status: r.status as string,
    requestId: r.id as string,
  }));

  // Verified insiders per company, minus anyone the seeker should not be offered (declined, or already working on it).
  // Unverified members are counted separately ("joining soon"). Between-jobs members are never givers.
  const insiderIdsByCompany = new Map<string, string[]>();
  const joiningByCompany = new Map<string, number>();
  const unverifiedByCompany = new Map<string, MatchPerson[]>();
  const personOf = (u: { id: unknown; job_title?: unknown } & NameVisibilitySource, verified: boolean): MatchPerson => ({
    id: u.id as string,
    name: publicName(u),
    title: ((u.job_title as string | null) ?? "").trim() || null,
    verified,
  });
  const verifiedPeople = new Map<string, MatchPerson[]>();
  for (const u of insiders ?? []) {
    if (u.employment_status === "between_jobs" || excluded.has(u.id as string)) continue;
    const key = normalizeCompany(u.company);
    if (!key) continue;
    if (isWorkEmailFresh(u.work_email_verified_at)) {
      insiderIdsByCompany.set(key, [...(insiderIdsByCompany.get(key) ?? []), u.id as string]);
      verifiedPeople.set(key, [...(verifiedPeople.get(key) ?? []), personOf(u, true)]);
    } else {
      joiningByCompany.set(key, (joiningByCompany.get(key) ?? 0) + 1);
      unverifiedByCompany.set(key, [...(unverifiedByCompany.get(key) ?? []), personOf(u, false)]);
    }
  }

  const { data: interestRows } = await supabase
    .from("company_interest")
    .select("company_key")
    .eq("user_id", seekerId)
    .limit(500);
  const interestKeys = new Set((interestRows ?? []).map((r) => r.company_key as string));

  // Only companies with at least one verified professional, so every card has a real referral path.
  const jobs = (jobRows ?? []).filter((j) => {
    const key = normalizeCompany(j.company as string);
    return key && key !== seekerCompany && !inProgressRoles.has(roleKey(j.company as string, j.title as string)) && (insiderIdsByCompany.get(key)?.length ?? 0) > 0;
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

  // Company domains (verified through work email), shown as plain text instead of logos.
  const { data: companyRows } = jobs.length
    ? await supabase.from("companies").select("name_key, domain").limit(5000)
    : { data: [] as { name_key: string; domain: string | null }[] };
  const domainByKey = new Map(
    (companyRows ?? []).map((c) => [c.name_key, c.domain?.trim().toLowerCase() || null] as const)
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
      fit: seekerEmbedding
        ? fitFor({
            roleEmbedding: roleEmbeddings.get(j.id as string) ?? null,
            candidateEmbedding: seekerEmbedding,
            candidate: { title: seeker?.job_title, tags: seeker?.tags, summary: seeker?.about, resumeText: seeker?.resume_text },
            role: { title: (j.title as string) ?? "", description: j.description as string | null },
          })
        : null,
      insiderCount: ids.length,
      people: [...(verifiedPeople.get(key) ?? []), ...(unverifiedByCompany.get(key) ?? [])].slice(0, 3),
      replyTime: replyTimeLabel(median),
      domain: domainByKey.get(key) ?? null,
      joiningSoon: joiningByCompany.get(key) ?? 0,
      interested: interestKeys.has(key),
    };
  });

  // Ranked by fit when scored; otherwise newest first. Below the fit minimum is hidden.
  const matches = scored
    .filter((m) => m.fit === null || m.fit >= MIN_FIT_PERCENT)
    .sort((a, b) => Number(b.insiderCount > 0) - Number(a.insiderCount > 0) || (b.fit ?? -1) - (a.fit ?? -1) || (b.postedAt ?? "").localeCompare(a.postedAt ?? ""))
  ;
  const page = matches.slice(offset, offset + limit);

  return { scanned: scored.length, hasResume, rankingAvailable: seekerEmbedding !== null, matches: page, total: matches.length, hasMore: offset + limit < matches.length, inProgress };
}
