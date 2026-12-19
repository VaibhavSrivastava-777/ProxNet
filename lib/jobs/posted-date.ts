/**
 * Posting-date helpers for sources that rarely show a real date (careers pages scraped as markdown).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Parses a posting date a careers page might show: an absolute date ("2026-12-01", "Dec 1, 2026")
 * or a relative one ("Posted 3 days ago", "30+ days ago", "2 weeks ago", "yesterday").
 * Returns an ISO string, or null when nothing reliable can be read.
 */
export function parsePostedDate(raw: unknown, now: number = Date.now()): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim().toLowerCase();
  if (!text) return null;

  if (/\b(today|just now|few (hours|minutes))\b|\b\d+\s*(hours?|hrs?|minutes?|mins?)\s+ago\b/.test(text)) {
    return new Date(now).toISOString();
  }
  if (/\byesterday\b/.test(text)) return new Date(now - DAY_MS).toISOString();

  const rel = text.match(/(\d+)\s*(\+)?\s*(day|week|month)s?\s+ago/);
  if (rel) {
    const n = parseInt(rel[1], 10);
    const unit = rel[3] === "day" ? 1 : rel[3] === "week" ? 7 : 30;
    // "30+ days ago" means older than 30 days: nudge one day past the stated figure.
    const days = n * unit + (rel[2] ? 1 : 0);
    return new Date(now - days * DAY_MS).toISOString();
  }

  const abs = new Date(raw);
  if (!isNaN(abs.getTime()) && abs.getFullYear() >= 2000) return abs.toISOString();
  return null;
}

/**
 * Strategies stamp "now" on postings that carry no date. A posting whose date is within a few
 * minutes of the scrape (or missing) is therefore treated as undated.
 */
export function isUndatedPosting(postedAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!postedAt || !postedAt.trim()) return true;
  const t = new Date(postedAt).getTime();
  if (isNaN(t)) return true;
  return Math.abs(now - t) < 10 * 60 * 1000;
}
