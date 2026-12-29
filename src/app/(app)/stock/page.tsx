import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { ArrowRight, Minus, Plus, Trash2 } from "lucide-react";
import { GroupIcon } from "@/components/group-icon";
import { PartNameGroup } from "@/components/part-name-group";
import { Disclosure, Empty, PageHeader, Stat } from "@/components/ui";
import { addStockItem, editPart, removeStockItem, restockPart, seedRequiredStock, updatePart } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { formatDate } from "@/lib/domain";
import { isLow, PART_GROUPS, priceChange } from "@/lib/parts";
import { tireKm } from "@/lib/tires";
import type { Part, Tire } from "@/lib/types";

const uah = (n: number) => `${Math.round(n).toLocaleString("uk-UA")} ₴`;

/** Один рядок складу: запчастина або кілька однакових шин (дисків). */
interface Row {
  key: string;
  type: "tire" | "part";
  group: string;
  /** Що це і який: «Фільтр паливний», «Шина 315/70 R22.5». */
  name: string;
  brand: string | null;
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
      name: [rim ? "Диск" : t.kind === "wheel" ? "Колесо" : "Шина", t.size].filter(Boolean).join(" "),
      brand: t.brand,
      details: [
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
    key: p.id, type: "part", group: p.category ?? "Інше", name: [p.name, p.spec].filter(Boolean).join(" "), brand: p.brand ?? null, details: [p.notes].filter((x): x is string => Boolean(x)),
    qty: p.qty, unit: p.unit ?? "шт", price: p.price, id: p.id, repair: false, added: p.added_on, part: p,
  };
}

/** Склад: усе про запас в одному списку — шини, диски, фільтри, патрубки, світло… */
export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  const sp = await searchParams;
  const d = await loadAll();
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const group = typeof sp.group === "string" ? sp.group : "";
  const view = sp.view === "min" ? "min" : "";
  const required = d.parts.filter((p) => p.min_qty != null && Number(p.min_qty) > 0);
  const low = required.filter(isLow);
  const all = [...tireRows(d.tires.filter((t) => t.status === "stock" || t.status === "repair")), ...d.parts.map(partRow)];
  const count = (g: string) => all.filter((r) => r.group === g && r.qty > 0).length;
  const groups = PART_GROUPS.map((g) => g.id).filter((g) => all.some((r) => r.group === g));
  const list = all
    .filter((r) => !group || r.group === group)
    .filter((r) => view !== "min" || (r.part?.min_qty != null && Number(r.part.min_qty) > 0))
    .filter((r) => !q || [r.name, r.brand ?? "", r.group, ...r.details].some((x) => x.toLowerCase().includes(q)))
    .sort((a, b) => (view === "min" ? (a.part && isLow(a.part) ? 0 : 1) - (b.part && isLow(b.part) ? 0 : 1) : 0) || (a.qty > 0 ? 0 : 1) - (b.qty > 0 ? 0 : 1) || PART_GROUPS.findIndex((g) => g.id === a.group) - PART_GROUPS.findIndex((g) => g.id === b.group) || a.name.localeCompare(b.name, "uk"));
  const value = all.reduce((s, r) => s + (r.price ?? 0) * r.qty, 0);
  const href = (p: Record<string, string>) => {
    const u = new URLSearchParams({ ...(view ? { view } : {}), ...(group ? { group } : {}), ...(q ? { q } : {}), ...p });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    const s = u.toString();
    return s ? `/stock?${s}` : "/stock";
  };
  const back = href({});

  return (
    <>
      <PageHeader title="Склад" subtitle="Усе, що лежить про запас: шини, диски, фільтри, патрубки, світло… Поставили на машину — гроші записались на неї." />

      {sp.added && <p className="toast-in mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">✓ Додано: {String(sp.added)}</p>}
      {low.length > 0 && view !== "min" && (
        <Link href="/stock?view=min" className="toast-in mb-4 flex items-center justify-between gap-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 hover:bg-amber-100">
          <span>Закінчується: {low.slice(0, 3).map((p) => [p.name, p.spec].filter(Boolean).join(" ")).join(", ")}{low.length > 3 ? ` і ще ${low.length - 3}` : ""}</span>
          <ArrowRight className="size-4 shrink-0" />
        </Link>
      )}
      {sp.issued && <p className="toast-in mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">✓ Видано на {String(sp.issued)}, витрата записана на цю машину</p>}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Позицій на складі" value={all.filter((r) => r.qty > 0).length} href="/stock" />
        <Stat label="Склад коштує" value={value ? uah(value) : "—"} />
        <Stat label="Закінчується з мінімуму" value={required.length ? `${low.length} з ${required.length}` : "—"} href="/stock?view=min" />
      </div>

      <Disclosure label="＋ Додати на склад" open={all.length === 0}>
        <form action={addStockItem} className="grid gap-3 sm:grid-cols-4">
          <input type="hidden" name="back" value={back} />
          <PartNameGroup />
          <div><label className="label">Скільки</label><input name="qty" type="number" min={0} step="any" defaultValue={1} className="field" /></div>
          <div><label className="label">Ціна за 1, ₴ <span className="font-normal text-zinc-400">· якщо знаєте</span></label><input name="price" inputMode="decimal" className="field" /></div>
          <div><label className="label">Мінімум на складі <span className="font-normal text-zinc-400">· для обов&apos;язкових</span></label><input name="min_qty" inputMode="decimal" placeholder="напр. 2" className="field" /></div>
          <div><label className="label">Коли купили</label><input name="date" type="date" defaultValue={d.today} max={d.today} className="field" /></div>
          <details className="sm:col-span-4 rounded-2xl bg-zinc-50 px-3 py-2">
            <summary className="cursor-pointer text-sm text-zinc-600">Для шин: рік, протектор, пробіг (необов&apos;язково)</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div><label className="label">Рік</label><input name="year" inputMode="numeric" placeholder="2025" className="field" /></div>
              <div><label className="label">Протектор, мм</label><input name="tread_mm" inputMode="decimal" placeholder="16" className="field" /></div>
              <div><label className="label">Вже пройшла, км</label><input name="km_before" inputMode="numeric" placeholder="0 — нова" className="field" /></div>
            </div>
          </details>
          <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-zinc-500">Є рахунок? Завантажте його у «Вхідні» й натисніть «На склад» — чек збережеться.</p>
            <PendingButton className="btn w-full sm:w-auto">Додати</PendingButton>
          </div>
        </form>
      </Disclosure>

      <div className="my-4 space-y-3">
        <form className="flex gap-2" role="search">
          {group && <input type="hidden" name="group" value={group} />}
          <input name="q" defaultValue={q} placeholder="Пошук: фільтр, 315/70, фара…" className="field min-w-0 flex-1" data-live-filter="#stock-list" />
          <PendingButton className="btn-ghost">Знайти</PendingButton>
        </form>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap">
          <Link href={href({ group: "", view: "" })} className={`chip shrink-0 px-3 py-1.5 text-sm ${!group && !view ? "bg-zinc-900 text-white" : ""}`}>Усе · {all.filter((r) => r.qty > 0).length}</Link>
          <Link href={href({ group: "", view: "min" })} className={`chip shrink-0 px-3 py-1.5 text-sm ${view === "min" ? "bg-zinc-900 text-white" : low.length ? "bg-amber-100 text-amber-900" : ""}`}>Обов&apos;язковий мінімум · {low.length ? `${low.length} закінчується` : required.length}</Link>
          {groups.map((g) => (
            <Link key={g} href={href({ group: g })} className={`chip shrink-0 gap-1.5 py-1 pr-3 pl-1.5 text-sm ${group === g ? "bg-zinc-900 text-white" : ""}`}>
              <GroupIcon group={g} size="sm" /> {g} · {count(g)}
            </Link>
          ))}
        </div>
      </div>

      {view === "min" && (
        <section className="tile mb-4 p-4">
          <h2 className="text-base font-semibold">Обов&apos;язковий мінімум</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Те, що завжди має лежати на складі: фільтри, масло, датчики… У кожної позиції є мінімум. Коли залишок стає меншим за нього, позиція стає жовтою, з&apos;являється в «Сповіщеннях», і адмінам приходить повідомлення в Telegram.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <form action={seedRequiredStock}>
              <input type="hidden" name="back" value="/stock?view=min" />
              <PendingButton className="btn">{required.length ? "Додати те, чого бракує з типового списку" : "Заповнити типовим списком"}</PendingButton>
            </form>
            <span className="text-xs text-zinc-500">Близько 20 позицій для фур і причепів, з кількістю 0. Далі впишіть, що є, фірму і ціну, або додайте свої через «＋ Додати на склад» з полем «Мінімум».</span>
          </div>
        </section>
      )}

      {list.length === 0 ? (
        <Empty>{q ? `Нічого не знайшли за «${q}»` : view === "min" ? "Ще немає обов'язкових позицій: заповніть типовим списком або задайте мінімум запчастині" : "Тут поки порожньо"}</Empty>
      ) : (
        <ul id="stock-list" className="stagger space-y-2">
          {list.map((r) => (
            <li key={r.key} className={`tile flex flex-col p-4 ${r.part && isLow(r.part) ? "ring-2 ring-amber-300" : r.qty === 0 ? "opacity-70" : ""}`}>
              <div className="flex gap-3">
                <GroupIcon group={r.group} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-base font-semibold">{r.name}</div>
                      <div className={`truncate text-sm ${r.brand ? "text-zinc-700" : "text-zinc-400"}`}>{r.brand ?? "фірма не вказана"}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className={`text-lg leading-tight font-semibold tabular-nums ${r.qty === 0 ? "text-rose-600" : ""}`}>
                        {r.qty} <span className="text-sm font-normal text-zinc-500">{r.unit}</span>
                      </div>
                      <div className="text-xs text-zinc-500 tabular-nums">{r.price ? `${r.price.toLocaleString("uk-UA")} ₴ / ${r.unit}` : "ціна —"}</div>
                      {r.part?.min_qty ? <div className={`text-xs tabular-nums ${isLow(r.part) ? "font-medium text-amber-700" : "text-zinc-400"}`}>мінімум {r.part.min_qty}</div> : null}
                      {(() => {
                        const c = priceChange(r.part?.price_history);
                        return c ? <div className={`text-xs tabular-nums ${c.pct > 0 ? "text-rose-600" : c.pct < 0 ? "text-emerald-700" : "text-zinc-400"}`} title="Порівняно з минулою покупкою">було {c.prev.toLocaleString("uk-UA")} ₴ · {c.pct > 0 ? "+" : ""}{c.pct}%</div> : null;
                      })()}
                    </div>
                  </div>
                  <div className="mt-1 truncate text-xs text-zinc-500">
                    {[r.group, r.repair ? "у ремонті" : null, r.qty === 0 ? "закінчилось" : r.part && isLow(r.part) ? "закінчується" : null, ...r.details, r.added ? `з ${formatDate(r.added)}` : null].filter(Boolean).join(" · ")}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2 border-t border-zinc-100 pt-3">
                {r.qty > 0 ? (
                  <Link href={r.type === "tire" ? `/stock/install?id=${r.id}` : `/stock/install?part=${r.id}`} className="btn flex-1 py-2 text-sm whitespace-nowrap sm:flex-none">
                    {r.type === "tire" ? "Поставити на машину" : "Видати на машину"} <ArrowRight className="size-4" />
                  </Link>
                ) : (
                  <span className="flex-1 text-sm text-rose-600 sm:flex-none">Закінчилось — докупити</span>
                )}
                <span className="flex-1 max-sm:hidden" />
                {r.type === "part" && (
                  <form action={updatePart} className="flex items-center rounded-xl border border-zinc-200 bg-white">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="back" value={back} />
                    <button name="delta" value="-1" disabled={r.qty <= 0} aria-label="Мінус один" className="grid size-9 place-items-center rounded-l-xl text-zinc-600 hover:bg-zinc-50 disabled:opacity-30"><Minus className="size-4" /></button>
                    <span className="min-w-8 text-center text-sm font-medium tabular-nums">{r.qty}</span>
                    <button name="delta" value="1" aria-label="Плюс один" className="grid size-9 place-items-center rounded-r-xl text-zinc-600 hover:bg-zinc-50"><Plus className="size-4" /></button>
                  </form>
                )}
                <form action={removeStockItem}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="back" value={back} />
                  <button title={r.qty > 1 ? "Одна штука більше не потрібна: прибрати її зі складу" : "Більше не потрібне: прибрати зі складу"} aria-label="Викинули" className="flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 px-2.5 text-sm text-rose-600 hover:bg-rose-50">
                    <Trash2 className="size-4" /><span className="max-sm:hidden">Викинули</span>
                  </button>
                </form>
              </div>
              {r.part && (
                <details className="mt-2 rounded-xl bg-zinc-50 px-3 py-2 text-sm">
                  <summary className="cursor-pointer text-zinc-600">Докупили · мінімум · змінити</summary>
                  <form action={restockPart} className="mt-3 grid gap-2 sm:grid-cols-5">
                    <input type="hidden" name="id" value={r.part.id} />
                    <input type="hidden" name="back" value={back} />
                    <div><label className="label">Докупили, {r.unit}</label><input name="qty" inputMode="decimal" required className="field" placeholder="2" /></div>
                    <div><label className="label">Ціна за 1, ₴</label><input name="price" inputMode="decimal" className="field" placeholder={r.price ? String(r.price) : ""} /></div>
                    <div><label className="label">Фірма</label><input name="brand" defaultValue={r.part.brand ?? ""} className="field" /></div>
                    <div><label className="label">Де купили</label><input name="supplier" defaultValue={r.part.supplier ?? ""} className="field" /></div>
                    <div className="flex items-end"><PendingButton className="btn w-full">Додати</PendingButton></div>
                  </form>
                  {(r.part.price_history?.length ?? 0) > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs text-zinc-500 tabular-nums">
                      {[...(r.part.price_history ?? [])].reverse().slice(0, 5).map((h, i) => (
                        <li key={i}>{formatDate(h.date)} · {h.price.toLocaleString("uk-UA")} ₴{h.qty ? ` × ${h.qty}` : ""}{h.supplier ? ` · ${h.supplier}` : ""}</li>
                      ))}
                    </ul>
                  )}
                  <form action={editPart} className="mt-3 grid gap-2 border-t border-zinc-200 pt-3 sm:grid-cols-6">
                    <input type="hidden" name="id" value={r.part.id} />
                    <input type="hidden" name="back" value={back} />
                    <div className="sm:col-span-2"><label className="label">Категорія</label>
                      <select name="category" defaultValue={r.part.category ?? "Інше"} className="field">{PART_GROUPS.filter((g) => g.id !== "Шини" && g.id !== "Диски").map((g) => <option key={g.id}>{g.id}</option>)}</select>
                    </div>
                    <div className="sm:col-span-2"><label className="label">Назва</label><input name="name" defaultValue={r.part.name} required className="field" /></div>
                    <div className="sm:col-span-2"><label className="label">Який</label><input name="spec" defaultValue={r.part.spec ?? ""} className="field" /></div>
                    <div className="sm:col-span-2"><label className="label">Фірма</label><input name="brand" defaultValue={r.part.brand ?? ""} className="field" /></div>
                    <div><label className="label">Од.</label><input name="unit" defaultValue={r.unit} className="field" /></div>
                    <div><label className="label">Ціна, ₴</label><input name="price" defaultValue={r.part.price ?? ""} inputMode="decimal" className="field" /></div>
                    <div><label className="label">Мінімум</label><input name="min_qty" defaultValue={r.part.min_qty ?? ""} inputMode="decimal" className="field" placeholder="—" /></div>
                    <div className="flex items-end"><PendingButton className="btn-ghost w-full">Зберегти</PendingButton></div>
                  </form>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
