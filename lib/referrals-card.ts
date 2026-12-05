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

const REDACTED = "[redacted]";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Replaces employer and personal names in free text, so givers never see them.
 * Terms shorter than three characters are ignored, and the longest terms are replaced first.
 */
export function redactIdentifiers(text: string, terms: Array<string | null | undefined>): string {
  const cleaned = [...new Set(terms.map((t) => (t ?? "").trim()).filter((t) => t.length >= 3))].sort(
    (a, b) => b.length - a.length
  );
  if (cleaned.length === 0) return text;
  const pattern = new RegExp(`(?<![A-Za-z0-9])(${cleaned.map(escapeRegExp).join("|")})(?![A-Za-z0-9])`, "gi");
  return text.replace(pattern, REDACTED);
}

/**
 * Professional summary: the professional bio, else the About text, with identifiers removed and
 * shortened for the card. Pass the seeker's own company and name, plus company names to hide.
 */
export function cardSummary(
  professionalBio: string | null | undefined,
  about: string | null | undefined,
  identifiers: Array<string | null | undefined> = []
): string | null {
  const raw = (professionalBio ?? "").trim() || (about ?? "").trim();
  if (!raw) return null;
  const text = redactIdentifiers(raw, identifiers);
  return text.length > CARD_SUMMARY_MAX ? `${text.slice(0, CARD_SUMMARY_MAX - 1).trimEnd()}…` : text;
}

/** True when every space-separated term in the query appears in the text (case-insensitive). */
export function matchesQuery(query: string, text: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = text.toLowerCase();
  return terms.length > 0 && terms.every((t) => haystack.includes(t));
}
