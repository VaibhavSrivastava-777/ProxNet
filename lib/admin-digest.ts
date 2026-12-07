import { SupabaseClient } from "@supabase/supabase-js";
import { isValidEnterprise, normalizeCompanyName } from "./competitors/discover-competitors";

export interface DailyDigestReport {
  dateStr: string; // e.g., "Tuesday, Sep 22, 2026"
  period: {
    startIstIso: string;
    endIstIso: string;
    startUtcIso: string;
    endUtcIso: string;
  };
  network: {
    totalCompanies: number; // companies with at least one ProxNet member
    newCompanies: number;
    newCompanyNames: string[];
    companiesWithLiveJobs: number;
  };
  members: {
    newSignups: number;
    newSignupList: Array<{ name: string; title: string; company: string }>;
  };
  jobs: {
    addedYesterday: number; // postings first stored yesterday, ProxNet companies only
    topCompanies: Array<{ company: string; count: number }>;
    scraperFailures: Array<{ company: string; provider: string; notes: string }>;
  };
  referrals: {
    threadsStarted: number;
    messagesSent: number;
    stalledThreads: Array<{ company: string; role: string; waitingHours: number }>;
  };
  jobAnalyses: {
    total: number; // analyses run yesterday for ProxNet companies
    companies: Array<{ company: string; analyses: number; users: number }>;
  };
}

/**
 * Calculates start and end timestamps for the previous calendar day in IST (UTC+05:30)
 */
export function getPreviousDayIstBounds(referenceDate = new Date()): {
  dateStr: string;
  startIstIso: string;
  endIstIso: string;
  startUtcIso: string;
  endUtcIso: string;
} {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(referenceDate.getTime() + istOffsetMs);

  // Yesterday in IST
  const yesterdayIst = new Date(nowIst);
  yesterdayIst.setUTCDate(yesterdayIst.getUTCDate() - 1);

  const yYear = yesterdayIst.getUTCFullYear();
  const yMonth = yesterdayIst.getUTCMonth();
  const yDate = yesterdayIst.getUTCDate();

  // 00:00:00.000 IST
  const startUtc = new Date(Date.UTC(yYear, yMonth, yDate, 0, 0, 0, 0) - istOffsetMs);
  // 23:59:59.999 IST
  const endUtc = new Date(Date.UTC(yYear, yMonth, yDate, 23, 59, 59, 999) - istOffsetMs);

  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dateStr = `${dayNames[yesterdayIst.getUTCDay()]}, ${monthNames[yMonth]} ${yDate}, ${yYear}`;

  return {
    dateStr,
    startIstIso: new Date(Date.UTC(yYear, yMonth, yDate, 0, 0, 0, 0)).toISOString().replace("Z", "+05:30"),
    endIstIso: new Date(Date.UTC(yYear, yMonth, yDate, 23, 59, 59, 999)).toISOString().replace("Z", "+05:30"),
    startUtcIso: startUtc.toISOString(),
    endUtcIso: endUtc.toISOString(),
  };
}

/**
 * Gathers the previous day's metrics for ProxNet companies and referrals only.
 * Competitor, wallet, notification and moderation counts are intentionally excluded.
 */
export async function generateDailyAdminDigestData(
  supabase: SupabaseClient,
  referenceDate = new Date()
): Promise<DailyDigestReport> {
  const bounds = getPreviousDayIstBounds(referenceDate);
  const { startUtcIso, endUtcIso } = bounds;

  // 1. MEMBERS & NETWORK COMPANIES
  const { data: allUsers } = await supabase
    .from("users")
    .select("id, full_name, company, job_title, created_at")
    .eq("is_active", true);

  const activeUsers = allUsers || [];
  const networkCompaniesMap = new Map<string, string>(); // key -> display name
  for (const u of activeUsers) {
    const raw = u.company?.trim();
    if (raw && isValidEnterprise(raw)) {
      const key = normalizeCompanyName(raw);
      if (!networkCompaniesMap.has(key)) networkCompaniesMap.set(key, raw);
    }
  }
  const networkKeys = new Set(networkCompaniesMap.keys());

  const priorCompanyKeys = new Set(
    activeUsers
      .filter((u) => u.created_at < startUtcIso)
      .map((u) => normalizeCompanyName(u.company || ""))
      .filter((c) => isValidEnterprise(c))
  );
  const newCompanyNames: string[] = [];
  for (const u of activeUsers) {
    const key = normalizeCompanyName(u.company || "");
    if (key && isValidEnterprise(key) && !priorCompanyKeys.has(key)) {
      if (u.created_at >= startUtcIso && u.created_at <= endUtcIso) {
        newCompanyNames.push(u.company!.trim());
        priorCompanyKeys.add(key);
      }
    }
  }

  const signupsYesterday = activeUsers.filter(
    (u) => u.created_at >= startUtcIso && u.created_at <= endUtcIso
  );

  // 2. JOBS (ProxNet companies only)
  const { data: jobsYesterdayRaw } = await supabase
    .from("scraped_jobs")
    .select("company, created_at")
    .gte("created_at", startUtcIso)
    .lte("created_at", endUtcIso);

  const jobsYesterday = (jobsYesterdayRaw || []).filter(
    (j) => j.company && networkKeys.has(normalizeCompanyName(j.company))
  );

  const jobsCountByCompany: Record<string, number> = {};
  for (const j of jobsYesterday) {
    jobsCountByCompany[j.company] = (jobsCountByCompany[j.company] || 0) + 1;
  }
  const topCompanies = Object.entries(jobsCountByCompany)
    .map(([company, count]) => ({ company, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const { data: allJobCompanies } = await supabase.from("scraped_jobs").select("company");
  const companiesWithLiveJobs = new Set(
    (allJobCompanies || [])
      .map((j) => normalizeCompanyName(j.company || ""))
      .filter((k) => k && networkKeys.has(k))
  ).size;

  // 3. SCRAPER FAILURES (ProxNet companies only)
  const { data: atsConfigs } = await supabase
    .from("company_ats_config")
    .select("company_name, provider, scrape_notes");
  const scraperFailures = (atsConfigs || [])
    .filter((c) => networkKeys.has(normalizeCompanyName(c.company_name || "")))
    .filter((c) => {
      const notes = (c.scrape_notes || "").toLowerCase();
      return notes.includes("fail") || notes.includes("error") || c.provider === "error";
    })
    .map((c) => ({
      company: c.company_name as string,
      provider: c.provider as string,
      notes: (c.scrape_notes || "").slice(0, 100),
    }));

  // 4. REFERRALS
  const { data: threadsYesterday } = await supabase
    .from("job_threads")
    .select("id")
    .gte("created_at", startUtcIso)
    .lte("created_at", endUtcIso);

  const { data: messagesYesterday } = await supabase
    .from("job_messages")
    .select("id")
    .gte("created_at", startUtcIso)
    .lte("created_at", endUtcIso);

  // Stalled: active thread, only the initial message, waiting 24h to 300h with no reply
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const threeHundredHoursAgo = new Date(Date.now() - 300 * 60 * 60 * 1000).toISOString();
  const { data: olderActiveThreads } = await supabase
    .from("job_threads")
    .select("id, post_id")
    .eq("status", "active")
    .lte("created_at", twentyFourHoursAgo)
    .gte("created_at", threeHundredHoursAgo)
    .limit(20);

  const stalledThreads: Array<{ company: string; role: string; waitingHours: number }> = [];
  for (const ot of olderActiveThreads || []) {
    const { data: msgs } = await supabase
      .from("job_messages")
      .select("created_at")
      .eq("thread_id", ot.id)
      .order("created_at", { ascending: true });

    if (msgs && msgs.length === 1) {
      const waitingHours = Math.round((Date.now() - new Date(msgs[0].created_at).getTime()) / (1000 * 60 * 60));
      let company = "Company";
      let role = "Role";
      if (ot.post_id) {
        const { data: p } = await supabase
          .from("job_posts")
          .select("company, role")
          .eq("id", ot.post_id)
          .maybeSingle();
        if (p) {
          company = p.company || company;
          role = p.role || role;
        }
      }
      stalledThreads.push({ company, role, waitingHours });
    }
  }

  // 5. JOB ANALYSES (ProxNet companies only, previous IST day)
  const { data: analysesRaw } = await supabase
    .from("job_analyses")
    .select("company, company_key, user_id")
    .gte("created_at", startUtcIso)
    .lte("created_at", endUtcIso)
    .limit(10000);

  const analysisAgg = new Map<string, { company: string; analyses: number; users: Set<string> }>();
  for (const r of analysesRaw || []) {
    const name = ((r.company as string | null) ?? "").trim();
    if (!name || !networkKeys.has(normalizeCompanyName(name))) continue;
    const key = r.company_key as string;
    const agg = analysisAgg.get(key) ?? { company: name, analyses: 0, users: new Set<string>() };
    agg.analyses += 1;
    agg.users.add(r.user_id as string);
    analysisAgg.set(key, agg);
  }
  const analysisCompanies = Array.from(analysisAgg.values())
    .map((a) => ({ company: a.company, analyses: a.analyses, users: a.users.size }))
    .sort((a, b) => b.analyses - a.analyses);

  return {
    dateStr: bounds.dateStr,
    period: bounds,
    network: {
      totalCompanies: networkCompaniesMap.size,
      newCompanies: newCompanyNames.length,
      newCompanyNames,
      companiesWithLiveJobs,
    },
    members: {
      newSignups: signupsYesterday.length,
      newSignupList: signupsYesterday.map((u) => ({
        name: u.full_name || "Member",
        title: u.job_title || "",
        company: u.company || "",
      })),
    },
    jobs: {
      addedYesterday: jobsYesterday.length,
      topCompanies,
      scraperFailures: scraperFailures.slice(0, 8),
    },
    referrals: {
      threadsStarted: threadsYesterday?.length || 0,
      messagesSent: messagesYesterday?.length || 0,
      stalledThreads: stalledThreads.slice(0, 5),
    },
    jobAnalyses: {
      total: analysisCompanies.reduce((n, c) => n + c.analyses, 0),
      companies: analysisCompanies.slice(0, 10),
    },
  };
}
