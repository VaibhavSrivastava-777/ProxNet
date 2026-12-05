/**
 * Profile reminder email for professionals who are not ready for referrals yet.
 * Plain text and HTML are built here so the admin preview and the sent email always match.
 */
import type { ReadinessGap } from "@/lib/referrals-readiness";

export const REMINDER_COOLDOWN_DAYS = 7;

const SUBJECT = "Two minutes to a faster referral on ProxNet";

const GAP_ACTIONS: Record<ReadinessGap["key"], string> = {
  role: "Confirm your current role",
  company: "Verify your work email, so your company is confirmed",
  summary: "Add a few lines about your work in About",
  resume: "Upload your resume",
};

export function reminderSteps(gaps: ReadinessGap[]): string[] {
  return gaps.map((g) => GAP_ACTIONS[g.key]);
}

export function referralReminderEmail(params: {
  firstName: string;
  gaps: ReadinessGap[];
  profileUrl: string;
}): { subject: string; text: string; html: string } {
  const steps = reminderSteps(params.gaps);
  const greeting = params.firstName ? `Hi ${params.firstName},` : "Hi,";

  const text = [
    greeting,
    "",
    "ProxNet is a referral marketplace. Verified professionals refer people who are applying to their company, and job seekers ask for referrals. You stay anonymous until a referral is accepted: givers see a short professional summary and your top skills, never your name, photo, location or employer.",
    "",
    "Your profile is missing a few things that referrals need. Completing them takes about two minutes:",
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    "Why it is worth two minutes:",
    "- A verified professional at a company you are targeting can find a strong fit in your profile and send you a referral offer directly. That is a faster route to a referral than cold outreach.",
    "- Once your profile is complete, you can turn on \"Open to referrals\" and be found for roles that match what you do.",
    "- You decide on every offer. Nothing is shared without you accepting it.",
    "",
    `Complete your profile: ${params.profileUrl}`,
    "",
    "You are receiving this because you have a ProxNet account.",
  ].join("\n");

  const stepItems = steps.map((s) => `<li style="margin:0 0 6px 0">${escapeHtml(s)}</li>`).join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2933">
<div style="max-width:560px;margin:0 auto;padding:24px">
  <div style="background:#ffffff;border-radius:12px;padding:28px">
    <p style="margin:0 0 16px 0;font-size:16px">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.5">ProxNet is a referral marketplace. Verified professionals refer people who are applying to their company, and job seekers ask for referrals. You stay anonymous until a referral is accepted: givers see a short professional summary and your top skills, never your name, photo, location or employer.</p>
    <p style="margin:0 0 8px 0;font-size:15px;line-height:1.5">Your profile is missing a few things that referrals need. Completing them takes about two minutes:</p>
    <ol style="margin:0 0 20px 20px;padding:0;font-size:15px;line-height:1.5">${stepItems}</ol>
    <p style="margin:0 0 8px 0;font-size:15px;font-weight:bold">Why it is worth two minutes</p>
    <ul style="margin:0 0 20px 20px;padding:0;font-size:15px;line-height:1.5">
      <li style="margin:0 0 6px 0">A verified professional at a company you are targeting can find a strong fit in your profile and send you a referral offer directly. That is a faster route to a referral than cold outreach.</li>
      <li style="margin:0 0 6px 0">Once your profile is complete, you can turn on &quot;Open to referrals&quot; and be found for roles that match what you do.</li>
      <li style="margin:0 0 6px 0">You decide on every offer. Nothing is shared without you accepting it.</li>
    </ul>
    <p style="margin:0 0 24px 0"><a href="${escapeHtml(params.profileUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px;font-size:15px">Complete your profile</a></p>
    <p style="margin:0;font-size:12px;color:#6b7280">You are receiving this because you have a ProxNet account.</p>
  </div>
</div>
</body></html>`;

  return { subject: SUBJECT, text, html };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
