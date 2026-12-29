import { Container, Truck } from "lucide-react";
import Link from "next/link";
import { vehicleName } from "@/lib/domain";
import type { Driver, Vehicle } from "@/lib/types";

const PAINT: Record<string, string> = {
  білий: "#f4f4f5",
  сріблястий: "#cbd5e1",
  сірий: "#a1a1aa",
  синій: "#2563eb",
  червоний: "#dc2626",
  чорний: "#27272a",
  зелений: "#16a34a",
  жовтий: "#facc15",
  помаранчевий: "#f97316",
};
const paint = (color: string | null, fallback: string) => PAINT[(color ?? "").toLowerCase()] ?? fallback;

/**
 * Малюнок фури або причепа, поки немає справжнього фото.
 * Колір кабіни береться з поля «Колір».
 */
export function VehicleArt({ vehicle, className = "" }: { vehicle: Pick<Vehicle, "kind" | "color" | "axles">; className?: string }) {
  const cab = paint(vehicle.color, "#e4e4e7");
  if (vehicle.kind === "trailer") {
    const axles = vehicle.axles ?? 2;
    return (
      <svg viewBox="0 0 320 120" className={className} aria-hidden>
        <ellipse cx="170" cy="108" rx="140" ry="6" fill="currentColor" opacity=".08" />
        <rect x="70" y="14" width="236" height="74" rx="4" fill="#d4d4d8" stroke="#a1a1aa" />
        <path d="M70 30h236M70 50h236M70 70h236" stroke="#a1a1aa" strokeWidth=".8" opacity=".6" />
        <rect x="70" y="88" width="236" height="8" fill="#52525b" />
        <path d="M70 92H20" stroke="#52525b" strokeWidth="5" strokeLinecap="round" />
        <circle cx="16" cy="92" r="5" fill="#3f3f46" />
        {[...Array(axles)].map((_, i) => (
          <g key={i}>
            <circle cx={232 + i * 34} cy="100" r="13" fill="#27272a" />
            <circle cx={232 + i * 34} cy="100" r="5" fill="#a1a1aa" />
          </g>
        ))}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 320 120" className={className} aria-hidden>
      <ellipse cx="160" cy="108" rx="150" ry="6" fill="currentColor" opacity=".08" />
      {/* знімний кузов (BDF) */}
      <rect x="92" y="14" width="214" height="72" rx="4" fill="#e4e4e7" stroke="#a1a1aa" />
      <path d="M92 32h214M92 50h214M92 68h214" stroke="#a1a1aa" strokeWidth=".8" opacity=".6" />
      <rect x="20" y="86" width="290" height="8" fill="#3f3f46" />
      {/* кабіна */}
      <path d="M14 86V34c0-10 6-18 16-20l44-2c8 0 12 6 12 14v60z" fill={cab} stroke="#52525b" strokeWidth="1.5" />
      <path d="M22 30c0-6 4-10 10-10h26v26H22z" fill="#bae6fd" opacity=".9" />
      <rect x="14" y="66" width="10" height="6" rx="1" fill="#fde68a" />
      <rect x="62" y="56" width="16" height="3" rx="1.5" fill="#52525b" opacity=".6" />
      {[48, 236, 270].map((x) => (
        <g key={x}>
          <circle cx={x} cy="98" r="14" fill="#27272a" />
          <circle cx={x} cy="98" r="5.5" fill="#a1a1aa" />
        </g>
      ))}
    </svg>
  );
}

/** Фото, а якщо його немає — малюнок. */
export function VehiclePhoto({ vehicle, className = "" }: { vehicle: Vehicle; className?: string }) {
  if (vehicle.photo_path) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/files/${vehicle.photo_path}`} alt={vehicle.plate} className={`object-cover ${className}`} />;
  }
  return (
    <div className={`flex items-center justify-center bg-gradient-to-br from-zinc-100 to-zinc-200/60 text-zinc-900 ${className}`}>
      <VehicleArt vehicle={vehicle} className="w-[88%]" />
    </div>
  );
}

/** «BC 3031 HI» і дрібніше «(Біла)». */
export function Plate({ vehicle, href, className = "" }: { vehicle: Pick<Vehicle, "id" | "plate" | "alias">; href?: string | false; className?: string }) {
  const body = (
    <>
      <span className="font-semibold tracking-tight">{vehicle.plate}</span>
      {vehicle.alias && <span className="ml-1 text-[0.8em] font-normal text-zinc-500">({vehicle.alias})</span>}
    </>
  );
  if (href === false) return <span className={className}>{body}</span>;
  return (
    <Link href={href ?? `/fleet/${vehicle.id}`} className={`hover:underline ${className}`}>
      {body}
    </Link>
  );
}

/**
 * Комплект: фура з причепом одним блоком, а кожна половина відкриває свою машину.
 * current — на чиїй сторінці ми зараз; links=false — лише показати (машини не з нашого кабінету).
 */
export function Kit({ truck, trailer, current, links = true, className = "" }: { truck?: Vehicle | null; trailer?: Vehicle | null; current?: string; links?: boolean; className?: string }) {
  const part = (v: Vehicle) => {
    const Icon = v.kind === "truck" ? Truck : Container;
    const body = (
      <>
        <Icon className="size-4 opacity-60" />
        <span className="truncate"><span className="font-semibold tracking-tight">{v.plate}</span>{v.alias && <span className="kit-alias"> ({v.alias})</span>}</span>
      </>
    );
    if (!links) return <span key={v.id} className="kit-part">{body}</span>;
    return (
      <Link key={v.id} href={`/fleet/${v.id}`} data-on={current === v.id} aria-current={current === v.id ? "page" : undefined} title={v.kind === "truck" ? "Відкрити фуру" : "Відкрити причіп"} className="kit-part">
        {body}
      </Link>
    );
  };
  return (
    <span className={`kit ${className}`}>
      {truck && part(truck)}
      {trailer ? part(trailer) : <span className="kit-part kit-none"><Container className="size-4 opacity-60" /> без причепа</span>}
    </span>
  );
}

export function Avatar({ name, size = "size-8" }: { name: string; size?: string }) {
  const initials = name.split(" ").slice(0, 2).map((p) => p[0]).join("");
  const hue = [...name].reduce((h, c) => h + c.charCodeAt(0), 0) % 6;
  const tones = ["bg-sky-100 text-sky-800", "bg-emerald-100 text-emerald-800", "bg-amber-100 text-amber-800", "bg-violet-100 text-violet-800", "bg-rose-100 text-rose-800", "bg-orange-100 text-orange-800"];
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-2 ring-white ${size} ${tones[hue]}`}>
      {initials}
    </span>
  );
}

/** Екіпаж: до двох водіїв з аватарками. */
export function Crew({ drivers, empty = "немає водія" }: { drivers: (Driver | undefined)[]; empty?: string }) {
  const list = drivers.filter((d): d is Driver => Boolean(d));
  if (list.length === 0) return <span className="text-sm text-rose-600">{empty}</span>;
  return (
    <span className="flex items-center gap-2">
      <span className="flex -space-x-2">
        {list.map((d) => <Avatar key={d.id} name={d.full_name} />)}
      </span>
      <span className="min-w-0 text-sm leading-tight">
        {list.map((d) => (
          <Link key={d.id} href={`/drivers/${d.id}`} className="block truncate hover:underline">{d.full_name}</Link>
        ))}
      </span>
    </span>
  );
}

export { vehicleName };
