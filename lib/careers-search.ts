/**
 * Finds a company's official careers page by web search, for companies the known-board
 * and ATS probes in ats-discovery.ts could not map. Used when a company becomes verified.
 *
 * Firecrawl search returns candidate pages; Claude picks the official one. Job boards,
 * social networks and review sites are never accepted. The result is a candidate: the crawl
 * that follows proves it (a bad URL fails with its Firecrawl error and is recorded).
 */
import { detectAtsFromUrl } from "@/lib/ats-discovery";

const NOT_OFFICIAL = [
  "linkedin.", "indeed.", "glassdoor.", "naukri.", "foundit.", "monster", "ziprecruiter.",
  "shine.com", "instahyre.", "wellfound.", "angel.co", "ambitionbox.", "facebook.", "twitter.",
  "x.com", "instagram.", "youtube.", "wikipedia.", "crunchbase.", "simplyhired.", "talent.com",
  "jooble.", "apna.co", "quikr.", "timesjobs.", "cutshort.", "hirist.", "weekday", "reddit.",
];

interface Candidate {
  url: string;
  title: string;
  description: string;
}

function isOfficialLooking(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return !NOT_OFFICIAL.some((bad) => host.includes(bad));
  } catch {
    return false;
  }
}

async function searchCandidates(company: string, apiKey: string): Promise<Candidate[]> {
  const res = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: `${company} India careers job openings official site`, limit: 8 }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`Firecrawl search failed (${res.status})`);
  const data = await res.json();
  const web: Array<{ url?: string; title?: string; description?: string }> = data?.data?.web ?? [];
  return web
    .filter((r) => r.url && isOfficialLooking(r.url))
    .map((r) => ({ url: r.url as string, title: r.title ?? "", description: (r.description ?? "").slice(0, 200) }));
}

async function pickOfficial(company: string, candidates: Candidate[], apiKey: string): Promise<string | null> {
  const list = candidates.map((c, i) => `${i + 1}. ${c.url}\n   ${c.title}\n   ${c.description}`).join("\n");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001",
      max_tokens: 200,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: `Which of these URLs is the official page where "${company}" (the employer, preferably its India operations) lists its open jobs? It must be the company's own careers site or its own applicant-tracking board (Workday, Greenhouse, Lever, SmartRecruiters, iCIMS and similar), never a job aggregator, a staffing agency or a different company. If none clearly qualifies, answer null.\n\n${list}\n\nReply with JSON only: {"url": "<exact url from the list or null>"}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const raw: string = data?.content?.[0]?.text ?? "";
  const s = raw.indexOf("{");
  const e = raw.lastIndexOf("}");
  if (s < 0 || e < 0) return null;
  try {
    const url = JSON.parse(raw.slice(s, e + 1))?.url;
    return typeof url === "string" && candidates.some((c) => c.url === url) ? url : null;
  } catch {
    return null;
  }
}

/** Returns a provider and board for the company's careers page, or null when nothing credible is found. */
export async function findCareersByWebSearch(
  company: string
): Promise<{ provider: string; board: string; url: string } | null> {
  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!firecrawlKey || !anthropicKey) return null;

  const candidates = await searchCandidates(company, firecrawlKey);
  if (candidates.length === 0) return null;

  const url = await pickOfficial(company, candidates, anthropicKey);
  if (!url) return null;

  const ats = detectAtsFromUrl(url);
  return ats ? { ...ats, url } : { provider: "custom", board: url, url };
}
