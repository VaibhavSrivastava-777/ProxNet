/**
 * Work-email verification.
 *
 * Flow: the professional enters a work email on their company's domain ->
 * a 6-digit code is emailed (Resend) -> the code is entered -> the account is
 * verified and the company domain is recorded (a new company row is created
 * if none exists for that domain yet).
 */
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_USER_15_MIN = 3;
const MAX_CODES_PER_EMAIL_HOUR = 5;

// Personal and free-mail domains cannot be used to verify employment.
const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "outlook.com", "hotmail.com",
  "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com",
  "rediffmail.com", "zoho.com", "gmx.com", "mail.com", "yandex.com", "tutanota.com", "qq.com",
]);

export type Result<T = {}> = ({ ok: true } & T) | { ok: false; status: number; error: string };

function normalizeCompany(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

export function parseWorkEmail(raw: unknown): { ok: true; email: string; domain: string } | { ok: false; error: string } {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  const domain = email.split("@")[1];
  if (FREE_EMAIL_DOMAINS.has(domain)) {
    return { ok: false, error: "Use your work email. Personal email domains cannot be verified." };
  }
  return { ok: true, email, domain };
}

function codeSecret(): string {
  const s = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!s) throw new Error("Missing NEXTAUTH_SECRET");
  return s;
}

/** Keyed hash, so a leaked table does not reveal codes. */
function hashCode(code: string, userId: string, email: string): string {
  return createHmac("sha256", codeSecret()).update(`${userId}|${email}|${code}`).digest("hex");
}

async function sendCodeEmail(to: string, code: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("Missing RESEND_API_KEY");
  const from = process.env.RESEND_FROM_EMAIL || "notifications@proxnet.in";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `ProxNet <${from}>`,
      to: [to],
      subject: `Your ProxNet verification code: ${code}`,
      text:
        `Your ProxNet verification code is ${code}.\n\n` +
        `It expires in ${CODE_TTL_MINUTES} minutes. If you did not request this, you can ignore this email.`,
    }),
  });
  if (!res.ok) {
    console.error("[work-email] Resend error:", res.status, await res.text().catch(() => ""));
  }
  return res.ok;
}

/** Sends a new code to the work email. Replaces any earlier unused code. */
export async function requestWorkEmailCode(userId: string, rawEmail: unknown): Promise<Result<{ expiresInMinutes: number }>> {
  const parsed = parseWorkEmail(rawEmail);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const supabase = createAdminClient();

  const { data: user } = await supabase
    .from("users")
    .select("company, work_email_verified_at")
    .eq("id", userId)
    .single();
  if (!user) return { ok: false, status: 404, error: "Account not found." };
  if (!user.company || !user.company.trim()) {
    return { ok: false, status: 400, error: "Add your company on your profile before verifying." };
  }

  // Rate limits: per account and per address.
  const fifteenAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: userCount } = await supabase
    .from("email_otps")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", fifteenAgo);
  if ((userCount ?? 0) >= MAX_CODES_PER_USER_15_MIN) {
    return { ok: false, status: 429, error: "Too many codes requested. Try again in 15 minutes." };
  }
  const { count: emailCount } = await supabase
    .from("email_otps")
    .select("id", { count: "exact", head: true })
    .eq("email", parsed.email)
    .gte("created_at", hourAgo);
  if ((emailCount ?? 0) >= MAX_CODES_PER_EMAIL_HOUR) {
    return { ok: false, status: 429, error: "Too many codes sent to this address. Try again later." };
  }

  // The domain must belong to the company the professional declared.
  const { data: domainRow } = await supabase
    .from("companies")
    .select("name")
    .ilike("domain", parsed.domain)
    .maybeSingle();
  if (domainRow && normalizeCompany(domainRow.name) !== normalizeCompany(user.company)) {
    return {
      ok: false,
      status: 409,
      error: `This domain is registered to ${domainRow.name}. Check that your company on your profile is correct.`,
    };
  }

  // Another account already verified this address.
  const { data: taken } = await supabase
    .from("users")
    .select("id")
    .ilike("work_email", parsed.email)
    .not("work_email_verified_at", "is", null)
    .neq("id", userId)
    .maybeSingle();
  if (taken) {
    return { ok: false, status: 409, error: "This work email is already verified by another account." };
  }

  // Invalidate earlier unused codes for this user.
  await supabase
    .from("email_otps")
    .update({ consumed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("consumed_at", null);

  const code = String(randomInt(100000, 1000000));
  const { error: insertErr } = await supabase.from("email_otps").insert({
    user_id: userId,
    email: parsed.email,
    code_hash: hashCode(code, userId, parsed.email),
    expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000).toISOString(),
  });
  if (insertErr) return { ok: false, status: 500, error: "Could not create a code. Try again." };

  const sent = await sendCodeEmail(parsed.email, code);
  if (!sent) return { ok: false, status: 502, error: "Could not send the code. Try again in a moment." };

  return { ok: true, expiresInMinutes: CODE_TTL_MINUTES };
}

/** Checks the code. On success, marks the account verified and records the company domain. */
export async function confirmWorkEmailCode(userId: string, rawCode: unknown): Promise<Result<{ domain: string; company: string }>> {
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  if (!/^\d{6}$/.test(code)) return { ok: false, status: 400, error: "Enter the 6-digit code." };

  const supabase = createAdminClient();

  const { data: otp } = await supabase
    .from("email_otps")
    .select("id, email, code_hash, attempts, expires_at")
    .eq("user_id", userId)
    .is("consumed_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!otp) return { ok: false, status: 400, error: "No active code. Request a new one." };
  if (otp.attempts >= MAX_ATTEMPTS) {
    return { ok: false, status: 429, error: "Too many attempts. Request a new code." };
  }

  await supabase.from("email_otps").update({ attempts: otp.attempts + 1 }).eq("id", otp.id);

  const expected = Buffer.from(otp.code_hash, "hex");
  const given = Buffer.from(hashCode(code, userId, otp.email), "hex");
  const matches = expected.length === given.length && timingSafeEqual(expected, given);
  if (!matches) {
    const left = MAX_ATTEMPTS - (otp.attempts + 1);
    return {
      ok: false,
      status: 400,
      error: left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.` : "Incorrect code. Request a new one.",
    };
  }

  // Consume the code once.
  const { data: consumed } = await supabase
    .from("email_otps")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", otp.id)
    .is("consumed_at", null)
    .select("id")
    .maybeSingle();
  if (!consumed) return { ok: false, status: 409, error: "This code was already used. Request a new one." };

  const domain = otp.email.split("@")[1];
  const { data: user } = await supabase.from("users").select("company").eq("id", userId).single();
  const companyName = (user?.company ?? "").trim();
  if (!companyName) return { ok: false, status: 400, error: "Add your company on your profile before verifying." };

  // Record the company domain. Create the company if it does not exist yet.
  const { data: byDomain } = await supabase
    .from("companies")
    .select("id, name")
    .ilike("domain", domain)
    .maybeSingle();
  if (byDomain && normalizeCompany(byDomain.name) !== normalizeCompany(companyName)) {
    return { ok: false, status: 409, error: `This domain is registered to ${byDomain.name}.` };
  }
  if (!byDomain) {
    const { data: byName } = await supabase
      .from("companies")
      .select("id, domain")
      .eq("name_key", normalizeCompany(companyName))
      .maybeSingle();
    if (byName) {
      if (byName.domain && byName.domain.toLowerCase() !== domain) {
        return { ok: false, status: 409, error: `${companyName} is already linked to another domain.` };
      }
      await supabase.from("companies").update({ domain }).eq("id", byName.id);
    } else {
      const { error: companyErr } = await supabase.from("companies").insert({ name: companyName, domain });
      if (companyErr) return { ok: false, status: 500, error: "Could not save the company. Try again." };
    }
  }

  const { error: userErr } = await supabase
    .from("users")
    .update({
      work_email: otp.email,
      work_email_domain: domain,
      work_email_verified_at: new Date().toISOString(),
    })
    .eq("id", userId);
  if (userErr) {
    // Unique index on verified work email: another account won the race.
    return { ok: false, status: 409, error: "This work email is already verified by another account." };
  }

  return { ok: true, domain, company: companyName };
}

export async function getVerificationStatus(userId: string) {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("users")
    .select("work_email, work_email_domain, work_email_verified_at, company")
    .eq("id", userId)
    .single();
  const verified = !!data?.work_email_verified_at;
  return {
    verified,
    workEmail: verified ? maskEmail(data?.work_email ?? "") : null,
    domain: verified ? data?.work_email_domain ?? null : null,
    company: data?.company ?? null,
  };
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "";
  return `${local.slice(0, 2)}***@${domain}`;
}
