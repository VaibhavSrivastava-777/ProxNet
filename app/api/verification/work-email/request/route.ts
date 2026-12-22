import { recordOnboardingStep } from "@/lib/onboarding-events";
import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { requestWorkEmailCode } from "@/lib/work-email";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const result = await requestWorkEmailCode(user.id, body?.email);
  if (!result.ok) {
    after(() => recordOnboardingStep(user.id, "code_failed", result.problem ?? "other"));
    return NextResponse.json({ error: result.error, problem: result.problem }, { status: result.status });
  }
  after(() => recordOnboardingStep(user.id, "code_sent"));
  return NextResponse.json({ ok: true, expiresInMinutes: result.expiresInMinutes });
}
