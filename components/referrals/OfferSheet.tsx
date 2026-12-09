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
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="card flex w-full max-w-md flex-col gap-3 p-5"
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
          aria-label="Note to candidate"
        />
        {error && <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} disabled={sending} className="btn btn-secondary btn-sm">
            Cancel
          </button>
          <button type="button" onClick={onSend} disabled={sending} className="btn btn-primary btn-sm">
            {sending ? "Sending…" : "Send offer"}
          </button>
        </div>
      </div>
    </div>
  );
}
