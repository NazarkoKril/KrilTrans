import Link from "next/link";
import { Badge, DirectionDot, Disclosure, Empty, PageHeader } from "@/components/ui";
import { createDriver } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { Avatar } from "@/components/vehicle";
import { expiryState, matches, personOf, vehicleName } from "@/lib/domain";
import { DRIVER_STATUS } from "@/lib/labels";
import type { DriverStatus } from "@/lib/types";

export default async function DriversPage({ searchParams }: PageProps<"/drivers">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const d = await loadAll();
  const drivers = (d.direction === "all" ? d.drivers : d.drivers.filter((x) => x.direction_id === d.direction))
    .filter((x) => matches([x.full_name, x.phone], q));
  const vehicleOf = new Map(
    d.vehicles.flatMap((v) => [v.current_driver_id, v.second_driver_id].filter(Boolean).map((id) => [personOf(d.driverById.get(id!) ?? { id: id! }), v] as const)),
  );

  const groups = (Object.keys(DRIVER_STATUS) as DriverStatus[])
    .map((s) => ({ status: s, list: drivers.filter((x) => x.status === s) }))
    .filter((g) => g.list.length > 0);

  return (
    <>
      <PageHeader title="Водії" subtitle={`${drivers.length} водіїв`} />
      <div className="mb-4 flex flex-wrap items-start gap-2">
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="Пошук: прізвище, телефон…" className="field max-w-xs" />
          <button className="btn-ghost">Знайти</button>
        </form>
      </div>

      <div className="mb-5">
        <Disclosure label="＋ Додати водія">
          <form action={createDriver} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Прізвище та ім’я *</label>
              <input name="full_name" required className="field" />
            </div>
            <div>
              <label className="label">Телефон</label>
              <input name="phone" type="tel" className="field" />
            </div>
            <div>
              <label className="label">Напрямок</label>
              <select name="direction_id" className="field" defaultValue={d.direction === "all" ? "np" : d.direction}>
                {d.directions.map((dir) => <option key={dir.id} value={dir.id}>{dir.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Як рахується зарплата</label>
              <input name="pay_note" className="field" placeholder="напр. 2,2 грн/км" />
            </div>
            {d.owners.some((o) => o.kind === "partner" && o.shared !== false) && (
              <div>
                <label className="label">На чиїх фурах</label>
                <select name="org_id" className="field" defaultValue="">
                  <option value="">Наша фірма</option>
                  {d.owners.filter((o) => o.kind === "partner" && o.shared !== false).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </div>
            )}
            <div className="sm:col-span-2"><button className="btn">Додати</button></div>
          </form>
        </Disclosure>
        {d.me.role === "admin" && d.me.head && <p className="mt-2 text-xs text-zinc-500">Щоб водій входив у свій кабінет, дайте йому пошту й пароль: <Link href="/profile#access" className="underline">Профіль → Доступи</Link></p>}
      </div>

      {groups.length === 0 && <Empty>Нічого не знайдено</Empty>}
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.status}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-zinc-700">
              <Badge tone={DRIVER_STATUS[g.status].tone}>{DRIVER_STATUS[g.status].label}</Badge>
              <span className="text-zinc-400">{g.list.length}</span>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {g.list.map((x) => {
                const v = vehicleOf.get(personOf(x));
                const bad = d.documents.filter(
                  (doc) => doc.driver_id === x.id && !doc.archived_at && ["expired", "week", "soon"].includes(expiryState(doc.expires_on, d.today)),
                );
                return (
                  <Link key={x.id} href={`/drivers/${x.id}`} className="tile p-4 transition hover:-translate-y-0.5">
                    <div className="flex items-center gap-3">
                      <Avatar name={x.full_name} size="size-10" />
                      <div>
                        <div className="font-semibold">{x.full_name}</div>
                        <div className="text-xs text-zinc-500">{x.phone ?? "без телефону"}</div>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-sm">
                      <span className="text-zinc-600">{v ? `Фура ${vehicleName(v)}` : "без фури"}</span>
                      {bad.length > 0 && <Badge tone="bg-rose-100 text-rose-800">документи: {bad.length}</Badge>}
                    </div>
                    <div className="mt-2"><DirectionDot direction={x.direction_id ? d.directionById.get(x.direction_id) : undefined} /></div>
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
