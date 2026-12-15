import { FileInput } from "@/components/file-input";
import { Badge, Card, Disclosure, Empty, PageHeader } from "@/components/ui";
import { createTrip, setTripStatus } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { daysBetween, formatDate, formatMoney, vehicleName } from "@/lib/domain";
import type { TripStatus } from "@/lib/types";

const STATUS: Record<TripStatus, { label: string; tone: string }> = {
  planned: { label: "Заплановано", tone: "bg-zinc-200 text-zinc-700" },
  on_way: { label: "В дорозі", tone: "bg-sky-100 text-sky-800" },
  delivered: { label: "Доставлено", tone: "bg-violet-100 text-violet-800" },
  invoiced: { label: "Рахунок виставлено", tone: "bg-amber-100 text-amber-800" },
  paid: { label: "Оплачено", tone: "bg-emerald-100 text-emerald-800" },
};

const EU_DOCS = ["Дозвіл CEMT", "Разовий дозвіл (країна)", "Зелена карта", "Картка водія для тахографа", "Біометричний паспорт", "Віза / дозвіл на роботу", "Посвідчення про відрядження / A1"];

/** Європа: рейси з CMR, фрахт у євро, дозволи. Поки на паузі, але все готово до першого рейсу. */
export default async function TripsPage() {
  const d = await loadAll();
  const euTrucks = d.vehicles.filter((v) => v.direction_id === "eu");
  const euDrivers = d.drivers.filter((x) => x.direction_id === "eu");
  const unpaid = d.trips.filter((t) => t.status === "invoiced");
  const unpaidSum = unpaid.reduce((s, t) => s + (t.freight ?? 0), 0);
  // Чого не вистачає для Європи: документи, яких немає або які закінчуються.
  const gaps = [
    ...euTrucks.flatMap((v) => ["Дозвіл CEMT", "Зелена карта"].map((type) => ({ who: vehicleName(v), href: `/fleet/${v.id}?tab=documents`, type, doc: d.documents.find((x) => !x.archived_at && x.vehicle_id === v.id && x.doc_type === type) }))),
    ...euDrivers.flatMap((x) => ["Біометричний паспорт", "Картка водія для тахографа"].map((type) => ({ who: x.full_name, href: `/drivers/${x.id}`, type, doc: d.documents.find((y) => !y.archived_at && y.driver_id === x.id && y.doc_type === type) }))),
  ].filter((g) => !g.doc || (g.doc.expires_on && daysBetween(d.today, g.doc.expires_on) < 30));

  return (
    <>
      <PageHeader title="Європа: рейси" subtitle="CMR, маршрут, фрахт у євро і дозволи. Фрахт рейсу йде в дохід фури." />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="tile p-5"><div className="text-sm text-zinc-500">Рейсів</div><div className="text-3xl font-semibold">{d.trips.length}</div></div>
        <div className="tile p-5"><div className="text-sm text-zinc-500">Чекаємо оплату</div><div className="text-3xl font-semibold tabular-nums">{formatMoney(unpaidSum, "EUR")}</div><div className="text-xs text-zinc-500">{unpaid.length} рахунків</div></div>
        <div className="tile p-5"><div className="text-sm text-zinc-500">Фур / водіїв на Європі</div><div className="text-3xl font-semibold">{euTrucks.length} / {euDrivers.length}</div></div>
      </div>

      <div className="mb-6">
        <Disclosure label="＋ Новий рейс">
          <form action={createTrip} className="grid gap-3 sm:grid-cols-3">
            <div><label className="label">Фура</label>
              <select name="vehicle_id" className="field">{d.vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}{v.direction_id === "eu" ? " · Європа" : ""}</option>)}</select>
            </div>
            <div><label className="label">Замовник</label><input name="client" className="field" placeholder="Spedition …" /></div>
            <div><label className="label">CMR №</label><input name="cmr_number" className="field" /></div>
            <div><label className="label">Завантаження</label><input name="load_place" className="field" placeholder="Львів, UA" /></div>
            <div><label className="label">Розвантаження</label><input name="unload_place" className="field" placeholder="Нюрнберг, DE" /></div>
            <div><label className="label">Країни по дорозі</label><input name="countries" className="field" placeholder="UA PL DE" /></div>
            <div><label className="label">Дата завантаження</label><input name="load_date" type="date" className="field" /></div>
            <div><label className="label">Дата розвантаження</label><input name="unload_date" type="date" className="field" /></div>
            <div><label className="label">Км</label><input name="km" inputMode="numeric" className="field" /></div>
            <div><label className="label">Фрахт</label><input name="freight" inputMode="decimal" className="field" /></div>
            <div><label className="label">Валюта</label><select name="currency" className="field"><option>EUR</option><option>PLN</option><option>UAH</option></select></div>
            <div><label className="label">Дозвіл</label><input name="permit" className="field" placeholder="CEMT №…" /></div>
            <div><label className="label">Статус</label><select name="status" className="field">{Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select></div>
            <div><label className="label">Рахунок №</label><input name="invoice_number" className="field" /></div>
            <div><label className="label">Фото CMR</label><FileInput name="cmr" accept="image/*,application/pdf" className="" /></div>
            <div className="sm:col-span-3"><button className="btn">Додати рейс</button></div>
          </form>
        </Disclosure>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Рейси">
          {d.trips.length === 0 ? <Empty>Рейсів ще немає</Empty> : (
            <ul className="divide-y divide-zinc-100 text-sm">
              {d.trips.map((t) => (
                <li key={t.id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-medium">{t.load_place} → {t.unload_place}</div>
                      <div className="text-xs text-zinc-500">
                        {formatDate(t.load_date)}–{formatDate(t.unload_date)} · {t.vehicle_id ? vehicleName(d.vehicleById.get(t.vehicle_id)) : "—"}
                        {t.driver_ids.length > 0 && ` · ${t.driver_ids.map((id) => d.driverById.get(id)?.full_name).join(", ")}`}
                      </div>
                      <div className="text-xs text-zinc-500">
                        {t.client}{t.cmr_number && ` · CMR ${t.cmr_number}`}{t.permit && ` · ${t.permit}`}{t.countries.length > 0 && ` · ${t.countries.join("–")}`}{t.km ? ` · ${t.km.toLocaleString("uk-UA")} км` : ""}
                        {t.cmr_path && <> · <a href={`/files/${t.cmr_path}`} target="_blank" className="text-sky-700 underline">CMR</a></>}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 text-right">
                      <div className="font-semibold tabular-nums">{t.freight ? formatMoney(t.freight, t.currency) : "—"}</div>
                      {t.freight && t.km ? <div className="text-xs text-zinc-500">{(t.freight / t.km).toFixed(2)} {t.currency}/км</div> : null}
                      <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                    </div>
                  </div>
                  <form action={setTripStatus} className="mt-2 flex flex-wrap gap-1.5">
                    <input type="hidden" name="id" value={t.id} />
                    {(Object.keys(STATUS) as TripStatus[]).filter((s) => s !== t.status).map((s) => (
                      <button key={s} name="status" value={s} className="chip hover:bg-zinc-200">→ {STATUS[s].label}</button>
                    ))}
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="Готовність до Європи">
            {gaps.length === 0 ? <Empty>Документи для Європи в порядку</Empty> : (
              <ul className="space-y-1.5 text-sm">
                {gaps.map((g, i) => (
                  <li key={i}><a href={g.href} className="hover:underline"><b className="font-medium">{g.who}</b>: {g.type} — {g.doc ? `до ${formatDate(g.doc.expires_on)}` : <span className="text-rose-700">немає</span>}</a></li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-zinc-500">Документи для Європи вже є у списках типів: {EU_DOCS.join(", ")}. Нагадування працюють так само, як для інших документів.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
