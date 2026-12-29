import { PendingButton } from "@/components/pending-button";
import { TriangleAlert } from "lucide-react";
import { FileInput } from "@/components/file-input";
import { confirmAct, rejectAct, uploadAct } from "@/lib/actions";
import { formatDate, vehicleName } from "@/lib/domain";
import type { Act, ActLineRow, Vehicle } from "@/lib/types";
import { Badge } from "./ui";
import { Plate } from "./vehicle";

export const ACT_STATUS: Record<Act["status"], { label: string; tone: string }> = {
  ok: { label: "зараховано автоматично", tone: "bg-emerald-100 text-emerald-800" },
  confirmed: { label: "підтверджено", tone: "bg-emerald-100 text-emerald-800" },
  review: { label: "перевірити", tone: "bg-amber-100 text-amber-800" },
  rejected: { label: "відхилено", tone: "bg-zinc-200 text-zinc-600" },
};

const uah = (n: number) => `${n.toLocaleString("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴`;
const km = (n: number) => `${Number(n).toLocaleString("uk-UA", { maximumFractionDigits: 2 })} км`;

export function ActUpload({ back }: { back: string }) {
  return (
    <form action={uploadAct} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="back" value={back} />
      <FileInput name="file" accept=".xlsx,.xls,.pdf" required className="max-w-sm flex-1" />
      <PendingButton className="btn">Завантажити акт</PendingButton>
    </form>
  );
}

function Lines({ lines }: { lines: ActLineRow[] }) {
  if (lines.length === 0) return <p className="text-xs text-zinc-500">Рядків з маршрутами не знайдено.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-xs">
        <thead className="text-left text-zinc-500">
          <tr>
            <th className="py-1 pr-2 font-medium">№</th>
            <th className="py-1 pr-2 font-medium">Маршрут</th>
            <th className="py-1 pr-2 font-medium">Дата</th>
            <th className="py-1 pr-2 text-right font-medium">Кількість</th>
            <th className="py-1 pr-2 text-right font-medium">Ціна</th>
            <th className="py-1 text-right font-medium">Сума</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 tabular-nums">
          {lines.map((l) => (
            <tr key={l.id} className={l.kind === "service" ? "bg-violet-50" : ""}>
              <td className="py-1 pr-2 text-zinc-400">{l.n}</td>
              <td className="py-1 pr-2">
                {l.route}
                {l.kind === "service" && <span className="ml-1 text-violet-700">· окрема послуга</span>}
              </td>
              <td className="py-1 pr-2 text-zinc-500">
                {formatDate(l.date_from)}
                {l.date_to && l.date_to !== l.date_from ? ` – ${formatDate(l.date_to)}` : ""}
              </td>
              <td className="py-1 pr-2 text-right">{l.kind === "km" ? km(l.qty) : Number(l.qty).toLocaleString("uk-UA")}</td>
              <td className="py-1 pr-2 text-right">{Number(l.price).toLocaleString("uk-UA")}</td>
              <td className="py-1 text-right font-medium">{uah(Number(l.amount))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActSummary({ act, vehicle }: { act: Act; vehicle?: Vehicle }) {
  const st = ACT_STATUS[act.status];
  return (
    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
      <span className="min-w-[8rem] font-medium">
        {vehicle ? <Plate vehicle={vehicle} href={false} /> : <span className="text-rose-600">{act.plate ?? "без номера"}</span>}
      </span>
      <span className="whitespace-nowrap text-sm text-zinc-500">
        {formatDate(act.period_from)} – {formatDate(act.period_to)}
      </span>
      <span className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm tabular-nums">
        <span className="whitespace-nowrap text-zinc-500">{km(act.km)}</span>
        <b className="whitespace-nowrap">{act.total === null ? "—" : uah(Number(act.total))}</b>
        <Badge tone={st.tone}>{st.label}</Badge>
      </span>
    </summary>
  );
}

export function ActItem({
  act,
  lines,
  vehicles,
  back,
  open = false,
}: {
  act: Act;
  lines: ActLineRow[];
  vehicles: Vehicle[];
  back: string;
  open?: boolean;
}) {
  const vehicle = vehicles.find((v) => v.id === act.vehicle_id);
  const service = lines.filter((l) => l.kind === "service");
  return (
    <details className="group border-b border-zinc-100 last:border-0" open={open}>
      <ActSummary act={act} vehicle={vehicle} />
      <div className="space-y-3 pb-4">
        {act.issues.length > 0 && (
          <ul className="space-y-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            {act.issues.map((i) => <li key={i} className="flex gap-1.5"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {i}</li>)}
          </ul>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
          {act.customer && <span>{act.customer}</span>}
          {act.contract && <span>договір {act.contract}</span>}
          {act.car && <span>{act.car}</span>}
          {service.length > 0 && <span className="text-violet-700">окремі послуги: {uah(service.reduce((s, l) => s + Number(l.amount), 0))}</span>}
          <span>{act.source === "email" ? `з пошти${act.email_subject ? `: «${act.email_subject}»` : ""}` : "завантажено вручну"}</span>
          {act.file_path ? (
            <a className="underline" href={`/files/${act.file_path}`}>{act.file_name}</a>
          ) : (
            act.file_name && <span>{act.file_name}</span>
          )}
        </div>
        <Lines lines={lines} />
        {act.status === "review" && (
          <div className="flex flex-wrap items-end gap-2 rounded-xl border border-zinc-200 p-3">
            <form action={confirmAct} className="flex flex-1 flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={act.id} />
              <input type="hidden" name="back" value={back} />
              <div className="min-w-[12rem] flex-1">
                <label className="label">Фура</label>
                <select name="vehicle_id" defaultValue={act.vehicle_id ?? ""} required className="field">
                  <option value="">— оберіть фуру —</option>
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
                </select>
              </div>
              <PendingButton className="btn">Зарахувати</PendingButton>
            </form>
            <form action={rejectAct}>
              <input type="hidden" name="id" value={act.id} />
              <input type="hidden" name="back" value={back} />
              <PendingButton className="btn-ghost">Відхилити</PendingButton>
            </form>
          </div>
        )}
      </div>
    </details>
  );
}
