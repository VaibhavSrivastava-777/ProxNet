import { recordOnboardingStep } from "@/lib/onboarding-events";
import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { confirmWorkEmailCode } from "@/lib/work-email";
import { alertAnalysesForNewInsider } from "@/lib/job-analysis";
import { ensureCareerPortalForCompany } from "@/lib/career-config";
import { invalidateCachedUser } from "@/lib/user-cache";

export const maxDuration = 60;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const origin = new URL(request.url).origin;
  const body = await request.json().catch(() => ({}));
  const result = await confirmWorkEmailCode(user.id, body?.code);
  if (!result.ok) {
    after(() => recordOnboardingStep(user.id, "confirm_failed", result.problem ?? "other"));
    return NextResponse.json({ error: result.error, problem: result.problem }, { status: result.status });
  }
  after(() => recordOnboardingStep(user.id, "email_confirmed"));
  invalidateCachedUser(user.id);
  if (result.company) {
    await alertAnalysesForNewInsider(result.company, user.id).catch((err) => console.error("Insider alert failed:", err));
    const company = result.company;
    after(() => ensureCareerPortalForCompany(company, origin).catch((err) => console.error("Career portal setup failed:", err)));
  }
  return NextResponse.json({ ok: true, domain: result.domain, company: result.company, needsCompany: result.needsCompany });
}
