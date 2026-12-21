import { connection, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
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

type Opp = { id: string; title: string; location: string | null; fit: number };
type Job = { id: string; title: string | null; location: string | null; description: string | null; role_embedding: unknown };
type Candidate = {
  referral_embedding: unknown;
  job_title: string | null;
  tags: string[] | null;
  anonymous_summary: string | null;
};

/** Recent open roles at one company, one entry per role (the same posting is often stored under several URLs). */
async function loadRoles(supabase: SupabaseClient, company: string): Promise<Job[]> {
  const since = new Date(Date.now() - ROLE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: jobRows } = await supabase
    .from("scraped_jobs")
    .select("id, title, location, description, role_embedding")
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
async function roleVectors(supabase: SupabaseClient, jobs: Job[], budget: { left: number }): Promise<Map<string, number[] | null>> {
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

function topFits(jobs: Job[], vectors: Map<string, number[] | null>, person: Candidate): Opp[] {
  return jobs
    .map((j) => ({
      id: j.id,
      title: j.title as string,
      location: j.location ?? null,
      fit: fitFor({
        roleEmbedding: vectors.get(j.id) ?? null,
        candidateEmbedding: person.referral_embedding,
        candidate: { title: person.job_title, tags: person.tags, summary: person.anonymous_summary },
        role: { title: j.title as string, description: j.description },
      }),
    }))
    .filter((r): r is Opp => r.fit !== null && r.fit >= MIN_FIT_PERCENT)
    .sort((a, b) => b.fit - a.fit)
    .slice(0, TOP);
}

/**
 * Best-fitting open roles for each listed professional. Body: { userIds: string[] (up to 12), mode?: "offer" | "ask" }.
 *
 * - "offer" (default), verified viewers only: roles at the viewer's own company that fit each listed person,
 *   for the viewer to offer them a referral.
 * - "ask": roles at each listed person's company that fit the viewer, for the viewer to ask that person for a referral.
 *
 * Returns { opportunities: { [userId]: { id, title, location, fit }[] } }. Roles under the minimum fit are left out.
 */
export async function POST(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const mode = body.mode === "ask" ? "ask" : "offer";
  const ids: string[] = Array.isArray(body.userIds)
    ? body.userIds.filter((x: unknown): x is string => typeof x === "string" && x !== user.id).slice(0, MAX_IDS)
    : [];
  if (ids.length === 0) return NextResponse.json({ opportunities: {} });

  const supabase = createAdminClient();
  const budget = { left: EMBED_PER_REQUEST };
  const opportunities: Record<string, Opp[]> = {};

  if (mode === "ask") {
    const [{ data: me }, { data: people }] = await Promise.all([
      supabase.from("users").select("referral_embedding, job_title, tags, anonymous_summary").eq("id", user.id).single(),
      supabase.from("users").select("id, company").in("id", ids).eq("is_active", true).eq("is_blocked", false),
    ]);
    if (!me || !parseEmbedding(me.referral_embedding)) return NextResponse.json({ opportunities: {} });

    // Several listed people usually share a company: load its roles once.
    const byCompany = new Map<string, { display: string; people: string[] }>();
    for (const p of people ?? []) {
      const name = ((p.company as string | null) ?? "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const entry = byCompany.get(key) ?? { display: name, people: [] };
      entry.people.push(p.id as string);
      byCompany.set(key, entry);
    }
    for (const { display, people: members } of byCompany.values()) {
      const jobs = await loadRoles(supabase, display);
      if (jobs.length === 0) continue;
      const vectors = await roleVectors(supabase, jobs, budget);
      const fits = topFits(jobs, vectors, me as Candidate);
      for (const id of members) opportunities[id] = fits;
    }
    return NextResponse.json({ opportunities }, { headers: { "Cache-Control": "no-store" } });
  }

  const { data: me } = await supabase.from("users").select("company, work_email_verified_at").eq("id", user.id).single();
  if (!me || !isWorkEmailFresh(me.work_email_verified_at) || !me.company?.trim()) {
    return NextResponse.json({ opportunities: {} });
  }

  const jobs = await loadRoles(supabase, me.company);
  if (jobs.length === 0) return NextResponse.json({ opportunities: {} });
  const vectors = await roleVectors(supabase, jobs, budget);

  const { data: people } = await supabase
    .from("users")
    .select("id, referral_embedding, job_title, tags, anonymous_summary")
    .in("id", ids)
    .eq("is_active", true)
    .eq("is_blocked", false);

  for (const p of people ?? []) opportunities[p.id as string] = topFits(jobs, vectors, p as Candidate);

  return NextResponse.json({ opportunities }, { headers: { "Cache-Control": "no-store" } });
}
