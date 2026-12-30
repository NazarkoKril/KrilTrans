/** Технічна книжка: усе, що робили з однією машиною, по порядку. */
export type BookKind = "service" | "repair" | "parts" | "tires" | "problem";
export const BOOK_KIND: Record<BookKind, string> = { service: "ТО", repair: "Ремонт", parts: "Запчастини", tires: "Шини", problem: "Усунена проблема" };
export const BOOK_KINDS = Object.keys(BOOK_KIND) as BookKind[];

export interface BookOptions {
  from: string | null;
  to: string | null;
  kinds: BookKind[];
  prices: boolean;
}

const isDate = (s: string | null): s is string => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)));
export function bookOptions(q: URLSearchParams): BookOptions {
  const kinds = q.getAll("k").filter((k): k is BookKind => (BOOK_KINDS as string[]).includes(k));
  const [from, to] = [q.get("from"), q.get("to")];
  return { from: isDate(from) ? from : null, to: isDate(to) ? to : null, kinds: kinds.length ? kinds : BOOK_KINDS, prices: q.get("prices") !== "0" };
}
export function bookQuery(o: BookOptions): string {
  const q = new URLSearchParams();
  if (o.from) q.set("from", o.from);
  if (o.to) q.set("to", o.to);
  if (o.kinds.length < BOOK_KINDS.length) o.kinds.forEach((k) => q.append("k", k));
  if (!o.prices) q.set("prices", "0");
  return q.toString();
}
