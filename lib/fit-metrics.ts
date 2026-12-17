/**
 * Plain maths for checking whether fit scores predict outcomes. Used by scripts/fit-eval.ts.
 * No I/O, so it can be tested on its own.
 */

export type Scored = { fit: number; positive: boolean };

/**
 * Area under the ROC curve: the chance that a random positive outcome scored higher than a random
 * negative one (ties count half). 0.5 is no better than chance, 1 is perfect. Null if either group is empty.
 */
export function auc(rows: Scored[]): number | null {
  const pos = rows.filter((r) => r.positive);
  const neg = rows.filter((r) => !r.positive);
  if (pos.length === 0 || neg.length === 0) return null;
  let wins = 0;
  for (const p of pos) {
    for (const n of neg) {
      if (p.fit > n.fit) wins += 1;
      else if (p.fit === n.fit) wins += 0.5;
    }
  }
  return wins / (pos.length * neg.length);
}

/** Counts per bucket of `width` points, from 0 to 100. */
export function histogram(values: number[], width = 10): { from: number; to: number; count: number }[] {
  const buckets: { from: number; to: number; count: number }[] = [];
  for (let from = 0; from < 100; from += width) buckets.push({ from, to: from + width - 1, count: 0 });
  for (const v of values) {
    const i = Math.min(buckets.length - 1, Math.max(0, Math.floor(v / width)));
    buckets[i].count += 1;
  }
  return buckets;
}

/** What a cutoff would have done: how many rows it keeps, and how many kept rows had a positive outcome. */
export function atThreshold(rows: Scored[], cutoff: number) {
  const kept = rows.filter((r) => r.fit >= cutoff);
  const positives = rows.filter((r) => r.positive).length;
  const keptPositives = kept.filter((r) => r.positive).length;
  return {
    cutoff,
    kept: kept.length,
    precision: kept.length ? keptPositives / kept.length : null, // share of kept rows that got a positive outcome
    recall: positives ? keptPositives / positives : null, // share of all positive rows still kept
  };
}

export const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
