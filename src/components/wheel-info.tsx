import { formatDate } from "@/lib/domain";
import { MIN_TREAD_MM, TIRE_KIND, tireKm } from "@/lib/tires";
import type { Tire, Vehicle } from "@/lib/types";
import { Empty } from "./ui";

function Cell({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl bg-zinc-50 p-2.5">
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className={`font-medium tabular-nums ${tone ?? ""}`}>{value}</dd>
    </div>
  );
}

/** Що стоїть на колесі: фірма, рік, коли і на якому пробігу поставили, скільки пройшла. */
export function WheelInfo({ tire, rim, vehicle, compact = false }: { tire?: Tire; rim?: Tire; vehicle: Vehicle; compact?: boolean }) {
  if (!tire && !rim) return <Empty>На цьому колесі нічого не записано</Empty>;
  return (
    <div className="mb-4 space-y-2">
      {tire && (
        <dl className={`grid gap-2 text-sm ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
          <Cell label={tire.kind === "wheel" ? TIRE_KIND.wheel : "Шина (фірма)"} value={tire.brand ?? "—"} />
          <Cell label="Розмір" value={tire.size ?? "—"} />
          <Cell label="Рік" value={tire.year ?? "—"} />
          <Cell label="Поставили" value={formatDate(tire.installed_on)} />
          <Cell label="Пробіг фури тоді" value={tire.installed_km != null ? `${tire.installed_km.toLocaleString("uk-UA")} км` : "—"} />
          <Cell label="Пройшла всього" value={`${tireKm(tire, vehicle).toLocaleString("uk-UA")} км`} />
          {!compact && <Cell label="Протектор" value={tire.tread_mm != null ? `${tire.tread_mm} мм` : "—"} tone={tire.tread_mm != null && tire.tread_mm < MIN_TREAD_MM ? "text-amber-700" : ""} />}
          {!compact && <Cell label="DOT / номер" value={tire.serial ?? "—"} />}
          {!compact && tire.supplier && <Cell label="Де купили" value={tire.supplier} />}
        </dl>
      )}
      {rim && (
        <p className="rounded-xl bg-zinc-50 px-3 py-2 text-sm">
          <span className="text-xs text-zinc-500">Диск: </span>
          {[rim.brand, rim.size, rim.year ? `${rim.year} р.` : null].filter(Boolean).join(" · ") || "—"}
          <span className="text-xs text-zinc-500"> · з {formatDate(rim.installed_on)}</span>
        </p>
      )}
    </div>
  );
}
