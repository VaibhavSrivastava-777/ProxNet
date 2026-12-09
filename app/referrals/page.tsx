import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { isOnboardingIncomplete } from "@/lib/profile-validation";
import { ReferralHub } from "@/components/referrals/ReferralHub";

export default async function ReferralsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (isOnboardingIncomplete(user)) redirect("/profile?onboarding=true");

  const hasResume = !!(user.resume_url || user.resume_text);

  return (
    <main className="mx-auto max-w-3xl px-4 pb-24 pt-6">
      <Suspense fallback={null}>
        <ReferralHub hasResume={hasResume} />
      </Suspense>
    </main>
  );
}
