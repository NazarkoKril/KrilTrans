/** Суми по тижнях (останні n тижнів до сьогодні, понеділок — початок тижня) для графіків. */
export function weekly<T>(items: T[], date: (x: T) => string | null | undefined, value: (x: T) => number, today: string, n = 8) {
  const t = new Date(`${today}T00:00:00Z`);
  const monday = new Date(t);
  monday.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  const starts = Array.from({ length: n }, (_, i) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() - (n - 1 - i) * 7);
    return d;
  });
  const sums = starts.map(() => 0);
  const first = starts[0].getTime();
  for (const x of items) {
    const ds = date(x);
    if (!ds) continue;
    const ms = Date.parse(`${ds.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(ms) || ms < first || ms > t.getTime()) continue;
    const i = Math.min(n - 1, Math.floor((ms - first) / (7 * 86_400_000)));
    sums[i] += value(x) || 0;
  }
  const dm = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return starts.map((s, i) => {
    const e = new Date(s);
    e.setUTCDate(s.getUTCDate() + 6);
    return { label: dm(s), value: Math.round(sums[i]), hint: i === n - 1 ? "цей тиждень" : `${dm(s)} – ${dm(e)}` };
  });
}
