import { createClient } from "@supabase/supabase-js";
import { isIndiaLocation } from "./jobs/job-filters";

// Helper to strip HTML and decode common entities
export const stripHtml = (html: string): string => {
  if (!html) return "";
  let text = html.replace(/<[^>]*>?/gm, " ");
  text = text.replace(/&nbsp;/g, " ");
  text = text.replace(/&amp;/g, "&");
  text = text.replace(/&lt;/g, "<");
  text = text.replace(/&gt;/g, ">");
  text = text.replace(/&quot;/g, '"');
  text = text.replace(/&#39;/g, "'");
  text = text.replace(/&rsquo;/g, "'");
  text = text.replace(/&lsquo;/g, "'");
  text = text.replace(/&rdquo;/g, '"');
  text = text.replace(/&ldquo;/g, '"');
  text = text.replace(/&ndash;/g, "-");
  text = text.replace(/&mdash;/g, "-");
  return text.replace(/\s+/g, " ").trim();
};

export interface ScrapedJob {
  title: string;
  location: string;
  url: string;
  posted_at: string;
  description: string;
  source: string;
  keywords?: string[];
}

export type ScrapeStrategy = (
  boardTokenOrUrl: string,
  companyName: string
) => Promise<ScrapedJob[]>;

const fetchWithHeaders = (url: string, options: any = {}) => {
  return fetch(url, {
    ...options,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      ...options.headers,
    },
  });
};

export const greenhouseStrategy: ScrapeStrategy = async (boardToken) => {
  const url = `https://boards-api.greenhouse.io/v1/boards/${boardToken}/jobs?content=true`;
  const res = await fetchWithHeaders(url, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`Greenhouse returned ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((j: any) => ({
    title: j.title,
    location: j.location?.name || "Remote",
    url: j.absolute_url,
    posted_at: j.updated_at || new Date().toISOString(),
    description: stripHtml(j.content || j.title),
    source: "greenhouse",
  }));
};

export const leverStrategy: ScrapeStrategy = async (boardToken) => {
  const url = `https://api.lever.co/v0/postings/${boardToken}?mode=json`;
  const res = await fetchWithHeaders(url, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`Lever returned ${res.status}`);
  const data = await res.json();
  return (data || []).map((j: any) => ({
    title: j.text,
    location: j.categories?.location || "Remote",
    url: j.hostedUrl,
    posted_at: new Date(j.createdAt).toISOString(),
    description: stripHtml(j.descriptionPlain || j.text),
    source: "lever",
  }));
};

export const ashbyStrategy: ScrapeStrategy = async (boardToken) => {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${boardToken}`;
  const res = await fetchWithHeaders(url, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`Ashby returned ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((j: any) => ({
    title: j.title,
    location: j.location?.name || "Remote",
    url: j.jobUrl,
    posted_at: j.publishedAt || new Date().toISOString(),
    description: stripHtml(j.descriptionHtml || j.descriptionPlain || j.title),
    source: "ashby",
  }));
};

export const smartrecruitersStrategy: ScrapeStrategy = async (boardToken) => {
  const url = `https://api.smartrecruiters.com/v1/companies/${boardToken}/postings`;
  const res = await fetchWithHeaders(url, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`SmartRecruiters returned ${res.status}`);
  const data = await res.json();
  const list = data.content || [];
  const jobs: ScrapedJob[] = [];
  const twoWeeksAgo = new Date();
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

  for (const j of list) {
    const postedDate = j.releasedDate ? new Date(j.releasedDate) : null;
    if (!postedDate || isNaN(postedDate.getTime()) || postedDate >= twoWeeksAgo) {
      try {
        const detailUrl = `https://api.smartrecruiters.com/v1/companies/${boardToken}/postings/${j.id}`;
        const detailRes = await fetchWithHeaders(detailUrl, {
          signal: AbortSignal.timeout(10000),
        });
        if (detailRes.ok) {
          const detailData = await detailRes.json();
          jobs.push({
            title: j.name,
            location: j.location?.city || "Remote",
            url: `https://jobs.smartrecruiters.com/${boardToken}/${j.id}`,
            posted_at: j.releasedDate || new Date().toISOString(),
            description: stripHtml(
              detailData.jobAd?.sections?.jobDescription?.text || j.name
            ),
            source: "smartrecruiters",
          });
        }
      } catch (e) {}
    }
  }
  return jobs;
};

export const workableStrategy: ScrapeStrategy = async (boardToken) => {
  const url = `https://www.workable.com/api/accounts/${boardToken}?details=true`;
  const res = await fetchWithHeaders(url, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`Workable returned ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((j: any) => ({
    title: j.title,
    location: j.city || j.country || "Remote",
    url: j.url,
    posted_at: j.created_at || new Date().toISOString(),
    description: stripHtml(j.description || j.title),
    source: "workable",
  }));
};

export const breezyStrategy: ScrapeStrategy = async (boardToken) => {
  const url = `https://${boardToken}.breezy.hr/json`;
  const res = await fetchWithHeaders(url, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`Breezy returned ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data) ? data : []).map((j: any) => ({
    title: j.name,
    location: j.location?.name || j.location?.city || "Remote",
    url: j.url,
    posted_at: j.creation_date || new Date().toISOString(),
    description: stripHtml(j.description || j.name),
    source: "breezy",
  }));
};

export const recruiteeStrategy: ScrapeStrategy = async (boardToken) => {
  const url = `https://${boardToken}.recruitee.com/api/offers`;
  const res = await fetchWithHeaders(url, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`Recruitee returned ${res.status}`);
  const data = await res.json();
  return (data.offers || []).map((j: any) => ({
    title: j.title,
    location: j.location || "Remote",
    url: j.careers_url,
    posted_at: j.published_at || new Date().toISOString(),
    description: stripHtml(j.description || j.title),
    source: "recruitee",
  }));
};

export const successfactorsSitemapStrategy: ScrapeStrategy = async (
  boardUrl,
  companyName
) => {
  // Target sitemap endpoint
  const targetUrl = boardUrl.endsWith(".xml")
    ? boardUrl
    : `${boardUrl.replace(/\/$/, "")}/sitemap-jobs.xml`;

  console.log(`  [SITEMAP] Fetching sitemap for ${companyName} from ${targetUrl}...`);
  const res = await fetchWithHeaders(targetUrl, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`Failed to fetch sitemap from ${targetUrl}`);
  const xml = await res.text();

  const isSitemapIndex = xml.includes("<sitemapindex");
  const childSitemaps: string[] = [];

  if (isSitemapIndex) {
    const matches = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)];
    for (const match of matches) {
      childSitemaps.push(match[1].trim());
    }
  }

  const allEntries: { url: string; lastmod: string | null }[] = [];

  if (childSitemaps.length > 0) {
    console.log(`  [SITEMAP] Sitemap index found. Reading first 5 child sitemaps...`);
    for (const childUrl of childSitemaps.slice(0, 5)) {
      try {
        const childRes = await fetchWithHeaders(childUrl, {
          signal: AbortSignal.timeout(60000),
        });
        if (childRes.ok) {
          const childXml = await childRes.text();
          const matches = [...childXml.matchAll(/<url>([\s\S]*?)<\/url>/g)];
          for (const m of matches) {
            const block = m[1];
            const locMatch = block.match(/<loc>([^<]+)<\/loc>/);
            const lastmodMatch = block.match(/<lastmod>([^<]+)<\/lastmod>/);
            if (locMatch) {
              allEntries.push({
                url: locMatch[1].trim(),
                lastmod: lastmodMatch ? lastmodMatch[1].trim() : null,
              });
            }
          }
        }
      } catch (err: any) {
        console.error(`  [SITEMAP ERROR] Failed to fetch child sitemap ${childUrl}:`, err.message);
      }
    }
  } else {
    const matches = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)];
    for (const m of matches) {
      const block = m[1];
      const locMatch = block.match(/<loc>([^<]+)<\/loc>/);
      const lastmodMatch = block.match(/<lastmod>([^<]+)<\/lastmod>/);
      if (locMatch) {
        allEntries.push({
          url: locMatch[1].trim(),
          lastmod: lastmodMatch ? lastmodMatch[1].trim() : null,
        });
      }
    }
  }

  // SuccessFactors XML contains sitemap URLs.
  // Wait, does the sitemap contain full descriptions?
  // Wipro's sitemap-jobs.xml RSS feed contains `<item>` elements (with descriptions), or standard `<url>` elements.
  // Let's also check for `<item>` elements inside the xml in case it's formatted as RSS!
  const itemMatches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  const rssJobs: ScrapedJob[] = [];
  if (itemMatches.length > 0) {
    console.log(`  [SITEMAP] Parsed ${itemMatches.length} RSS items from XML feed...`);
    for (const match of itemMatches) {
      const block = match[1];
      const titleMatch = block.match(/<title>([^<]+)<\/title>/) || block.match(/<title><\!\[CDATA\[([\s\S]*?)\]\]><\/title>/);
      const linkMatch = block.match(/<link>([^<]+)<\/link>/) || block.match(/<link><\!\[CDATA\[([\s\S]*?)\]\]><\/link>/);
      const descMatch = block.match(/<description>([\s\S]*?)<\/description>/) || block.match(/<description><\!\[CDATA\[([\s\S]*?)\]\]><\/description>/);
      const pubDateMatch = block.match(/<pubDate>([^<]+)<\/pubDate>/) || block.match(/<pubDate><\!\[CDATA\[([\s\S]*?)\]\]><\/pubDate>/);

      const title = titleMatch ? stripHtml(titleMatch[1]).trim() : "";
      const url = linkMatch ? linkMatch[1].trim() : "";
      const description = descMatch ? stripHtml(descMatch[1]).trim() : "";
      const posted_at = pubDateMatch ? new Date(pubDateMatch[1].trim()).toISOString() : new Date().toISOString();

      if (title && url) {
        // Simple location extraction from url or title
        let location = "India";
        const urlLower = url.toLowerCase();
        const locations = ["bangalore", "bengaluru", "mumbai", "hyderabad", "delhi", "pune", "remote", "chennai", "noida", "gurgaon"];
        for (const loc of locations) {
          if (urlLower.includes(loc)) {
            location = loc.charAt(0).toUpperCase() + loc.slice(1);
            break;
          }
        }
        // Strict India check on title, location, description
        if (isIndiaLocation(location, description || title, title)) {
          rssJobs.push({
            title,
            location,
            url,
            posted_at,
            description: description || title,
            source: "successfactors_sitemap",
          });
        }
      }
    }
    if (rssJobs.length > 0) {
      return rssJobs;
    }
  }

  // Fallback to url entries
  return allEntries
    .map((entry) => {
      const cleanUrl = (entry.url || "").replace(/&amp;/g, "&").trim();
      const parts = cleanUrl.split("/").filter(Boolean);
      const jobIndex = parts.findIndex((p) => p.toLowerCase() === "job");
      let title = "Job Opportunity";
      let location = "India";

      if (jobIndex !== -1 && parts[jobIndex + 1]) {
        const slug = decodeURIComponent(parts[jobIndex + 1]);
        // If slug indicates foreign country (e.g. -USA-, -GBR-, -CAN-, -AUS-, etc.), skip
        if (/-(USA|CAN|GBR|AUS|SGP|DEU|FRA|NLD|MEX|JPN)-\d+/i.test(slug)) {
          return null;
        }

        const cleanedSlug = slug
          .replace(/-(IND|KA|MH|DL|TG|TN|AP)-\d+.*$/i, "")
          .replace(/-\d{5,8}.*$/, "");
        
        const slugParts = cleanedSlug.split("-");
        if (slugParts.length > 1) {
          location = slugParts[0];
          title = slugParts.slice(1).join(" ").replace(/_/g, " ").trim();
        } else {
          title = cleanedSlug.replace(/_/g, " ").trim();
        }
      }

      const desc = `${title} role located at ${location}. View details and apply directly on the company career portal.`;
      if (!isIndiaLocation(location, desc, title)) {
        return null;
      }

      return {
        title: title || "Job Opportunity",
        location: location || "India",
        url: cleanUrl,
        posted_at: entry.lastmod ? new Date(entry.lastmod).toISOString() : new Date().toISOString(),
        description: desc,
        source: "successfactors_sitemap",
      };
    })
    .filter((j): j is ScrapedJob => j !== null);
};

/** Thrown when Firecrawl reports the account is out of credits (HTTP 402). */
export class FirecrawlCreditsExhaustedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FirecrawlCreditsExhaustedError";
  }
}

/** Thrown when Firecrawl keeps returning 429 after all retries. */
export class FirecrawlRateLimitedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FirecrawlRateLimitedError";
  }
}

const FIRECRAWL_PROVIDERS = new Set(["custom", "eightfold", "icims", "successfactors"]);

/** True when scraping this config goes through Firecrawl (i.e. consumes Firecrawl credits). */
export function usesFirecrawl(provider: string, boardUrl: string | null | undefined): boolean {
  if (!FIRECRAWL_PROVIDERS.has(provider)) return false;
  if ((boardUrl || "").includes("wipro.com")) return false; // Wipro uses the free sitemap strategy
  return true;
}

export const customStrategy: ScrapeStrategy = async (boardUrl, companyName) => {
  if (boardUrl.includes("wipro.com")) {
    return successfactorsSitemapStrategy(boardUrl, companyName);
  }

  // Use Firecrawl Extraction API for robust JS-rendered scraping
  console.log(`  [CUSTOM] Extracting jobs via Firecrawl for URL: ${boardUrl}...`);
  
  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (!firecrawlKey) {
    console.warn(`[FallbackScraper] Skipping ${companyName} - no FIRECRAWL_API_KEY provided.`);
    return [];
  }

  // Rate-limit throttle for bulk runs
  await new Promise((r) => setTimeout(r, 2500));

  if (openaiKey) {
    // Fast scrape + native OpenAI extraction (with 429 backoff + credit-exhaustion detection)
    const MAX_ATTEMPTS = 4;
    let res: Response | null = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      res = await fetch("https://api.firecrawl.dev/v2/scrape", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${firecrawlKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          url: boardUrl,
          formats: ["markdown"],
          waitFor: 10000,
          mobile: false
        }),
        signal: AbortSignal.timeout(60000) // 1 min timeout
      });

      if (res.ok) break;

      const errText = await res.text();
      if (res.status === 402 || /insufficient credits/i.test(errText)) {
        throw new FirecrawlCreditsExhaustedError(`Firecrawl credits exhausted: ${res.status} ${errText.slice(0, 200)}`);
      }
      if (res.status === 429 && attempt < MAX_ATTEMPTS) {
        const retryAfter = parseInt(res.headers.get("retry-after") || "", 10);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 10000 * 2 ** (attempt - 1);
        console.warn(`  [CUSTOM] Firecrawl 429 for ${companyName}; retrying in ${Math.round(waitMs / 1000)}s (attempt ${attempt}/${MAX_ATTEMPTS})`);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      if (res.status === 429) {
        throw new FirecrawlRateLimitedError(`Firecrawl rate limited after ${MAX_ATTEMPTS} attempts: ${errText.slice(0, 200)}`);
      }
      throw new Error(`Firecrawl Scrape API error: ${res.status} ${errText}`);
    }

    const data = await res!.json();
    if (!data.success || !data.data || !data.data.markdown) {
      // v2 returns HTTP 200 with success:false for page-level failures (DNS, SSL, blocked, timeout).
      const detail = data?.code ? `${data.code}: ${String(data.error || "").slice(0, 140)}` : "no markdown returned";
      throw new Error(`Firecrawl Scrape API failed: ${detail}`);
    }

    const { extractJobsFromMarkdown } = await import("./llm-markdown-extractor");
    const extractedJobs = await extractJobsFromMarkdown(data.data.markdown, boardUrl, openaiKey);
    return extractedJobs;
  }

  // Fallback to Firecrawl's internal extract if no OpenAI key
  const prompt = `Extract all job postings from this careers page. 
  For each job, provide the title, location (default to 'Remote' if not found), url (must be absolute), and description.`;
  const schema = {
    type: "object",
    properties: {
      jobs: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            location: { type: "string" },
            url: { type: "string" },
            description: { type: "string" }
          },
          required: ["title", "location", "url"]
        }
      }
    },
    required: ["jobs"]
  };

  const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${firecrawlKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      url: boardUrl,
      formats: [{ type: "json", prompt, schema }],
      waitFor: 10000
    }),
    signal: AbortSignal.timeout(300000) // 5 mins
  });

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 402 || /insufficient credits/i.test(errText)) {
      throw new FirecrawlCreditsExhaustedError(`Firecrawl credits exhausted: ${res.status} ${errText.slice(0, 200)}`);
    }
    if (res.status === 429) {
      throw new FirecrawlRateLimitedError(`Firecrawl rate limited: ${errText.slice(0, 200)}`);
    }
    throw new Error(`Firecrawl API error: ${res.status} ${errText}`);
  }

  const data = await res.json();
  if (!data.success || !data.data || !data.data.json) {
    throw new Error("Firecrawl API failed to extract data");
  }

  const jobsList = data.data.json.jobs || [];
  
  return jobsList.map((j: any) => ({
    title: j.title || "Job Opportunity",
    location: j.location || "Remote",
    url: j.url || boardUrl,
    posted_at: new Date().toISOString(),
    description: j.description || j.title || "",
    source: "firecrawl_extract"
  }));
};


/**
 * Zwayam career sites (<company>.openings.co), e.g. Rakuten India. The job list is an Angular
 * page whose cards have no links: a card opens its posting through window.open. Firecrawl runs a
 * script that clicks each card title and records the link it opens.
 *
 * The posting link ends with a 14-digit timestamp (YYYYMMDDHHMMSS), used as the posting date.
 */
export const zwayamStrategy: ScrapeStrategy = async (boardUrl, companyName) => {
  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  if (!firecrawlKey) {
    console.warn(`[Zwayam] Skipping ${companyName} - no FIRECRAWL_API_KEY provided.`);
    return [];
  }
  const parsed = new URL(boardUrl.startsWith("http") ? boardUrl : `https://${boardUrl}`);
  const root = `${parsed.origin}/`;
  // Postings live under /<tenant>/jobview/...; the tenant is the first path segment, else the subdomain.
  const tenant = parsed.pathname.split("/").filter(Boolean)[0] || parsed.hostname.split(".")[0];
  const base = `${root}${tenant}/`;

  const script = `(()=>{const out=[];let last=null;window.open=function(u){last=String(u);return null};const cards=[...document.querySelectorAll('lib-job')];for(const c of cards){last=null;const t=c.querySelector('mat-card-title');t&&t.click();const cols=[...c.querySelectorAll('.fw-bold')].map(e=>e.textContent.trim());const skills=[...c.querySelectorAll('.job-view-skillset li')].map(e=>e.textContent.trim());out.push({title:t?t.textContent.trim():'',experience:cols[0]||'',location:cols[1]||'',skills:skills,url:last?new URL(last,${JSON.stringify(base)}).href:null})}return JSON.stringify(out)})()`;

  const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { Authorization: `Bearer ${firecrawlKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      url: root,
      formats: ["markdown"],
      waitFor: 8000,
      actions: [{ type: "executeJavascript", script }],
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 402 || /insufficient credits/i.test(errText)) {
      throw new FirecrawlCreditsExhaustedError(`Firecrawl credits exhausted: ${res.status} ${errText.slice(0, 200)}`);
    }
    if (res.status === 429) throw new FirecrawlRateLimitedError(`Firecrawl rate limited: ${errText.slice(0, 200)}`);
    throw new Error(`Firecrawl Scrape API error: ${res.status} ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data.success) {
    throw new Error(`Firecrawl Scrape API failed: ${data?.code ?? "unknown"}: ${String(data?.error || "").slice(0, 140)}`);
  }
  const returned = data?.data?.actions?.javascriptReturns?.[0]?.value;
  if (typeof returned !== "string") throw new Error("Zwayam page returned no job list");

  type Card = { title: string; experience: string; location: string; skills: string[]; url: string | null };
  let cards: Card[] = [];
  try {
    cards = JSON.parse(returned);
  } catch {
    throw new Error("Zwayam job list was not valid JSON");
  }

  const jobs: ScrapedJob[] = [];
  for (const c of cards) {
    if (!c.title || !c.url) continue;
    // Slug ends with YYYYMMDDHHMMSS plus a couple of digits, e.g. ...-2026120914273374?id=5006180
    const stamp = c.url.match(/-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\d*(?:\?|$)/);
    const posted_at = stamp
      ? new Date(Date.UTC(+stamp[1], +stamp[2] - 1, +stamp[3], +stamp[4], +stamp[5], +stamp[6])).toISOString()
      : new Date().toISOString();
    jobs.push({
      title: c.title,
      location: c.location || "India",
      url: c.url,
      posted_at,
      description: [c.title, c.experience && `Experience: ${c.experience}`, c.skills?.length ? `Skills: ${c.skills.join(", ")}` : ""]
        .filter(Boolean)
        .join(". "),
      source: "zwayam_click_through",
    });
  }
  return jobs;
};

export const workdayStrategy: ScrapeStrategy = async (boardUrl, companyName) => {
  // Workday recently deployed Cloudflare WAF which blocks all node-fetch requests with 422/403.
  // We must fall back to the generic Firecrawl scraper which bypasses Cloudflare using real headless browsers.
  console.log(`  [WORKDAY] Fetch natively blocked by Cloudflare. Falling back to customStrategy for ${companyName}...`);
  return customStrategy(boardUrl, companyName);
};

export const oracleStrategy: ScrapeStrategy = async (boardUrl, companyName) => {
  console.log(`  [ORACLE CX API] Scraping job requisitions for ${companyName} from ${boardUrl}...`);
  try {
    const urlObj = new URL(boardUrl);
    const host = urlObj.origin;
    
    // Extract siteNumber from URL path if present (e.g. /sites/CX_1/requisitions or /sites/careers/job/...)
    const siteMatch = boardUrl.match(/\/sites\/([^/]+)/);
    const siteNumber = siteMatch ? siteMatch[1] : "careers";

    const apiUrl = `${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?finder=findReqs;siteNumber=${siteNumber}&expand=all&limit=100`;

    const res = await fetchWithHeaders(apiUrl, { signal: AbortSignal.timeout(30000) });
    if (res.ok) {
      const data = await res.json();
      const items = data.items || [];
      if (items.length > 0 && items[0].requisitionList && items[0].requisitionList.length > 0) {
        const reqs = items[0].requisitionList;
        console.log(`  [ORACLE CX API] Found ${reqs.length} direct job requisitions!`);
        return reqs.map((j: any) => {
          const jobId = j.Id || j.RequisitionId;
          const directUrl = `${host}/hcmUI/CandidateExperience/en/sites/${siteNumber}/job/${jobId}`;
          return {
            title: j.Title || "Job Opportunity",
            location: j.PrimaryLocation || j.PrimaryLocationCountry || "Remote",
            url: directUrl,
            posted_at: j.PostedDate ? new Date(j.PostedDate).toISOString() : new Date().toISOString(),
            description: j.Title || "",
            source: "oracle_cx_api"
          };
        });
      }
    }
  } catch (e: any) {
    console.error(`  [ORACLE CX API ERROR] ${e.message}`);
  }
  return customStrategy(boardUrl, companyName);
};

export const phenomStrategy: ScrapeStrategy = async (boardUrl, companyName) => {
  console.log(`  [PHENOM] Falling back to customStrategy for ${companyName} to fetch detailed locations...`);
  return customStrategy(boardUrl, companyName);
};

export const ibmStrategy: ScrapeStrategy = async (boardUrl, companyName) => {
  console.log(`  [IBM] BrassRing natively blocked. Falling back to customStrategy for ${companyName}...`);
  return customStrategy(boardUrl, companyName);
};

export const noneStrategy: ScrapeStrategy = async () => {
  return [];
};

export const amazonStrategy: ScrapeStrategy = async (boardUrl, companyName) => {
  const apiUrl = "https://www.amazon.jobs/en/search.json?loc_query=India&result_limit=100";
  try {
    const res = await fetchWithHeaders(apiUrl, { signal: AbortSignal.timeout(30000) });
    if (res.ok) {
      const data = await res.json();
      const jobs = data.jobs || [];
      if (jobs.length > 0) {
        return jobs.map((j: any) => ({
          title: j.title || "Job Opportunity",
          location: j.location_name || j.city || "India",
          url: j.job_path ? `https://www.amazon.jobs${j.job_path}` : (j.url || boardUrl),
          posted_at: j.posted_date ? new Date(j.posted_date).toISOString() : new Date().toISOString(),
          description: stripHtml(j.description || j.basic_qualifications || j.title),
          source: "amazon_api",
        }));
      }
    }
  } catch (e: any) {
    console.log(`  [AMAZON] REST API error (${e.message}). Falling back to customStrategy...`);
  }
  return customStrategy(boardUrl || "https://www.amazon.jobs/en/search?loc_query=India", companyName);
};

export const STRATEGIES: Record<string, ScrapeStrategy> = {
  greenhouse: greenhouseStrategy,
  lever: leverStrategy,
  ashby: ashbyStrategy,
  smartrecruiters: smartrecruitersStrategy,
  workable: workableStrategy,
  breezy: breezyStrategy,
  recruitee: recruiteeStrategy,
  successfactors_sitemap: successfactorsSitemapStrategy,
  workday: workdayStrategy,
  custom: customStrategy,
  zwayam: zwayamStrategy,
  none: noneStrategy,
  oracle: oracleStrategy,
  phenom: phenomStrategy,
  ibm: ibmStrategy,
  amazon: amazonStrategy,
  eightfold: customStrategy,
  icims: customStrategy,
  successfactors: customStrategy,
  myworkdayjobs: workdayStrategy
};

export const eightfoldStrategy: ScrapeStrategy = customStrategy;
export const icimsStrategy: ScrapeStrategy = customStrategy;
export const successfactorsStrategy: ScrapeStrategy = customStrategy;
