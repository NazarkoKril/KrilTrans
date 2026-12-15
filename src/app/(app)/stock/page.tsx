import Link from "next/link";
import { Badge, Disclosure, Empty, PageHeader, Stat } from "@/components/ui";
import { addStockItem, installFromStock, removeStockItem } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { formatDate, vehicleName } from "@/lib/domain";
import { TIRE_KIND, TIRE_STATUS, tireKm, wheelPositions } from "@/lib/tires";
import type { Tire } from "@/lib/types";

const KINDS = [
  ["all", "Усе"],
  ["tire", "Шини"],
  ["rim", "Диски"],
] as const;
const STATUSES = ["stock", "on", "repair", "scrapped"] as const;

const STATUS_TONE: Record<Tire["status"], string> = {
  stock: "bg-emerald-100 text-emerald-800",
  on: "bg-sky-100 text-sky-800",
  repair: "bg-amber-100 text-amber-800",
  scrapped: "bg-zinc-200 text-zinc-600",
};

/** Склад: шини, диски і колеса. Додати, поставити на машину, списати чи видалити. */
export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  const sp = await searchParams;
  const d = await loadAll();
  const kind = KINDS.find(([k]) => k === sp.kind)?.[0] ?? "all";
  const status = (STATUSES as readonly string[]).includes(String(sp.status)) ? (sp.status as Tire["status"]) : "stock";
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const isKind = (t: Tire) => kind === "all" || (kind === "rim" ? t.kind === "rim" : t.kind !== "rim");
  const list = d.tires
    .filter((t) => t.status === status && isKind(t))
    .filter((t) => !q || [t.brand, t.size, t.serial, t.supplier, t.notes].some((x) => x?.toLowerCase().includes(q)))
    .sort((a, b) => `${a.brand} ${a.size}`.localeCompare(`${b.brand} ${b.size}`));
  const count = (s: Tire["status"]) => d.tires.filter((t) => t.status === s && isKind(t)).length;
  const href = (p: Record<string, string>) => `/stock?${new URLSearchParams({ kind, status, ...(q ? { q } : {}), ...p })}`;
  const back = href({});
  const units = [...d.vehicles, ...d.trailers].filter((v) => v.status !== "inactive");
  const onPos = new Map(d.tires.filter((t) => t.status === "on").map((t) => [`${t.vehicle_id}:${t.position}:${t.kind === "rim" ? "rim" : "tire"}`, t]));
  const inStock = d.tires.filter((t) => t.status === "stock");

  return (
    <>
      <PageHeader
        title="Склад шин і дисків"
        subtitle="Що є на складі, що стоїть на машинах, що в ремонті. Звідси можна поставити на будь-яке колесо."
      />

      {sp.added && <p className="mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">✓ Додано на склад: {String(sp.added)}</p>}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Шин на складі" value={inStock.filter((t) => t.kind !== "rim").length} href="/stock?kind=tire&status=stock" />
        <Stat label="Дисків на складі" value={inStock.filter((t) => t.kind === "rim").length} href="/stock?kind=rim&status=stock" />
        <Stat label="У ремонті" value={d.tires.filter((t) => t.status === "repair").length} href="/stock?status=repair" />
        <Stat label="На машинах" value={d.tires.filter((t) => t.status === "on").length} href="/stock?status=on" />
      </div>

      <Disclosure label="＋ Додати на склад" open={inStock.length === 0}>
        <form action={addStockItem} className="grid gap-3 sm:grid-cols-4">
          <div className="sm:col-span-4 flex flex-wrap gap-2">
            {(["tire", "rim", "wheel"] as const).map((k, i) => (
              <label key={k} className="cursor-pointer">
                <input type="radio" name="kind" value={k} defaultChecked={i === 0} className="peer sr-only" />
                <span className="chip px-3 py-2 text-sm peer-checked:bg-zinc-900 peer-checked:text-white">{TIRE_KIND[k]}</span>
              </label>
            ))}
          </div>
          <div className="sm:col-span-2"><label className="label">Фірма, модель</label><input name="brand" placeholder="Michelin X MultiWay" className="field" /></div>
          <div><label className="label">Розмір</label><input name="size" placeholder="315/70 R22.5" className="field" /></div>
          <div><label className="label">Рік</label><input name="year" inputMode="numeric" placeholder="2025" className="field" /></div>
          <div><label className="label">Протектор, мм</label><input name="tread_mm" inputMode="decimal" placeholder="16" className="field" /></div>
          <div><label className="label">Вже пройшла, км</label><input name="km_before" inputMode="numeric" placeholder="0 — нова" className="field" /></div>
          <div><label className="label">DOT / номер</label><input name="serial" className="field" /></div>
          <div><label className="label">Кількість</label><input name="qty" type="number" min={1} max={20} defaultValue={1} className="field" /></div>
          <div><label className="label">Ціна за 1, ₴</label><input name="price" inputMode="decimal" className="field" /></div>
          <div><label className="label">Де купили</label><input name="supplier" className="field" /></div>
          <div className="sm:col-span-2"><label className="label">Примітка</label><input name="notes" placeholder="напр. знята з BC 4417, ціла" className="field" /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="as_expense" className="size-4" /> Записати покупку у витрати (категорія «Шини»)</label>
          <div className="sm:text-right"><button className="btn w-full sm:w-auto">Додати</button></div>
        </form>
      </Disclosure>

      <div className="my-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-2xl bg-zinc-200/70 p-1 text-sm">
          {KINDS.map(([k, label]) => (
            <Link key={k} href={href({ kind: k })} className={`rounded-xl px-3.5 py-1.5 font-medium ${kind === k ? "bg-white shadow-sm" : "text-zinc-600"}`}>{label}</Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <Link key={s} href={href({ status: s })} className={`chip px-3 py-1.5 text-sm ${status === s ? "bg-zinc-900 text-white" : ""}`}>
              {TIRE_STATUS[s]} · {count(s)}
            </Link>
          ))}
        </div>
        <form className="flex min-w-0 flex-1 gap-2 sm:max-w-xs">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="status" value={status} />
          <input name="q" defaultValue={q} placeholder="Фірма, розмір, DOT…" className="field min-w-0 flex-1" />
        </form>
      </div>

      {list.length === 0 ? (
        <Empty>Тут нічого немає</Empty>
      ) : (
        <ul className="space-y-2">
          {list.map((t) => {
            const v = t.vehicle_id ? d.vehicleById.get(t.vehicle_id) : undefined;
            const pos = v && t.position ? wheelPositions(v).find((p) => p.code === t.position) : undefined;
            return (
              <li key={t.id} className="tile p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold">{t.brand ?? TIRE_KIND[t.kind ?? "tire"]}</span>
                      {t.kind && t.kind !== "tire" && <Badge tone="bg-violet-100 text-violet-800">{TIRE_KIND[t.kind]}</Badge>}
                      <Badge tone={STATUS_TONE[t.status]}>{TIRE_STATUS[t.status]}</Badge>
                    </div>
                    <div className="mt-0.5 text-sm text-zinc-600">
                      {[t.size, t.year ? `${t.year} р.` : null, t.tread_mm != null ? `протектор ${t.tread_mm} мм` : null, t.kind !== "rim" ? `пройшла ${tireKm(t, v).toLocaleString("uk-UA")} км` : null, t.serial].filter(Boolean).join(" · ")}
                    </div>
                    <div className="text-xs text-zinc-500">
                      {[t.added_on ? `на склад ${formatDate(t.added_on)}` : null, t.price ? `${t.price.toLocaleString("uk-UA")} ₴` : null, t.supplier, t.notes].filter(Boolean).join(" · ")}
                    </div>
                    {v && (
                      <Link href={`/fleet/${v.id}?tab=tires&pos=${t.position}`} className="mt-1 inline-block text-sm text-sky-700 hover:underline">
                        {vehicleName(v)} · {pos?.label ?? t.position} · з {formatDate(t.installed_on)}
                      </Link>
                    )}
                  </div>
                  {t.status !== "on" && (
                    <form action={removeStockItem} className="flex gap-1.5">
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="back" value={back} />
                      {t.status !== "scrapped" && <button name="mode" value="scrap" className="btn-ghost py-1 text-xs">Списати</button>}
                      <button name="mode" value="delete" className="btn-ghost py-1 text-xs text-rose-700">Видалити</button>
                    </form>
                  )}
                </div>

                {(t.status === "stock" || t.status === "repair") && (
                  <details className="mt-3 rounded-2xl bg-zinc-50 p-3">
                    <summary className="cursor-pointer text-sm font-medium">→ Поставити на машину</summary>
                    <form action={installFromStock} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="back" value={back} />
                      <select name="target" required className="field" defaultValue="">
                        <option value="" disabled>Машина і колесо…</option>
                        {units.map((u) => (
                          <optgroup key={u.id} label={`${vehicleName(u)}${u.kind === "trailer" ? " (причіп)" : ""}`}>
                            {wheelPositions(u).map((p) => {
                              const busy = onPos.get(`${u.id}:${p.code}:${t.kind === "rim" ? "rim" : "tire"}`);
                              return <option key={p.code} value={`${u.id}:${p.code}`}>{p.label}{busy ? ` — зараз ${busy.brand ?? "стоїть"}` : " — вільне"}</option>;
                            })}
                          </optgroup>
                        ))}
                      </select>
                      <select name="old_to" className="field" aria-label="Що зробити зі старою">
                        <option value="stock">стару — на склад</option>
                        <option value="repair">стару — в ремонт</option>
                        <option value="scrapped">стару — списати</option>
                      </select>
                      <input name="date" type="date" className="field" aria-label="Дата" />
                      <button className="btn">Поставити</button>
                    </form>
                    <p className="mt-1.5 text-[11px] text-zinc-500">Одразу запишеться на колесо з датою і пробігом машини, а те, що там стояло, піде на склад, у ремонт чи списання.</p>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
