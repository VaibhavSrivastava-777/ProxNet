import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

const REPORT_TO = "proxnet.connect@gmail.com";
const RETENTION_DAYS = 90;

/**
 * End of day: email which companies were analysed in the last 24 hours.
 * Counts and company names only; no names, emails or resume details.
 * Also deletes analysis results older than the retention period.
 */
export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}

async function handle(request: Request) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isVercelCron =
    request.headers.get("x-vercel-cron") === "1" ||
    request.headers.get("user-agent")?.toLowerCase().includes("vercel-cron");
  const isCron = (!!cronSecret && authHeader === `Bearer ${cronSecret}`) || isVercelCron;
  if (!isCron) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) return NextResponse.json({ error: "Missing RESEND_API_KEY" }, { status: 500 });

  const supabase = createAdminClient();
  const now = Date.now();
  const since = new Date(now - 24 * 60 * 60 * 1000).toISOString();

  const { data: rows, error } = await supabase
    .from("job_analyses")
    .select("company, company_key, job_title, insider_count, user_id")
    .gte("created_at", since)
    .limit(10000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  type Agg = { company: string; analyses: number; users: Set<string>; titles: Set<string>; noInsider: number };
  const byCompany = new Map<string, Agg>();
  for (const r of rows ?? []) {
    const key = r.company_key as string;
    const agg = byCompany.get(key) ?? { company: r.company as string, analyses: 0, users: new Set(), titles: new Set(), noInsider: 0 };
    agg.analyses += 1;
    agg.users.add(r.user_id as string);
    if (r.job_title) agg.titles.add(r.job_title as string);
    if ((r.insider_count as number) === 0) agg.noInsider += 1;
    byCompany.set(key, agg);
  }

  const companies = Array.from(byCompany.values()).sort((a, b) => b.analyses - a.analyses);
  const totalAnalyses = companies.reduce((n, c) => n + c.analyses, 0);
  const day = new Date(now).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

  const rowsHtml = companies
    .map(
      (c) => `<tr>
  <td style="padding:8px;border-bottom:1px solid #eee;"><strong>${esc(c.company)}</strong></td>
  <td style="padding:8px;border-bottom:1px solid #eee;">${c.analyses}</td>
  <td style="padding:8px;border-bottom:1px solid #eee;">${c.users.size}</td>
  <td style="padding:8px;border-bottom:1px solid #eee;">${c.noInsider}</td>
  <td style="padding:8px;border-bottom:1px solid #eee;">${esc(Array.from(c.titles).slice(0, 5).join(", ") || "-")}</td>
</tr>`
    )
    .join("");

  const html = `<div style="font-family:Arial,sans-serif;color:#191919;">
  <h2 style="margin:0 0 4px;">Daily job analysis report</h2>
  <p style="margin:0 0 16px;color:#666;">${esc(day)} (IST). Last 24 hours.</p>
  <p><strong>${totalAnalyses}</strong> analyses across <strong>${companies.length}</strong> companies.</p>
  ${
    companies.length === 0
      ? "<p>No job analyses in the last 24 hours.</p>"
      : `<table style="border-collapse:collapse;width:100%;font-size:14px;">
    <thead><tr style="text-align:left;background:#f5f5f5;">
      <th style="padding:8px;">Company</th><th style="padding:8px;">Analyses</th><th style="padding:8px;">Users</th><th style="padding:8px;">No insider yet</th><th style="padding:8px;">Roles analysed</th>
    </tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>`
  }
</div>`;

  const text =
    `Daily job analysis report, ${day} (IST), last 24 hours.\n` +
    `${totalAnalyses} analyses across ${companies.length} companies.\n\n` +
    (companies.length === 0
      ? "No job analyses in the last 24 hours.\n"
      : companies
          .map((c) => `- ${c.company}: ${c.analyses} analyses, ${c.users.size} users, ${c.noInsider} with no insider yet`)
          .join("\n") + "\n");

  const fromEmail = process.env.RESEND_FROM_EMAIL || "notifications@proxnet.in";
  const sendRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `ProxNet <${fromEmail}>`,
      to: [REPORT_TO],
      subject: `ProxNet job analysis report: ${totalAnalyses} analyses, ${companies.length} companies (${day})`,
      html,
      text,
    }),
  });
  const sendData = await sendRes.json().catch(() => ({}));

  // Retention: analysis results are deleted after RETENTION_DAYS.
  const cutoff = new Date(now - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { error: purgeErr } = await supabase.from("job_analyses").delete().lt("created_at", cutoff);

  return NextResponse.json({
    sent: sendRes.ok,
    resend: sendData,
    analyses: totalAnalyses,
    companies: companies.length,
    purgeError: purgeErr?.message ?? null,
  });
}
