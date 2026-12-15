import Link from "next/link";
import { PartNameGroup } from "@/components/part-name-group";
import { Badge, Disclosure, Empty, PageHeader, Stat } from "@/components/ui";
import { addStockItem, removeStockItem, updatePart } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { formatDate } from "@/lib/domain";
import { groupIcon, PART_GROUPS } from "@/lib/parts";
import { tireKm } from "@/lib/tires";
import type { Part, Tire } from "@/lib/types";

const uah = (n: number) => `${Math.round(n).toLocaleString("uk-UA")} ₴`;

/** Один рядок складу: запчастина або кілька однакових шин (дисків). */
interface Row {
  key: string;
  type: "tire" | "part";
  group: string;
  name: string;
  details: string[];
  qty: number;
  unit: string;
  price: number | null;
  /** Перший id — його ставимо, видаємо чи викидаємо. */
  id: string;
  repair: boolean;
  added: string | null;
  part?: Part;
}

function tireRows(tires: Tire[]): Row[] {
  const groups = new Map<string, Tire[]>();
  for (const t of tires) {
    const k = [t.status, t.kind, t.brand, t.size, t.year, t.tread_mm, t.km_before, t.price].join("|");
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  return [...groups.entries()].map(([key, list]) => {
    const t = list[0];
    const rim = t.kind === "rim";
    const km = tireKm(t);
    return {
      key,
      type: "tire",
      group: rim ? "Диски" : "Шини",
      name: [t.brand, t.size].filter(Boolean).join(" ") || (rim ? "Диск" : "Шина"),
      details: [
        t.kind === "wheel" ? "шина на диску" : null,
        t.year ? `${t.year} р.` : null,
        !rim && t.tread_mm != null ? `протектор ${t.tread_mm} мм` : null,
        !rim ? (km ? `пройшла ${km.toLocaleString("uk-UA")} км` : "нова") : null,
        t.serial,
        t.notes,
      ].filter((x): x is string => Boolean(x)),
      qty: list.length,
      unit: "шт",
      price: t.price ?? null,
      id: t.id,
      repair: t.status === "repair",
      added: t.added_on ?? null,
    };
  });
}

function partRow(p: Part): Row {
  return {
    key: p.id, type: "part", group: p.category ?? "Інше", name: p.name, details: [p.notes].filter((x): x is string => Boolean(x)),
    qty: p.qty, unit: p.unit ?? "шт", price: p.price, id: p.id, repair: false, added: p.added_on, part: p,
  };
}

/** Склад: усе про запас в одному списку — шини, диски, фільтри, патрубки, світло… */
export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  const sp = await searchParams;
  const d = await loadAll();
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const group = typeof sp.group === "string" ? sp.group : "";
  const all = [...tireRows(d.tires.filter((t) => t.status === "stock" || t.status === "repair")), ...d.parts.map(partRow)];
  const count = (g: string) => all.filter((r) => r.group === g && r.qty > 0).length;
  const groups = PART_GROUPS.map((g) => g.id).filter((g) => all.some((r) => r.group === g));
  const list = all
    .filter((r) => !group || r.group === group)
    .filter((r) => !q || [r.name, r.group, ...r.details].some((x) => x.toLowerCase().includes(q)))
    .sort((a, b) => (a.qty > 0 ? 0 : 1) - (b.qty > 0 ? 0 : 1) || PART_GROUPS.findIndex((g) => g.id === a.group) - PART_GROUPS.findIndex((g) => g.id === b.group) || a.name.localeCompare(b.name, "uk"));
  const value = all.reduce((s, r) => s + (r.price ?? 0) * r.qty, 0);
  const href = (p: Record<string, string>) => {
    const u = new URLSearchParams({ ...(group ? { group } : {}), ...(q ? { q } : {}), ...p });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    const s = u.toString();
    return s ? `/stock?${s}` : "/stock";
  };
  const back = href({});

  return (
    <>
      <PageHeader title="Склад" subtitle="Усе, що лежить про запас: шини, диски, фільтри, патрубки, світло… Поставили на машину — гроші записались на неї." />

      {sp.added && <p className="toast-in mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">✓ Додано: {String(sp.added)}</p>}
      {sp.issued && <p className="toast-in mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">✓ Видано на {String(sp.issued)}, витрата записана на цю машину</p>}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Позицій на складі" value={all.filter((r) => r.qty > 0).length} href="/stock" />
        <Stat label="Склад коштує" value={value ? uah(value) : "—"} />
        <Stat label="Закінчилось" value={all.filter((r) => r.qty === 0).length} />
      </div>

      <Disclosure label="＋ Додати на склад" open={all.length === 0}>
        <form action={addStockItem} className="grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="back" value={back} />
          <PartNameGroup />
          <div><label className="label">Скільки</label><input name="qty" type="number" min={0} step="any" defaultValue={1} className="field" /></div>
          <div><label className="label">Ціна за 1, ₴ <span className="font-normal text-zinc-400">· якщо знаєте</span></label><input name="price" inputMode="decimal" className="field" /></div>
          <details className="sm:col-span-3 rounded-2xl bg-zinc-50 px-3 py-2">
            <summary className="cursor-pointer text-sm text-zinc-600">Для шин і дисків: розмір, рік, протектор (необов&apos;язково)</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <div><label className="label">Розмір</label><input name="size" placeholder="315/70 R22.5" className="field" /></div>
              <div><label className="label">Рік</label><input name="year" inputMode="numeric" placeholder="2025" className="field" /></div>
              <div><label className="label">Протектор, мм</label><input name="tread_mm" inputMode="decimal" placeholder="16" className="field" /></div>
              <div><label className="label">Вже пройшла, км</label><input name="km_before" inputMode="numeric" placeholder="0 — нова" className="field" /></div>
            </div>
          </details>
          <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-zinc-500">Є рахунок? Завантажте його у «Вхідні» й натисніть «📦 На склад» — чек збережеться.</p>
            <button className="btn w-full sm:w-auto">Додати</button>
          </div>
        </form>
      </Disclosure>

      <div className="my-4 space-y-3">
        <form className="flex gap-2" role="search">
          {group && <input type="hidden" name="group" value={group} />}
          <input name="q" defaultValue={q} placeholder="Пошук: фільтр, 315/70, фара…" className="field min-w-0 flex-1" data-live-filter="#stock-list" />
          <button className="btn-ghost">Знайти</button>
        </form>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap">
          <Link href={href({ group: "" })} className={`chip shrink-0 px-3 py-1.5 text-sm ${!group ? "bg-zinc-900 text-white" : ""}`}>Усе · {all.filter((r) => r.qty > 0).length}</Link>
          {groups.map((g) => (
            <Link key={g} href={href({ group: g })} className={`chip shrink-0 px-3 py-1.5 text-sm ${group === g ? "bg-zinc-900 text-white" : ""}`}>
              {groupIcon(g)} {g} · {count(g)}
            </Link>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <Empty>{q ? `Нічого не знайшли за «${q}»` : "Тут поки порожньо"}</Empty>
      ) : (
        <ul id="stock-list" className="stagger space-y-2">
          {list.map((r) => (
            <li key={r.key} className="tile p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold">{r.name}</span>
                    <Badge tone={r.qty > 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}>
                      {r.qty > 0 ? `${r.qty} ${r.unit}` : "закінчилось"}
                    </Badge>
                    {r.repair && <Badge tone="bg-amber-100 text-amber-800">у ремонті</Badge>}
                  </div>
                  <div className="mt-0.5 text-sm text-zinc-500">
                    {[`${groupIcon(r.group)} ${r.group}`, ...r.details, r.price ? `${r.price.toLocaleString("uk-UA")} ₴ за ${r.unit}` : null, r.added ? `на складі з ${formatDate(r.added)}` : null].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                  {r.qty > 0 && (
                    <Link href={r.type === "tire" ? `/stock/install?id=${r.id}` : `/stock/install?part=${r.id}`} className="btn flex-1 whitespace-nowrap py-1.5 text-sm sm:flex-none">
                      → {r.type === "tire" ? "Поставити" : "Видати"} на машину
                    </Link>
                  )}
                  {r.type === "part" && (
                    <details className="relative">
                      <summary className="btn-ghost cursor-pointer list-none py-1.5 text-sm">Кількість</summary>
                      <form action={updatePart} className="pop absolute right-0 z-10 mt-1 flex w-56 gap-1.5 rounded-2xl bg-white p-2 shadow-lg ring-1 ring-zinc-200">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="back" value={back} />
                        <input name="qty" type="number" min={0} step="any" defaultValue={r.qty} className="field min-w-0 flex-1 py-1" aria-label="Скільки зараз" />
                        <button className="btn py-1 text-sm">OK</button>
                      </form>
                    </details>
                  )}
                  <form action={removeStockItem}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="back" value={back} />
                    <button title={r.qty > 1 ? "Одна штука більше не потрібна: прибрати її зі складу" : "Більше не потрібне: прибрати зі складу"} className="btn-ghost py-1.5 text-sm text-rose-700">
                      Викинули
                    </button>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
