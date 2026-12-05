/**
 * Anonymous professional summaries for givers (PRD v2, B2).
 *
 * The summary is written by a model from the profile's skills, role and experience, and is asked to leave out
 * every personal or employer identifier. Output is checked again before it is saved, and the caller's own
 * company and name are replaced if they still appear. If no summary can be written, the field stays empty.
 *
 * The referral embedding is built from the summary, role and skills only (no company, name or location),
 * so ranking reflects what the person does, not where they work.
 */
import { redactIdentifiers } from "@/lib/referrals-card";

const MIN_SUMMARY = 40;
const MAX_SUMMARY = 600;
const MAX_SOURCE = 6000;

export type SummarySource = {
  job_title?: string | null;
  tags?: string[] | null;
  about?: string | null;
  professional_bio?: string | null;
  resume_text?: string | null;
};

const SYSTEM_PROMPT = `You write anonymous professional summaries for a referral marketplace.
Write 2 to 3 sentences about the person's skills, domain, tools, and level of experience.
Never include: any name (including initials), employer or client names, school or university names,
cities, neighbourhoods or other locations, email addresses, phone numbers, links, dates of birth, or photos.
Do not use the person's name or any pronoun that implies one. Focus on what they can do.
If the input has too little professional information to describe skills, return null.
Respond with JSON: {"summary": "..."} or {"summary": null}.`;

function sourceText(src: SummarySource): string {
  const parts = [
    src.job_title ? `Role: ${src.job_title}` : null,
    src.tags?.length ? `Skills: ${src.tags.join(", ")}` : null,
    src.professional_bio ? `Bio: ${src.professional_bio}` : null,
    src.about ? `About: ${src.about}` : null,
    src.resume_text ? `Resume: ${src.resume_text}` : null,
  ].filter(Boolean);
  return parts.join("\n").slice(0, MAX_SOURCE);
}

/** Rejects text that still looks personal: contact details, links, or long digit runs. */
function looksPersonal(text: string): boolean {
  return /@|https?:\/\/|www\.|linkedin|\+?\d[\d\s-]{7,}/i.test(text);
}

/**
 * Writes an anonymous summary, or returns null when there is not enough to write one, the model is unavailable,
 * or the output fails the checks.
 * `identifiers` are the caller's own company and name (and any known company names). They are replaced if present.
 */
export async function generateAnonymousSummary(
  src: SummarySource,
  identifiers: Array<string | null | undefined>
): Promise<string | null> {
  const input = sourceText(src);
  const key = process.env.OPENAI_API_KEY;
  if (!key || input.length < 20) return null;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: input },
        ],
        response_format: { type: "json_object" },
        temperature: 0.3,
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const raw = JSON.parse(json?.choices?.[0]?.message?.content ?? "{}");
    if (typeof raw.summary !== "string") return null;

    const cleaned = redactIdentifiers(raw.summary.trim(), identifiers);
    if (cleaned.length < MIN_SUMMARY || cleaned.length > MAX_SUMMARY || looksPersonal(cleaned)) return null;
    return cleaned;
  } catch (err) {
    console.error("Anonymous summary failed:", err);
    return null;
  }
}

/** Embedding for ranking: role, skills and the anonymous summary. Null when there is no summary or no key. */
export async function embedReferralProfile(
  summary: string | null,
  src: Pick<SummarySource, "job_title" | "tags">
): Promise<number[] | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key || !summary) return null;
  const text = [
    src.job_title ? `Role: ${src.job_title}` : null,
    src.tags?.length ? `Skills: ${src.tags.join(", ")}` : null,
    `Summary: ${summary}`,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 8000);
  try {
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ input: text, model: "text-embedding-3-small" }),
    });
    if (!res.ok) return null;
    const vec = (await res.json())?.data?.[0]?.embedding;
    return Array.isArray(vec) ? vec : null;
  } catch (err) {
    console.error("Referral embedding failed:", err);
    return null;
  }
}

/** Everything a profile row needs for referrals: summary, its timestamp, and the ranking embedding. */
export async function refreshReferralProfile(
  src: SummarySource & { company?: string | null; full_name?: string | null },
  extraIdentifiers: Array<string | null | undefined> = []
) {
  const identifiers = [src.company, src.full_name, ...extraIdentifiers];
  const summary = await generateAnonymousSummary(src, identifiers);
  const embedding = await embedReferralProfile(summary, src);
  return {
    anonymous_summary: summary,
    anonymous_summary_at: new Date().toISOString(),
    referral_embedding: embedding,
  };
}
