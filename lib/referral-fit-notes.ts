import { createAdminClient } from "@/lib/supabase/admin";
import { buildRoleText } from "@/lib/referrals-fit";

export type FitNotes = { strengths: string[]; gaps: string[]; skills: string[] };
export type NotesSource = "resume" | "card";

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const NOTES_DAILY_LIMIT = 300;

const list = (v: unknown, max: number): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()).slice(0, max) : [];

/** Short comparison of one profile with one role. Throws on provider or parse failure. */
async function generateNotes(roleText: string, profileText: string): Promise<FitNotes> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("AI is not configured");
  const prompt = `Compare a candidate profile with one job. Return ONLY JSON:
{"strengths": string[] (up to 3, each under 90 characters, concrete matches), "gaps": string[] (up to 2, each under 90 characters), "skills": string[] (up to 6 skills the job needs that the profile shows)}
Do not invent facts. Do not name any person or employer.

Job:
${roleText.slice(0, 5000)}

Profile:
${profileText.slice(0, 6000)}`;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001",
      max_tokens: 500,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`AI request failed (${res.status})`);
  const data = await res.json();
  const raw: string = data?.content?.[0]?.text ?? "";
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("AI returned no JSON");
  const parsed = JSON.parse(raw.slice(start, end + 1));
  return { strengths: list(parsed.strengths, 3), gaps: list(parsed.gaps, 2), skills: list(parsed.skills, 6) };
}

/**
 * Notes for each candidate against one job, cached for 30 days. Candidates without a cached entry are
 * generated (at most `budget` of them) in parallel; the rest come back missing and can be asked for again.
 */
export async function getFitNotes(params: {
  jobId: string;
  source: NotesSource;
  requestedBy: string;
  candidateIds: string[];
  budget: number;
}): Promise<Record<string, FitNotes>> {
  const { jobId, source, requestedBy, candidateIds, budget } = params;
  const supabase = createAdminClient();
  const out: Record<string, FitNotes> = {};
  if (candidateIds.length === 0) return out;

  const { data: cached } = await supabase
    .from("referral_fit_notes")
    .select("candidate_id, notes, created_at")
    .eq("job_id", jobId)
    .eq("source", source)
    .in("candidate_id", candidateIds);
  for (const row of cached ?? []) {
    if (Date.now() - new Date(row.created_at as string).getTime() < MAX_AGE_MS) out[row.candidate_id as string] = row.notes as FitNotes;
  }
  const missing = candidateIds.filter((id) => !out[id]).slice(0, Math.max(0, budget));
  if (missing.length === 0) return out;

  const [{ data: job }, { data: people }] = await Promise.all([
    supabase.from("scraped_jobs").select("title, description").eq("id", jobId).maybeSingle(),
    supabase.from("users").select("id, job_title, anonymous_summary, tags, resume_text").in("id", missing),
  ]);
  if (!job) return out;
  const roleText = buildRoleText(job.title ?? "", job.description);

  await Promise.all(
    (people ?? []).map(async (p) => {
      const profileText =
        source === "resume"
          ? (p.resume_text ?? "").trim()
          : [p.job_title, p.anonymous_summary, Array.isArray(p.tags) ? p.tags.join(", ") : ""].filter(Boolean).join("\n");
      if (!profileText) return;
      try {
        const notes = await generateNotes(roleText, profileText);
        out[p.id as string] = notes;
        await supabase.from("referral_fit_notes").upsert(
          { candidate_id: p.id, job_id: jobId, source, notes, requested_by: requestedBy, created_at: new Date().toISOString() },
          { onConflict: "candidate_id,job_id,source" }
        );
      } catch (err) {
        console.error("Fit notes failed:", err);
      }
    })
  );
  return out;
}
