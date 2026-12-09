import { createAdminClient } from "@/lib/supabase/admin";

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const STRENGTHS_BATCH = 12;

async function generate(resumeText: string): Promise<string[]> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("AI is not configured");
  const prompt = `From this resume, list up to 4 professional strengths: concrete skills, domains, or achievements, each under 70 characters.
Do not list schools, colleges, hashtags, certifications names alone, locations, or personal details. Do not invent facts.
Return ONLY a JSON array of strings.

Resume:
${resumeText.slice(0, 8000)}`;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001",
      max_tokens: 300,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`AI request failed (${res.status})`);
  const data = await res.json();
  const raw: string = data?.content?.[0]?.text ?? "";
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end < 0) throw new Error("AI returned no JSON");
  const parsed = JSON.parse(raw.slice(start, end + 1));
  return Array.isArray(parsed)
    ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()).slice(0, 4)
    : [];
}

/** Strengths per user, built from each person's resume and cached for 30 days. Users without a resume get an empty list. */
export async function getProfileStrengths(userIds: string[]): Promise<Record<string, string[]>> {
  const supabase = createAdminClient();
  const ids = userIds.slice(0, STRENGTHS_BATCH);
  const out: Record<string, string[]> = {};
  if (ids.length === 0) return out;

  const { data: rows } = await supabase
    .from("users")
    .select("id, resume_text, resume_strengths, resume_strengths_at")
    .in("id", ids)
    .eq("is_active", true)
    .eq("is_blocked", false);

  await Promise.all(
    (rows ?? []).map(async (u) => {
      const id = u.id as string;
      const fresh =
        Array.isArray(u.resume_strengths) &&
        u.resume_strengths_at &&
        Date.now() - new Date(u.resume_strengths_at as string).getTime() < MAX_AGE_MS;
      if (fresh) {
        out[id] = u.resume_strengths as string[];
        return;
      }
      const resume = ((u.resume_text as string | null) ?? "").trim();
      if (!resume) {
        out[id] = [];
        return;
      }
      try {
        const strengths = await generate(resume);
        out[id] = strengths;
        await supabase.from("users").update({ resume_strengths: strengths, resume_strengths_at: new Date().toISOString() }).eq("id", id);
      } catch (err) {
        console.error("Profile strengths failed:", err);
        out[id] = Array.isArray(u.resume_strengths) ? (u.resume_strengths as string[]) : [];
      }
    })
  );
  return out;
}
