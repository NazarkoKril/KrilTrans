import { BackLink } from "@/components/back-button";
import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { installFromStock, issuePart } from "@/lib/actions";
import { normalizePlate } from "@/lib/act";
import { loadAll, type AppData } from "@/lib/data";
import { vehicleName } from "@/lib/domain";
import { axlesOf, TIRE_KIND, wheelPositions } from "@/lib/tires";
import type { Part, Tire, Vehicle } from "@/lib/types";

/** Зчепка: фура і причіп, який зараз за нею. Причіп без фури — окремо. */
interface Rig {
  key: string;
  truck: Vehicle | null;
  trailer: Vehicle | null;
  drivers: string[];
}

function rigs(d: AppData): Rig[] {
  const out: Rig[] = [];
  const used = new Set<string>();
  for (const t of d.vehicles.filter((v) => v.status !== "inactive")) {
    const trailer = t.trailer_id ? d.vehicleById.get(t.trailer_id) ?? null : null;
    if (trailer) used.add(trailer.id);
    const drivers = [t.current_driver_id, t.second_driver_id].map((id) => (id ? d.driverById.get(id)?.full_name : null)).filter((x): x is string => Boolean(x));
    out.push({ key: t.id, truck: t, trailer, drivers });
  }
  for (const tr of d.trailers.filter((v) => v.status !== "inactive" && !used.has(v.id))) out.push({ key: tr.id, truck: null, trailer: tr, drivers: [] });
  return out;
}

function matches(r: Rig, q: string) {
  if (!q) return true;
  const plate = normalizePlate(q);
  const text = q.toLowerCase();
  return [r.truck, r.trailer].some((v) => v && (normalizePlate(v.plate).includes(plate) || v.alias?.toLowerCase().includes(text))) || r.drivers.some((n) => n.toLowerCase().includes(text));
}

const SLOT: Record<string, string> = { O: "зовн.", I: "внутр.", "": "" };

/** Колеса однієї машини рядками по осях: ліві — зліва, праві — справа. Кожне колесо — кнопка «поставити сюди». */
function WheelButtons({ v, item, d }: { v: Vehicle; item: Tire; d: AppData }) {
  const rim = item.kind === "rim";
  const on = new Map(d.tires.filter((t) => t.vehicle_id === v.id && t.status === "on" && (t.kind === "rim") === rim).map((t) => [t.position, t]));
  const pos = wheelPositions(v);
  return (
    <div className="space-y-1.5">
      {axlesOf(v).map((_, i) => {
        const axle = i + 1;
        const side = (s: "L" | "R") => pos.filter((p) => p.axle === axle && p.side === s);
        const left = side("L");
        const right = side("R").reverse();
        const btn = (p: (typeof pos)[number]) => {
          const cur = on.get(p.code);
          const same = cur && item.size && cur.size === item.size;
          return (
            <button
              key={p.code}
              name="target"
              value={`${v.id}:${p.code}`}
              title={`${p.label}: поставити сюди`}
              className={`min-w-0 flex-1 rounded-xl px-2 py-2 text-left text-xs ring-1 transition hover:bg-sky-50 hover:ring-sky-400 ${cur ? "bg-white ring-zinc-200" : "bg-emerald-50 ring-emerald-300"}`}
            >
              <span className="block font-semibold">{p.side === "L" ? "Ліве" : "Праве"} {SLOT[p.slot]}</span>
              <span className={`block truncate ${cur ? "text-zinc-500" : "text-emerald-700"}`}>
                {cur ? `${cur.brand ?? "стоїть"}${same ? " · той самий розмір" : cur.size ? ` · ${cur.size}` : ""}` : "вільне"}
              </span>
            </button>
          );
        };
        return (
          <div key={axle} className="flex items-stretch gap-1.5">
            <div className="flex min-w-0 flex-1 gap-1.5">{left.map(btn)}</div>
            <div className="grid w-10 shrink-0 place-items-center text-[11px] text-zinc-400">{axle} вісь</div>
            <div className="flex min-w-0 flex-1 gap-1.5">{right.map(btn)}</div>
          </div>
        );
      })}
    </div>
  );
}

function RigTitle({ r }: { r: Rig }) {
  return (
    <span className="min-w-0">
      <span className="block text-base font-semibold">
        {r.truck ? vehicleName(r.truck) : `Причіп ${vehicleName(r.trailer)} — без фури`}
      </span>
      <span className="block truncate text-sm text-zinc-500">
        {[r.truck ? (r.trailer ? `причіп ${vehicleName(r.trailer)}` : "без причепа") : null, r.drivers.join(", ")].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}

/**
 * Поставити зі складу: шукаєте фуру за номером, назвою чи водієм, а причіп, який зараз за нею,
 * показується одразу під нею. Тиснете на потрібне колесо — і готово.
 */
export default async function StockInstallPage({ searchParams }: PageProps<"/stock/install">) {
  const sp = await searchParams;
  const d = await loadAll();
  const tire = typeof sp.id === "string" ? d.tires.find((t) => t.id === sp.id) : undefined;
  const part: Part | undefined = typeof sp.part === "string" ? d.parts.find((p) => p.id === sp.part) : undefined;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const back = `/stock?group=${encodeURIComponent(part ? part.category ?? "Інше" : tire?.kind === "rim" ? "Диски" : "Шини")}`;

  if ((!tire || (tire.status !== "stock" && tire.status !== "repair")) && !part)
    return (
      <>
        <PageHeader title="Поставити зі складу" />
        <Empty>Цього вже немає на складі. <Link href="/stock" className="underline">Назад на склад</Link></Empty>
      </>
    );

  const all = rigs(d);
  const list = all.filter((r) => matches(r, q));
  const openKey = typeof sp.open === "string" ? sp.open : list.length === 1 ? list[0].key : null;
  const title = tire
    ? [TIRE_KIND[tire.kind ?? "tire"], tire.brand, tire.size, tire.year ? `${tire.year} р.` : null].filter(Boolean).join(" · ")
    : `${[part!.name, part!.spec, part!.brand].filter(Boolean).join(" ")} · на складі ${part!.qty} ${part!.unit ?? "шт"}`;

  return (
    <>
      <BackLink href={back}>Склад</BackLink>
      <PageHeader
        title={tire ? "На яку машину поставити?" : "На яку машину видати?"}
        subtitle="Знайдіть фуру за номером, назвою чи водієм. Причіп, який зараз за нею, видно одразу під нею."
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-50 px-4 py-3">
        <span className="font-medium">{title}</span>
      </div>

      <form className="mb-4 flex gap-2">
        {tire && <input type="hidden" name="id" value={tire.id} />}
        {part && <input type="hidden" name="part" value={part.id} />}
        <input name="q" defaultValue={q} placeholder="3031, Біла, Петренко…" className="field min-w-0 flex-1" autoFocus={!q} />
        <PendingButton className="btn-ghost">Знайти</PendingButton>
        {q && <Link href={`/stock/install?${tire ? `id=${tire.id}` : `part=${part!.id}`}`} className="btn-ghost">Усі</Link>}
      </form>

      {list.length === 0 ? (
        <Empty>Нічого не знайшли за «{q}»</Empty>
      ) : (
        <ul className="space-y-2">
          {list.map((r) => (
            <li key={r.key}>
              <details id={`rig-${r.key}`} open={openKey === r.key} className="tile group scroll-mt-24 p-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4">
                  <RigTitle r={r} />
                  <span className="shrink-0 text-sm text-sky-700 group-open:hidden">Вибрати →</span>
                </summary>
                <div className="space-y-4 border-t border-zinc-100 p-4">
                  {tire && (
                    <form action={installFromStock} className="space-y-4">
                      <input type="hidden" name="id" value={tire.id} />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <select name="old_to" className="field" aria-label="Що зробити з тим, що стояло">
                          <option value="stock">те, що стояло — на склад</option>
                          <option value="repair">те, що стояло — в ремонт</option>
                          <option value="scrapped">те, що стояло — списати (зношене)</option>
                        </select>
                        <input name="date" type="date" defaultValue={d.today} className="field" aria-label="Дата" />
                      </div>
                      {[r.truck, r.trailer].filter((v): v is Vehicle => Boolean(v)).map((v) => (
                        <div key={v.id}>
                          <div className="mb-1.5 flex items-center gap-2 text-sm font-medium">
                            {v.kind === "truck" ? "Фура" : "Причіп"} {vehicleName(v)}
                            {v.kind === "truck" && <Badge tone="bg-zinc-100 text-zinc-600">кабіна вгорі</Badge>}
                          </div>
                          <WheelButtons v={v} item={tire} d={d} />
                        </div>
                      ))}
                      <p className="text-xs text-zinc-500">Натисніть на колесо, куди ставите. Зелене — вільне. Запишеться з датою і пробігом машини{tire.price ? `, а ціна ${tire.price.toLocaleString("uk-UA")} ₴ піде у витрати цієї машини` : ""}.</p>
                    </form>
                  )}
                  {part && (
                    <form action={issuePart} className="space-y-3">
                      <input type="hidden" name="id" value={part.id} />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label className="label">Скільки, {part.unit ?? "шт"}</label>
                          <input name="qty" type="number" min={0.01} step="any" max={part.qty} defaultValue={1} className="field" />
                        </div>
                        <div>
                          <label className="label">Дата</label>
                          <input name="date" type="date" defaultValue={d.today} className="field" />
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {r.truck && <button name="vehicle_id" value={r.truck.id} className="btn">На фуру {r.truck.plate}</button>}
                        {r.trailer && <button name="vehicle_id" value={r.trailer.id} className="btn">На причіп {r.trailer.plate}</button>}
                      </div>
                      {part.price && <p className="text-xs text-zinc-500">У витрати машини піде {part.price.toLocaleString("uk-UA")} ₴ за {part.unit ?? "шт"}.</p>}
                    </form>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
