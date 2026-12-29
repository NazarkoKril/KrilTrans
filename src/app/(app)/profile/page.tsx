import { LogOut, ShieldCheck, Truck, UserRound } from "lucide-react";
import { ExportLinks } from "@/components/print-button";
import { OpenCabinet, OwnerGroup } from "@/components/owners";
import { PendingButton } from "@/components/pending-button";
import { Badge, Card, Disclosure, PageHeader } from "@/components/ui";
import { logout } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { deleteOwner, revokeAccess, saveOwner } from "@/lib/owner-actions";
import { requireAdmin } from "@/lib/session";
import { knownPasswords } from "@/lib/passwords";
import { baseStore } from "@/lib/store";
import { ShareFields } from "@/components/share-fields";
import { AccessForm, PasswordButtons } from "@/components/access";

/** Профіль: хто увійшов, чиї фури і (лише для головного адміна) доступи. */
export default async function ProfilePage() {
  const me = await requireAdmin();
  const d = await loadAll();
  const home = me.main && me.org === "main";
  const store = await baseStore();
  // Тут видно всі машини, і тих власників, яких в автопарку не показуємо.
  const [partners, admins, vehicles, drivers, known] = home
    ? await Promise.all([store.all("partner_users").catch(() => []), store.all("app_admins").catch(() => []), store.all("vehicles"), store.all("drivers"), me.head ? knownPasswords().catch(() => null) : null])
    : [[], [], [], [], null];
  vehicles.sort((a, b) => a.plate.localeCompare(b.plate));
  drivers.sort((a, b) => a.full_name.localeCompare(b.full_name, "uk"));
  const view = { owners: d.owners, changeLog: d.changeLog, vehicleById: new Map(vehicles.map((v) => [v.id, v])), driverById: new Map(drivers.map((x) => [x.id, x])) };
  const ownerName = (id: string) => d.owners.find((o) => o.id === id)?.name ?? "?";
  const noOwner = vehicles.filter((v) => !d.owners.some((o) => o.id === v.owner_id));
  const people = [
    ...admins.map((a) => ({ id: a.id, type: "admin", name: a.name ?? a.email, email: a.email, what: a.is_head ? "головний адмін" : "адмін: усе, крім доступів", head: Boolean(a.is_head) })),
    ...partners.map((p) => ({ id: p.id, type: "partner", name: p.name, email: p.email, what: `власник: лише кабінет «${ownerName(p.owner_id)}»`, head: false })),
    ...drivers.filter((x) => x.email).map((x) => ({ id: x.id, type: "driver", name: x.full_name, email: x.email!, what: x.org_id && x.org_id !== "main" ? `водій: ${ownerName(x.org_id)}` : "водій", head: false })),
  ];
  const cabinets = d.owners.filter((o) => o.kind === "partner");

  return (
    <>
      <PageHeader title="Профіль" subtitle={home ? "Ваш вхід, чиї фури і хто має доступ" : undefined} />

      <section className="tile mb-6 flex flex-wrap items-center gap-4 p-5">
        <span className="flex size-12 items-center justify-center rounded-full bg-zinc-900 text-white"><UserRound className="size-6" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-lg font-semibold">{me.name ?? me.email ?? "Адмін"}</div>
          <div className="truncate text-sm text-zinc-500">
            {me.head ? "Головний адмін" : me.main ? "Адмін" : "Власний кабінет"}{me.email ? ` · ${me.email}` : ""}
          </div>
        </div>
        {d.user.email && <form action={logout}><PendingButton className="btn-ghost"><LogOut className="size-4" /> Вийти</PendingButton></form>}
      </section>

      {home && !d.ownersReady && (
        <p className="mb-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">Щоб вказувати власників і давати доступи, один раз оновіть базу: Supabase → SQL Editor → вставте файл 0011_partners_owners.sql → Run.</p>
      )}

      {home && d.ownersReady && (
        <>
          <section id="owners" className="mb-8 scroll-mt-24">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">Чиї фури</h2>
                <p className="text-sm text-zinc-500">Довідка для вас і бухгалтера. Власника видно і в автопарку, і в Excel.</p>
              </div>
              <ExportLinks report="owners" />
            </div>
            <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
              {noOwner.length > 0 && <OwnerGroup owner={null} list={noOwner} d={view} />}
              {d.owners.map((o) => <OwnerGroup key={o.id} owner={o} list={vehicles.filter((v) => v.owner_id === o.id)} d={view} />)}
            </div>
            <div className="mt-3">
              <Disclosure label="Додати або перейменувати власника">
                <form action={saveOwner} className="grid gap-3 sm:grid-cols-2">
                  <div><label className="label">Новий власник</label><input name="name" required className="field" placeholder="Ім'я та прізвище" /></div>
                  <div><label className="label">Примітка</label><input name="note" className="field" placeholder="необов'язково" /></div>
                  <fieldset className="grid gap-2 text-sm sm:col-span-2">
                    <label className="flex items-start gap-2"><input type="radio" name="kind" value="partner" defaultChecked className="mt-1 accent-zinc-900" /><span><b>Інший власник.</b> Його фури працюють через вас, гроші його. Має свій кабінет і бачить лише свої дані, ваших ніколи.</span></label>
                    <label className="flex items-start gap-2"><input type="radio" name="kind" value="own" className="mt-1 accent-zinc-900" /><span><b>Наш ФОП.</b> Як Назар і Марян: спільні дані, власник лише для довідки.</span></label>
                  </fieldset>
                  <div className="sm:col-span-2"><ShareFields /><p className="mt-1 text-xs text-zinc-500">Галочки діють лише для іншого власника.</p></div>
                  <div><PendingButton className="btn">Додати власника</PendingButton></div>
                </form>
                <ul className="mt-4 divide-y divide-zinc-100 border-t border-zinc-100">
                  {d.owners.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center gap-2 py-2">
                      <form action={saveOwner} className="flex min-w-0 flex-1 gap-2">
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="note" value={o.note ?? ""} />
                        <input name="name" defaultValue={o.name} required aria-label="Ім'я власника" className="field min-w-0 flex-1 py-1.5" />
                        <PendingButton className="btn-ghost py-1.5 text-xs">Зберегти</PendingButton>
                      </form>
                      <form action={deleteOwner}>
                        <input type="hidden" name="id" value={o.id} />
                        <PendingButton className="btn-ghost py-1.5 text-xs text-rose-700" confirm={`Видалити власника «${o.name}»?`}>Видалити</PendingButton>
                      </form>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            </div>
          </section>

          <section id="access" className="scroll-mt-24">
            <h2 className="mb-1 text-lg font-semibold">Доступи</h2>
            <p className="mb-3 text-sm text-zinc-500">{me.head ? "Людина дає вам пошту, ви вибираєте роль, програма робить пароль. Логіни й паролі бачите лише ви." : "Доступи додає і забирає головний адмін."}</p>
            <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
              <Card title="Хто має доступ">
                <ul className="divide-y divide-zinc-100 text-sm">
                  {people.map((p) => (
                    <li key={p.type + p.id} className="flex items-start gap-3 py-2.5">
                      {p.type === "driver" ? <Truck className="mt-0.5 size-4 shrink-0 text-zinc-500" /> : p.type === "admin" ? <ShieldCheck className="size-4 shrink-0 text-emerald-600" /> : <UserRound className="size-4 shrink-0 text-sky-600" />}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{p.name}</div>
                        <div className="text-xs break-words text-zinc-500">{p.email} · {p.what}</div>
                        {me.head && !p.head && known && <PasswordButtons email={p.email.toLowerCase()} known={known.has(p.email.toLowerCase())} />}
                      </div>
                      {me.head && !p.head && (
                        <form action={revokeAccess}>
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="type" value={p.type} />
                          <PendingButton className="btn-ghost py-1 text-xs text-rose-700" confirm={`Забрати доступ у «${p.name}»? Дані лишаться.`}>Забрати</PendingButton>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
                {cabinets.length > 0 && (
                  <div className="mt-4 border-t border-zinc-100 pt-3">
                    <p className="mb-2 text-xs text-zinc-500">Подивитися програму очима партнера:</p>
                    <div className="flex flex-wrap gap-2">{cabinets.map((o) => <OpenCabinet key={o.id} id={o.id} label={o.name} />)}</div>
                  </div>
                )}
              </Card>
              {me.head && (
                <Card title="Дати доступ">
                  {known
                    ? <AccessForm drivers={drivers.filter((x) => !x.email && !x.linked_driver_id && x.status !== "inactive").map((x) => ({ id: x.id, name: x.full_name }))} partners={cabinets.map((o) => ({ id: o.id, name: o.name }))} />
                    : <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Щоб видавати паролі, один раз оновіть базу: Supabase → SQL Editor → вставте файл 0012_shared_owners_logins.sql і 0013_owner_options_guest_driver.sql → Run.</p>}
                </Card>
              )}
            </div>
          </section>
        </>
      )}

      {!home && (
        <Card title="Мої машини">
          <p className="text-sm text-zinc-600">Фур: {d.vehicles.length}, причепів: {d.trailers.length}, водіїв: {d.drivers.length}.</p>
          {d.vehicles.some((v) => !v.gps_ok) && <p className="mt-2"><Badge tone="bg-amber-100 text-amber-900">GPS для нових фур вмикає адмін KrilTrans</Badge></p>}
        </Card>
      )}
    </>
  );
}
