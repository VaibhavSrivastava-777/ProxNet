import type { DailyDigestReport, StuckStage } from "../admin-digest";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

const sectionTitle = (t: string, sub?: string) =>
  `<div style="margin:26px 0 8px;">
     <div style="font-size:12px;font-weight:700;color:#334155;text-transform:uppercase;letter-spacing:0.5px;">${t}</div>
     ${sub ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">${sub}</div>` : ""}
   </div>`;

const emptyLine = (t: string) => `<div style="font-size:13px;color:#64748b;">${t}</div>`;

const stat = (label: string, value: string | number, sub = "", color = "#0f172a", width = "25%") => `
  <td width="${width}" style="text-align:center;padding:0 6px;vertical-align:top;">
    <div style="color:#64748b;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">${label}</div>
    <div style="color:${color};font-size:22px;font-weight:800;margin-top:4px;">${value}</div>
    <div style="color:#64748b;font-size:11px;margin-top:2px;">${sub}</div>
  </td>`;

const STAGE_LABEL: Record<StuckStage, string> = {
  requested: "Request not answered",
  offered: "Offer not answered",
  accepted: "Referral not submitted",
  referral_posted: "Receipt not confirmed",
};

const pctText = (v: number | null) => (v === null ? "n/a" : `${v}%`);

/**
 * Morning email for the ProxNet team, focused on referrals: what moved yesterday, what is stuck and who
 * has to act, how healthy the pipeline is, who can refer, and where members want referrals with no one to give them.
 */
export function buildDailyDigestEmailHtml(report: DailyDigestReport): { subject: string; html: string } {
  const { dateStr, funnel, open, stuck, health, supply, coverageGaps, verification, members, scraperFailures } = report;
  const subject = `ProxNet Daily Pulse: ${dateStr}${stuck.total > 0 ? ` · ${stuck.total} stuck` : ""}`;
  const sent = funnel.requestsSent + funnel.offersSent;
  const openTotal = open.requested + open.offered + open.accepted + open.referralPosted;

  const stuckRows = stuck.items
    .map(
      (t) => `<tr>
        <td style="padding:7px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">
          ${esc(t.role)} at <strong>${esc(t.company)}</strong>
          <div style="font-size:12px;color:#64748b;">${STAGE_LABEL[t.stage]}. Waiting on the ${t.waitingOn}.</div>
        </td>
        <td align="right" style="padding:7px 0;border-bottom:1px solid #f1f5f9;font-size:12px;font-weight:700;color:#dc2626;white-space:nowrap;">${t.waitingDays}d</td>
      </tr>`
    )
    .join("");

  const gapRows = coverageGaps
    .map(
      (g) => `<tr>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${esc(g.company)}</td>
        <td align="right" style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:#0A66C2;">${g.interested} waiting</td>
      </tr>`
    )
    .join("");

  const problemRows = (verification?.problems ?? [])
    .map(
      (p) => `<tr>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${esc(p.label)}</td>
        <td align="right" style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:#b45309;">${p.people} ${p.people === 1 ? "person" : "people"}</td>
      </tr>`
    )
    .join("");

  const signupRows = members.newSignupList
    .map(
      (s) => `<tr>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:600;color:#0f172a;">${esc(s.name)}</td>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#475569;">${esc([s.title, s.company].filter(Boolean).join(" at "))}</td>
      </tr>`
    )
    .join("");

  const failureRows = scraperFailures
    .map(
      (f) => `<tr>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${esc(f.company)} <span style="color:#64748b;">(${esc(f.provider)})</span></td>
        <td style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:12px;color:#b91c1c;">${esc(f.notes)}</td>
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
        <tr><td style="background:#0f172a;padding:24px;">
          <div style="color:#ffffff;font-size:22px;font-weight:800;">ProxNet Daily Pulse</div>
          <div style="color:#94a3b8;font-size:13px;margin-top:4px;">Referrals · ${esc(dateStr)} (previous day, IST)</div>
        </td></tr>

        <tr><td style="background:#f8fafc;padding:18px;border-bottom:1px solid #e2e8f0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
            ${stat("Asked", sent, `${funnel.requestsSent} requests, ${funnel.offersSent} offers`)}
            ${stat("Accepted", funnel.accepted, "yesterday")}
            ${stat("Submitted", funnel.referralsPosted, "referral posted")}
            ${stat("Confirmed", funnel.completed, "completed")}
          </tr></table>
        </td></tr>

        <tr><td style="padding:8px 24px 24px;">
          ${sectionTitle("Needs action", "Waiting past the reminder schedule. The person who has to act is named.")}
          ${
            stuckRows
              ? `${stuck.total > stuck.items.length ? `<div style="font-size:12px;color:#64748b;margin-bottom:6px;">Showing ${stuck.items.length} of ${stuck.total}, longest wait first.</div>` : ""}
                 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${stuckRows}</table>`
              : emptyLine("Nothing is stuck. Every open referral is within its reminder window.")
          }

          ${sectionTitle("Open pipeline", `${openTotal} referral${openTotal === 1 ? "" : "s"} in progress right now`)}
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
            ${stat("Requested", open.requested, "awaiting professional")}
            ${stat("Offered", open.offered, "awaiting candidate")}
            ${stat("Accepted", open.accepted, "to be submitted")}
            ${stat("Posted", open.referralPosted, "to be confirmed")}
          </tr></table>

          ${sectionTitle("Pipeline health", `Referrals created in the last 30 days (${health.created30d})`)}
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
            ${stat("Accepted", pctText(health.acceptedShare), "of referrals", "#0f172a", "33%")}
            ${stat("Confirmed", pctText(health.completedShare), "of accepted", "#0f172a", "33%")}
            ${stat("Time to accept", health.avgHoursToAccept === null ? "n/a" : `${health.avgHoursToAccept}h`, "average", "#0f172a", "33%")}
          </tr></table>

          ${sectionTitle("Who can refer", "Professionals with a verified work email (valid for 90 days)")}
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
            ${stat("Verified", supply.verifiedGivers, `+${supply.newlyVerified} yesterday`)}
            ${stat("Open to refer", supply.openToReferrals, "switched on")}
            ${stat("Companies", supply.companiesCovered, "with a giver")}
            ${stat("Open roles", supply.openRoles, "last 30 days")}
          </tr></table>

          ${
            verification
              ? `${sectionTitle("Work email verification", "People at each step, last 7 days")}
                 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
                   ${stat("Saw it", verification.saw, `${verification.skipped} skipped`)}
                   ${stat("Typed", verification.startedTyping, "an address")}
                   ${stat("Code sent", verification.codeSent, "by email")}
                   ${stat("Confirmed", verification.confirmed, "verified")}
                 </tr></table>
                 ${problemRows ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:10px;">${problemRows}</table>` : ""}`
              : ""
          }

          ${sectionTitle("Demand without supply", "Companies members asked about that have no verified professional yet")}
          ${
            gapRows
              ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${gapRows}</table>`
              : emptyLine("Every company members asked about has a verified professional.")
          }

          ${sectionTitle("New members", `${members.newSignups} joined yesterday`)}
          ${
            signupRows
              ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${signupRows}</table>`
              : emptyLine("No new members yesterday.")
          }

          ${
            failureRows
              ? `${sectionTitle("Job fetch problems", "Companies that have a verified professional")}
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
