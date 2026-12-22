import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReferralContext } from "@/lib/chat/referral-stage";
import { escapeLike } from "@/lib/supabase/escape-like";
import { normalizeCompany } from "@/lib/referrals";
import { normalizeRole } from "@/lib/referral-offers";
import { EMBED_PER_REQUEST, loadRoles, roleFit, roleVectors, topFits, type Candidate, type Job } from "@/lib/referral-roles";

/**
 * What the referrer needs to judge a request: the job asked about with the seeker's fit for it, or,
 * when no job was named, the seeker's best fits among the company's open roles (however low).
 * Kept with the request, because job rows are removed after a while.
 */
export async function buildReferralContext(
  supabase: SupabaseClient,
  params: { seekerId: string; company: string; jobId: string | null; roleTitle: string }
): Promise<ReferralContext> {
  const { seekerId, company, jobId, roleTitle } = params;
  const [{ data: seeker }, { data: picked }] = await Promise.all([
    supabase.from("users").select("referral_embedding, job_title, tags, anonymous_summary").eq("id", seekerId).single(),
    jobId
      ? supabase
          .from("scraped_jobs")
          .select("id, title, location, url, description, role_embedding")
          .eq("id", jobId)
          .ilike("company", escapeLike(company.trim()))
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const person = seeker as Candidate | null;

  let job = picked as Job | null;
  let roles: Job[] = [];
  if (!job) {
    // A job the seeker added themselves: its link and score are in their own analysis.
    if (roleTitle) {
      const { data: own } = await supabase
        .from("job_analyses")
        .select("job_title, job_url, analysis")
        .eq("user_id", seekerId)
        .eq("company_key", normalizeCompany(company))
        .eq("job_title", roleTitle)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (own) {
        const score = (own.analysis as { fitScore?: unknown } | null)?.fitScore;
        return {
          job: { title: roleTitle, location: null, url: own.job_url ?? null },
          fit: typeof score === "number" ? Math.round(score) : null,
          roles: [],
        };
      }
    }
    roles = await loadRoles(supabase, company);
    job = (roleTitle && roles.find((r) => normalizeRole(r.title) === normalizeRole(roleTitle))) || null;
  }

  const vectors = await roleVectors(supabase, job ? [job] : roles, { left: EMBED_PER_REQUEST });
  if (job) {
    return {
      job: { title: job.title ?? roleTitle, location: job.location, url: job.url },
      fit: person ? roleFit(job, vectors, person) : null,
      roles: [],
    };
  }
  return {
    job: null,
    fit: null,
    roles: person ? topFits(roles, vectors, person, 0).map(({ title, location, url, fit }) => ({ title, location, url, fit })) : [],
  };
}

/** The seeker's opening message in the chat: what they wrote, and the job with its link. Null if there is nothing to say. */
export function openingMessage(params: { note: string | null; roleTitle: string | null; company: string; context: ReferralContext | null }): string | null {
  const { note, roleTitle, company, context } = params;
  const job = context?.job ?? null;
  const title = job?.title || roleTitle;
  if (!note && !title) return null;
  const text = note || `I'd like a referral for the ${title} role at ${company}.`;
  if (!job?.url || text.includes(job.url)) return text;
  return `${text}\n\n${[job.title, job.location].filter(Boolean).join(" · ")}\n${job.url}`;
}
