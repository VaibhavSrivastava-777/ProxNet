/**
 * What givers see about a seeker (PRD v2, B2). Pure helpers, shared by the candidates API and the profile preview.
 * Givers never see name, photo, location or employer.
 */

export const CARD_SKILLS = 5;
export const CARD_SUMMARY_MAX = 1000;

/** The first five skill tags, trimmed, in the seeker's own order. */
export function cardSkills(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
    .map((t) => t.trim())
    .slice(0, CARD_SKILLS);
}

/** Professional summary: the professional bio, else the About text, shortened for the card. */
export function cardSummary(professionalBio: string | null | undefined, about: string | null | undefined): string | null {
  const text = (professionalBio ?? "").trim() || (about ?? "").trim();
  if (!text) return null;
  return text.length > CARD_SUMMARY_MAX ? `${text.slice(0, CARD_SUMMARY_MAX - 1).trimEnd()}…` : text;
}

/** True when every space-separated term in the query appears in the text (case-insensitive). */
export function matchesQuery(query: string, text: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = text.toLowerCase();
  return terms.length > 0 && terms.every((t) => haystack.includes(t));
}
