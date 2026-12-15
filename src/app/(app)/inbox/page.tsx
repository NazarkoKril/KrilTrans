import { PackageCheck, PackagePlus, Paperclip, TriangleAlert } from "lucide-react";
import { FileInput } from "@/components/file-input";
import Link from "next/link";
import { Badge, Empty, PageHeader, Stat } from "@/components/ui";
import { assignAllInbox, assignInboxItem, ignoreInbox, saveInboxSplit, uploadToInbox } from "@/lib/actions";
import { aiConfigured } from "@/lib/ai";
import { loadAll, type AppData } from "@/lib/data";
import { addDays, vehicleName } from "@/lib/domain";
import { itemDone, itemsTotal } from "@/lib/inbox";
import { EXPENSE_CHOICES } from "@/lib/labels";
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
          <a key={f.name} href={`/files/${f.path}`} className="chip hover:underline"><Paperclip className="size-3" /> {f.name}</a>
        ) : (
          <span key={f.name} className="chip"><Paperclip className="size-3" /> {f.name}</span>
        ),
      )}
    </div>
  );
}

function VehicleOptions({ d }: { d: AppData }) {
  return (
    <>
      <optgroup label="Фури">
        {d.vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
      </optgroup>
      <optgroup label="Причепи">
        {d.trailers.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
      </optgroup>
    </>
  );
}

/** Таблиця розподілу: кожна позиція рахунку — на свою машину. */
function SplitForm({ mail, d }: { mail: InboxMail; d: AppData }) {
  const sum = itemsTotal(mail.items);
  const booked = mail.items.filter(itemDone);
  const stocked = mail.items.filter((i) => i.stock_ids?.length).length;
  const bookedSum = itemsTotal(booked);
  const cur = mail.items[0]?.currency ?? "UAH";
  const vehiclesUsed = new Set(booked.filter((i) => i.vehicle_id).map((i) => i.vehicle_id));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-50 px-3 py-2 text-sm">
        <span>
          Записано <b>{booked.length}</b> з {mail.items.length} позицій · <b className="tabular-nums">{money(bookedSum, cur)}</b>
          {" "}з <span className="tabular-nums">{money(mail.total ?? sum, cur)}</span>
          {vehiclesUsed.size > 1 && <span className="text-zinc-500"> · на {vehiclesUsed.size} машини</span>}
          {stocked > 0 && <span className="text-zinc-500"> · {stocked} на склад</span>}
        </span>
        {mail.total !== null && Math.abs(mail.total - sum) > 0.01 && (
          <span className="text-xs text-amber-700">сума позицій {money(sum, cur)} не дорівнює «Разом» у рахунку</span>
        )}
      </div>

      <form action={assignAllInbox} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={mail.id} />
        <div className="min-w-[12rem] flex-1">
          <label className="label">Усе на одну машину</label>
          <select name="vehicle_id" required defaultValue="" className="field">
            <option value="">— оберіть машину —</option>
            <VehicleOptions d={d} />
          </select>
        </div>
        <button className="btn-ghost">Записати все сюди</button>
      </form>

      <form action={saveInboxSplit} className="space-y-2">
        <input type="hidden" name="id" value={mail.id} />
        <input type="hidden" name="count" value={mail.items.length} />
        <div className="hidden grid-cols-[minmax(0,3fr)_8rem_7rem_minmax(0,2fr)_2.5rem] gap-2 px-3 text-xs text-zinc-500 md:grid">
          <span>Позиція</span><span>Категорія</span><span>Сума</span><span>Машина</span><span />
        </div>
        {mail.items.map((item, i) => {
          if (item.stock_ids?.length)
            return (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-l-4 border-l-emerald-500 bg-white p-3 ring-1 ring-zinc-200">
                <input type="hidden" name={`description_${i}`} value={item.description} />
                <input type="hidden" name={`category_${i}`} value={item.category} />
                <input type="hidden" name={`amount_${i}`} value={item.amount ?? ""} />
                <span className="min-w-0 text-sm">{item.description} · <b className="tabular-nums">{money(item.amount ?? 0, item.currency)}</b></span>
                <Link href="/stock" className="text-sm text-emerald-700 hover:underline inline-flex items-center gap-1"><PackageCheck className="size-4" /> на складі</Link>
              </div>
            );
          const hint = item.plate && !item.vehicle_id ? `у документі номер ${item.plate}, такої машини немає` : null;
          return (
            <div
              key={i}
              className={`grid grid-cols-2 gap-2 rounded-2xl border-l-4 bg-white p-3 ring-1 ring-zinc-200 md:grid-cols-[minmax(0,3fr)_8rem_7rem_minmax(0,2fr)_2.5rem] md:items-center ${
                item.expense_id ? "border-l-emerald-500" : "border-l-amber-400"
              }`}
            >
              <div className="col-span-2 md:col-span-1">
                <input name={`description_${i}`} defaultValue={item.description} className="field py-1.5 text-sm" aria-label="Позиція" />
                <div className="mt-0.5 text-[11px] text-zinc-500">
                  {item.expense_id ? "✓ записано" : "не записано"}
                  {hint && <span className="text-amber-700"> · {hint}</span>}
                </div>
              </div>
              <select name={`category_${i}`} defaultValue={item.category} className="field py-1.5 text-sm" aria-label="Категорія">
                {EXPENSE_CHOICES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <input name={`amount_${i}`} defaultValue={item.amount ?? ""} inputMode="decimal" className="field py-1.5 text-right text-sm tabular-nums" aria-label="Сума" placeholder="сума" />
              <select name={`vehicle_${i}`} defaultValue={item.vehicle_id ?? ""} className="field col-span-2 py-1.5 text-sm md:col-span-1" aria-label="Машина">
                <option value="">— не записувати —</option>
                <VehicleOptions d={d} />
              </select>
              <button
                name="split"
                value={i}
                title="Поділити позицію на дві (напр. 2 фільтри на одну машину, 2 на іншу)"
                className="btn-ghost col-span-2 px-0 py-1.5 text-sm md:col-span-1"
              >
                <span className="md:hidden">Поділити між машинами </span>÷
              </button>
              <button
                name="to_stock"
                value={i}
                title="Купили про запас: покласти на склад, а не на машину"
                className="btn-ghost col-span-2 py-1.5 text-sm md:col-span-5 md:justify-self-start"
              >
                <PackagePlus className="size-4" /> На склад
              </button>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-zinc-500">
            Оберіть машину для кожної позиції. Записане раніше перенесеться, «— не записувати —» прибере витрату з машини. «÷» ділить позицію на дві частини. «На склад» — купили про запас: позиція ляже на склад, а гроші запишуться на ту машину, куди потім поставите.
          </p>
          <button className="btn">Зберегти розподіл</button>
        </div>
      </form>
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
          {EXPENSE_CHOICES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <button className="btn">Записати</button>
    </form>
  );
}

function MailCard({ mail, d, bare = false }: { mail: InboxMail; d: AppData; bare?: boolean }) {
  const kind = KIND[mail.kind];
  return (
    <article id={bare ? undefined : `mail-${mail.id}`} className={bare ? "min-w-0 space-y-3 p-4 sm:p-5" : "tile min-w-0 scroll-mt-24 space-y-3 p-4 sm:p-5"}>
      {!bare && <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{mail.subject || "(без теми)"}</div>
          <div className="truncate text-xs text-zinc-500">{mail.from_addr} · {when(mail.received_at)}</div>
        </div>
        <Badge tone={kind.tone}>{kind.label}</Badge>
      </header>}
      {mail.summary && <p className="text-sm text-zinc-700">{mail.supplier && <b>{mail.supplier}. </b>}{mail.summary}</p>}
      {mail.note && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><TriangleAlert className="mr-1 inline size-4" /> {mail.note}</p>}
      <Files mail={mail} />
      {mail.act_ids.length > 0 && (
        <p className="text-sm">
          Акти рознесено по фурах: <Link href="/expenses#acts" className="underline">подивитися в «Гроші»</Link>
        </p>
      )}
      {mail.items.length > 0 && <SplitForm mail={mail} d={d} />}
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

export default async function InboxPage({ searchParams }: PageProps<"/inbox">) {
  const sp = await searchParams;
  const open = typeof sp.open === "string" ? sp.open : null;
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
      <details id="upload" className="tile mb-6 scroll-mt-24 p-4 sm:p-5" open={review.length === 0}>
        <summary className="cursor-pointer text-base font-semibold">＋ Завантажити рахунок чи чек вручну</summary>
        <p className="mt-1 mb-3 text-xs text-zinc-500">
          PDF, фото чи Excel. Якщо підключено ШІ, він сам розбере позиції по машинах. Якщо ні, вкажіть машину й суму, а великий рахунок потім розділіть по позиціях кнопкою ÷.
        </p>
        <form action={uploadToInbox} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">Файли</label>
            <FileInput name="files" multiple required accept="image/*,application/pdf,.xlsx,.xls" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Що куди (якщо на кілька машин)</label>
            <textarea name="split_note" rows={2} className="field" placeholder="автономка ад блю коробка болти - фура 3031, гайки форсунки 9091" />
            <p className="mt-1 text-[11px] text-zinc-500">Пишіть, що з рахунку на яку машину: слова, потім 4 цифри номера. Можна з сумою: «автономка 4500 3031, гайки 800 9091».</p>
          </div>
          <div>
            <label className="label">Машина (якщо все на одну)</label>
            <select name="vehicle_id" className="field">
              <option value="">— розкладу по позиціях —</option>
              {d.allVehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}{v.kind === "trailer" ? " (причіп)" : ""}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Що це</label>
            <select name="category" className="field" defaultValue="parts">
              {EXPENSE_CHOICES.map(([k, v]) => <option key={k} value={k}>{k === "repair" ? "Сервіс / ремонт" : v}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Сума (якщо ШІ не підключено)</label>
            <input name="amount" inputMode="decimal" className="field" placeholder="напр. 11 550" />
          </div>
          <div>
            <label className="label">Опис</label>
            <input name="note" className="field" placeholder="напр. Рахунок Inter Cars №1234" />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="unpaid" className="size-4" /> Ще не оплачено (в борг)
          </label>
          <div className="sm:col-span-2"><button className="btn">Завантажити</button></div>
        </form>
      </details>

      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label="Треба рознести" value={review.length} />
        <Stat label="Записано з пошти за тиждень" value={autoBooked} hint="витрат" />
        <Stat label="Оброблено листів" value={done.length} />
      </div>

      <div className="space-y-4">
        {review.length === 0 ? <Empty>Усе рознесено</Empty> : review.map((m) => <MailCard key={m.id} mail={m} d={d} />)}
      </div>

      <h2 className="mt-10 mb-3 text-lg font-semibold">Оброблені</h2>
      {done.length === 0 ? <Empty>Ще нічого</Empty> : (
        <div className="space-y-2">
          {done.map((m) => (
            <details key={m.id} id={`mail-${m.id}`} open={open === m.id} className="group tile scroll-mt-24 min-w-0">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 p-4">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.subject || "(без теми)"}</span>
                <span className="text-xs text-zinc-500">{when(m.received_at)}</span>
                <span className="flex flex-wrap gap-1">
                  {[...new Set(m.items.map((it) => it.vehicle_id))].map((vid) => {
                    const v = vid ? d.vehicleById.get(vid) : undefined;
                    return v ? <span key={vid} className="chip">{vehicleName(v)}</span> : null;
                  })}
                </span>
                <Badge tone={KIND[m.kind].tone}>{KIND[m.kind].label}</Badge>
                <span className="text-xs text-zinc-500 underline group-open:hidden">{m.items.length ? "змінити розподіл" : "деталі"}</span>
              </summary>
              <div className="border-t border-zinc-100">
                <MailCard mail={m} d={d} bare />
              </div>
            </details>
          ))}
        </div>
      )}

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
