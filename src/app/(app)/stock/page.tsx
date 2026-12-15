import Link from "next/link";
import { Badge, Disclosure, Empty, PageHeader, Stat } from "@/components/ui";
import { addStockItem, removeStockItem, updatePart } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { formatDate, vehicleName } from "@/lib/domain";
import { TIRE_KIND, TIRE_STATUS, tireKm, wheelPositions } from "@/lib/tires";
import type { Part, Tire } from "@/lib/types";

const KINDS = [
  ["all", "Колеса"],
  ["tire", "Шини"],
  ["rim", "Диски"],
  ["part", "Запчастини"],
] as const;

const PART_GROUPS = ["Світло", "Патрубки", "Фільтри", "Гальма", "Підвіска", "Електрика", "Рідини", "Кріплення", "Кузов", "Інше"];
const uah = (n: number) => `${Math.round(n).toLocaleString("uk-UA")} ₴`;
const STATUSES = ["stock", "on", "repair", "scrapped"] as const;

const STATUS_TONE: Record<Tire["status"], string> = {
  stock: "bg-emerald-100 text-emerald-800",
  on: "bg-sky-100 text-sky-800",
  repair: "bg-amber-100 text-amber-800",
  scrapped: "bg-zinc-200 text-zinc-600",
};

/** Склад: шини, диски, колеса і запчастини. Додати, поставити чи видати на машину, списати чи видалити. */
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
  const inStock = d.tires.filter((t) => t.status === "stock");
  const value = inStock.reduce((s, t) => s + (t.price ?? 0), 0) + d.parts.reduce((s, p) => s + (p.price ?? 0) * p.qty, 0);
  const isParts = kind === "part";
  const group = typeof sp.group === "string" ? sp.group : "";
  const parts = d.parts
    .filter((p) => !group || (p.category ?? "Інше") === group)
    .filter((p) => !q || [p.name, p.category, p.supplier, p.notes].some((x) => x?.toLowerCase().includes(q)));
  const groups = [...new Set(d.parts.map((p) => p.category ?? "Інше"))].sort();

  return (
    <>
      <PageHeader
        title="Склад"
        subtitle="Шини, диски і запчастини про запас. Купили — поклали сюди; поставили на машину — гроші записались на цю машину."
      />

      {sp.added && <p className="mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">✓ Додано на склад: {String(sp.added)}</p>}
      {sp.issued && <p className="mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">✓ Видано на {String(sp.issued)}, витрата записана на цю машину</p>}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Шин на складі" value={inStock.filter((t) => t.kind !== "rim").length} href="/stock?kind=tire&status=stock" />
        <Stat label="Дисків на складі" value={inStock.filter((t) => t.kind === "rim").length} href="/stock?kind=rim&status=stock" />
        <Stat label="Запчастин (позицій)" value={d.parts.filter((p) => p.qty > 0).length} href="/stock?kind=part" />
        <Stat label="Склад коштує" value={uah(value)} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Disclosure label="＋ Шини, диски, колеса" open={!isParts && inStock.length === 0}>
          <form action={addStockItem} className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2 flex flex-wrap gap-2">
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
            <p className="text-xs text-zinc-500 sm:col-span-2">Ціна піде у витрати тієї машини, на яку поставите. Є рахунок? Завантажте його у «Вхідні» і натисніть «📦 На склад» — так і чек збережеться.</p>
            <div className="sm:col-span-2 sm:text-right"><button className="btn w-full sm:w-auto">Додати</button></div>
          </form>
        </Disclosure>
        <Disclosure label="＋ Запчастина (фари, патрубки, фільтри…)" open={isParts && d.parts.length === 0}>
          <form action={addStockItem} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="kind" value="part" />
            <div className="sm:col-span-2"><label className="label">Що це</label><input name="name" required placeholder="Фара ліва DAF XF 106" className="field" /></div>
            <div>
              <label className="label">Група</label>
              <input name="category" list="part-groups" placeholder="Світло" className="field" />
              <datalist id="part-groups">{PART_GROUPS.map((g) => <option key={g} value={g} />)}</datalist>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label">Кількість</label><input name="qty" type="number" min={0} step="any" defaultValue={1} className="field" /></div>
              <div><label className="label">Одиниця</label><input name="unit" defaultValue="шт" className="field" /></div>
            </div>
            <div><label className="label">Ціна за 1, ₴</label><input name="price" inputMode="decimal" className="field" /></div>
            <div><label className="label">Де купили</label><input name="supplier" className="field" /></div>
            <div className="sm:col-span-2"><label className="label">Примітка</label><input name="notes" placeholder="напр. підходить на 3031 і 9091" className="field" /></div>
            <div className="sm:col-span-2 sm:text-right"><button className="btn w-full sm:w-auto">Додати</button></div>
          </form>
        </Disclosure>
      </div>

      <div className="my-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-2xl bg-zinc-200/70 p-1 text-sm">
          {KINDS.map(([k, label]) => (
            <Link key={k} href={href({ kind: k })} className={`rounded-xl px-3.5 py-1.5 font-medium ${kind === k ? "bg-white shadow-sm" : "text-zinc-600"}`}>{label}</Link>
          ))}
        </div>
        {isParts ? (
          <div className="flex flex-wrap gap-1.5">
            {["", ...groups].map((g) => (
              <Link key={g || "all"} href={`/stock?kind=part${g ? `&group=${encodeURIComponent(g)}` : ""}`} className={`chip px-3 py-1.5 text-sm ${group === g ? "bg-zinc-900 text-white" : ""}`}>
                {g || "Усі"}
              </Link>
            ))}
          </div>
        ) : (
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <Link key={s} href={href({ status: s })} className={`chip px-3 py-1.5 text-sm ${status === s ? "bg-zinc-900 text-white" : ""}`}>
              {TIRE_STATUS[s]} · {count(s)}
            </Link>
          ))}
        </div>
        )}
        <form className="flex min-w-0 flex-1 gap-2 sm:max-w-xs">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="status" value={status} />
          <input name="q" defaultValue={q} placeholder={isParts ? "Фара, патрубок, фільтр…" : "Фірма, розмір, DOT…"} className="field min-w-0 flex-1" />
        </form>
      </div>

      {isParts ? (
        <PartList parts={parts} back={back} />
      ) : list.length === 0 ? (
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
                      {t.status !== "scrapped" && <button name="mode" value="scrap" title="Зношена чи зламана: прибрати зі складу, але лишити в історії" className="btn-ghost py-1 text-xs">Списати (зношена)</button>}
                      <button name="mode" value="delete" title="Додали помилково: стерти запис зовсім" className="btn-ghost py-1 text-xs text-rose-700">Видалити</button>
                    </form>
                  )}
                </div>

                {(t.status === "stock" || t.status === "repair") && (
                  <Link href={`/stock/install?id=${t.id}`} className="btn mt-3 w-full sm:w-auto">→ Поставити на машину</Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!isParts && (
        <p className="mt-4 text-xs text-zinc-500">
          <b>Списати</b> — шина зношена чи зламана: зникає зі складу, але лишається в історії й у вкладці «Списані». <b>Видалити</b> — додали помилково: запис стирається зовсім.
        </p>
      )}
    </>
  );
}

function PartList({ parts, back }: { parts: Part[]; back: string }) {
  if (parts.length === 0) return <Empty>Запчастин тут поки немає. Додайте вручну або з рахунку у «Вхідних» кнопкою «📦 На склад».</Empty>;
  return (
    <ul className="space-y-2">
      {parts.map((p) => (
        <li key={p.id} className="tile p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold">{p.name}</span>
                {p.category && <Badge tone="bg-violet-100 text-violet-800">{p.category}</Badge>}
                <Badge tone={p.qty > 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}>
                  {p.qty > 0 ? `${p.qty} ${p.unit ?? "шт"}` : "закінчилось"}
                </Badge>
              </div>
              <div className="mt-0.5 text-xs text-zinc-500">
                {[p.price ? `${p.price.toLocaleString("uk-UA")} ₴ за ${p.unit ?? "шт"}` : null, p.supplier, `на склад ${formatDate(p.added_on)}`, p.notes].filter(Boolean).join(" · ")}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {p.qty > 0 && <Link href={`/stock/install?part=${p.id}`} className="btn py-1.5 text-sm">→ Видати на машину</Link>}
              <details className="relative">
                <summary className="btn-ghost cursor-pointer list-none py-1.5 text-sm">Кількість</summary>
                <form action={updatePart} className="absolute right-0 z-10 mt-1 flex w-56 gap-1.5 rounded-2xl bg-white p-2 shadow-lg ring-1 ring-zinc-200">
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="back" value={back} />
                  <input name="qty" type="number" min={0} step="any" defaultValue={p.qty} className="field min-w-0 flex-1 py-1" aria-label="Скільки зараз" />
                  <button className="btn py-1 text-sm">OK</button>
                </form>
              </details>
              <form action={updatePart}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="back" value={back} />
                <button name="mode" value="delete" title="Додали помилково: стерти запис" className="btn-ghost py-1.5 text-sm text-rose-700">Видалити</button>
              </form>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
