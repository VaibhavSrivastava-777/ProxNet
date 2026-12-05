/**
 * Anonymous professional summaries for givers (PRD v2, B2).
 *
 * The summary is written by a model from the profile's skills, role and experience, and is asked to leave out
 * every personal or employer identifier. Output is checked again before it is saved, and the caller's own
 * company and name are replaced if they still appear.
 *
 * Outcomes when a summary is rebuilt:
 *   ok            the new summary and its ranking embedding are saved
 *   insufficient  not enough profile text: the summary and embedding are cleared (left empty, as intended)
 *   rejected      the model's output still looked personal: cleared, so nothing unsafe stays visible
 *   failed        the model or the network was unavailable: the previously saved summary is kept unchanged
 *
 * The referral embedding is built from the summary, role and skills only (no company, name or location),
 * so ranking reflects what the person does, not where they work.
 */
import type { createAdminClient } from "@/lib/supabase/admin";
import { redactIdentifiers } from "@/lib/referrals-card";

const MIN_SUMMARY = 40;
const MAX_SUMMARY = 600;
const MAX_SOURCE = 6000;
const MIN_FREE_TEXT = 20;
const MIN_SKILLS = 3;

export type SummarySource = {
  job_title?: string | null;
  tags?: string[] | null;
  about?: string | null;
  professional_bio?: string | null;
  resume_text?: string | null;
};

export type SummaryOutcome =
  | { status: "ok"; summary: string }
  | { status: "insufficient" }
  | { status: "rejected" }
  | { status: "failed" };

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

/** Enough to write a summary: some free text (bio, About or resume), or a few skills. */
function hasEnoughSource(src: SummarySource): boolean {
  const freeText = [src.professional_bio, src.about, src.resume_text].map((t) => (t ?? "").trim()).join(" ");
  return freeText.length >= MIN_FREE_TEXT || (src.tags?.length ?? 0) >= MIN_SKILLS;
}

/** Rejects text that still looks personal: contact details, links, or long digit runs. */
function looksPersonal(text: string): boolean {
  return /@|https?:\/\/|www\.|linkedin|\+?\d[\d\s-]{7,}/i.test(text);
}

/**
 * Writes an anonymous summary. `identifiers` are the caller's own company and name (and any known company
 * names); they are replaced if they still appear in the output.
 */
export async function generateAnonymousSummary(
  src: SummarySource,
  identifiers: Array<string | null | undefined>
): Promise<SummaryOutcome> {
  if (!hasEnoughSource(src)) return { status: "insufficient" };
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { status: "failed" };

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: sourceText(src) },
        ],
        response_format: { type: "json_object" },
        temperature: 0.3,
      }),
    });
    if (!res.ok) return { status: "failed" };
    const json = await res.json();
    const raw = JSON.parse(json?.choices?.[0]?.message?.content ?? "{}");
    if (raw.summary === null) return { status: "insufficient" };
    if (typeof raw.summary !== "string") return { status: "failed" };

    const cleaned = redactIdentifiers(raw.summary.trim(), identifiers);
    if (cleaned.length < MIN_SUMMARY || cleaned.length > MAX_SUMMARY || looksPersonal(cleaned)) {
      return { status: "rejected" };
    }
    return { status: "ok", summary: cleaned };
  } catch (err) {
    console.error("Anonymous summary failed:", err);
    return { status: "failed" };
  }
}

/** Embedding for ranking: role, skills and the anonymous summary. Null when unavailable. */
export async function embedReferralProfile(
  summary: string,
  src: Pick<SummarySource, "job_title" | "tags">
): Promise<number[] | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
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

export type StoredReferralFields = {
  anonymous_summary?: string | null;
  referral_embedding?: unknown;
};

/**
 * The columns to write for a rebuilt profile, or null to leave the stored values unchanged
 * (used when the model was unavailable).
 */
export async function refreshReferralProfile(
  src: SummarySource & { company?: string | null; full_name?: string | null },
  extraIdentifiers: Array<string | null | undefined> = []
): Promise<Record<string, unknown> | null> {
  const outcome = await generateAnonymousSummary(src, [src.company, src.full_name, ...extraIdentifiers]);
  if (outcome.status === "failed") return null;

  const now = new Date().toISOString();
  if (outcome.status === "ok") {
    const embedding = await embedReferralProfile(outcome.summary, src);
    return { anonymous_summary: outcome.summary, anonymous_summary_at: now, referral_embedding: embedding };
  }
  return { anonymous_summary: null, anonymous_summary_at: now, referral_embedding: null };
}

type Supabase = ReturnType<typeof createAdminClient>;

/**
 * Rebuilds a stored user's summary from the database row. Call after any change to the fields it is written from,
 * whichever code path made the change.
 */
export async function refreshStoredReferralProfile(
  supabase: Supabase,
  userId: string,
  extraIdentifiers: Array<string | null | undefined> = []
): Promise<void> {
  const { data: row } = await supabase
    .from("users")
    .select("full_name, company, job_title, tags, about, professional_bio, resume_text, anonymous_summary, referral_embedding")
    .eq("id", userId)
    .single();
  if (!row) return;
  const fields = await refreshReferralProfile(row, extraIdentifiers);
  if (fields) await supabase.from("users").update(fields).eq("id", userId);
}
