import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { Card, Empty, PageHeader } from "@/components/ui";
import { resolveDuplicate } from "@/lib/actions";
import { buildAlerts, findDuplicates, type AlertLevel } from "@/lib/alerts";
import { loadAll } from "@/lib/data";
import { formatDate, formatMoney, vehicleName } from "@/lib/domain";
import { EXPENSE_CATEGORY } from "@/lib/labels";

const TONE: Record<AlertLevel, string> = {
  danger: "bg-rose-600",
  warn: "bg-amber-500",
  info: "bg-sky-500",
};

/** Усі нагадування й попередження. Програма рахує їх сама, без Telegram і безкоштовно. */
export default async function AlertsPage() {
  const d = await loadAll();
  const alerts = buildAlerts(d);
  const groups = [...new Set(alerts.map((a) => a.group))];
  const dups = findDuplicates(d.expenses);

  return (
    <>
      <PageHeader
        title="Сповіщення"
        subtitle="Документи, ТО, акти, пошта, дублі чеків і борги, що потребують уваги."
      />
      {alerts.length === 0 && <Empty>Усе під контролем, сповіщень немає</Empty>}

      {dups.length > 0 && (
        <section id="dup" className="tile mb-6 scroll-mt-24 border-l-4 border-orange-400 p-4 sm:p-5">
          <h2 className="text-base font-semibold">Можливі дублі чеків: {dups.length}</h2>
          <p className="mb-3 text-xs text-zinc-500">Однакова сума на тій самій машині з різницею до 3 днів. Залиште один запис або позначте, що це різні чеки.</p>
          <div className="space-y-3">
            {dups.map((g) => (
              <div key={g.map((e) => e.id).join()} className="rounded-2xl bg-zinc-50 p-3">
                <div className="mb-2 text-sm font-medium">
                  {g[0].vehicle_id ? vehicleName(d.vehicleById.get(g[0].vehicle_id)) : "Загальні"} · {formatMoney(Number(g[0].amount), g[0].currency)}
                </div>
                <ul className="space-y-1.5 text-sm">
                  {g.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {formatDate(e.spent_on)} · {EXPENSE_CATEGORY[e.category]}
                        {e.description && <span className="text-zinc-500"> · {e.description}</span>}
                        <span className="text-xs text-zinc-400"> · {e.source === "email" ? "з пошти" : e.source === "upload" ? "завантажено" : "вручну"}</span>
                      </span>
                      <form action={resolveDuplicate}>
                        <input type="hidden" name="remove" value={e.id} />
                        <button className="text-xs text-rose-700 underline">видалити цей</button>
                      </form>
                    </li>
                  ))}
                </ul>
                <form action={resolveDuplicate} className="mt-2">
                  {g.map((e) => <input key={e.id} type="hidden" name="id" value={e.id} />)}
                  <PendingButton className="btn-ghost py-1 text-xs">Це різні чеки, не дубль</PendingButton>
                </form>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {groups.filter((g) => g !== "Дублі чеків").map((g) => (
          <Card key={g} title={`${g}: ${alerts.filter((a) => a.group === g).length}`}>
            <ul className="divide-y divide-zinc-100">
              {alerts.filter((a) => a.group === g).map((a) => (
                <li key={a.id}>
                  <Link href={a.href} className="flex items-start gap-3 py-2.5 text-sm hover:bg-zinc-50">
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${TONE[a.level]}`} />
                    <span className="min-w-0">
                      <span className="font-medium">{a.title}</span>
                      {a.detail && <span className="block truncate text-xs text-zinc-500">{a.detail}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
