const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/**
 * The verification email. It lands in a work inbox, so it says plainly what it is and stays neutral:
 * no mention of jobs or referrals, no tracking images and no links.
 */
export function buildCodeEmail(p: { code: string; domain: string; minutes: number; purpose: "work" | "former" }): {
  subject: string;
  text: string;
  html: string;
} {
  const what = p.purpose === "former" ? `that you worked at ${p.domain}` : `that you work at ${p.domain}`;
  const lines = [
    `Enter it in ProxNet within ${p.minutes} minutes. It only confirms ${what}.`,
    "ProxNet is a professional network. We do not save this email address or contact your employer, and we only email it when you ask for a code.",
    "Didn't ask for this? You can ignore it. Nothing happens without the code.",
  ];
  return {
    subject: `${p.code} is your ProxNet code`,
    text: `Your ProxNet code is ${p.code}\n\n${lines.join("\n\n")}\n`,
    html: `<!DOCTYPE html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f4f2ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:440px;background:#ffffff;border-radius:16px;"><tr><td style="padding:28px;">
<div style="font-size:16px;font-weight:700;color:#0A66C2;">ProxNet</div>
<div style="font-size:15px;margin-top:18px;">Your code is</div>
<div style="font-size:34px;font-weight:800;letter-spacing:8px;color:#0f172a;margin:6px 0 18px;">${esc(p.code)}</div>
${lines.map((l, i) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:${i === 0 ? "#1e293b" : "#64748b"};">${esc(l)}</p>`).join("\n")}
</td></tr></table></td></tr></table></body></html>`,
  };
}
