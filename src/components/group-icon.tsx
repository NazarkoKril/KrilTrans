import { Cog, Disc3, Droplets, Funnel, Layers, Lightbulb, LifeBuoy, Nut, OctagonMinus, Package, Settings2, Spline, Truck, Wind, Zap, type LucideIcon } from "lucide-react";

/** Іконка і колір для кожної групи складу. */
const GROUP: Record<string, { Icon: LucideIcon; tone: string }> = {
  Шини: { Icon: LifeBuoy, tone: "bg-zinc-900 text-white" },
  Гальма: { Icon: OctagonMinus, tone: "bg-rose-100 text-rose-700" },
  Диски: { Icon: Disc3, tone: "bg-slate-200 text-slate-700" },
  Фільтри: { Icon: Funnel, tone: "bg-amber-100 text-amber-700" },
  "Масла й рідини": { Icon: Droplets, tone: "bg-yellow-100 text-yellow-700" },
  "Патрубки й шланги": { Icon: Spline, tone: "bg-cyan-100 text-cyan-700" },
  Світло: { Icon: Lightbulb, tone: "bg-yellow-50 text-yellow-600" },
  Електрика: { Icon: Zap, tone: "bg-violet-100 text-violet-700" },
  Підвіска: { Icon: Layers, tone: "bg-orange-100 text-orange-700" },
  Пневмосистема: { Icon: Wind, tone: "bg-sky-100 text-sky-700" },
  Двигун: { Icon: Cog, tone: "bg-red-100 text-red-700" },
  Трансмісія: { Icon: Settings2, tone: "bg-indigo-100 text-indigo-700" },
  "Кузов і кабіна": { Icon: Truck, tone: "bg-emerald-100 text-emerald-700" },
  Кріплення: { Icon: Nut, tone: "bg-stone-200 text-stone-700" },
  Інше: { Icon: Package, tone: "bg-zinc-100 text-zinc-600" },
};

export function GroupIcon({ group, size = "md" }: { group: string | null | undefined; size?: "sm" | "md" }) {
  const g = GROUP[group ?? "Інше"] ?? GROUP["Інше"];
  return (
    <span className={`grid shrink-0 place-items-center ${size === "sm" ? "size-5 rounded-md" : "size-11 rounded-2xl"} ${g.tone}`}>
      <g.Icon className={size === "sm" ? "size-3" : "size-5"} strokeWidth={2} />
    </span>
  );
}
