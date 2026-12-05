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

export const FIT_FLOOR = 0.25; // similarity at or below this is 0%
export const FIT_CEILING = 0.65; // similarity at or above this is 99%
export const MIN_FIT_PERCENT = 60; // candidates below this are hidden (PRD B2 default)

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

/** Skill tags that appear in the role text (title and description), case-insensitive, at most three. */
export function strengthsFor(roleText: string, tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const role = roleText.toLowerCase();
  return tags
    .filter((t): t is string => typeof t === "string" && t.trim().length > 1)
    .filter((t) => role.includes(t.trim().toLowerCase()))
    .slice(0, 3);
}
