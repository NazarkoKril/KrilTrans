import { BackLink } from "@/components/back-button";
import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { CalendarDays, Check, Truck, TriangleAlert } from "lucide-react";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { createEvent, updateVisit } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { addDays, formatDate, vehicleName } from "@/lib/domain";
import { EVENT_KIND } from "@/lib/labels";

/**
 * Усе, що заплановано по одній машині на один день: список робіт, проблеми машини,
 * галочки «зроблено» і перенесення невиконаного на інший день.
 */
export default async function VisitPage({ searchParams }: PageProps<"/calendar/visit">) {
  const sp = await searchParams;
  const d = await loadAll();
  const vid = typeof sp.v === "string" ? sp.v : "";
  const day = typeof sp.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : d.today;
  const v = d.vehicleById.get(vid);
  if (!v) return <Empty>Машину не знайдено</Empty>;
  const trailer = v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined;
  const events = d.events
    .filter((e) => e.vehicle_id === v.id && e.starts_on <= day && (e.ends_on ?? e.starts_on) >= day)
    .sort((a, b) => Number(a.done) - Number(b.done) || a.title.localeCompare(b.title, "uk"));
  const problems = d.problems.filter((p) => p.status === "open" && (p.vehicle_id === v.id || (trailer && p.trailer_id === trailer.id)));
  const back = `/calendar/visit?v=${v.id}&day=${day}`;
  const left = events.filter((e) => !e.done).length;

  return (
    <>
      <BackLink href={`/calendar?from=${day}`}>Календар</BackLink>
      <PageHeader
        title={`${vehicleName(v)}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" /> {formatDate(day)}</span>
            {trailer && <span className="inline-flex items-center gap-1.5"><Truck className="size-4" /> причіп {vehicleName(trailer)}</span>}
          </span>
        }
      />

      {sp.moved && <p className="toast-in mb-4 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800">Перенесено робіт: {String(sp.moved)} — на {formatDate(String(sp.to))}. <Link className="underline" href={`/calendar/visit?v=${v.id}&day=${sp.to}`}>Відкрити той день</Link></p>}
      {sp.saved && <p className="toast-in mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">Збережено</p>}

      {problems.length > 0 && (
        <section className="tile mb-4 border-rose-200 p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold text-rose-700"><TriangleAlert className="size-4" /> Проблеми, про які писали водії</h2>
          <ul className="space-y-1.5 text-sm">
            {problems.map((p) => (
              <li key={p.id}>
                <b>{p.scope === "trailer" ? "Причіп" : p.scope === "set" ? "Фура чи причіп" : "Фура"}:</b> {p.text}
                <span className="text-zinc-500"> · {formatDate(p.created_at.slice(0, 10))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {events.length === 0 ? (
        <Empty>На цей день по машині нічого не заплановано</Empty>
      ) : (
        <form action={updateVisit} className="tile p-4 sm:p-5">
          <input type="hidden" name="back" value={back} />
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Що зробити · {events.length}</h2>
            <span className="text-sm text-zinc-500">{left ? `залишилось ${left}` : "усе зроблено"}</span>
          </div>
          <ul className="stagger space-y-2">
            {events.map((e) => (
              <li key={e.id}>
                <input type="hidden" name="ids" value={e.id} />
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-zinc-200 p-3 transition hover:bg-zinc-50 has-checked:border-emerald-300 has-checked:bg-emerald-50/60">
                  <input type="checkbox" name="done" value={e.id} defaultChecked={e.done} className="peer sr-only" />
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg border-2 border-zinc-300 text-transparent transition peer-checked:border-emerald-500 peer-checked:bg-emerald-500 peer-checked:text-white">
                    <Check className="size-4" strokeWidth={3} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{e.title}</span>
                      <Badge tone={EVENT_KIND[e.kind].tone}>{EVENT_KIND[e.kind].label}</Badge>
                    </span>
                    {e.notes && <span className="mt-0.5 block text-sm text-zinc-600">{e.notes}</span>}
                    <span className="mt-0.5 block text-xs text-zinc-500">
                      {[e.ends_on && e.ends_on !== e.starts_on ? `${formatDate(e.starts_on)} – ${formatDate(e.ends_on)}` : null, e.original_starts_on ? `перенесено з ${formatDate(e.original_starts_on)}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid gap-3 rounded-2xl bg-zinc-50 p-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label className="label">Що без галочки — перенести на</label>
              <input type="date" name="move_to" min={d.today} defaultValue="" className="field" />
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs text-zinc-500">
                Не переносити — залиште порожнім. Наприклад, завтра: {formatDate(addDays(day, 1))}.
              </div>
            </div>
            <PendingButton className="btn py-2.5">Зберегти</PendingButton>
          </div>
        </form>
      )}

      <details className="tile mt-4 p-4">
        <summary className="cursor-pointer font-medium">＋ Додати роботу на цей день</summary>
        <form action={createEvent} className="mt-3 grid gap-2 sm:grid-cols-[1fr_10rem_auto]">
          <input type="hidden" name="vehicle_id" value={v.id} />
          <input type="hidden" name="starts_on" value={day} />
          <input type="hidden" name="back" value={back} />
          <input name="title" required placeholder="напр. Замінити патрубок інтеркулера" className="field" />
          <select name="kind" defaultValue="repair" className="field">
            {Object.entries(EVENT_KIND).filter(([k]) => k === "repair" || k === "service" || k === "other").map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
          </select>
          <PendingButton className="btn">Додати</PendingButton>
          <input name="notes" placeholder="Що саме, деталі (необов'язково)" className="field sm:col-span-3" />
        </form>
      </details>
    </>
  );
}
