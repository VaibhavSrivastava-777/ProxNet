import { connection, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { EMBED_PER_REQUEST, loadRoles, roleVectors, topFits, type Candidate, type Opp } from "@/lib/referral-roles";
import { parseEmbedding } from "@/lib/matching/profile-similarity";

const MAX_IDS = 12;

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
