import { FIELD_LABEL } from "@/lib/labels";
import type { ChangeLog } from "@/lib/types";

const fmt = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" });
};

/** Маленька кнопка «Історія», що розгортає журнал змін. */
export function History({ entries, fields, label = "Історія" }: { entries: ChangeLog[]; fields?: string[]; label?: string }) {
  const list = fields ? entries.filter((e) => fields.includes(e.field)) : entries;
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800">
        <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2" /></svg>
        {label} {list.length > 0 && <span className="text-zinc-400">{list.length}</span>}
      </summary>
      <div className="mt-2 rounded-xl bg-zinc-50 p-3">
        {list.length === 0 ? (
          <p className="text-xs text-zinc-500">Змін ще не було</p>
        ) : (
          <ol className="relative space-y-2 border-l border-zinc-200 pl-4">
            {list.slice(0, 30).map((e) => (
              <li key={e.id} className="text-xs">
                <span className="absolute -left-[4.5px] mt-1.5 size-2 rounded-full bg-zinc-400" />
                <div className="text-zinc-500">{fmt(e.at)}{e.changed_by && ` · ${e.changed_by}`}</div>
                <div className="text-zinc-800">
                  <b>{FIELD_LABEL[e.field] ?? e.field}:</b>{" "}
                  {e.old_value && <span className="text-zinc-500 line-through">{e.old_value}</span>}
                  {e.old_value && e.new_value && " → "}
                  {e.new_value ?? <span className="text-zinc-500">знято</span>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  );
}
