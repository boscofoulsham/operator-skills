// Small statistics for outcome reports. Pure functions, no I/O.

const Z95 = 1.959963984540054;

/**
 * Wilson score interval for a binomial proportion (default 95%). Returns null when n is 0.
 * Preferred over the normal approximation because it behaves at small n and at 0 or 1.
 */
export function wilsonInterval(successes: number, n: number, z: number = Z95): [number, number] | null {
  if (n <= 0) return null;
  if (successes < 0 || successes > n) throw new RangeError("successes must be between 0 and n");
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

/** Share of items for which every one of the k runs passed. `runs[i]` holds the pass flags for item i. null if no items. */
export function passPowerK(runs: ReadonlyArray<readonly boolean[]>): number | null {
  if (runs.length === 0) return null;
  return runs.filter((r) => r.length > 0 && r.every(Boolean)).length / runs.length;
}

/** Mean over every attempt of whether it passed (pass@1). null if there are no attempts. */
export function meanPassAt1(runs: ReadonlyArray<readonly boolean[]>): number | null {
  const all = runs.flat();
  if (all.length === 0) return null;
  return all.filter(Boolean).length / all.length;
}
