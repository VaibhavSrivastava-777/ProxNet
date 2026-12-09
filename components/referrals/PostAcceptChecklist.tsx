"use client";

/**
 * After a referral is accepted, the giver follows four steps (UX review section 6, item 18).
 * Each step is derived from the request status, so nothing extra is stored.
 */
export function PostAcceptChecklist({ status }: { status: string }) {
  const submitted = status === "referral_posted" || status === "completed";
  const joined = status === "completed";
  const steps = [
    { label: "Share your referral link or ID", done: submitted, nudge: "Send the candidate your referral link or ID so they can apply." },
    { label: "Candidate applies", done: submitted, nudge: "Waiting for the candidate to apply. Remind them if it has been a few days." },
    { label: "Submit the referral", done: submitted, nudge: "Use Submit referral once your internal referral is in." },
    { label: "Candidate joins", done: joined, nudge: "Confirm once the candidate has joined." },
  ];
  const current = steps.findIndex((s) => !s.done);

  return (
    <div className="flex flex-col gap-1 rounded-lg bg-[var(--color-surface-hover)] p-3 text-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">Next steps</div>
      <ol className="m-0 flex list-none flex-col gap-1 p-0">
        {steps.map((s, i) => (
          <li key={s.label} className={`flex items-center gap-2 ${s.done ? "text-[var(--color-text-secondary)]" : ""}`}>
            <span aria-hidden="true">{s.done ? "✓" : i === current ? "→" : "○"}</span>
            <span className={i === current ? "font-semibold" : ""}>{s.label}</span>
          </li>
        ))}
      </ol>
      {current >= 0 && <p className="m-0 mt-1 text-xs text-[var(--color-text-secondary)]">{steps[current].nudge}</p>}
    </div>
  );
}
