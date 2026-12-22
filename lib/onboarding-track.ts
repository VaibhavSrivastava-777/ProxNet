import type { CLIENT_STEPS } from "@/lib/onboarding-events";

/** This device remembers the address here while its code is valid (see WorkEmailVerification). */
export const WORK_CODE_ADDRESS_KEY = "proxnet-work-code-address";

const sent = new Set<string>();

/** Reports a step once per app session. Never includes anything the person typed. */
export function trackOnboardingStep(step: (typeof CLIENT_STEPS)[number]): void {
  if (sent.has(step)) return;
  sent.add(step);
  fetch("/api/onboarding/step", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ step }),
    keepalive: true,
  }).catch(() => {});
}
