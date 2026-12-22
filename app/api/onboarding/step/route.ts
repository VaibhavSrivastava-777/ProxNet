import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { CLIENT_STEPS, recordOnboardingStep } from "@/lib/onboarding-events";

const MAX_PER_DAY = 100;

/** Records that the signed-in person reached a verification step. Body: { step }. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const step = CLIENT_STEPS.find((s) => s === body?.step);
  if (!step) return NextResponse.json({ error: "Unknown step" }, { status: 400 });

  const { count } = await createAdminClient()
    .from("onboarding_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if ((count ?? 0) < MAX_PER_DAY) await recordOnboardingStep(user.id, step);
  return NextResponse.json({ ok: true });
}
