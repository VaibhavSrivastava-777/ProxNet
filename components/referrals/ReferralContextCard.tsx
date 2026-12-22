import { httpsUrl, type ReferralContext } from "@/lib/chat/referral-stage";

/** For the referrer: the job asked about and how well the candidate fits, or their best fits at the company. */
export function ReferralContextCard({ context, company }: { context: ReferralContext; company: string }) {
  const { job, fit, roles, ai } = context;
  const rows = job ? [{ ...job, fit }] : roles;
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-[var(--color-border-light)] bg-[var(--color-surface)] p-3">
      <h3 className="m-0 text-xs font-semibold text-[var(--color-text-secondary)]">
        {job ? "Referral requested for" : `Their best fits at ${company}`}
      </h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rows.map((r, i) => {
          const href = r.url ? httpsUrl(r.url) : null;
          return (
            <li key={i} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="m-0 break-words text-sm font-semibold text-[var(--color-text)]">{r.title}</p>
                {r.location && <p className="m-0 text-xs text-[var(--color-text-secondary)]">{r.location}</p>}
                {href && (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    aria-label={`View job: ${r.title}`}
                    className="inline-block py-1.5 text-sm font-semibold text-[var(--color-primary)]"
                  >
                    View job
                  </a>
                )}
              </div>
              {r.fit !== null && <span className={`badge shrink-0 ${r.fit >= 60 ? "badge-success" : "badge-neutral"}`}>{r.fit}% fit</span>}
            </li>
          );
        })}
      </ul>
      {ai && (
        <div className="flex flex-col gap-2 border-t border-[var(--color-border-light)] pt-2">
          <p className="m-0 text-sm">
            <span className="font-semibold">Why AI picked this:</span> {ai.reason}
          </p>
          {ai.summary && <p className="m-0 line-clamp-4 text-sm text-[var(--color-text-secondary)]">{ai.summary}</p>}
          {ai.skills.length > 0 && (
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {ai.skills.map((s) => (
                <li key={s} className="badge badge-neutral">{s}</li>
              ))}
            </ul>
          )}
          <p className="m-0 text-xs text-[var(--color-text-tertiary)]">
            Sent for them by ProxNet&apos;s AI. Accepting opens a chat and shows you their name. You can turn off AI requests in Profile.
          </p>
        </div>
      )}
      {job && fit === null && (
        <p className="m-0 text-xs text-[var(--color-text-secondary)]">No fit score: their profile or this job has too little detail.</p>
      )}
    </section>
  );
}
