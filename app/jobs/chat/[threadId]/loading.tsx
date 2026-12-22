import { ChatSkeleton } from "@/components/jobs/ChatSkeleton";

/** The chat screen's own frame, so opening a chat does not flash the app logo. */
export default function Loading() {
  return (
    <div className="fixed inset-0 z-10 mx-auto flex max-w-4xl flex-col bg-[var(--color-surface)]">
      <div
        className="shrink-0 border-b border-[var(--color-border-light)]"
        style={{ height: "calc(64px + env(safe-area-inset-top))" }}
      />
      <div className="flex-1 bg-[var(--color-bg)] px-3 py-3">
        <ChatSkeleton />
      </div>
    </div>
  );
}
