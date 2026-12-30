import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-button";
import { BookControls } from "@/components/book-options";
import { Wordmark } from "@/components/brand";
import { PrintSheet } from "@/components/print-sheet";
import { VehiclePhoto } from "@/components/vehicle";
import { BOOK_KIND, BOOK_KINDS, bookOptions, type BookKind } from "@/lib/book-options";
import { loadAll } from "@/lib/data";
import { formatDate, vehicleName } from "@/lib/domain";
import { problemUnits } from "@/lib/problems";
import { bookEntries, bookFacts, bookTotals, bookWheels, filterBook, periodLabel, type BookEntry } from "@/lib/service-book";
import { requireAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/print/book/[id]">) {
  await requireAdmin();
  const v = (await loadAll()).vehicleById.get((await params).id);
  return { title: v ? `Технічна книжка ${v.plate}` : "Технічна книжка" };
}

const money = (n: number, cur: string) => `${n.toLocaleString("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
const sums = (list: BookEntry[]) => bookTotals(list).map((t) => money(t.sum, t.cur)).join(" + ");
const th = "border-b-2 border-black px-1.5 py-1 text-left text-xs font-semibold";
const td = "px-1.5 py-1.5 align-top";

/** Технічна книжка машини: дані, шини зараз і всі роботи по роках. */
export default async function BookPage({ params, searchParams }: PageProps<"/print/book/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const d = await loadAll();
  const v = d.vehicleById.get(id);
  if (!v) notFound();
  const q = new URLSearchParams();
  for (const [k, x] of Object.entries(await searchParams)) for (const y of [x].flat()) if (y !== undefined) q.append(k, y);
  const o = bookOptions(q);
  const truck = v.kind === "truck";
  const every = bookEntries(v, d);
  const inPeriod = filterBook(every, { ...o, kinds: BOOK_KINDS });
  const counts = Object.fromEntries(BOOK_KINDS.map((k) => [k, inPeriod.filter((e) => e.kind === k).length])) as Record<BookKind, number>;
  const list = filterBook(every, o);
  const years = [...new Set(list.map((e) => e.date.slice(0, 4)))];
  const wheels = bookWheels(v, d);
  const open = d.problems.filter((p) => p.status === "open" && problemUnits(p).includes(v.id));
  const number = new Map(list.map((e, i) => [e.id, i + 1]));
  const near = truck && list.some((e) => e.km && e.kmNear);

  return (
    <PrintSheet className="max-w-4xl">
      <BackLink href={`/fleet/${v.id}`} className="mb-5">{vehicleName(v)}</BackLink>
      <BookControls id={v.id} initial={o} today={d.today} counts={counts} />

      <header className="mb-6 grid gap-6 sm:grid-cols-[1fr_15rem] print:grid-cols-[1fr_15rem]">
        <div>
          {d.me.org === "main" && <Wordmark className="mb-4 h-4 w-auto" />}
          <div className="text-xs font-semibold tracking-[0.2em] text-zinc-500 uppercase">Технічна книжка</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{vehicleName(v)}</h1>
          <p className="mt-1 text-zinc-600">{truck ? "Фура" : "Причіп"} · записи {periodLabel(o)} · станом на {formatDate(d.today)}</p>
        </div>
        <VehiclePhoto vehicle={v} className="h-36 w-full overflow-hidden rounded-xl" />
      </header>

      <dl className="mb-6 grid grid-cols-2 gap-x-8 border-t border-zinc-300 sm:grid-cols-3 print:grid-cols-3">
        {bookFacts(v, d).map(([k, x]) => (
          <div key={k} className="border-b border-zinc-200 py-1.5"><dt className="text-[11px] text-zinc-500">{k}</dt><dd className="font-semibold break-words">{x}</dd></div>
        ))}
      </dl>

      {open.length > 0 && (
        <section className="mb-6 break-inside-avoid rounded-xl border border-zinc-400 p-3">
          <h2 className="mb-1 font-semibold">Ще не усунено</h2>
          <ul>{open.map((p) => <li key={p.id}>• {p.text} <span className="text-zinc-500">({formatDate(p.created_at.slice(0, 10))})</span></li>)}</ul>
        </section>
      )}

      {years.length > 0 && (
        <section className="mb-8 break-inside-avoid">
          <h2 className="mb-2 text-lg font-semibold">Коротко</h2>
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse">
              <thead><tr><th className={th}>Рік</th>{o.kinds.map((k) => <th key={k} className={`${th} text-right!`}>{k === "problem" ? "Усунені проблеми" : BOOK_KIND[k]}</th>)}{o.prices && <th className={`${th} text-right!`}>Витрачено</th>}</tr></thead>
              <tbody>
                {[...years, ...(years.length > 1 ? ["Разом"] : [])].map((y) => {
                  const part = y === "Разом" ? list : list.filter((e) => e.date.startsWith(y));
                  return <tr key={y} className={`border-b border-zinc-200 ${y === "Разом" ? "font-semibold" : ""}`}><td className={td}>{y}</td>{o.kinds.map((k) => <td key={k} className={`${td} text-right tabular-nums`}>{part.filter((e) => e.kind === k).length || "–"}</td>)}{o.prices && <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{sums(part) || "–"}</td>}</tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {list.length === 0 && <p className="mb-8 rounded-xl bg-zinc-100 p-4">Записів за цей період немає.</p>}
      {years.map((y) => (
        <section key={y} className="mb-8 overflow-x-auto print:overflow-visible">
          <h2 className="mb-2 break-after-avoid text-lg font-semibold">{y} рік</h2>
          <table className="w-full border-collapse">
            <thead>
              <tr><th className={`${th} w-8`}>№</th><th className={`${th} w-20`}>Дата</th>{truck && <th className={`${th} w-24`}>Пробіг, км</th>}<th className={`${th} w-24`}>Вид</th><th className={th}>Що зроблено</th><th className={`${th} w-32`}>Де</th>{o.prices && <th className={`${th} w-28 text-right!`}>Сума</th>}</tr>
            </thead>
            <tbody>
              {list.filter((e) => e.date.startsWith(y)).map((e) => (
                <tr key={e.id} className="border-b border-zinc-200">
                  <td className={`${td} text-zinc-500`}>{number.get(e.id)}</td>
                  <td className={`${td} whitespace-nowrap`}>{formatDate(e.date)}</td>
                  {truck && <td className={`${td} whitespace-nowrap tabular-nums`}>{e.km ? `${e.kmNear ? "≈ " : ""}${e.km.toLocaleString("uk-UA")}` : ""}</td>}
                  <td className={td}>{BOOK_KIND[e.kind]}</td>
                  <td className={`${td} min-w-52 break-words`}>
                    <div className="font-medium">{e.title}</div>
                    {e.items.length > 0 && <ul className="mt-0.5 text-zinc-600">{e.items.map((i, n) => <li key={n}>• {i.text}{o.prices && i.sum ? `, ${money(i.sum, e.cur)}` : ""}</li>)}</ul>}
                  </td>
                  <td className={td}>{e.where}</td>
                  {o.prices && <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{e.sum ? money(e.sum, e.cur) : ""}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {near && <p className="mb-8 text-xs text-zinc-500">≈ пробіг узято з найближчого запису одометра, до 10 днів від дати роботи.</p>}

      {wheels.length > 0 && (
        <section className="mb-4 overflow-x-auto break-inside-avoid print:overflow-visible">
          <h2 className="mb-2 text-lg font-semibold">Шини зараз</h2>
          <table className="w-full border-collapse">
            <thead><tr><th className={th}>Місце</th><th className={th}>Шина</th><th className={th}>Встановлено</th>{truck && <th className={`${th} text-right!`}>Пройшла, км</th>}<th className={`${th} text-right!`}>Протектор, мм</th></tr></thead>
            <tbody>{wheels.map((w) => <tr key={w.place} className="border-b border-zinc-200"><td className={td}>{w.place}</td><td className={`${td} min-w-44`}>{w.tire}</td><td className={td}>{w.since ? formatDate(w.since) : ""}</td>{truck && <td className={`${td} text-right tabular-nums`}>{w.km?.toLocaleString("uk-UA")}</td>}<td className={`${td} text-right tabular-nums`}>{w.tread}</td></tr>)}</tbody>
          </table>
        </section>
      )}
    </PrintSheet>
  );
}
