import { PageHeader } from "@/components/ui";
import { GpsMap } from "@/components/gps-map";
import { requireAdmin } from "@/lib/session";
import { GPS_SOURCES as SOURCES } from "@/lib/gps-sources";

/** GPS: карта й список фур з FreeTrack, а нижче кнопки, щоб відкрити сайти GPS окремо. */
export default async function GpsPage() {
  const me = await requireAdmin();
  return (
    <>
      <PageHeader title="GPS" subtitle="Де зараз фури. Оновлюється кожні 20 секунд." />

      <div className="mb-6">
        <GpsMap />
      </div>

      {me.main && me.org === "main" && <div className="mb-6 grid grid-cols-2 gap-3">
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
      </div>}
    </>
  );
}
