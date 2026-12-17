/**
 * Fit scores for giver-side candidate ranking (PRD v2, B2).
 *
 * Fit = cosine similarity between the role's embedding and the candidate's stored profile embedding
 * (same model as users.embedding, text-embedding-3-small), mapped to a 0-99 percentage.
 * Strengths = the candidate's skill tags that also appear in the role title.
 *
 * Calibration: the similarity band below is a starting point, not measured on real data.
 * Tune FIT_FLOOR and FIT_CEILING once there are real offers and outcomes to compare against.
 */
import { cosineSimilarity, parseEmbedding } from "@/lib/matching/profile-similarity";

/**
 * Tunable without a code change once real outcomes are measured (see scripts/fit-eval.ts):
 * REFERRAL_FIT_FLOOR, REFERRAL_FIT_CEILING (cosine similarity) and REFERRAL_MIN_FIT_PERCENT.
 * Invalid or out-of-order values fall back to the defaults.
 */
function envNumber(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}
const FLOOR = envNumber("REFERRAL_FIT_FLOOR", 0.25, 0, 1);
const CEILING = envNumber("REFERRAL_FIT_CEILING", 0.65, 0, 1);
const BAND_OK = FLOOR < CEILING;
export const FIT_FLOOR = BAND_OK ? FLOOR : 0.25; // similarity at or below this is 0%
export const FIT_CEILING = BAND_OK ? CEILING : 0.65; // similarity at or above this is 99%
export const MIN_FIT_PERCENT = envNumber("REFERRAL_MIN_FIT_PERCENT", 60, 0, 99); // candidates below this are hidden (PRD B2 default)

export const MAX_ROLE_TEXT = 4000;

/** Builds the text to embed: the role title, then the job description when there is one. */
export function buildRoleText(title: string, description?: string | null): string {
  const desc = (description ?? "").trim();
  return desc ? `${title}\n\n${desc}`.slice(0, MAX_ROLE_TEXT) : title.slice(0, MAX_ROLE_TEXT);
}

/** Embeds role text with the same model as profile embeddings. Returns null if unavailable. */
export async function embedRole(roleText: string): Promise<number[] | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ input: `Role: ${roleText}`.slice(0, 8000), model: "text-embedding-3-small" }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const vec = json?.data?.[0]?.embedding;
    return Array.isArray(vec) ? vec : null;
  } catch (err) {
    console.error("Role embedding failed:", err);
    return null;
  }
}

/** Maps raw cosine similarity to a 0-99 percentage. */
export function similarityToPercent(sim: number): number {
  const scaled = (sim - FIT_FLOOR) / (FIT_CEILING - FIT_FLOOR);
  return Math.max(0, Math.min(99, Math.round(scaled * 100)));
}

/** Fit percentage for one candidate, or null when either embedding is missing. */
export function fitForCandidate(roleEmbedding: number[] | null, candidateEmbedding: unknown): number | null {
  if (!roleEmbedding) return null;
  const vec = parseEmbedding(candidateEmbedding);
  if (!vec) return null;
  return similarityToPercent(cosineSimilarity(roleEmbedding, vec));
}

/**
 * Embeds several role texts in one request. Returns one entry per input, null where unavailable.
 * Used by the Matches feed to fill the cache for jobs that do not have an embedding yet.
 */
export async function embedRoles(roleTexts: string[]): Promise<(number[] | null)[]> {
  const key = process.env.OPENAI_API_KEY;
  if (!key || roleTexts.length === 0) return roleTexts.map(() => null);
  try {
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        input: roleTexts.map((t) => `Role: ${t}`.slice(0, 8000)),
        model: "text-embedding-3-small",
      }),
    });
    if (!res.ok) return roleTexts.map(() => null);
    const json = await res.json();
    const rows: { index: number; embedding: number[] }[] = Array.isArray(json?.data) ? json.data : [];
    const out: (number[] | null)[] = roleTexts.map(() => null);
    for (const row of rows) {
      if (typeof row.index === "number" && Array.isArray(row.embedding)) out[row.index] = row.embedding;
    }
    return out;
  } catch (err) {
    console.error("Role batch embedding failed:", err);
    return roleTexts.map(() => null);
  }
}
