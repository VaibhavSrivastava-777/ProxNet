import { DailyDigestReport } from "../admin-digest";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

const sectionTitle = (t: string) =>
  `<div style="font-size:12px;font-weight:700;color:#334155;text-transform:uppercase;letter-spacing:0.5px;margin:24px 0 8px;">${t}</div>`;

const emptyLine = (t: string) =>
  `<div style="font-size:13px;color:#64748b;">${t}</div>`;

const kpi = (label: string, value: number, sub: string) => `
  <td width="25%" style="text-align:center;padding:0 6px;">
    <div style="color:#64748b;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">${label}</div>
    <div style="color:#0f172a;font-size:22px;font-weight:800;margin-top:4px;">${value}</div>
    <div style="color:#64748b;font-size:11px;margin-top:2px;">${sub}</div>
  </td>`;

/**
 * Combined morning email for the ProxNet team: member companies, referrals, job ingestion,
 * job analyses and scraper failures. ProxNet member companies only.
 */
export function buildDailyDigestEmailHtml(report: DailyDigestReport): { subject: string; html: string } {
  const { dateStr, network, members, jobs, referrals, jobAnalyses } = report;
  const subject = `ProxNet Daily Pulse: ${dateStr}`;

  const signupRows = members.newSignupList.length
    ? members.newSignupList
        .slice(0, 10)
        .map(
          (s) => `<tr>
            <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:600;color:#0f172a;">${esc(s.name)}</td>
            <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#475569;">${esc([s.title, s.company].filter(Boolean).join(" at "))}</td>
          </tr>`
        )
        .join("")
    : "";

  const topRows = jobs.topCompanies.length
    ? jobs.topCompanies
        .map(
          (c) => `<tr>
            <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${esc(c.company)}</td>
            <td align="right" style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:#0A66C2;">${c.count}</td>
          </tr>`
        )
        .join("")
    : "";

  const stalledRows = referrals.stalledThreads
    .map(
      (t) => `<tr>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${esc(t.role)} at <strong>${esc(t.company)}</strong></td>
        <td align="right" style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:12px;font-weight:700;color:#dc2626;">${t.waitingHours}h waiting</td>
      </tr>`
    )
    .join("");

  const failureRows = jobs.scraperFailures
    .map(
      (f) => `<tr>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${esc(f.company)} <span style="color:#64748b;">(${esc(f.provider)})</span></td>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:12px;color:#b91c1c;">${esc(f.notes)}</td>
      </tr>`
    )
    .join("");

  const analysisRows = jobAnalyses.companies
    .map(
      (c) => `<tr>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${esc(c.company)}</td>
        <td align="right" style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${c.analyses}</td>
        <td align="right" style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#475569;">${c.users}</td>
      </tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:640px;background:#ffffff;border-radius:12px;overflow:hidden;">
        <tr><td style="background:#0f172a;padding:24px 24px;">
          <div style="color:#ffffff;font-size:22px;font-weight:800;">ProxNet Daily Pulse</div>
          <div style="color:#94a3b8;font-size:13px;margin-top:4px;">${esc(dateStr)} (previous day, IST)</div>
        </td></tr>

        <tr><td style="background:#f8fafc;padding:18px 18px;border-bottom:1px solid #e2e8f0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
            ${kpi("Member companies", network.totalCompanies, `+${network.newCompanies} new`)}
            ${kpi("New members", members.newSignups, "joined yesterday")}
            ${kpi("Jobs added", jobs.addedYesterday, `${network.companiesWithLiveJobs} companies with jobs`)}
            ${kpi("Referral requests", referrals.threadsStarted, `${referrals.messagesSent} messages`)}
          </tr></table>
        </td></tr>

        <tr><td style="padding:8px 24px 24px;">
          ${sectionTitle("New members")}
          ${
            signupRows
              ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${signupRows}</table>`
              : emptyLine("No new members yesterday.")
          }

          ${
            network.newCompanyNames.length
              ? `${sectionTitle("New member companies")}
                 <div style="font-size:13px;color:#0f172a;">${network.newCompanyNames.map(esc).join(", ")}</div>`
              : ""
          }

          ${sectionTitle("Jobs added (ProxNet companies)")}
          ${
            topRows
              ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${topRows}</table>`
              : emptyLine("No new postings from ProxNet companies yesterday.")
          }

          ${sectionTitle("Job analyses (ProxNet companies)")}
          ${
            analysisRows
              ? `<div style="font-size:12px;color:#64748b;margin-bottom:6px;">${jobAnalyses.total} analyses across ${jobAnalyses.companies.length} companies</div>
                 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                   <tr><th align="left" style="font-size:11px;color:#64748b;font-weight:600;padding-bottom:4px;">Company</th><th align="right" style="font-size:11px;color:#64748b;font-weight:600;padding-bottom:4px;">Analyses</th><th align="right" style="font-size:11px;color:#64748b;font-weight:600;padding-bottom:4px;">Users</th></tr>
                   ${analysisRows}
                 </table>`
              : emptyLine("No job analyses for ProxNet companies yesterday.")
          }

          ${sectionTitle("Needs attention")}
          ${
            stalledRows
              ? `<div style="font-size:12px;color:#64748b;margin-bottom:6px;">Referral requests waiting on a reply:</div>
                 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${stalledRows}</table>`
              : emptyLine("No referral requests waiting on a reply.")
          }
          ${
            failureRows
              ? `<div style="font-size:12px;color:#64748b;margin:14px 0 6px;">Scraper failures for ProxNet companies:</div>
                 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${failureRows}</table>`
              : ""
          }

          <div style="margin-top:28px;text-align:center;">
            <a href="https://www.proxnet.in/admin" style="display:inline-block;background:#0A66C2;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:8px;">Open admin console</a>
          </div>
        </td></tr>

        <tr><td style="background:#f8fafc;padding:16px 24px;text-align:center;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px;">
          ProxNet automated daily briefing. Generated ${new Date().toISOString()}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, html };
}
