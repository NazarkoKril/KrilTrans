import { PendingButton } from "@/components/pending-button";
import { X } from "lucide-react";
import { FileInput } from "@/components/file-input";
import Link from "next/link";
import { Badge, Card, Disclosure, Empty } from "@/components/ui";
import { TireLegend, TireScheme } from "@/components/tire-scheme";
import { installFromStock, replaceTire, reportTire, setTireLayout } from "@/lib/actions";
import type { AppData } from "@/lib/data";
import { formatDate, vehicleName } from "@/lib/domain";
import { axlesOf, MIN_TREAD_MM, openProblem, TIRE_EVENT, TIRE_KIND, tireKm, tireTitle, wheelPositions } from "@/lib/tires";
import { WheelInfo } from "@/components/wheel-info";
import { ReplaceWheelsForm } from "@/components/replace-wheels";
import type { Vehicle } from "@/lib/types";

/** Вкладка «Шини»: схема коліс, що де стоїть, скільки пройшло, історія кожного колеса. */
export function TiresTab({ v, d, pos }: { v: Vehicle; d: AppData; pos: string | null }) {
  const base = `/fleet/${v.id}?tab=tires`;
  const positions = wheelPositions(v);
  const sel = positions.find((p) => p.code === pos) ?? null;
  const onVehicle = d.tires.filter((t) => t.vehicle_id === v.id && t.status === "on" && t.kind !== "rim");
  const tire = sel ? onVehicle.find((t) => t.position === sel.code) : undefined;
  const rim = sel ? d.tires.find((t) => t.vehicle_id === v.id && t.status === "on" && t.kind === "rim" && t.position === sel.code) : undefined;
  const problems = positions
    .map((p) => ({ p, e: openProblem(d.tireEvents, v.id, p.code) }))
    .filter((x) => x.e);
  const worn = onVehicle.filter((t) => t.tread_mm != null && t.tread_mm < MIN_TREAD_MM);
  const stock = d.tires.filter((t) => t.status === "stock" && t.kind !== "rim");
  const rims = d.tires.filter((t) => t.status === "stock" && t.kind === "rim");
  const history = sel ? d.tireEvents.filter((e) => e.vehicle_id === v.id && e.position === sel.code) : d.tireEvents.filter((e) => e.vehicle_id === v.id).slice(0, 12);
  const trailer = v.kind === "truck" && v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined;
  const back = sel ? `${base}&pos=${sel.code}` : base;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div id="wheels" className="scroll-mt-24 space-y-4">
        <Card title={`Схема: ${onVehicle.length} шин`}>
          <TireScheme vehicle={v} tires={d.tires} events={d.tireEvents} href={(p) => (sel ? `${base}&pos=${p}` : `#w-${v.id}-${p}`)} selected={sel?.code} />
          <div className="mt-3"><TireLegend /></div>
          <p className="mt-2 text-center text-xs text-zinc-500">Натисніть на колесо: одразу побачите, що на ньому стоїть.</p>
        </Card>
        {!sel && <WheelCards v={v} d={d} base={base} />}
        {trailer && (
          <Card title={`Причіп ${vehicleName(trailer)}`} action={<Link href={`/fleet/${trailer.id}?tab=tires`} className="text-xs text-zinc-500 underline">відкрити</Link>}>
            <TireScheme vehicle={trailer} tires={d.tires} events={d.tireEvents} href={(p) => (sel ? `/fleet/${trailer.id}?tab=tires&pos=${p}` : `#w-${trailer.id}-${p}`)} compact />
          </Card>
        )}
        {trailer && !sel && <WheelCards v={trailer} d={d} base={`/fleet/${trailer.id}?tab=tires`} />}
        {!sel && (
          <Disclosure label="Замінити кілька коліс одразу">
            <ReplaceWheelsForm units={[v, trailer].filter((u): u is Vehicle => Boolean(u))} tires={d.tires} events={d.tireEvents} mode="admin" back={base} />
          </Disclosure>
        )}
        <Disclosure label="Схема осей">
          <form action={setTireLayout} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="vehicle_id" value={v.id} />
            <div>
              <label className="label">Колеса з кожного боку по осях</label>
              <input name="layout" defaultValue={axlesOf(v).join(",")} className="field w-32" />
            </div>
            <PendingButton className="btn">Зберегти</PendingButton>
          </form>
          <p className="mt-2 text-xs text-zinc-500">1 — одинарні колеса, 2 — спарені. БДФ 6×2: «1,2,1». Причіп на 2 осі по одному колесу: «1,1».</p>
        </Disclosure>
      </div>

      <div className="space-y-4">
        {sel ? (
          <Card title={sel.label} action={<Link href={base} className="text-xs text-zinc-500 underline">усі колеса</Link>}>
            <WheelInfo tire={tire} rim={rim} vehicle={v} />

            <form action={reportTire} className="mb-3 space-y-2 rounded-2xl bg-zinc-50 p-3">
              <input type="hidden" name="vehicle_id" value={v.id} />
              <input type="hidden" name="position" value={sel.code} />
              <input type="hidden" name="back" value={back} />
              <div className="flex flex-wrap gap-2">
                {(["puncture", "damage", "repair", "tread"] as const).map((k, i) => (
                  <label key={k} className="cursor-pointer">
                    <input type="radio" name="kind" value={k} defaultChecked={i === 0} className="peer sr-only" />
                    <span className="chip px-3 py-1.5 peer-checked:bg-zinc-900 peer-checked:text-white">{TIRE_EVENT[k]}</span>
                  </label>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <input name="note" placeholder="Що сталося" className="field sm:col-span-2" />
                <input name="tread_mm" inputMode="decimal" placeholder="протектор, мм" className="field" />
              </div>
              <FileInput name="photo" label="Фото" accept="image/*" capture="environment" />
              <PendingButton className="btn">Відмітити</PendingButton>
            </form>

            <Disclosure label="⇄ Замінити шину">
              <form action={replaceTire} className="grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="vehicle_id" value={v.id} />
                <input type="hidden" name="position" value={sel.code} />
                {tire && (
                  <div className="sm:col-span-2">
                    <label className="label">Стару шину</label>
                    <select name="old_to" className="field">
                      <option value="stock">на склад (ціла)</option>
                      <option value="repair">у ремонт</option>
                      <option value="scrapped">списати</option>
                    </select>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="label">Нова шина зі складу</label>
                  <select name="stock_id" className="field">
                    <option value="">— нова покупка (заповнити нижче) —</option>
                    {stock.map((t) => <option key={t.id} value={t.id}>{tireTitle(t)} · {t.tread_mm ?? "?"} мм · пройшла {(t.km_before ?? 0).toLocaleString("uk-UA")} км</option>)}
                  </select>
                </div>
                <input name="year" inputMode="numeric" placeholder="Рік виробництва" className="field" />
                <input name="brand" placeholder="Марка, модель" className="field" />
                <input name="size" placeholder="Розмір, напр. 315/70 R22.5" className="field" />
                <input name="serial" placeholder="DOT" className="field" />
                <input name="tread_mm" inputMode="decimal" placeholder="Протектор, мм" className="field" />
                <input name="price" inputMode="decimal" placeholder="Ціна, ₴ (запишеться у витрати)" className="field" />
                <input name="supplier" placeholder="Де купили" className="field" />
                <input name="odometer_km" inputMode="numeric" placeholder={`Пробіг фури${v.odometer_km ? `: ${v.odometer_km}` : ""}`} className="field" />
                <input name="date" type="date" className="field" />
                <div className="sm:col-span-2"><PendingButton className="btn">Замінити</PendingButton></div>
              </form>
            </Disclosure>
            {rims.length > 0 && (
              <Disclosure label="◎ Поставити диск зі складу">
                <form action={installFromStock} className="grid gap-2 sm:grid-cols-2">
                  <input type="hidden" name="target" value={`${v.id}:${sel.code}`} />
                  <select name="id" className="field sm:col-span-2">
                    {rims.map((t) => <option key={t.id} value={t.id}>{tireTitle(t)}</option>)}
                  </select>
                  <div className="sm:col-span-2"><PendingButton className="btn">Поставити диск</PendingButton></div>
                </form>
              </Disclosure>
            )}
          </Card>
        ) : (
          <Card title="Що потребує уваги">
            {problems.length === 0 && worn.length === 0 ? <Empty>Усі колеса в нормі</Empty> : (
              <ul className="divide-y divide-zinc-100 text-sm">
                {problems.map(({ p, e }) => (
                  <li key={p.code}>
                    <Link href={`${base}&pos=${p.code}`} className="flex items-center justify-between gap-2 py-2 hover:bg-zinc-50">
                      <span>{p.label}<span className="block text-xs text-zinc-500">{TIRE_EVENT[e!.kind]} {formatDate(e!.date)}{e!.by ? ` · ${e!.by}` : ""}{e!.note ? ` · ${e!.note}` : ""}</span></span>
                      <Badge tone="bg-rose-100 text-rose-800">{TIRE_EVENT[e!.kind]}</Badge>
                    </Link>
                  </li>
                ))}
                {worn.map((t) => (
                  <li key={t.id}>
                    <Link href={`${base}&pos=${t.position}`} className="flex items-center justify-between gap-2 py-2 hover:bg-zinc-50">
                      <span>{positions.find((p) => p.code === t.position)?.label}<span className="block text-xs text-zinc-500">{t.brand}</span></span>
                      <Badge tone="bg-amber-100 text-amber-800">{t.tread_mm} мм</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {!sel && (
          <Disclosure label="Усі колеса таблицею">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="text-left text-xs text-zinc-500">
                  <tr className="border-b border-zinc-100">
                    <th className="py-1.5 font-medium">Колесо</th>
                    <th className="py-1.5 font-medium">Фірма</th>
                    <th className="py-1.5 font-medium">Рік</th>
                    <th className="py-1.5 font-medium">Поставили</th>
                    <th className="py-1.5 text-right font-medium">Пробіг тоді</th>
                    <th className="py-1.5 text-right font-medium">Пройшла</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {positions.map((p) => {
                    const t = onVehicle.find((x) => x.position === p.code);
                    return (
                      <tr key={p.code}>
                        <td className="py-1.5"><Link href={`${base}&pos=${p.code}`} className="hover:underline">{p.label}</Link></td>
                        <td className="py-1.5">{t?.brand ?? <span className="text-zinc-400">—</span>}</td>
                        <td className="py-1.5 tabular-nums">{t?.year ?? "—"}</td>
                        <td className="py-1.5 tabular-nums">{t ? formatDate(t.installed_on) : "—"}</td>
                        <td className="py-1.5 text-right tabular-nums">{t?.installed_km != null ? `${t.installed_km.toLocaleString("uk-UA")} км` : "—"}</td>
                        <td className="py-1.5 text-right tabular-nums">{t ? `${tireKm(t, v).toLocaleString("uk-UA")} км` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Disclosure>
        )}

        <Card title={sel ? "Історія цього колеса" : "Остання історія шин"}>
          {history.length === 0 ? <Empty>Подій ще немає</Empty> : (
            <ul className="divide-y divide-zinc-100 text-sm">
              {history.map((e) => (
                <li key={e.id} className="py-2">
                  <span className="text-xs text-zinc-500">{formatDate(e.date)} · </span>
                  <b className="font-medium">{TIRE_EVENT[e.kind]}</b>
                  {!sel && <span className="text-zinc-500"> · {positions.find((p) => p.code === e.position)?.label ?? e.position}</span>}
                  {e.note && <span className="text-zinc-600"> · {e.note}</span>}
                  <span className="block text-[11px] text-zinc-400">
                    {e.odometer_km ? `${e.odometer_km.toLocaleString("uk-UA")} км · ` : ""}{e.by ?? ""}{e.source === "driver" ? " (водій)" : ""}
                    {e.photo_path && <> · <a href={`/files/${e.photo_path}`} target="_blank" className="text-sky-700 underline">фото</a></>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {!sel && (
          <Card title={`На складі: ${stock.length} шин, ${rims.length} дисків`} action={<Link href="/stock" className="text-xs text-zinc-500 underline">склад</Link>}>
            {stock.length === 0 ? <Empty>Склад порожній</Empty> : (
              <ul className="divide-y divide-zinc-100 text-sm">
                {stock.slice(0, 6).map((t) => (
                  <li key={t.id} className="flex justify-between gap-2 py-2">
                    <span>{tireTitle(t)}{t.kind === "wheel" && <span className="text-xs text-zinc-500"> · {TIRE_KIND.wheel}</span>}</span>
                    <span className="text-xs text-zinc-500 tabular-nums">{t.tread_mm ?? "?"} мм · {(t.km_before ?? 0).toLocaleString("uk-UA")} км</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-zinc-500">Щоб поставити шину зі складу, натисніть на колесо на схемі.</p>
          </Card>
        )}
      </div>
    </div>
  );
}

/**
 * Картки коліс: кожна прихована, доки на неї не натиснули на схемі (#w-…).
 * Працює без перезавантаження сторінки.
 */
function WheelCards({ v, d, base }: { v: Vehicle; d: AppData; base: string }) {
  return (
    <>
      {wheelPositions(v).map((p) => {
        const tire = d.tires.find((t) => t.vehicle_id === v.id && t.position === p.code && t.status === "on" && t.kind !== "rim");
        const rim = d.tires.find((t) => t.vehicle_id === v.id && t.position === p.code && t.status === "on" && t.kind === "rim");
        const problem = openProblem(d.tireEvents, v.id, p.code);
        return (
          <section key={p.code} id={`w-${v.id}-${p.code}`} className="pop tile hidden scroll-mt-24 border-2 border-sky-500 p-4 target:block">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-zinc-500">{v.kind === "trailer" ? "Причіп" : "Фура"} {vehicleName(v)}</div>
                <h3 className="text-base font-semibold">{p.label}</h3>
              </div>
              <a href="#wheels" className="grid size-8 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label="Закрити"><X className="size-4" /></a>
            </div>
            {problem && (
              <p className="mb-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {TIRE_EVENT[problem.kind]} {formatDate(problem.date)}{problem.note ? ` · ${problem.note}` : ""}{problem.by ? ` · ${problem.by}` : ""}
              </p>
            )}
            <WheelInfo tire={tire} rim={rim} vehicle={v} compact />
            <Link href={`${base}&pos=${p.code}`} className="btn w-full">Відмітити, замінити чи поставити зі складу</Link>
          </section>
        );
      })}
    </>
  );
}
