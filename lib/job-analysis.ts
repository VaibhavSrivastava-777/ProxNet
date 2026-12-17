/**
 * Job-fit analysis: a job link or pasted text, compared with the user's resume on file.
 * Free for users. Matching uses only the job text provided, never a scraped job pool.
 */
import { createAdminClient } from "@/lib/supabase/admin";
import { sendNotification } from "@/lib/notifications";
import { getCompanyMembers, normalizeCompany } from "@/lib/referrals";

export const ANALYSIS_DAILY_LIMIT = 20;
const MAX_JOB_TEXT = 12000;
const MAX_RESUME_TEXT = 12000;

export type FitAnalysis = {
  company: string;
  title: string;
  fitScore: number;
  strengths: string[];
  gaps: string[];
  missingKeywords: string[];
  resumeTips: string[];
  referralMessage: string;
};

/** Blocks non-public hosts so the server cannot be pointed at internal addresses. */
export function isPublicHttpUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
  if (host === "::1" || host.startsWith("[")) return false;
  return true;
}

/** Fetches a job posting and returns readable text, or null if it cannot be read. */
export async function fetchJobText(url: string): Promise<string | null> {
  if (!isPublicHttpUrl(url)) return null;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "ProxNetBot/1.0", Accept: "text/html,text/plain" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
    return text.length >= 200 ? text.slice(0, MAX_JOB_TEXT) : null;
  } catch {
    return null;
  }
}

/** Calls the AI provider and returns the fit analysis. Throws on provider or parse failure. */
export async function runFitAnalysis(jobText: string, resumeText: string, candidateName: string): Promise<FitAnalysis> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("AI is not configured");

  const prompt = `You compare a candidate's resume with one job posting.
Return ONLY a JSON object with these keys:
{
  "company": string (the hiring company name from the posting, "" if unclear),
  "title": string (the job title),
  "fitScore": integer 0-100 (see the scoring guide below),
  "strengths": string[] (up to 4 concrete matches between resume and job),
  "gaps": string[] (up to 4 concrete gaps),
  "missingKeywords": string[] (up to 8 keywords from the job missing in the resume),
  "resumeTips": string[] (up to 3 specific edits to tailor this resume to this job),
  "referralMessage": string (a referral request of at most 280 characters, two or three short sentences, polite and specific to this role. Name the role and one strength from the resume. Use the placeholder [Name] for the employee's name and sign off with ${candidateName || "[Your name]"}. Do not invent facts that are not in the resume.)
}

Scoring guide for fitScore. Judge only what the resume shows against what the posting requires, and score the lowest band that fits:
- 85-100: meets nearly all required qualifications and the seniority asked for, in the same function.
- 70-84: meets most required qualifications; one or two clear gaps, or slightly different seniority.
- 50-69: related function with real gaps in required skills, domain or seniority.
- 30-49: partial overlap only; a stretch.
- 0-29: different function or far from the requirements.
Do not raise the score for general enthusiasm, well-known employers or buzzwords. Seniority more than one level away from the posting lowers the score by at least one band.

Job posting:
${jobText.slice(0, MAX_JOB_TEXT)}

Resume:
${resumeText.slice(0, MAX_RESUME_TEXT)}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001",
      max_tokens: 1500,
      // Same resume and job should give the same score, so the number can be compared over time.
      temperature: 0,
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

  const list = (v: unknown, max: number) =>
    Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, max) : [];

  return {
    company: typeof parsed.company === "string" ? parsed.company.trim() : "",
    title: typeof parsed.title === "string" ? parsed.title.trim() : "",
    fitScore: Math.max(0, Math.min(100, Math.round(Number(parsed.fitScore) || 0))),
    strengths: list(parsed.strengths, 4),
    gaps: list(parsed.gaps, 4),
    missingKeywords: list(parsed.missingKeywords, 8),
    resumeTips: list(parsed.resumeTips, 3),
    referralMessage: await keepMessageShort(typeof parsed.referralMessage === "string" ? parsed.referralMessage.trim() : "", apiKey),
  };
}

const MESSAGE_LIMIT = 300;

/**
 * Keeps the referral message short without cutting it mid-sentence.
 * If it is still too long, the model rewrites it to fit. Only as a last resort is it trimmed at a sentence boundary.
 */
async function keepMessageShort(message: string, apiKey: string): Promise<string> {
  if (message.length <= MESSAGE_LIMIT) return message;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001",
        max_tokens: 300,
        messages: [
          {
            role: "user",
            content: `Rewrite this referral request so it is at most ${MESSAGE_LIMIT} characters. Keep the [Name] placeholder and the sign-off. Keep it polite and specific, two or three short sentences. Return only the rewritten message.

${message}`,
          },
        ],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const rewritten: string = (data?.content?.[0]?.text ?? "").trim();
      if (rewritten && rewritten.length <= MESSAGE_LIMIT) return rewritten;
    }
  } catch (err) {
    console.error("Referral message shortening failed:", err);
  }

  // Last resort: keep whole sentences only.
  const sentences = message.match(/[^.!?]+[.!?]+/g) ?? [];
  let out = "";
  for (const sentence of sentences) {
    if ((out + sentence).trim().length > MESSAGE_LIMIT) break;
    out += sentence;
  }
  return out.trim() || message.slice(0, MESSAGE_LIMIT);
}

/**
 * Called when a professional becomes verified at a company. Tells users who analysed a job
 * there (and had no insider yet) through push and in-app. Not email.
 */
export async function alertAnalysesForNewInsider(company: string, insiderId: string) {
  const supabase = createAdminClient();
  const key = normalizeCompany(company);
  if (!key) return;

  const { data: rows } = await supabase
    .from("job_analyses")
    .select("id, user_id, company")
    .eq("company_key", key)
    .eq("insider_count", 0)
    .is("insider_alerted_at", null)
    .neq("user_id", insiderId)
    .limit(500);
  if (!rows || rows.length === 0) return;

  const seekers = new Set(rows.map((r) => r.user_id as string));
  for (const seekerId of seekers) {
    await sendNotification(seekerId, {
      title: `A verified insider is now at ${rows[0].company}`,
      body: "Request a referral from them now.",
      url: "/referrals",
      data: { type: "insider_available", company: rows[0].company },
    }).catch((err) => console.error("Insider alert failed:", err));
  }

  await supabase
    .from("job_analyses")
    .update({ insider_alerted_at: new Date().toISOString() })
    .in("id", rows.map((r) => r.id));
}
