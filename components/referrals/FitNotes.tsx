"use client";

import { useEffect, useState } from "react";

export type Notes = { strengths: string[]; gaps: string[]; skills: string[] };

/** Fetches cached strengths, gaps and skills. Loads once per key; `undefined` while loading, `null` when unavailable. */
export function useFitNotes(jobId: string | null, candidateIds?: string[]): Record<string, Notes | null | undefined> {
  const key = candidateIds ? candidateIds.join(",") : "self";
  const [state, setState] = useState<{ key: string; data: Record<string, Notes | null> } | null>(null);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    const ids = candidateIds ?? [];
    // The server takes at most 12 ids per call, so longer lists go in chunks.
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 12) chunks.push(ids.slice(i, i + 12));
    if (chunks.length === 0) chunks.push([]);
    Promise.all(
      chunks.map((chunk) =>
        fetch("/api/referrals/fit-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(chunk.length ? { jobId, candidateIds: chunk } : { jobId }),
        })
          .then((r) => (r.ok ? r.json() : { notes: {} }))
          .then((j) => (j.notes ?? {}) as Record<string, Notes>)
          .catch(() => ({}) as Record<string, Notes>)
      )
    ).then((parts) => {
      if (cancelled) return;
      const merged: Record<string, Notes | null> = {};
      for (const id of candidateIds ?? ["self"]) merged[id] = null;
      for (const part of parts) {
        for (const [id, n] of Object.entries(part)) merged[candidateIds ? id : "self"] = n;
      }
      setState({ key, data: merged });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, key]);

  return state && state.key === key ? state.data : {};
}

/** Strengths, gaps and skills for one card. Shows a placeholder while loading and nothing if unavailable. */
export function NotesBlock({ notes, showGaps = true }: { notes: Notes | null | undefined; showGaps?: boolean }) {
  if (notes === undefined) {
    return (
      <div className="flex flex-col gap-1.5" aria-busy="true" aria-label="Checking fit">
        <div className="h-3 w-3/4 animate-pulse rounded bg-[var(--color-surface-hover)]" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-[var(--color-surface-hover)]" />
      </div>
    );
  }
  if (!notes || (notes.strengths.length === 0 && notes.gaps.length === 0 && notes.skills.length === 0)) return null;
  return (
    <div className="flex flex-col gap-2 text-sm">
      {notes.strengths.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {notes.strengths.slice(0, 2).map((s) => (
            <li key={s} className="flex gap-2">
              <span aria-hidden="true" className="text-[var(--color-success)]">✓</span>
              <span>{s}</span>
            </li>
          ))}
        </ul>
      )}
      {showGaps && notes.gaps.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[var(--color-text-secondary)]">
          {notes.gaps.slice(0, 2).map((g) => (
            <li key={g} className="flex gap-2">
              <span aria-hidden="true" className="text-amber-500">!</span>
              <span>{g}</span>
            </li>
          ))}
        </ul>
      )}
      {notes.skills.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {notes.skills.map((s) => (
            <li key={s} className="rounded-full bg-[var(--color-lilac-subtle)] px-2.5 py-0.5 text-xs">{s}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
