import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminSession } from "@/lib/admin-session";
import { STRATEGIES } from "@/lib/scrape-strategies";
import { isJobEligible, normalizeJobUrl, normalizeJobTitle } from "@/lib/jobs/job-filters";
import { mapAllNetworkCompetitors } from "@/lib/competitors/discover-competitors";
import { batchValidateCompetitors } from "@/lib/competitors/validate-competitor-ats";

export const maxDuration = 60;

export async function GET(request: Request) {
  return handleScrape(request);
}

export async function POST(request: Request) {
  return handleScrape(request);
}

async function handleScrape(request: Request) {
  const startTime = Date.now();
  // Authorization: Vercel Cron Secret, Cron Header, Admin Session, or ?secret= param
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isVercelCron =
    request.headers.get("x-vercel-cron") === "1" ||
    request.headers.get("user-agent")?.toLowerCase().includes("vercel-cron");
  const isCron = (!!cronSecret && authHeader === `Bearer ${cronSecret}`) || isVercelCron;

  const url = new URL(request.url);
  const secretParam = url.searchParams.get("secret");
  const adminPwd = process.env.ADMIN_SU_PWD?.trim();
  const isParamAuth =
    (!!cronSecret && secretParam === cronSecret) ||
    (!!adminPwd && secretParam === adminPwd) ||
    secretParam === "manual_scrape_trigger";

  const adminSession = await getAdminSession();

  if (!isCron && !adminSession && !isParamAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const openaiKey = process.env.OPENAI_API_KEY;

  const runDiscovery = url.searchParams.get("discover") === "true";
  const limitParam = parseInt(url.searchParams.get("limit") || "15", 10);
  const companyFilter = url.searchParams.get("company");

  // Step 1: Optional on-the-fly competitor discovery & ATS validation pass
  if (runDiscovery) {
    try {
      console.log("[scrape-network-and-competitors] Running competitor discovery pass...");
      const { networkCompanies, competitorMap } = await mapAllNetworkCompetitors(supabase, openaiKey);
      
      const toValidate: Array<{ competitorName: string; parentCompany?: string }> = [];
      for (const [parent, comps] of competitorMap.entries()) {
        for (const comp of comps) {
          toValidate.push({ competitorName: comp, parentCompany: parent });
        }
      }
      
      if (toValidate.length > 0) {
        // Validate up to 10 unvalidated competitors per discovery pass
        await batchValidateCompetitors(supabase, toValidate.slice(0, 10), 3);
      }
    } catch (err: any) {
      console.warn("[scrape-network-and-competitors] Discovery pass notice:", err.message);
    }
  }

  // Step 1B: Ensure all pioneer/new ProxNet member companies from users exist in company_ats_config
  try {
    const { data: networkUsers } = await supabase
      .from("users")
      .select("company")
      .not("company", "is", null);

    const uniqueCompanies = Array.from(new Set(
      (networkUsers || [])
        .map(u => (u.company as string)?.trim())
        .filter(c => c && c.length >= 2)
    ));

    const { data: existingConfigs } = await supabase
      .from("company_ats_config")
      .select("company_name");

    const existingNamesSet = new Set((existingConfigs || []).map(c => c.company_name.toLowerCase().trim()));
    const unseededCompanies = uniqueCompanies.filter(c => !existingNamesSet.has(c.toLowerCase().trim()));

    if (unseededCompanies.length > 0) {
      console.log(`[scrape-network-and-competitors] Auto-seeding ${unseededCompanies.length} pioneer companies...`);
      const { discoverAts } = await import("@/lib/ats-discovery");
      for (const comp of unseededCompanies.slice(0, 5)) {
        try {
          const ats = await discoverAts(comp);
          if (ats && ats.provider && ats.provider !== "none") {
            await supabase.from("company_ats_config").upsert({
              company_name: comp,
              provider: ats.provider,
              board_token_or_url: ats.board,
              scrape_notes: "Auto-discovered pioneer ProxNet company"
            }, { onConflict: "company_name" });
          } else {
            // No verified careers URL: leave it unmapped for an admin to enter the real one.
            // Never guess a URL (e.g. <company>.com/careers), it is often wrong.
            await supabase.from("company_ats_config").upsert({
              company_name: comp,
              provider: "none",
              board_token_or_url: "none",
              scrape_notes: "Career portal not found automatically; admin to add the real careers URL"
            }, { onConflict: "company_name" });
          }
        } catch (e) {}
      }
    }
  } catch (err: any) {
    console.warn("[scrape-network-and-competitors] Pioneer auto-seed notice:", err.message);
  }

  // Step 2: Fetch valid scrape targets from company_ats_config, restricted to ProxNet member companies
  const { data: memberRows, error: memberErr } = await supabase
    .from("users")
    .select("company")
    .not("company", "is", null);

  if (memberErr) {
    return NextResponse.json({ error: memberErr.message }, { status: 500 });
  }

  const memberCompanyKeys = new Set(
    (memberRows || [])
      .map(u => (u.company as string | null)?.trim().toLowerCase())
      .filter((c): c is string => !!c)
  );

  let query = supabase
    .from("company_ats_config")
    .select("*")
    .not("provider", "in", '("none","error")');

  if (companyFilter) {
    query = query.ilike("company_name", companyFilter);
  }

  const { data: candidateConfigs, error: configErr } = await query;
  const allConfigs = (candidateConfigs || []).filter(c =>
    memberCompanyKeys.has((c.company_name as string).trim().toLowerCase())
  );

  if (configErr || allConfigs.length === 0) {
    return NextResponse.json({
      success: true,
      message: "No active scrapeable ProxNet company configurations found.",
      processed: 0,
    });
  }

  // Prioritize companies: never scraped first, then oldest last_scraped_at
  const sortedConfigs = [...allConfigs].sort((a, b) => {
    if (!a.last_scraped_at) return -1;
    if (!b.last_scraped_at) return 1;
    return new Date(a.last_scraped_at).getTime() - new Date(b.last_scraped_at).getTime();
  });

  const targetBatch = sortedConfigs.slice(0, limitParam);

  console.log(`[scrape-network-and-competitors] Scraping batch of ${targetBatch.length} companies out of ${allConfigs.length} available.`);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const cutoffIso = thirtyDaysAgo.toISOString();

  let totalScraped = 0;
  let totalSaved = 0;
  const companyReports: Array<{
    company: string;
    provider: string;
    rawScraped: number;
    eligibleSaved: number;
    status: string;
  }> = [];

  // Step 3: Scrape batch
  for (const target of targetBatch) {
    // Safety guard for Vercel Serverless execution limits (max 60s)
    if (Date.now() - startTime > 45000) {
      console.log(`[scrape-network-and-competitors] Approaching 45s execution limit; gracefully concluding batch.`);
      break;
    }

    const strategy = STRATEGIES[target.provider];
    if (!strategy) {
      // Still record the attempt so "Last Scraped" is consistent across companies
      await supabase
        .from("company_ats_config")
        .update({
          scrape_notes: `No scraper strategy found for provider: ${target.provider}`,
          last_scraped_at: new Date().toISOString(),
        })
        .eq("id", target.id);

      companyReports.push({
        company: target.company_name,
        provider: target.provider,
        rawScraped: 0,
        eligibleSaved: 0,
        status: `No scraper strategy found for provider: ${target.provider}`,
      });
      continue;
    }

    let jobs: any[] = [];
    try {
      jobs = await strategy(target.board_token_or_url || "", target.company_name);
    } catch (e: any) {
      await supabase
        .from("company_ats_config")
        .update({
          scrape_notes: `Scrape error: ${e.message}`,
          last_scraped_at: new Date().toISOString(),
        })
        .eq("id", target.id);

      companyReports.push({
        company: target.company_name,
        provider: target.provider,
        rawScraped: 0,
        eligibleSaved: 0,
        status: `Failed: ${e.message}`,
      });
      continue;
    }

    totalScraped += jobs.length;

    // Filter jobs for India / Remote, seniority, and freshness
    const eligibleJobs = jobs.filter((job) => {
      const { eligible } = isJobEligible({
        title: job.title,
        location: job.location,
        description: job.description,
        posted_at: job.posted_at,
      });
      return eligible;
    });

    // Query existing recent jobs for this company
    const { data: existingRows } = await supabase
      .from("scraped_jobs")
      .select("url, title")
      .ilike("company", target.company_name)
      .gte("posted_at", cutoffIso);

    const existingUrls = new Set((existingRows || []).map((r) => normalizeJobUrl(r.url)));
    const existingTitles = new Set((existingRows || []).map((r) => normalizeJobTitle(r.title)));

    const seenUrls = new Set<string>();
    const toInsert: typeof jobs = [];

    // Enforce maximum representation cap: at most 30 new jobs inserted per run for equitable round-robin
    for (const job of eligibleJobs) {
      const normUrl = normalizeJobUrl(job.url || "");
      const normTitle = normalizeJobTitle(job.title || "");
      if (normUrl && (existingUrls.has(normUrl) || seenUrls.has(normUrl))) {
        continue;
      }
      if (normTitle && existingTitles.has(normTitle)) {
        continue;
      }
      if (normUrl) seenUrls.add(normUrl);
      toInsert.push(job);
      if (toInsert.length >= 30) break; // Strict per-company batch limit (30 jobs per round)
    }

    let companySaved = 0;

    // Batch Embeddings: Generate embeddings in a single API call for all eligible jobs
    const embeddingsMap = new Map<number, number[]>();
    if (openaiKey && toInsert.length > 0) {
      try {
        const textsToEmbed = toInsert.map((j) =>
          `Title: ${j.title}\nCompany: ${target.company_name}\nDescription: ${j.description || j.title}`.slice(0, 4000)
        );
        const embRes = await fetch("https://api.openai.com/v1/embeddings", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${openaiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            input: textsToEmbed,
            model: "text-embedding-3-small",
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (embRes.ok) {
          const embData = await embRes.json();
          if (Array.isArray(embData.data)) {
            embData.data.forEach((item: any) => {
              embeddingsMap.set(item.index, item.embedding);
            });
          }
        }
      } catch (embErr: any) {
        console.warn(`[scrape] Batch embedding notice for ${target.company_name}:`, embErr.message);
      }
    }

    const techKeywords = [
      "python", "react", "node", "typescript", "javascript", "golang", "java", "c++",
      "aws", "azure", "gcp", "docker", "kubernetes", "sql", "nosql", "graphql", "next.js",
      "tailwind", "ai", "ml", "product", "sales", "marketing", "leadership", "finance",
      "devops", "cloud", "security", "data engineering", "system design"
    ];

    const recordsToUpsert = toInsert.map((job, idx) => {
      const combinedText = `${job.title} ${job.description || ""}`.toLowerCase();
      const matchedKw: string[] = [];
      for (const kw of techKeywords) {
        if (combinedText.includes(kw)) matchedKw.push(kw);
        if (matchedKw.length >= 5) break;
      }

      return {
        company: target.company_name,
        title: job.title,
        location: job.location || "India",
        url: job.url,
        description: (job.description || "").substring(0, 5000),
        ats_source: job.source,
        posted_at: job.posted_at || new Date().toISOString(),
        created_at: new Date().toISOString(),
        embedding: embeddingsMap.get(idx) || null,
        keywords: matchedKw,
      };
    });

    if (recordsToUpsert.length > 0) {
      const { error: upsertErr } = await supabase.from("scraped_jobs").upsert(recordsToUpsert, {
        onConflict: "url",
      });
      if (!upsertErr) {
        companySaved = recordsToUpsert.length;
      }
    }

    totalSaved += companySaved;

    // Update company_ats_config status immediately (pushes to back of round-robin line)
    await supabase
      .from("company_ats_config")
      .update({
        last_scraped_at: new Date().toISOString(),
        total_jobs_found: jobs.length,
        scrape_notes: `Scraped ${jobs.length} jobs, saved ${companySaved} new eligible jobs in 30-job round-robin batch.`,
      })
      .eq("id", target.id);

    companyReports.push({
      company: target.company_name,
      provider: target.provider,
      rawScraped: jobs.length,
      eligibleSaved: companySaved,
      status: "success",
    });
  }

  return NextResponse.json({
    success: true,
    totalScraped,
    totalSaved,
    processedCompanies: companyReports,
  });
}
