/**
 * Work-email verification.
 *
 * Flow:
 *   1. Professional enters a work email on their company's domain.
 *   2. A 6-digit code is emailed (Resend). The code is entered.
 *   3. The account is verified. If the domain is already known, the company is set from it.
 *   4. If the domain is new, the professional names the company once (after verification).
 *      The company is then locked: it can't be changed from the profile.
 *   5. Verification lapses after WORK_EMAIL_REVERIFY_DAYS. A lapsed professional re-verifies
 *      with the same domain, or marks that they have left (which clears the verification and company).
 */
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { addCompanyDomain, isSameBrandDomain, resolveCompanyForDomain } from "@/lib/company-domain";
import { isWorkEmailFresh } from "@/lib/work-email-freshness";
import { notify } from "@/lib/referrals";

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

/** Tells people who asked to be notified (section 5, "notify me") that someone verified at this company. */
async function notifyCompanyInterest(joinerId: string, companyName: string): Promise<void> {
  const key = companyName.trim().toLowerCase();
  if (!key) return;
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("company_interest")
    .select("user_id")
    .eq("company_key", key)
    .neq("user_id", joinerId)
    .limit(500);
  for (const row of data ?? []) {
    await notify(
      row.user_id as string,
      "Someone joined from your list",
      `A verified professional at ${companyName.trim()} just joined ProxNet. Take a look at referrals there.`,
      "/referrals"
    );
  }
}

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
/**
 * "work" codes verify the current employer. "former" codes verify a past employer from an old
 * address (UX review item 20). They never set the current company, and they are kept apart in email_otps.
 */
export type CodePurpose = "work" | "former";

export async function requestWorkEmailCode(
  userId: string,
  rawEmail: unknown,
  purpose: CodePurpose = "work"
): Promise<Result<{ expiresInMinutes: number }>> {
  const parsed = parseWorkEmail(rawEmail);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const supabase = createAdminClient();

  const { data: user } = await supabase
    .from("users")
    .select("work_email_verified_at, work_email_domain, last_employer")
    .eq("id", userId)
    .single();
  if (!user) return { ok: false, status: 404, error: "Account not found." };

  if (purpose === "former") {
    if (!user.last_employer?.trim()) {
      return { ok: false, status: 400, error: "Add your last employer on the Referrals page first." };
    }
    const { data: employer } = await supabase
      .from("companies")
      .select("domain")
      .ilike("name", user.last_employer.trim())
      .maybeSingle();
    if (employer?.domain && employer.domain.toLowerCase() !== parsed.domain) {
      return { ok: false, status: 400, error: "Use an email address on your last employer's domain." };
    }
  } else if (isWorkEmailFresh(user.work_email_verified_at)) {
    return { ok: false, status: 409, error: "Your work email is already verified." };
  }
  // A lapsed verification can only be renewed on the same domain. The company is locked,
  // so a different employer has to start from "I've left".
  if (user.work_email_verified_at && parsed.domain !== (user.work_email_domain ?? "").toLowerCase()) {
    return {
      ok: false,
      status: 409,
      error: "Your verification has lapsed. Re-verify with the same company email, or mark that you've left first.",
    };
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

  // Another account already verified this address.
  const { data: taken } = purpose === "work"
    ? await supabase
        .from("users")
        .select("id")
        .ilike("work_email", parsed.email)
        .not("work_email_verified_at", "is", null)
        .neq("id", userId)
        .maybeSingle()
    : { data: null };
  if (taken) {
    return { ok: false, status: 409, error: "This work email is already verified by another account." };
  }

  // Invalidate earlier unused codes of the same purpose for this user.
  await supabase
    .from("email_otps")
    .update({ consumed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("purpose", purpose)
    .is("consumed_at", null);

  const code = String(randomInt(100000, 1000000));
  const { error: insertErr } = await supabase.from("email_otps").insert({
    user_id: userId,
    email: parsed.email,
    code_hash: hashCode(code, userId, parsed.email),
    expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000).toISOString(),
    purpose,
  });
  if (insertErr) {
    console.error("Work email code insert failed:", insertErr);
    return { ok: false, status: 500, error: "Could not create a code. Try again." };
  }

  const sent = await sendCodeEmail(parsed.email, code);
  if (!sent) return { ok: false, status: 502, error: "Could not send the code. Try again in a moment." };

  return { ok: true, expiresInMinutes: CODE_TTL_MINUTES };
}

/**
 * Checks the code. On success the account is verified.
 * If the domain is already known, the company is set from it. Otherwise
 * `needsCompany` is true and the professional names the company next.
 */
export async function confirmWorkEmailCode(
  userId: string,
  rawCode: unknown,
  purpose: CodePurpose = "work"
): Promise<Result<{ domain: string; company: string | null; needsCompany: boolean }>> {
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  if (!/^\d{6}$/.test(code)) return { ok: false, status: 400, error: "Enter the 6-digit code." };

  const supabase = createAdminClient();

  const { data: otp } = await supabase
    .from("email_otps")
    .select("id, email, code_hash, attempts, expires_at")
    .eq("user_id", userId)
    .eq("purpose", purpose)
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

  if (purpose === "former") {
    const { error: formerErr } = await supabase
      .from("users")
      .update({ former_employee_verified_at: new Date().toISOString(), former_employer_domain: domain })
      .eq("id", userId);
    if (formerErr) return { ok: false, status: 500, error: "Could not save the verification. Try again." };
    const { data: profile } = await supabase.from("users").select("last_employer").eq("id", userId).single();
    return { ok: true, domain, company: profile?.last_employer?.trim() || null, needsCompany: false };
  }

  // Subdomains count: a work email on gds.ey.com joins the company registered for ey.com.
  const byDomain = await resolveCompanyForDomain(supabase, domain);

  // The company is locked once set. A renewed verification keeps the existing company.
  const { data: current } = await supabase.from("users").select("company").eq("id", userId).single();
  const hasCompany = !!current?.company?.trim();
  const joinedCompany = byDomain?.name ?? (hasCompany ? current?.company?.trim() ?? null : null);

  const { error: userErr } = await supabase
    .from("users")
    .update({
      work_email: otp.email,
      work_email_domain: domain,
      work_email_verified_at: new Date().toISOString(),
      ...(byDomain && !hasCompany ? { company: byDomain.name } : {}),
    })
    .eq("id", userId);
  if (userErr) {
    // Unique index on verified work email: another account won the race.
    return { ok: false, status: 409, error: "This work email is already verified by another account." };
  }
  if (joinedCompany) await notifyCompanyInterest(userId, joinedCompany);

  return {
    ok: true,
    domain,
    company: byDomain?.name ?? current?.company?.trim() ?? null,
    needsCompany: !byDomain && !hasCompany,
  };
}

/**
 * Sets the company for a verified professional whose domain is new.
 * Allowed once. After this the company cannot be changed.
 */
export async function setVerifiedCompany(userId: string, rawName: unknown): Promise<Result<{ company: string; domain: string }>> {
  const name = typeof rawName === "string" ? rawName.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) {
    return { ok: false, status: 400, error: "Enter your company name (2 to 80 characters)." };
  }

  const supabase = createAdminClient();
  const { data: user } = await supabase
    .from("users")
    .select("company, work_email_domain, work_email_verified_at")
    .eq("id", userId)
    .single();
  if (!user || !isWorkEmailFresh(user.work_email_verified_at) || !user?.work_email_domain) {
    return { ok: false, status: 403, error: "Verify your work email first." };
  }
  if (user.company && user.company.trim()) {
    return { ok: false, status: 409, error: "Your company is already set and cannot be changed." };
  }

  const domain = user.work_email_domain.toLowerCase();

  let canonical: string | null = null;
  const byDomain = await resolveCompanyForDomain(supabase, domain);
  if (byDomain) {
    // Another verified professional on this domain already named the company.
    if (normalizeCompany(byDomain.name) !== normalizeCompany(name)) {
      return { ok: false, status: 409, error: `This domain is registered to ${byDomain.name}.` };
    }
  } else {
    const { data: byName } = await supabase
      .from("companies")
      .select("id, name, name_key, domain")
      .eq("name_key", normalizeCompany(name))
      .maybeSingle();
    if (byName) {
      if (byName.domain && byName.domain.toLowerCase() !== domain) {
        // A second country domain of the same brand (hsbc.com and hsbc.co.in) links to the company.
        // Any other domain is refused: it could be someone claiming a company they do not work for.
        if (!isSameBrandDomain(byName.domain as string, domain)) {
          return { ok: false, status: 409, error: `${name} is already linked to another domain.` };
        }
        await addCompanyDomain(supabase, byName.name_key as string, domain);
        canonical = byName.name as string;
      } else if (!byName.domain) {
        await supabase.from("companies").update({ domain }).eq("id", byName.id);
      }
    } else {
      const { error: companyErr } = await supabase.from("companies").insert({ name, domain });
      if (companyErr) return { ok: false, status: 500, error: "Could not save the company. Try again." };
    }
  }

  const { data: updated } = await supabase
    .from("users")
    .update({ company: byDomain?.name ?? canonical ?? name })
    .eq("id", userId)
    .is("company", null)
    .select("company")
    .maybeSingle();
  if (!updated) return { ok: false, status: 409, error: "Your company is already set and cannot be changed." };
  await notifyCompanyInterest(userId, byDomain?.name ?? canonical ?? name);

  return { ok: true, company: byDomain?.name ?? canonical ?? name, domain };
}

export async function getVerificationStatus(userId: string) {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("users")
    .select("work_email, work_email_domain, work_email_verified_at, company")
    .eq("id", userId)
    .single();
  const verified = isWorkEmailFresh(data?.work_email_verified_at);
  // A past verification that has aged out. The professional can renew it or mark that they left.
  const lapsed = !verified && !!data?.work_email_verified_at;
  const known = verified || lapsed;
  const company = data?.company?.trim() || null;
  return {
    verified,
    lapsed,
    workEmail: known ? maskEmail(data?.work_email ?? "") : null,
    domain: known ? data?.work_email_domain ?? null : null,
    company: known ? company : null,
    needsCompany: verified && !company,
  };
}

/**
 * The professional has left the company. Clears the verification and the locked company
 * so a new employer can be verified. The account itself is kept.
 */
export async function markWorkEmailLeft(userId: string): Promise<Result> {
  const supabase = createAdminClient();
  const { data: user } = await supabase
    .from("users")
    .select("work_email_verified_at")
    .eq("id", userId)
    .single();
  if (!user) return { ok: false, status: 404, error: "Account not found." };
  if (!user.work_email_verified_at) return { ok: false, status: 400, error: "You have no verified company to clear." };

  const { error } = await supabase
    .from("users")
    .update({ work_email: null, work_email_domain: null, work_email_verified_at: null, company: null })
    .eq("id", userId);
  if (error) return { ok: false, status: 500, error: "Could not update your verification. Try again." };
  return { ok: true };
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "";
  return `${local.slice(0, 2)}***@${domain}`;
}
