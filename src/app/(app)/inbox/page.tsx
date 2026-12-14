import Link from "next/link";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { Plate } from "@/components/vehicle";
import { assignInboxItem, ignoreInbox } from "@/lib/actions";
import { aiConfigured } from "@/lib/ai";
import { loadAll, type AppData } from "@/lib/data";
import { addDays, formatDate, vehicleName } from "@/lib/domain";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import type { InboxItem, InboxMail } from "@/lib/types";

const KIND: Record<InboxMail["kind"], { label: string; tone: string }> = {
  receipt: { label: "чек / рахунок", tone: "bg-sky-100 text-sky-800" },
  table: { label: "таблиця на кілька машин", tone: "bg-violet-100 text-violet-800" },
  act: { label: "акт замовника", tone: "bg-emerald-100 text-emerald-800" },
  other: { label: "не про витрати", tone: "bg-zinc-200 text-zinc-600" },
  unknown: { label: "не прочитано", tone: "bg-amber-100 text-amber-800" },
};

const money = (n: number | null, cur: string) =>
  n === null ? "сума ?" : `${n.toLocaleString("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur === "UAH" ? "₴" : cur}`;
const when = (iso: string) =>
  new Date(iso).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" });

function Files({ mail }: { mail: InboxMail }) {
  if (mail.files.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {mail.files.map((f) =>
        f.path ? (
          <a key={f.name} href={`/files/${f.path}`} className="chip hover:underline">📎 {f.name}</a>
        ) : (
          <span key={f.name} className="chip">📎 {f.name}</span>
        ),
      )}
    </div>
  );
}

function ItemForm({ mail, item, index, d }: { mail: InboxMail; item?: InboxItem; index?: number; d: AppData }) {
  return (
    <form action={assignInboxItem} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
      <input type="hidden" name="id" value={mail.id} />
      <input type="hidden" name="back" value="/inbox" />
      {index !== undefined && <input type="hidden" name="index" value={index} />}
      {!item && (
        <div className="sm:col-span-5">
          <label className="label">Що це</label>
          <input name="description" className="field" placeholder="напр. Ремонт КПП, СТО «Авто-Захід»" defaultValue={mail.subject ?? ""} />
        </div>
      )}
      <div>
        <label className="label">Машина</label>
        <select name="vehicle_id" required defaultValue={item?.vehicle_id ?? ""} className="field">
          <option value="">— оберіть —</option>
          <optgroup label="Фури">
            {d.vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
          </optgroup>
          <optgroup label="Причепи">
            {d.trailers.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
          </optgroup>
        </select>
      </div>
      <div>
        <label className="label">Сума</label>
        <input name="amount" required inputMode="decimal" defaultValue={item?.amount ?? ""} className="field" placeholder="12 000" />
      </div>
      <div>
        <label className="label">Дата</label>
        <input name="spent_on" type="date" defaultValue={item?.spent_on ?? d.today} className="field" />
      </div>
      <div>
        <label className="label">Категорія</label>
        <select name="category" defaultValue={item?.category ?? "repair"} className="field">
          {Object.entries(EXPENSE_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <button className="btn">Записати</button>
    </form>
  );
}

function MailCard({ mail, d }: { mail: InboxMail; d: AppData }) {
  const kind = KIND[mail.kind];
  return (
    <article className="tile min-w-0 space-y-3 p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{mail.subject || "(без теми)"}</div>
          <div className="truncate text-xs text-zinc-500">{mail.from_addr} · {when(mail.received_at)}</div>
        </div>
        <Badge tone={kind.tone}>{kind.label}</Badge>
      </header>
      {mail.summary && <p className="text-sm text-zinc-700">{mail.supplier && <b>{mail.supplier}. </b>}{mail.summary}</p>}
      {mail.note && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">⚠ {mail.note}</p>}
      <Files mail={mail} />
      {mail.act_ids.length > 0 && (
        <p className="text-sm">
          Акти рознесено по фурах: <Link href="/expenses#acts" className="underline">подивитися в «Гроші»</Link>
        </p>
      )}
      {mail.items.length > 0 && (
        <ul className="space-y-3">
          {mail.items.map((item, i) => {
            const v = item.vehicle_id ? d.vehicleById.get(item.vehicle_id) : undefined;
            return (
              <li key={i} className="rounded-2xl border border-zinc-200 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="font-medium">{item.description}</span>
                  <span className="text-zinc-500">{EXPENSE_CATEGORY[item.category]}</span>
                  <span className="text-zinc-500">{formatDate(item.spent_on)}</span>
                  <b className="ml-auto whitespace-nowrap tabular-nums">{money(item.amount, item.currency)}</b>
                </div>
                {item.expense_id ? (
                  <p className="text-sm text-emerald-700">
                    ✓ Записано до {v ? <Plate vehicle={v} /> : "машини"}
                    {item.plate && <span className="text-xs text-zinc-500"> · номер у документі: {item.plate}</span>}
                  </p>
                ) : (
                  <>
                    <p className="mb-2 text-xs text-amber-800">
                      {item.plate
                        ? v
                          ? "Не вистачає суми чи дати — перевірте й запишіть"
                          : `Номер ${item.plate} не знайдено в автопарку — оберіть машину`
                        : "Номера машини в документі немає — оберіть машину"}
                    </p>
                    <ItemForm mail={mail} item={item} index={i} d={d} />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {mail.status === "review" && (
        <details className="group rounded-2xl border border-dashed border-zinc-300">
          <summary className="cursor-pointer list-none px-3 py-2 text-sm font-medium text-zinc-600">＋ Вписати витрату з цього листа вручну</summary>
          <div className="border-t border-zinc-100 p-3"><ItemForm mail={mail} d={d} /></div>
        </details>
      )}
      {mail.status === "review" && (
        <form action={ignoreInbox} className="text-right">
          <input type="hidden" name="id" value={mail.id} />
          <button className="btn-ghost text-xs">Не про витрати — сховати</button>
        </form>
      )}
    </article>
  );
}

export default async function InboxPage() {
  const d = await loadAll();
  const review = d.inbox.filter((m) => m.status === "review");
  const done = d.inbox.filter((m) => m.status === "done");
  const ignored = d.inbox.filter((m) => m.status === "ignored");
  const weekAgo = addDays(d.today, -7);
  const autoBooked = d.expenses.filter((e) => e.source === "email" && e.spent_on >= weekAgo).length;

  return (
    <>
      <PageHeader
        title="Вхідні"
        subtitle="Листи з пошти. Акти розносяться по фурах самі, чеки й таблиці читає ШІ: якщо в документі є номер машини, витрата записується до неї одразу. Решту рознесіть тут."
      />
      {!aiConfigured() && d.mode !== "demo" && (
        <p className="mb-4 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          ШІ ще не підключено: листи з чеками з&apos;являються тут, але суму й машину треба вписати вручну. Як підключити — у README, розділ «ШІ для листів».
        </p>
      )}
      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label="Треба рознести" value={review.length} />
        <Stat label="Записано з пошти за тиждень" value={autoBooked} hint="витрат" />
        <Stat label="Оброблено листів" value={done.length} />
      </div>

      <div className="space-y-4">
        {review.length === 0 ? <Empty>Усе рознесено 👌</Empty> : review.map((m) => <MailCard key={m.id} mail={m} d={d} />)}
      </div>

      <Card title="Оброблені" className="mt-8">
        {done.length === 0 ? <Empty>Ще нічого</Empty> : (
          <ul className="divide-y divide-zinc-100">
            {done.map((m) => (
              <li key={m.id} className="py-2.5">
                <details>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.subject || "(без теми)"}</span>
                    <span className="text-xs text-zinc-500">{when(m.received_at)}</span>
                    <Badge tone={KIND[m.kind].tone}>{KIND[m.kind].label}</Badge>
                  </summary>
                  <div className="mt-2 space-y-2">
                    {m.summary && <p className="text-sm text-zinc-600">{m.summary}</p>}
                    <div className="flex flex-wrap gap-1.5">
                      {m.items.map((it, i) => {
                        const v = it.vehicle_id ? d.vehicleById.get(it.vehicle_id) : undefined;
                        return (
                          <span key={i} className="chip">
                            {v ? vehicleName(v) : "?"} · {EXPENSE_CATEGORY[it.category]} · {money(it.amount, it.currency)}
                          </span>
                        );
                      })}
                    </div>
                    <Files mail={m} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {ignored.length > 0 && (
        <details className="mt-4 text-sm text-zinc-500">
          <summary className="cursor-pointer">Сховані листи ({ignored.length})</summary>
          <ul className="mt-2 space-y-1">
            {ignored.map((m) => <li key={m.id}>{when(m.received_at)} · {m.from_addr} · {m.subject}</li>)}
          </ul>
        </details>
      )}
    </>
  );
}
