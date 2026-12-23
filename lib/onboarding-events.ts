import { createAdminClient } from "@/lib/supabase/admin";

/** Steps the screen reports. The rest are recorded by the server, where they happen. */
export const CLIENT_STEPS = ["verify_seen", "verify_typing", "verify_help", "verify_skipped"] as const;
export type OnboardingStep =
  | (typeof CLIENT_STEPS)[number]
  | "code_sent"
  | "code_failed"
  | "confirm_failed"
  | "email_confirmed"
  | "company_failed"
  | "company_named";

/** Steps older than this are deleted. */
export const ONBOARDING_EVENT_DAYS = 90;

/** Best effort: counting a step must never get in the way of verifying. */
export async function recordOnboardingStep(userId: string, step: OnboardingStep, detail?: string | null): Promise<void> {
  try {
    const { error } = await createAdminClient().from("onboarding_events").insert({ user_id: userId, step, detail: detail ?? null });
    if (error) console.error("Onboarding step not recorded:", error.message);
  } catch (err) {
    console.error("Onboarding step not recorded:", err);
  }
}
