import { ScrapedJob } from "./scrape-strategies";
import { parsePostedDate } from "./jobs/posted-date";

// A page with 25+ jobs is a long answer: 30 seconds was not enough for EY and IBM.
// Website routes on Vercel are cut off after 60 seconds, so they keep the short limit and a single try.
const ON_VERCEL = !!process.env.VERCEL;
const AI_TIMEOUT_MS = ON_VERCEL ? 30_000 : 120_000;
const AI_ATTEMPTS = ON_VERCEL ? 1 : 2;

/** Sends the request, trying once more after a timeout, network error, rate limit or server error. */
async function askAi(openaiKey: string, body: string): Promise<string> {
  let problem = "";
  for (let attempt = 1; attempt <= AI_ATTEMPTS; attempt++) {
    if (attempt > 1) await new Promise((r) => setTimeout(r, 3000));
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
        body,
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
      if (res.ok) return (await res.json()).choices[0].message.content;
      problem = `OpenAI returned ${res.status}`;
      if (res.status !== 429 && res.status < 500) break;
    } catch (err) {
      problem =
        err instanceof Error && err.name === "TimeoutError"
          ? `no answer from OpenAI within ${AI_TIMEOUT_MS / 1000}s`
          : err instanceof Error ? err.message : "unknown error";
    }
    console.warn(`  [LLM] Attempt ${attempt}/${AI_ATTEMPTS} failed: ${problem}`);
  }
  throw new Error(`Page loaded, but AI could not read the job list: ${problem}`);
}

export async function extractJobsFromMarkdown(
  markdown: string,
  boardUrl: string,
  openaiKey: string
): Promise<ScrapedJob[]> {
  if (!markdown || markdown.trim() === "") return [];

  // Truncate markdown to avoid token limits (first 30k chars is usually enough for 20-50 jobs)
  const truncatedMarkdown = markdown.substring(0, 30000);

  const prompt = `
You are a precise JSON extractor. Extract job postings from the following markdown text scraped from a career page.
For each job, extract:
- title
- location (if not found, use "Remote")
- url (resolve relative URLs using base: ${boardUrl})

Include "posted" ONLY when the page shows a posting date or age for that job (copy it as written, e.g. "Posted 3 days ago" or "2026-12-01"); omit it otherwise. Never guess.
Respond ONLY with a JSON object containing a "jobs" array of objects. Do not include markdown formatting or backticks.
Example:
{
  "jobs": [
    {"title": "Software Engineer", "location": "Bengaluru, India", "url": "https://example.com/job/1", "posted": "3 days ago"}
  ]
}

Markdown to parse:
---
${truncatedMarkdown}
---
`;

  const content = await askAi(
    openaiKey,
    JSON.stringify({
      model: "gpt-4o-mini", // fast and cheap
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
      response_format: { type: "json_object" },
    })
  );

  try {
    const parsed = JSON.parse(content);
    let jobs = [];
    if (Array.isArray(parsed)) {
      jobs = parsed;
    } else if (parsed.jobs && Array.isArray(parsed.jobs)) {
      jobs = parsed.jobs;
    } else {
      const values = Object.values(parsed);
      for (const v of values) {
        if (Array.isArray(v)) {
          jobs = v;
          break;
        }
      }
    }

    if (jobs.length === 0) {
      console.warn(`[LLM] Extracted 0 jobs. Markdown preview (first 200 chars): ${markdown.substring(0, 200).replace(/\n/g, ' ')}`);
    }

    return jobs.map((j: any) => ({
      title: j.title || "Unknown",
      location: j.location || "Remote",
      url: j.url || boardUrl,
      // No visible date => empty. Such postings are rejected.
      posted_at: parsePostedDate(j.posted) || "",
      description: j.title || "",
      source: "firecrawl_markdown_llm"
    }));
  } catch (e) {
    console.error("Failed to parse OpenAI response:", content);
    return [];
  }
}
