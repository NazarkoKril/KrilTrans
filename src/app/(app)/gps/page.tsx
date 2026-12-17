import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { Crew, Plate, VehicleArt } from "@/components/vehicle";
import { loadAll } from "@/lib/data";
import { VEHICLE_STATUS } from "@/lib/labels";

import Link from "next/link";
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
        subtitle="Де які фури відстежуються. Живі координати й карта з'являться на наступному етапі."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        {Object.entries(SOURCES).map(([id, s]) => (
          <Link key={id} href={`/live/${id}`} className="flex items-center gap-3 rounded-2xl bg-zinc-900 p-4 text-white shadow-lg transition active:scale-[0.98]">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15">
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" /></svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-semibold">Відкрити {s.name}</span>
              <span className="block text-sm text-white/60">на весь екран, у програмі</span>
            </span>
            <span className="text-2xl">→</span>
          </Link>
        ))}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Фур усього" value={trucks.length} />
        <Stat label="FreeTrack" value={by("freetrack").length} />
        <Stat label="Wialon" value={by("wialon").length} />
        <Stat label="Без GPS" value={none.length} hint={none.length ? "додайте в даних фури" : "усі підключені"} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card title="Карта">
          <div className="relative grid h-64 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-sky-50 via-zinc-50 to-emerald-50">
            <svg viewBox="0 0 400 200" className="absolute inset-0 size-full opacity-40" aria-hidden>
              {Array.from({ length: 12 }, (_, i) => (
                <path key={i} d={`M0 ${16 * i + 4} Q 100 ${16 * i - 10} 200 ${16 * i + 6} T 400 ${16 * i}`} fill="none" stroke="currentColor" className="text-zinc-300" strokeWidth="0.6" />
              ))}
              {trucks.slice(0, 16).map((v, i) => (
                <circle key={v.id} cx={40 + ((i * 53) % 330)} cy={30 + ((i * 37) % 140)} r="4" className={v.status === "on_trip" ? "fill-emerald-500" : "fill-zinc-400"} />
              ))}
            </svg>
            <div className="relative max-w-sm rounded-xl bg-white/90 p-4 text-center text-sm shadow-sm">
              <div className="font-semibold">Карта буде на етапі 2</div>
              <p className="mt-1 text-zinc-500">
                Підключимо API FreeTrack і Wialon: остання точка, швидкість, стоянки. Точки на цьому малюнку умовні.
              </p>
            </div>
          </div>
        </Card>
        <Card title="Важливо про РЕБ">
          <p className="text-sm text-zinc-600">
            Через глушіння GPS (РЕБ) пробіг і координати бувають неточні. Тому гроші рахуються зі звітів Нової пошти,
            а одометр вводиться вручну при передачі машини. GPS тут лише для того, щоб бачити, де фура.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {Object.values(SOURCES).map((s) => (
              <a key={s.name} href={s.url} target="_blank" rel="noreferrer" className="btn-ghost">
                Відкрити {s.name} ↗
              </a>
            ))}
          </div>
        </Card>
      </div>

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
                  <span className="text-xs text-zinc-400">координати: етап 2</span>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
