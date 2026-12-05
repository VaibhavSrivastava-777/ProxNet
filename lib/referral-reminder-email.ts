/**
 * Profile reminder email for professionals who are not ready for referrals yet.
 * Plain text and HTML are built here from one set of blocks, so the admin preview and the sent email always match.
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

const COUNT_WORDS = ["Zero", "One", "Two", "Three", "Four"];

export function reminderSteps(gaps: ReadinessGap[]): string[] {
  return gaps.map((g) => GAP_ACTIONS[g.key]);
}

type Block =
  | { type: "p"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[]; ordered?: boolean }
  | { type: "button"; text: string; url: string }
  | { type: "small"; text: string };

function buildBlocks(params: { firstName: string; gaps: ReadinessGap[]; profileUrl: string }): Block[] {
  const steps = reminderSteps(params.gaps);
  const n = steps.length;
  const missingLine =
    n === 1
      ? "One thing is missing, and it takes about two minutes:"
      : `${COUNT_WORDS[n] ?? String(n)} things are missing, and they take about two minutes:`;

  return [
    { type: "p", text: params.firstName ? `Hi ${params.firstName},` : "Hi," },
    {
      type: "p",
      text: "A referral is the shortest route into a company. The trouble is that it is a gamble for everyone involved.",
    },
    {
      type: "p",
      text: "If you refer: many companies pay their own employees a referral bonus, and yours may too. That bonus is paid by your company only when the person you refer actually gets the job. You usually know very little about how strong that person is, so most referrals go nowhere and the effort is wasted.",
    },
    {
      type: "p",
      text: "If you want a referral: cold messages to strangers rarely get answered, and you never know who is willing to vouch for you.",
    },
    {
      type: "p",
      text: "ProxNet fixes both sides. Verified professionals see only strong, relevant candidates, ranked by fit for the role they are hiring for. They refer people likely to clear the process, which is a clearer, shorter path to their company's referral bonus. And if you are the candidate, the right insider finds you and sends an offer, so you skip the cold outreach.",
    },
    { type: "p", text: `This only works if your profile is complete. ${missingLine}` },
    { type: "list", items: steps, ordered: true },
    { type: "p", text: "What you get once it is done:" },
    {
      type: "list",
      items: [
        "Givers: you can pick an open role at your company and see ranked candidates, instead of waiting for requests.",
        'Seekers: switch on "Open to referrals" and verified insiders at your target companies can send you offers directly.',
        "Both: you stay anonymous. Givers see a short professional summary and top skills, never your name, photo, location or employer. You decide when to share your details, and nothing happens without your yes.",
      ],
    },
    { type: "button", text: "Complete your profile", url: params.profileUrl },
    { type: "small", text: "You are receiving this because you have a ProxNet account." },
  ];
}

export function referralReminderEmail(params: {
  firstName: string;
  gaps: ReadinessGap[];
  profileUrl: string;
}): { subject: string; text: string; html: string } {
  const blocks = buildBlocks(params);

  const text = blocks
    .flatMap((b): string[] => {
      switch (b.type) {
        case "p":
        case "heading":
          return [b.text, ""];
        case "list":
          return [...b.items.map((item, i) => (b.ordered ? `${i + 1}. ${item}` : `- ${item}`)), ""];
        case "button":
          return [`${b.text}: ${b.url}`, ""];
        case "small":
          return [b.text];
      }
    })
    .join("\n")
    .trimEnd();

  const body = blocks
    .map((b) => {
      switch (b.type) {
        case "p":
          return `<p style="margin:0 0 16px 0;font-size:15px;line-height:1.55">${escapeHtml(b.text)}</p>`;
        case "heading":
          return `<p style="margin:0 0 8px 0;font-size:15px;font-weight:bold">${escapeHtml(b.text)}</p>`;
        case "list": {
          const tag = b.ordered ? "ol" : "ul";
          const items = b.items
            .map((item) => `<li style="margin:0 0 6px 0">${escapeHtml(item)}</li>`)
            .join("");
          return `<${tag} style="margin:0 0 20px 22px;padding:0;font-size:15px;line-height:1.55">${items}</${tag}>`;
        }
        case "button":
          return `<p style="margin:8px 0 24px 0"><a href="${escapeHtml(b.url)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px;font-size:15px">${escapeHtml(b.text)}</a></p>`;
        case "small":
          return `<p style="margin:0;font-size:12px;color:#6b7280">${escapeHtml(b.text)}</p>`;
      }
    })
    .join("\n    ");

  const html = `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2933">
<div style="max-width:560px;margin:0 auto;padding:24px">
  <div style="background:#ffffff;border-radius:12px;padding:28px">
    ${body}
  </div>
</div>
</body></html>`;

  return { subject: SUBJECT, text, html };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
