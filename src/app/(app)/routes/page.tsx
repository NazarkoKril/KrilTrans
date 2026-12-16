import Link from "next/link";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { Avatar, Plate, VehicleArt } from "@/components/vehicle";
import { loadAll } from "@/lib/data";
import { formatDate, formatMoney, inMonth, rateOn, revenueFor } from "@/lib/domain";
import { COUPLING, HANDOVER_CHECKS, VEHICLE_STATUS } from "@/lib/labels";

/** Напрямок: усі екіпажі (фура + причіп + водії), що на них зараз і що за місяць. */
export default async function RoutesPage() {
  const d = await loadAll();
  const month = d.today.slice(0, 7);
  const shown = d.direction === "all" ? d.directions : d.directions.filter((x) => x.id === d.direction);

  return (
    <>
      <PageHeader title="Напрямки" subtitle="Екіпажі по напрямках. Натисніть на рядок, щоб побачити деталі й останню передачу машини." />
      <div className="space-y-8">
        {shown.map((dir) => {
          const trucks = d.vehicles.filter((v) => v.direction_id === dir.id);
          const rate = rateOn(d.kmRates, dir.id, "", d.today);
          const income = d.income.filter((x) => x.direction_id === dir.id && inMonth(x.period_to, month));
          return (
            <section key={dir.id}>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <h2 className="flex items-center gap-2 text-xl font-semibold">
                  <span className="size-3 rounded-full" style={{ background: dir.color }} />
                  {dir.name}
                  <span className="text-sm font-normal text-zinc-500">· {trucks.length} екіпажів</span>
                </h2>
                <div className="flex flex-wrap gap-2 text-sm">
                  <span className="chip">Ставка: {rate ? `${rate.rate_per_km} ${dir.currency}/км` : "не задано"}</span>
                  <span className="chip">Закрито цього місяця: {formatMoney(revenueFor(income, d.kmRates), dir.currency)}</span>
                  {dir.id === "eu" && <Link href="/trips" className="chip bg-blue-100 text-blue-800 hover:underline">Рейси, CMR, дозволи →</Link>}
                </div>
              </div>
              {trucks.length === 0 ? (
                <Empty>У цьому напрямку ще немає фур. Перевести фуру можна в її картці.</Empty>
              ) : (
                <div className="space-y-2">
                  <div className="hidden grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1.35fr)_8rem_7.5rem] gap-3 px-4 text-xs font-medium text-zinc-500 sm:grid">
                    <span>Фура</span><span>Причіп</span><span>Водії</span><span>Статус</span><span className="text-right">Цей місяць</span>
                  </div>
                  {trucks.map((v) => {
                    const trailer = v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined;
                    const crew = [v.current_driver_id, v.second_driver_id].filter(Boolean).map((x) => d.driverById.get(x!)!);
                    const vi = income.filter((x) => x.vehicle_id === v.id);
                    const h = d.handovers.find((x) => x.vehicle_id === v.id);
                    const failed = h ? Object.entries(h.checklist).filter(([, ok]) => !ok).map(([k]) => HANDOVER_CHECKS[k] ?? k) : [];
                    return (
                      <details key={v.id} className="tile group overflow-hidden">
                        <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-center gap-3 p-4 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1.35fr)_8rem_7.5rem]">
                          <div className="min-w-0">
                            <Plate vehicle={v} href={false} />
                            <div className="text-xs text-zinc-500">{v.make} {v.model} {v.power_hp}</div>
                          </div>
                          <div className="hidden min-w-0 text-sm sm:block">
                            {trailer ? <Plate vehicle={trailer} href={false} /> : <span className="font-medium text-amber-700">без причепа</span>}
                            <div className="text-xs text-zinc-500">причіп</div>
                          </div>
                          <div className="order-last col-span-2 flex min-w-0 items-center gap-2 sm:order-none sm:col-span-1">
                            {crew.length ? (
                              <>
                                <span className="flex shrink-0 gap-1">{crew.map((c) => <Avatar key={c.id} name={c.full_name} size="size-7" />)}</span>
                                <span className="min-w-0 truncate text-sm">{crew.map((c) => c.full_name.split(" ")[0]).join(", ")}</span>
                              </>
                            ) : <span className="flex items-center gap-2 text-sm text-rose-600"><span className="grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-rose-300">?</span>немає водія</span>}
                          </div>
                          <span className="justify-self-end sm:justify-self-start"><Badge tone={VEHICLE_STATUS[v.status].tone}>{VEHICLE_STATUS[v.status].label}</Badge></span>
                          <span className="hidden text-right text-sm tabular-nums sm:block">
                            {vi.reduce((s, x) => s + x.km, 0).toLocaleString("uk-UA")} км
                            <span className="block text-xs text-zinc-500">{formatMoney(revenueFor(vi, d.kmRates), dir.currency)}</span>
                          </span>
                        </summary>

                        <div className="grid gap-4 border-t border-zinc-100 bg-zinc-50/60 p-4 md:grid-cols-3">
                          <div className="space-y-2 text-sm">
                            <VehicleArt vehicle={v} className="w-full max-w-56 text-zinc-900" />
                            <div><b>Фура:</b> {v.make} {v.model} {v.power_hp && `${v.power_hp} к.с.`}, {v.year}</div>
                            <div><b>Пробіг:</b> {v.odometer_km?.toLocaleString("uk-UA") ?? "—"} км · до ТО {v.next_service_km && v.odometer_km ? (v.next_service_km - v.odometer_km).toLocaleString("uk-UA") : "—"} км</div>
                            {trailer && <div><b>Причіп:</b> {trailer.plate}, {trailer.axles} осі, {trailer.coupling ? COUPLING[trailer.coupling].toLowerCase() : ""}</div>}
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="text-xs font-medium text-zinc-500">Екіпаж</div>
                            {crew.length === 0 && <span className="text-zinc-500">—</span>}
                            {crew.map((c) => (
                              <div key={c.id} className="flex items-center gap-2">
                                <Avatar name={c.full_name} />
                                <div>
                                  <Link href={`/drivers/${c.id}`} className="font-medium hover:underline">{c.full_name}</Link>
                                  <div className="text-xs text-zinc-500">{c.phone}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="text-xs font-medium text-zinc-500">Остання передача</div>
                            {h ? (
                              <>
                                <div>
                                  {formatDate(h.handed_on)} від {h.from_driver_ids.map((x) => d.driverById.get(x)?.full_name).join(", ") || "—"}
                                </div>
                                {failed.length ? (
                                  <div className="flex flex-wrap gap-1">{failed.map((f) => <Badge key={f} tone="bg-rose-100 text-rose-800">✕ {f}</Badge>)}</div>
                                ) : <Badge tone="bg-emerald-100 text-emerald-800">✓ без зауважень</Badge>}
                                {h.notes && <p className="text-zinc-600">{h.notes}</p>}
                                <div className="text-xs text-zinc-500">Фото/відео: {h.media.length}</div>
                              </>
                            ) : <span className="text-zinc-500">ще не записували</span>}
                            <div className="flex flex-wrap gap-2 pt-1">
                              <Link href={`/fleet/${v.id}`} className="btn-ghost">Картка фури</Link>
                              <Link href={`/fleet/${v.id}?tab=handovers`} className="btn-ghost">Передачі</Link>
                            </div>
                          </div>
                        </div>
                      </details>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
