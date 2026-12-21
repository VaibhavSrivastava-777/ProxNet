"use client";

export function OfferSheet({
  title,
  subtitle,
  roleInput,
  note,
  onNoteChange,
  error,
  sending,
  onCancel,
  onSend,
  submitLabel = "Send offer",
}: {
  title: string;
  subtitle?: string | null;
  roleInput?: { value: string; onChange: (v: string) => void; placeholder: string };
  note: string;
  onNoteChange: (v: string) => void;
  error: string | null;
  sending: boolean;
  onCancel: () => void;
  onSend: () => void;
  submitLabel?: string;
}) {
  return (
    <div className="fixed inset-0 z-[2010] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[calc(100dvh-1rem)] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-b-none p-5 sm:rounded-b-[var(--radius-lg)]"
      >
        <div className="min-w-0">
          <h2 id="offer-sheet-title" className="text-h3 m-0">{title}</h2>
          {subtitle && <p className="m-0 text-sm text-[var(--color-text-secondary)] break-words">{subtitle}</p>}
        </div>
        {roleInput && (
          <input
            className="input"
            value={roleInput.value}
            onChange={(e) => roleInput.onChange(e.target.value)}
            placeholder={roleInput.placeholder}
            maxLength={80}
            aria-label="Role title"
          />
        )}
        <textarea
          className="input min-h-[96px]"
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          maxLength={200}
          placeholder="Optional note (200 characters max)"
          aria-label="Note"
        />
        {error && <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-end gap-2 bg-[var(--color-surface)] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
          <button type="button" onClick={onCancel} disabled={sending} className="btn btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={onSend} disabled={sending} className="btn btn-primary">
            {sending ? "Sending…" : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
