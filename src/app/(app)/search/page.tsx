import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { Empty, PageHeader } from "@/components/ui";
import { loadAll } from "@/lib/data";
import { search, type SearchHit } from "@/lib/search";

const KIND: Record<SearchHit["kind"], string> = {
  vehicle: "Машини",
  driver: "Водії",
  document: "Документи",
  expense: "Витрати",
  mail: "Вхідні",
};

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const d = await loadAll();
  const hits = search(q, d);
  const kinds = (Object.keys(KIND) as SearchHit["kind"][]).filter((k) => hits.some((h) => h.kind === k));
  return (
    <>
      <PageHeader title="Пошук" subtitle="Номер фури (3031 або ВС3031), прізвище, телефон, документ, опис витрати" />
      <form className="mb-6 flex gap-2">
        <input name="q" defaultValue={q} autoFocus placeholder="Що шукаємо?" className="field max-w-md" />
        <PendingButton className="btn">Знайти</PendingButton>
      </form>
      {q.trim().length >= 2 && hits.length === 0 && <Empty>Нічого не знайдено за «{q}»</Empty>}
      <div className="space-y-6">
        {kinds.map((k) => (
          <section key={k}>
            <h2 className="mb-2 text-sm font-semibold text-zinc-500">{KIND[k]}</h2>
            <ul className="tile divide-y divide-zinc-100">
              {hits.filter((h) => h.kind === k).map((h, i) => (
                <li key={i}>
                  <Link href={h.href} className="block px-4 py-2.5 hover:bg-zinc-50">
                    <div className="text-sm font-medium">{h.title}</div>
                    <div className="truncate text-xs text-zinc-500">{h.detail}</div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
