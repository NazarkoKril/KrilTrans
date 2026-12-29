"use client";

import { Bookmark, Check, FileSpreadsheet, History, Pencil, Printer, Trash2, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SlidePill } from "@/components/slide-pill";
import { noteLocal, rawLocal, readLocal, setLocalOrg, subscribeLocal, writeLocal } from "@/lib/local-tables";
import { deleteTable, listTables, saveTemplate } from "@/lib/table-actions";
import { stamp, type SavedItem } from "@/lib/table-config";

/** Шаблони й історія: з бази, а поки її не оновили — з пам'яті цього пристрою. */
export function useLibrary(initial: SavedItem[] | null, org: string) {
  const [remote, setRemote] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const raw = useSyncExternalStore(subscribeLocal, () => rawLocal(org), () => "|");
  const ready = initial !== null;
  const items = useMemo(() => (ready ? remote ?? [] : raw === "|" ? [] : readLocal(org)), [ready, remote, raw, org]);

  const run = useCallback(async (job: () => Promise<SavedItem[] | null>) => {
    setBusy(true);
    setError("");
    try {
      const next = await job();
      if (next) setRemote(next);
      return next;
    } catch {
      setError("Не вдалося зберегти. Перевірте інтернет і спробуйте ще раз.");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const moved = useRef(false);
  useEffect(() => {
    setLocalOrg(ready ? null : org);
    if (!ready || moved.current) return;
    moved.current = true;
    // База готова: шаблони, збережені раніше на цьому пристрої, переїжджають туди.
    const mine = readLocal(org).filter((x) => x.kind === "template");
    if (!mine.length) return;
    void (async () => {
      let last: SavedItem[] | null = null;
      for (const x of mine) {
        last = await saveTemplate({ name: x.name, note: x.note, q: x.q }).catch(() => null);
        if (!last) return;
      }
      writeLocal(org, []);
      setRemote(last);
    })();
  }, [ready, org]);

  return {
    items,
    ready,
    busy,
    error,
    /** Повертає id збереженого шаблону. */
    async save(t: { id?: string; name: string; note: string; q: string }): Promise<string | null> {
      if (ready) {
        const next = await run(() => saveTemplate(t));
        return t.id ?? next?.find((x) => x.kind === "template" && x.q === t.q)?.id ?? null;
      }
      const list = readLocal(org);
      const id = t.id ?? crypto.randomUUID();
      const item: SavedItem = { id, kind: "template", name: t.name.trim(), note: t.note.trim() || null, q: t.q, month: null, formats: null, count: null, by: null, at: new Date().toISOString(), full: false };
      writeLocal(org, list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? item : x)) : [item, ...list]);
      return id;
    },
    async remove(id: string) {
      if (ready) await run(() => deleteTable(id));
      else writeLocal(org, readLocal(org).filter((x) => x.id !== id));
    },
    /** Завантажили Excel: сервер записує історію сам, а ми трохи згодом беремо свіжий список. */
    exported(query: string, count: number) {
      if (!ready) return noteLocal(query, "Excel", count);
      for (const ms of [1500, 5000]) setTimeout(() => void listTables().then((x) => x && setRemote(x)).catch(() => {}), ms);
    },
  };
}
export type Library = ReturnType<typeof useLibrary>;

const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });
const icon = "grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900";

/** Видалення у два натискання, без спливаючих вікон. */
function Remove({ label, onRemove }: { label: string; onRemove: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3500);
    return () => clearTimeout(t);
  }, [sure]);
  return sure ? (
    <button type="button" onClick={onRemove} className="pop h-8 shrink-0 rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white">Видалити?</button>
  ) : (
    <button type="button" onClick={() => setSure(true)} aria-label={`Видалити «${label}»`} title="Видалити" className={`${icon} hover:text-rose-600`}><Trash2 className="size-4" /></button>
  );
}

function Template({ x, on, lib, month, Icon, onApply }: { x: SavedItem; on: boolean; lib: Library; month: string; Icon: LucideIcon; onApply: () => void }) {
  const [edit, setEdit] = useState<{ name: string; note: string } | null>(null);
  const url = `${x.q}&month=${month}`;
  if (edit)
    return (
      <form
        className="pop grid gap-2 rounded-2xl border border-zinc-900 p-3"
        onSubmit={async (e) => {
          e.preventDefault();
          await lib.save({ id: x.id, ...edit, q: x.q });
          setEdit(null);
        }}
      >
        <input autoFocus required maxLength={80} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="field" aria-label="Назва шаблону" />
        <input maxLength={160} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} className="field" aria-label="Примітка" placeholder="Примітка" />
        <div className="flex gap-2"><button disabled={lib.busy || !edit.name.trim()} className={`btn flex-1 ${lib.busy ? "is-busy" : ""}`}>Зберегти</button><button type="button" onClick={() => setEdit(null)} className="btn-ghost">Скасувати</button></div>
      </form>
    );
  return (
    <div className={`flex flex-col rounded-2xl border ${on ? "border-zinc-900 ring-1 ring-zinc-900" : "border-zinc-200 hover:border-zinc-400"}`}>
      <button type="button" onClick={onApply} aria-pressed={on} className="flex flex-1 items-start gap-2.5 p-3 pb-2 text-left">
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${on ? "bg-zinc-900 text-white" : "bg-zinc-100"}`}>{on ? <Check className="pop size-5" /> : <Icon className="size-5" />}</span>
        <span className="min-w-0">
          <span className="block font-semibold break-words">{x.name}</span>
          <span className="block text-xs break-words text-zinc-500">{x.note ?? "натисніть, щоб використати"}</span>
        </span>
      </button>
      <div className="flex items-center gap-0.5 px-2 pb-2">
        <a href={`/export/table?${url}`} onClick={() => lib.exported(url, 0)} title="Одразу Excel" aria-label={`Excel за шаблоном «${x.name}»`} className={icon}><FileSpreadsheet className="size-4" /></a>
        <a href={`/print/table?${url}`} title="Одразу PDF" aria-label={`PDF за шаблоном «${x.name}»`} className={icon}><Printer className="size-4" /></a>
        <span className="flex-1" />
        <button type="button" onClick={() => setEdit({ name: x.name, note: x.note ?? "" })} title="Перейменувати" aria-label={`Перейменувати «${x.name}»`} className={icon}><Pencil className="size-4" /></button>
        <Remove label={x.name} onRemove={() => lib.remove(x.id)} />
      </div>
    </div>
  );
}

export function TableLibrary({ lib, active, month, icon: look, onApply, main }: { lib: Library; active: string | null; month: string; icon: (preset: string) => LucideIcon; onApply: (x: SavedItem) => void; main: boolean }) {
  const [tab, setTab] = useState<"template" | "history">("template");
  const [all, setAll] = useState(false);
  const templates = lib.items.filter((x) => x.kind === "template").sort((a, b) => a.name.localeCompare(b.name, "uk"));
  const history = lib.items.filter((x) => x.kind === "history").sort((a, b) => b.at.localeCompare(a.at));
  const preset = (x: SavedItem) => look(new URLSearchParams(x.q).get("t") ?? "");
  return (
    <section className="tile min-w-0 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex rounded-2xl bg-zinc-200/70 p-1 text-sm">
          <SlidePill id="table-library" active={tab} className="rounded-xl bg-white shadow-sm" />
          {([["template", "Мої шаблони", templates.length, Bookmark], ["history", "Історія", history.length, History]] as const).map(([id, label, n, Icon]) => (
            <button key={id} type="button" data-on={tab === id} aria-pressed={tab === id} onClick={() => setTab(id)} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-medium ${tab === id ? "bg-white text-zinc-900" : "text-zinc-500"}`}><Icon className="size-4" /> {label}{n > 0 && <span className="text-xs opacity-60">{n}</span>}</button>
          ))}
        </div>
        {lib.error && <span className="pop text-sm text-rose-600">{lib.error}</span>}
      </div>

      {tab === "template" ? (
        <div key="t" className="stagger grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {templates.map((x) => <Template key={x.id} x={x} on={x.id === active} lib={lib} month={month} Icon={preset(x)} onApply={() => onApply(x)} />)}
          {!templates.length && <p className="text-sm text-zinc-500 sm:col-span-full">Складіть таблицю нижче й натисніть «У шаблони». Наступного разу всі налаштування стануть одним натисканням.</p>}
        </div>
      ) : (
        <div key="h">
          {!history.length && <p className="pop text-sm text-zinc-500">Тут з&apos;являтиметься кожен зроблений Excel і PDF.</p>}
          <ul className="stagger divide-y divide-zinc-100">
            {(all ? history : history.slice(0, 5)).map((x) => {
              const Icon = preset(x);
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                  <Icon className="size-5 text-zinc-400" />
                  <div className="min-w-0 flex-1 basis-52">
                    <div className="font-medium break-words">{x.name}{x.month && <span className="font-normal text-zinc-500"> · {monthName(x.month)}</span>}</div>
                    <div className="text-xs text-zinc-500">{[stamp(x.at), x.formats, x.count ? `рядків: ${x.count}` : null, x.by].filter(Boolean).join(" · ")}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {x.full && <a href={`/print/table?from=${x.id}`} className="btn-ghost" title="Таблиця з тими самими цифрами, що й тоді">Відкрити як було</a>}
                    {x.full && <a href={`/export/table?from=${x.id}`} className={icon} title="Той самий Excel" aria-label={`Той самий Excel «${x.name}»`}><FileSpreadsheet className="size-4" /></a>}
                    <button type="button" onClick={() => onApply(x)} className="btn-ghost" title="Ті самі стовпці й відбір, але свіжі дані">Зробити таку ще</button>
                    <Remove label={x.name} onRemove={() => lib.remove(x.id)} />
                  </div>
                </li>
              );
            })}
          </ul>
          {history.length > 5 && <button type="button" onClick={() => setAll(!all)} className="btn-ghost mt-2">{all ? "Згорнути" : `Показати всі ${history.length}`}</button>}
        </div>
      )}
      {!lib.ready && main && <p className="mt-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">Поки що шаблони й історія лише на цьому пристрої. Щоб вони були всюди, один раз оновіть базу: Supabase → SQL Editor → файл onovlennia-bazy.sql → Run.</p>}
    </section>
  );
}
