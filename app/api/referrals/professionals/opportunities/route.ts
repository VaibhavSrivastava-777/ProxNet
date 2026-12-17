import { connection, NextResponse } from "next/server";
import { fitFor } from "@/lib/fit/score";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { escapeLike } from "@/lib/supabase/escape-like";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { ROLE_WINDOW_DAYS } from "@/lib/referrals";
import { buildRoleText, embedRoles, MIN_FIT_PERCENT } from "@/lib/referrals-fit";
import { parseEmbedding } from "@/lib/matching/profile-similarity";

const MAX_IDS = 12;
const TOP = 3;
const JOB_POOL = 60;
/** Role embeddings created per request, so one page load cannot run up the embedding bill. */
const EMBED_PER_REQUEST = 25;

/**
 * For a verified viewer: the best-fitting open roles at the viewer's own company for each listed professional.
 * Body: { userIds: string[] } (up to 12).
 * Returns { opportunities: { [userId]: { id, title, location, fit }[] } }. Roles under the minimum fit are left out.
 */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.userIds)
    ? body.userIds.filter((x: unknown): x is string => typeof x === "string" && x !== user.id).slice(0, MAX_IDS)
    : [];
  if (ids.length === 0) return NextResponse.json({ opportunities: {} });

  const supabase = createAdminClient();
  const { data: me } = await supabase.from("users").select("company, work_email_verified_at").eq("id", user.id).single();
  if (!me || !isWorkEmailFresh(me.work_email_verified_at) || !me.company?.trim()) {
    return NextResponse.json({ opportunities: {} });
  }

  const since = new Date(Date.now() - ROLE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: jobRows } = await supabase
    .from("scraped_jobs")
    .select("id, title, location, description, role_embedding")
    .ilike("company", escapeLike(me.company.trim()))
    .gte("posted_at", since)
    .order("created_at", { ascending: false })
    .limit(JOB_POOL);

  // One entry per role: the same posting is often stored under several URLs.
  const seen = new Set<string>();
  const jobs = (jobRows ?? []).filter((j) => {
    const key = `${(j.title ?? "").trim().toLowerCase()}|${(j.location ?? "").trim().toLowerCase()}`;
    if (!j.title || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (jobs.length === 0) return NextResponse.json({ opportunities: {} });

  // Fill missing role embeddings (cached on the job row).
  const vectors = new Map<string, number[] | null>();
  for (const j of jobs) vectors.set(j.id as string, parseEmbedding(j.role_embedding));
  const missing = jobs.filter((j) => !vectors.get(j.id as string)).slice(0, EMBED_PER_REQUEST);
  if (missing.length) {
    const made = await embedRoles(missing.map((j) => buildRoleText(j.title ?? "", j.description)));
    await Promise.all(
      missing.map((j, i) => {
        const vec = made[i];
        if (!vec) return null;
        vectors.set(j.id as string, vec);
        return supabase.from("scraped_jobs").update({ role_embedding: vec }).eq("id", j.id as string);
      })
    );
  }

  const { data: people } = await supabase
    .from("users")
    .select("id, referral_embedding, job_title, tags, anonymous_summary")
    .in("id", ids)
    .eq("is_active", true)
    .eq("is_blocked", false);

  const opportunities: Record<string, { id: string; title: string; location: string | null; fit: number }[]> = {};
  for (const p of people ?? []) {
    const scored = jobs
      .map((j) => ({
        id: j.id as string,
        title: j.title as string,
        location: (j.location as string | null) ?? null,
        fit: fitFor({
          roleEmbedding: vectors.get(j.id as string) ?? null,
          candidateEmbedding: p.referral_embedding,
          candidate: { title: p.job_title as string | null, tags: p.tags as string[] | null, summary: p.anonymous_summary as string | null },
          role: { title: j.title as string, description: j.description as string | null },
        }),
      }))
      .filter((r): r is { id: string; title: string; location: string | null; fit: number } => r.fit !== null && r.fit >= MIN_FIT_PERCENT)
      .sort((a, b) => b.fit - a.fit)
      .slice(0, TOP);
    opportunities[p.id as string] = scored;
  }

  return NextResponse.json({ opportunities }, { headers: { "Cache-Control": "no-store" } });
}
