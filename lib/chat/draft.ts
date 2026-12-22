/** Unsent text, kept on this device so leaving a chat does not lose it. */
const key = (threadId: string) => `job_chat_draft_${threadId}`;

export function readDraft(threadId: string): string {
  try {
    return localStorage.getItem(key(threadId)) ?? "";
  } catch {
    return "";
  }
}

export function saveDraft(threadId: string, text: string) {
  try {
    if (text.trim()) localStorage.setItem(key(threadId), text);
    else localStorage.removeItem(key(threadId));
  } catch {
    // Storage can be blocked. The draft then lasts only while the chat is open.
  }
}
