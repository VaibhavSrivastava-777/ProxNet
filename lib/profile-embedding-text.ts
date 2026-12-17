/**
 * The text a person's matching embedding (users.embedding) is made from. One definition for every place that builds it.
 * The company name is left out on purpose: it would pull people at similar employers together instead of
 * people who do similar work. `denseContext` is "Resume: ..." or "About: ...".
 */
export function buildProfileEmbeddingText(jobTitle: string | null | undefined, denseContext: string): string {
  return `Role: ${jobTitle || "None"}\n${denseContext}`.slice(0, 8000);
}
