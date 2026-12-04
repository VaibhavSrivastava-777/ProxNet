/** Escapes LIKE wildcards so user text is matched literally by ilike(). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}
