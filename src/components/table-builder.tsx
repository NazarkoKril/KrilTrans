"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Banknote, ChartNoAxesColumn, Check, ChevronLeft, ChevronRight, CircleUser, Container, Bookmark, FileSpreadsheet, FileText, GripVertical, HandCoins, Plus, Printer, RotateCcw, Truck, Users, Wallet, X, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState, useTransition, type PointerEvent } from "react";
import { TableLibrary, useLibrary } from "@/components/table-library";
import { applyTable, cellText, configFromQuery, configToQuery, customKey, isCustom, valuesOf, signers, type SavedItem, type TableConfig, type TableSet } from "@/lib/table-config";
import { useFlip } from "@/lib/use-flip";

const LOOK: Record<string, [LucideIcon, string]> = {
  fleet: [Truck, "марка, статус, водії, пробіг, ТО"],
  owners: [Users, "фури по власниках"],
  summary: [ChartNoAxesColumn, "скільки чого і гроші разом"],
  money: [Banknote, "дохід, витрати, прибуток"],
  trailers: [Container, "на якій фурі, осі, власник"],
  drivers: [CircleUser, "телефон, фура, зарплата"],
  documents: [FileText, "що і коли закінчується"],
  expenses: [Wallet, "кожен чек за місяць"],
  debts: [HandCoins, "кому скільки винні"],
};
const PREVIEW = 60;

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });
const shift = (m: string, by: number) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + by, 1)).toISOString().slice(0, 7);

function Step({ n, title, children, action }: { n: number; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="tile min-w-0 p-4 sm:p-5">
      <div className="mb-3 flex min-h-8 items-center gap-2.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-zinc-900 text-xs font-bold text-white">{n}</span>
        <h2 className="font-semibold">{title}</h2>
        <span className="ml-auto">{action}</span>
      </div>
      {children}
    </section>
  );
}

const pill = (on: boolean) => `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium ${on ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400"}`;

export function TableBuilder({ sets, presets, initial, month, org, library, main }: { sets: TableSet[]; presets: TableConfig[]; initial: TableConfig; month: string; org: string; library: SavedItem[] | null; main: boolean }) {
  const router = useRouter();
  const [loading, start] = useTransition();
  const [cfg, setCfg] = useState(initial);
  // Повернулись до попередньої заготовки — вона така, якою її лишили.
  const [drafts, setDrafts] = useState<Record<string, TableConfig>>({});
  const [part, setPart] = useState("");
  const [own, setOwn] = useState("");
  const [drag, setDrag] = useState<string | null>(null);
  const lib = useLibrary(library, org);
  /** Шаблон, з якого зараз зроблена таблиця. */
  const [tpl, setTpl] = useState<string | null>(null);
  /** Відкрита форма «Зберегти шаблон». */
  const [naming, setNaming] = useState<{ name: string; note: string } | null>(null);

  const set = sets.find((s) => s.id === cfg.set)!;
  const view = useMemo(() => applyTable(set, cfg), [set, cfg]);
  const query = configToQuery(cfg, month);
  const stored = configToQuery(cfg);
  const templates = lib.items.filter((x) => x.kind === "template");
  const same = templates.find((x) => x.q === stored);
  const from = templates.find((x) => x.id === tpl);
  const patch = (p: Partial<TableConfig>) => setCfg((c) => ({ ...c, ...p }));

  // Адреса пам'ятає налаштування: після перегляду PDF чи оновлення сторінки все на місці.
  useEffect(() => {
    // Нативний виклик, повз Next: інакше кожна дрібна зміна запускає перехід сторінки, і швидкі натискання губляться.
    History.prototype.replaceState.call(window.history, window.history.state, "", `/report?${query}`);
  }, [query]);
  /** Перед переходом на друк кажемо й Next, щоб «назад» у браузері повернуло цю саму таблицю. */
  const remember = () => window.history.replaceState(null, "", `/report?${query}`);

  const open = (next: TableConfig, id: string | null = null) => {
    setTpl(id);
    setNaming(null);
    setDrafts((x) => ({ ...x, [cfg.preset]: cfg }));
    setCfg(next);
    setPart("");
  };
  const toMonth = (m: string, c = cfg) => start(() => router.replace(`/report?${configToQuery(c, m)}`, { scroll: false }));
  /** Шаблон береться на вибраний зараз місяць, запис історії — на свій. */
  const apply = (x: SavedItem) => {
    const next = configFromQuery(new URLSearchParams(x.q), presets);
    open(next, x.kind === "template" ? x.id : null);
    if (x.month && x.month !== month) toMonth(x.month, next);
    document.getElementById("tb-result")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const saveNew = async () => {
    if (!naming?.name.trim()) return;
    const id = await lib.save({ name: naming.name, note: naming.note, q: stored });
    setTpl(id);
    setNaming(null);
  };

  // ---------- стовпці ----------
  const chips = useFlip<HTMLDivElement>(cfg.cols.join("|"));
  const chosen = cfg.cols.map((k) => ({ key: k, label: isCustom(k) ? k.slice(2) : set.cols.find((c) => c.key === k)?.label })).filter((c) => c.label);
  const free = set.cols.filter((c) => !cfg.cols.includes(c.key));
  const parts = [...new Set(free.map((c) => c.group))];
  const current = parts.includes(part) ? part : parts[0];
  const move = (key: string, to: number) =>
    setCfg((c) => {
      const cols = c.cols.filter((k) => k !== key);
      cols.splice(Math.max(0, Math.min(cols.length, to)), 0, key);
      return { ...c, cols };
    });
  const onMove = (e: PointerEvent) => {
    if (!drag || !chips.current) return;
    const box = chips.current.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const from = cfg.cols.indexOf(drag);
    for (const el of chips.current.querySelectorAll<HTMLElement>("[data-flip]")) {
      const key = el.dataset.flip!;
      if (key === drag || x < el.offsetLeft || x > el.offsetLeft + el.offsetWidth || y < el.offsetTop || y > el.offsetTop + el.offsetHeight) continue;
      const to = cfg.cols.indexOf(key);
      const half = el.offsetLeft + el.offsetWidth / 2;
      if (to > from ? x > half : x < half) move(drag, to);
      return;
    }
  };
  const addOwn = () => {
    const key = customKey(own);
    if (!own.trim() || cfg.cols.includes(key)) return;
    patch({ cols: [...cfg.cols, key] });
    setOwn("");
  };

  // ---------- рядки ----------
  const picks = set.cols.filter((c) => c.pick);
  const filters = picks.map((c) => ({ col: c, values: valuesOf(set, c.key) })).filter((x) => (x.values.length > 1 && x.values.length <= 14) || cfg.only[x.col.key]?.length);
  const toggle = (key: string, value: string) => {
    const now = cfg.only[key] ?? [];
    const next = { ...cfg.only, [key]: now.includes(value) ? now.filter((v) => v !== value) : [...now, value] };
    if (!next[key].length) delete next[key];
    patch({ only: next });
  };
  const sortBy = (key: string) => patch(cfg.sort !== key ? { sort: key, desc: false } : cfg.desc ? { sort: "", desc: false } : { desc: true });

  const shown = view.blocks.reduce<{ left: number; list: typeof view.blocks }>((acc, b) => {
    if (acc.left <= 0) return acc;
    const rows = b.rows.slice(0, acc.left);
    return { left: acc.left - rows.length, list: [...acc.list, { ...b, rows }] };
  }, { left: PREVIEW, list: [] }).list;
  const body = useFlip<HTMLTableElement>(`${cfg.preset}|${month}|${cfg.group}|${shown.map((b) => b.rows.map((r) => r.id).join()).join("|")}`);
  const changed = stored !== configToQuery(presets.find((p) => p.preset === cfg.preset)!);

  return (
    <div className="grid gap-4">
      <TableLibrary lib={lib} active={same?.id ?? null} month={month} icon={(id) => LOOK[id]?.[0] ?? Truck} onApply={apply} main={main} />
      <Step n={1} title="Що показати">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          {presets.map((p) => {
            const [Icon, hint] = LOOK[p.preset];
            const on = p.preset === cfg.preset;
            return (
              <button key={p.preset} type="button" aria-pressed={on} onClick={() => !on && open(drafts[p.preset] ?? p)} className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left ${on ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white hover:border-zinc-400"}`}>
                <Icon className="mt-0.5 size-5" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{p.title}</span>
                  <span className="block text-xs opacity-60">{hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Step>

      <div className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Step n={2} title="Стовпці" action={changed && <button type="button" onClick={() => patch(presets.find((p) => p.preset === cfg.preset)!)} className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900"><RotateCcw className="size-3.5" /> як було</button>}>
            <p className="mb-2 text-xs text-zinc-500">Перетягніть, щоб змінити порядок. Хрестик прибирає.</p>
            <div ref={chips} className="relative flex min-h-12 flex-wrap gap-1.5 rounded-2xl bg-zinc-100 p-2" onPointerMove={onMove} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
              {chosen.map((c, i) => (
                <span
                  key={c.key}
                  data-flip={c.key}
                  onPointerDown={(e) => {
                    const hand = (e.target as HTMLElement).closest("[data-hand]");
                    if ((e.target as HTMLElement).closest("[data-x]") || (e.pointerType !== "mouse" && !hand)) return;
                    e.preventDefault();
                    chips.current?.setPointerCapture(e.pointerId);
                    setDrag(c.key);
                  }}
                  className={`inline-flex max-w-full cursor-grab select-none items-center rounded-xl border bg-white text-sm font-medium transition-shadow ${drag === c.key ? "z-10 cursor-grabbing border-sky-500 shadow-lg ring-4 ring-sky-500/20" : "border-zinc-200 shadow-xs"}`}
                >
                  <button
                    type="button"
                    data-hand
                    aria-label={`${c.label}: перемістити стрілками`}
                    onKeyDown={(e) => {
                      const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
                      if (by) {
                        e.preventDefault();
                        move(c.key, i + by);
                      }
                    }}
                    className="touch-none cursor-grab py-2 pr-0.5 pl-1.5 text-zinc-400"
                  >
                    <GripVertical className="size-4" />
                  </button>
                  <span className="truncate">{c.label}</span>
                  <button type="button" data-x aria-label={`Прибрати «${c.label}»`} onClick={() => patch({ cols: cfg.cols.filter((k) => k !== c.key) })} className="py-2 pr-2 pl-1.5 text-zinc-400 hover:text-rose-600"><X className="size-4" /></button>
                </span>
              ))}
              {chosen.length === 0 && <span className="p-2 text-sm text-zinc-500">Додайте хоча б один стовпець знизу</span>}
            </div>

            {current && (
              <div className="mt-4">
                <div className="label">Додати</div>
                {parts.length > 1 && (
                  <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                    {parts.map((p) => <button key={p} type="button" aria-pressed={p === current} onClick={() => setPart(p)} className={`border-b-2 py-1 ${p === current ? "border-zinc-900 font-semibold" : "border-transparent text-zinc-500 hover:text-zinc-900"}`}>{p}</button>)}
                  </div>
                )}
                <div key={current} className="flex flex-wrap gap-1.5">
                  {free.filter((c) => c.group === current).map((c) => (
                    <button key={c.key} type="button" onClick={() => patch({ cols: [...cfg.cols, c.key] })} className="pop inline-flex items-center gap-1 rounded-xl border border-dashed border-zinc-300 px-2.5 py-1.5 text-left text-sm text-zinc-700 hover:border-solid hover:border-zinc-900"><Plus className="size-3.5 text-emerald-600" /> {c.label}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-3 flex gap-2">
              <input value={own} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addOwn()} maxLength={40} className="field" placeholder="Свій порожній стовпець: підпис…" aria-label="Назва свого стовпця" />
              <button type="button" onClick={addOwn} disabled={!own.trim()} className="btn-ghost disabled:opacity-40" aria-label="Додати свій стовпець"><Plus className="size-4" /></button>
            </div>
          </Step>

          <Step n={3} title="Рядки й підпис">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="tb-group">Поділити на групи</label>
                <select id="tb-group" className="field" value={cfg.group} onChange={(e) => patch({ group: e.target.value })}>
                  <option value="">без груп</option>
                  {picks.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="tb-sort">Сортувати за</label>
                <div className="flex gap-1.5">
                  <select id="tb-sort" className="field min-w-0" value={cfg.sort} onChange={(e) => patch({ sort: e.target.value })}>
                    <option value="">як є</option>
                    {set.cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                  <button type="button" disabled={!cfg.sort} onClick={() => patch({ desc: !cfg.desc })} className="btn-ghost px-2 disabled:opacity-40" aria-label={cfg.desc ? "За спаданням" : "За зростанням"}><ArrowUp className={`size-4 transition-transform duration-300 ${cfg.desc ? "rotate-180" : ""}`} /></button>
                </div>
              </div>
            </div>
            <div className="mt-4">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={Boolean(cfg.sign)} onChange={(e) => patch({ sign: e.target.checked ? "Склав, Перевірив" : "" })} /> Місце для підпису внизу</label>
              {cfg.sign && <input value={cfg.sign} onChange={(e) => patch({ sign: e.target.value })} maxLength={120} aria-label="Хто підписує, через кому" className="field pop mt-2" placeholder="Склав, Перевірив" />}
            </div>
            {filters.map(({ col, values }) => (
              <div key={col.key} className="mt-4">
                <div className="label">{col.label}{cfg.only[col.key] ? "" : ": усі"}</div>
                <div className="flex flex-wrap gap-1.5">
                  {values.map((v) => {
                    const on = Boolean(cfg.only[col.key]?.includes(v));
                    return <button key={v} type="button" aria-pressed={on} onClick={() => toggle(col.key, v)} className={pill(on)}>{on && <Check className="size-3.5" />}{v}</button>;
                  })}
                </div>
              </div>
            ))}
          </Step>
        </div>

        <section id="tb-result" className="tile min-w-0 scroll-mt-36 p-4 sm:p-5 lg:sticky lg:top-36">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input value={cfg.title} onChange={(e) => patch({ title: e.target.value })} maxLength={80} aria-label="Назва таблиці" className="min-w-0 flex-1 basis-48 rounded-xl border border-transparent bg-transparent px-2 py-1 text-xl font-semibold hover:border-zinc-200 focus:border-zinc-400" />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={Boolean(same) || !view.cols.length} onClick={() => setNaming(naming ? null : { name: from ? "" : cfg.title, note: "" })} aria-expanded={Boolean(naming)} className="btn-ghost disabled:opacity-60">{same ? <><Check className="size-4 text-emerald-600" /> Це шаблон</> : <><Bookmark className="size-4" /> У шаблони</>}</button>
              <a href={`/export/table?${query}`} onClick={() => lib.exported(query, view.count)} aria-disabled={!view.cols.length} className={`btn ${view.cols.length ? "" : "pointer-events-none opacity-50"}`}><FileSpreadsheet className="size-4" /> Excel</a>
              <Link href={`/print/table?${query}`} prefetch={false} onClick={remember} aria-disabled={!view.cols.length} className={`btn ${view.cols.length ? "" : "pointer-events-none opacity-50"}`}><Printer className="size-4" /> PDF</Link>
            </div>
          </div>
          {from && !same && !naming && (
            <div className="pop mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
              <span className="mr-auto">Ви змінили шаблон «{from.name}»</span>
              <button type="button" disabled={lib.busy} onClick={() => lib.save({ id: from.id, name: from.name, note: from.note ?? "", q: stored })} className="btn-ghost">Оновити шаблон</button>
              <button type="button" onClick={() => apply(from)} className="btn-ghost">Повернути</button>
            </div>
          )}
          {naming && (
            <form
              className="pop mb-4 grid gap-3 rounded-2xl bg-zinc-100 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                void saveNew();
              }}
            >
              <div><label className="label" htmlFor="tb-name">Як підписати шаблон</label><input id="tb-name" autoFocus required maxLength={80} value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} className="field" placeholder="Звіт для бухгалтера" /></div>
              <div><label className="label" htmlFor="tb-note">Примітка</label><input id="tb-note" maxLength={160} value={naming.note} onChange={(e) => setNaming({ ...naming, note: e.target.value })} className="field" placeholder="щомісяця до 5 числа" /></div>
              <button disabled={lib.busy || !naming.name.trim()} className={`btn ${lib.busy ? "is-busy" : ""}`}>Зберегти</button>
            </form>
          )}
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-zinc-500">
            {set.month && (
              <span className="inline-flex items-center gap-1">
                <button type="button" onClick={() => toMonth(shift(month, -1))} className="btn-ghost px-1.5 py-1" aria-label="Попередній місяць"><ChevronLeft className="size-4" /></button>
                <span className="min-w-32 text-center inline-block font-medium text-zinc-900 first-letter:uppercase">{monthLabel(month)}</span>
                <button type="button" onClick={() => toMonth(shift(month, 1))} className="btn-ghost px-1.5 py-1" aria-label="Наступний місяць"><ChevronRight className="size-4" /></button>
              </span>
            )}
            <span>Рядків: {view.count}</span>
            {cfg.hide.length > 0 && <button type="button" onClick={() => patch({ hide: [] })} className="underline">повернути сховані ({cfg.hide.length})</button>}
          </div>

          <div className={`scroll-list -mx-1 overflow-auto rounded-2xl border border-zinc-200 pr-0! transition-opacity lg:max-h-[calc(100vh-21rem)] ${loading ? "opacity-40" : ""}`}>
            <table ref={body} className="relative w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-zinc-100">
                <tr>
                  {view.cols.map((c) => (
                    <th key={c.key} aria-sort={cfg.sort === c.key ? (cfg.desc ? "descending" : "ascending") : "none"} className="p-0 text-left font-semibold">
                      <button type="button" disabled={isCustom(c.key)} onClick={() => sortBy(c.key)} className={`flex w-full items-center gap-1 whitespace-nowrap px-3 py-2.5 ${c.type === "num" || c.type === "money" ? "justify-end" : ""} ${isCustom(c.key) ? "" : "hover:bg-zinc-200"}`}>
                        {c.label}
                        {cfg.sort === c.key && (cfg.desc ? <ArrowDown className="pop size-3.5 text-sky-600" /> : <ArrowUp className="pop size-3.5 text-sky-600" />)}
                      </button>
                    </th>
                  ))}
                  {view.cols.length > 0 && <th className="w-8"><span className="sr-only">Сховати</span></th>}
                </tr>
              </thead>
              {view.cols.length > 0 && shown.map((b, n) => (
                <tbody key={b.label ?? n}>
                  {b.label !== null && <tr className="bg-zinc-50"><td colSpan={view.cols.length + 1} className="px-3 pt-4 pb-1.5 font-semibold">{b.label} <span className="font-normal text-zinc-500">{view.blocks[n].rows.length}</span></td></tr>}
                  {b.rows.map((r) => (
                    <tr key={r.id} data-flip={r.id} className="group border-t border-zinc-100 hover:bg-zinc-50">
                      {view.cols.map((c) => <td key={c.key} className={`max-w-72 truncate px-3 py-2 ${c.type === "num" || c.type === "money" ? "text-right tabular-nums" : ""}`}>{cellText(r.v[c.key], c)}</td>)}
                      <td className="w-8 pr-1"><button type="button" title="Сховати рядок" aria-label="Сховати рядок" onClick={() => patch({ hide: [...cfg.hide, r.id] })} className="grid size-7 place-items-center rounded-full text-zinc-400 hover:bg-zinc-200 hover:text-rose-600 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 focus-visible:opacity-100"><X className="size-3.5" /></button></td>
                    </tr>
                  ))}
                  {b.totals.map((t, i) => <tr key={i} className="border-t border-zinc-200 font-medium text-zinc-600">{t.map((v, j) => <td key={j} className={`whitespace-nowrap px-3 py-2 ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{cellText(v, view.cols[j])}</td>)}<td /></tr>)}
                </tbody>
              ))}
              {view.cols.length > 0 && view.totals.length > 0 && (
                <tfoot className="border-t-2 border-zinc-900 font-semibold">
                  {view.totals.map((t, i) => <tr key={i}>{t.map((v, j) => <td key={j} className={`whitespace-nowrap px-3 py-2.5 ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{cellText(v, view.cols[j])}</td>)}<td /></tr>)}
                </tfoot>
              )}
            </table>
            {view.count === 0 && <p className="p-6 text-center text-sm text-zinc-500">Немає рядків. Приберіть відбір або виберіть інший місяць.</p>}
          </div>
          {signers(cfg.sign).length > 0 && (
            <div className="pop mt-4 flex flex-wrap gap-x-8 gap-y-2 px-2 text-sm">
              {signers(cfg.sign).map((x) => <span key={x}>{x} <span className="text-zinc-400">________________ дата ________</span></span>)}
            </div>
          )}
          {view.count > PREVIEW && <p className="mt-2 text-xs text-zinc-500">Тут перші {PREVIEW} рядків, у файлі будуть усі {view.count}.</p>}
          <p className="mt-2 text-xs text-zinc-500">Натисніть на назву стовпця, щоб відсортувати. Кожен Excel і PDF потрапляє в історію зверху.</p>
        </section>
      </div>
    </div>
  );
}
