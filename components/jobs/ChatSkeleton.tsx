/** Message placeholders while a chat loads. */
export function ChatSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3" aria-busy="true" aria-label="Loading messages">
      <div className="h-14 w-3/5 rounded-2xl bg-[var(--color-border-light)]" />
      <div className="h-10 w-2/5 self-end rounded-2xl bg-[var(--color-border-light)]" />
      <div className="h-10 w-1/2 rounded-2xl bg-[var(--color-border-light)]" />
    </div>
  );
}
