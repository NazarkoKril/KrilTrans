import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { Crew, Plate, VehicleArt } from "@/components/vehicle";
import { loadAll } from "@/lib/data";
import { VEHICLE_STATUS } from "@/lib/labels";

import Link from "next/link";
import { GpsMap } from "@/components/gps-map";
import { GPS_SOURCES as SOURCES } from "@/lib/gps-sources";

/**
 * GPS: поки що каркас. Показує, яка фура в якому GPS-сервісі, і дає швидкі посилання.
 * На етапі 2 тут будуть останні координати, швидкість і карта (через API FreeTrack і Wialon).
 */
export default async function GpsPage() {
  const d = await loadAll();
  const trucks = d.vehicles.filter((v) => d.direction === "all" || v.direction_id === d.direction);
  const by = (src: string | null) => trucks.filter((v) => (v.gps_source ?? "none") === src);
  const none = trucks.filter((v) => !v.gps_source || !SOURCES[v.gps_source]);

  return (
    <>
      <PageHeader
        title="GPS"
        subtitle="Де зараз фури: дані з FreeTrack, оновлюються кожні 30 секунд."
      />

      <div className="mb-6">
        <GpsMap />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3">
        {Object.entries(SOURCES).map(([id, s]) => (
          <a key={id} href={s.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl bg-zinc-900 p-3 text-white sm:p-4 shadow-lg transition active:scale-[0.98]">
            <span className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-white/15 sm:flex">
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" /></svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold sm:text-lg">{s.name}</span>
              <span className="block text-xs text-white/60 sm:text-sm">відкрити окремо</span>
            </span>
            <span className="text-2xl">↗</span>
          </a>
        ))}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Фур усього" value={trucks.length} />
        <Stat label="FreeTrack" value={by("freetrack").length} />
        <Stat label="Wialon" value={by("wialon").length} />
        <Stat label="Без GPS" value={none.length} hint={none.length ? "додайте в даних фури" : "усі підключені"} />
      </div>

      <p className="mb-6 text-xs text-zinc-500">
        Через РЕБ координати бувають неточні, тому гроші рахуються зі звітів Нової пошти, а одометр вводиться при передачі машини. GPS тут — щоб бачити, де фура.
      </p>

      <Card title="Фури і їхній GPS">
        <ul className="divide-y divide-zinc-100">
          {trucks.map((v) => {
            const src = v.gps_source ? SOURCES[v.gps_source] : undefined;
            const status = VEHICLE_STATUS[v.status];
            return (
              <li key={v.id} className="flex flex-wrap items-center gap-3 py-3">
                <VehicleArt vehicle={v} className="w-16 shrink-0" />
                <div className="min-w-[9rem] flex-1">
                  <Plate vehicle={v} />
                  <div className="mt-1"><Badge tone={status.tone}>{status.label}</Badge></div>
                </div>
                <div className="min-w-[10rem] flex-1">
                  <Crew drivers={[d.driverById.get(v.current_driver_id ?? ""), d.driverById.get(v.second_driver_id ?? "")]} />
                </div>
                <div className="flex items-center gap-2">
                  {src ? <Badge tone={src.tone}>{src.name}</Badge> : <Badge tone="bg-rose-100 text-rose-800">немає GPS</Badge>}
                  
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
