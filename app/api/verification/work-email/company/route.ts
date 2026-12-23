import { recordOnboardingStep } from "@/lib/onboarding-events";
import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { setVerifiedCompany } from "@/lib/work-email";
import { alertAnalysesForNewInsider } from "@/lib/job-analysis";
import { ensureCareerPortalForCompany } from "@/lib/career-config";
import { invalidateCachedUser } from "@/lib/user-cache";

/** Names the company for a verified professional on a new domain. Allowed once. */
export const maxDuration = 60;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const origin = new URL(request.url).origin;
  const body = await request.json().catch(() => ({}));
  const result = await setVerifiedCompany(user.id, body?.company);
  if (!result.ok) {
    after(() => recordOnboardingStep(user.id, "company_failed", result.problem ?? "other"));
    return NextResponse.json({ error: result.error, problem: result.problem }, { status: result.status });
  }
  after(() => recordOnboardingStep(user.id, "company_named"));
  invalidateCachedUser(user.id);
  await alertAnalysesForNewInsider(result.company, user.id).catch((err) => console.error("Insider alert failed:", err));
  const company = result.company;
  after(() => ensureCareerPortalForCompany(company, origin).catch((err) => console.error("Career portal setup failed:", err)));
  return NextResponse.json({ ok: true, company: result.company, domain: result.domain });
}
