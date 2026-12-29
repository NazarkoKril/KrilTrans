import { PendingButton } from "@/components/pending-button";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui";
import { assignPayTemplates, deletePayTemplate, savePayTemplate } from "@/lib/actions";
import type { AppData } from "@/lib/data";
import { payTerms } from "@/lib/payroll";
import type { PayTemplate } from "@/lib/types";

function TemplateFields({ t }: { t?: PayTemplate }) {
  return (
    <>
      <div className="sm:col-span-4"><label className="label">Назва</label><input name="name" defaultValue={t?.name} required className="field" placeholder="напр. Рейси по Європі" /></div>
      <div className="sm:col-span-2"><label className="label">Ставка, ₴ за км</label><input name="km_rate" defaultValue={t?.km_rate} inputMode="decimal" required className="field" placeholder="7" /></div>
      <div className="sm:col-span-2"><label className="label">Мінус за місяць, ₴</label><input name="monthly_deduction" defaultValue={t?.monthly_deduction || ""} inputMode="decimal" className="field" placeholder="0" /></div>
      <label className="flex items-start gap-2 text-sm sm:col-span-4">
        <input type="checkbox" name="np_offset" defaultChecked={t?.np_offset} className="mt-0.5 size-4" />
        <span>Нова пошта платить частину сама <span className="block text-xs text-zinc-500">Водій разом з км шле суму від пошти і скрін, ми цю суму віднімаємо</span></span>
      </label>
    </>
  );
}

/** Шаблони зарплати: змінити ставки для всіх одразу і швидко розставити, хто на якому. */
export function PayTemplates({ d, back }: { d: AppData; back: string }) {
  const own = d.drivers.filter((x) => (x.org_id ?? "main") === d.me.org);
  const active = own.filter((x) => x.status !== "inactive");
  const usage = (id: string) => own.filter((x) => x.pay_template_id === id);
  const b = `${back}#templates`;
  return (
    <section id="templates" className="mb-6 scroll-mt-24">
      <h2 className="mb-1 text-base font-semibold">Шаблони зарплати</h2>
      <p className="mb-3 text-xs text-zinc-500">
        Км × ставка − фіксоване за місяць − те, що виплатила пошта = скільки платимо ми. Змінили шаблон — нова ставка діє на всіх його водіїв (крім тих, кому задали свою на їхній сторінці).
        {!d.payTemplatesSaved && d.mode === "supabase" && <span className="mt-1 block text-amber-700">Шаблони ще не в базі. Запустіть у Supabase файл 0010_pay_templates_stock.sql, і їх можна буде змінювати та призначати.</span>}
      </p>
      <div className="grid gap-3 lg:grid-cols-3">
        {d.ownTemplates.map((t) => {
          const who = usage(t.id);
          return (
            <div key={t.id} className="tile p-4">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{t.name}</div>
                  <div className="text-sm tabular-nums text-zinc-600">
                    {t.km_rate} ₴/км{t.monthly_deduction ? ` − ${t.monthly_deduction.toLocaleString("uk-UA")} ₴/міс` : ""}{t.np_offset ? " − виплата пошти" : ""}
                  </div>
                </div>
                <span className="chip shrink-0 text-xs">{who.length} вод.</span>
              </div>
              {who.length > 0 && <p className="mb-2 line-clamp-2 text-xs text-zinc-500">{who.map((x) => x.full_name.split(" ").slice(0, 2).join(" ")).join(", ")}</p>}
              <details className="rounded-xl bg-zinc-50 px-3 py-2">
                <summary className="cursor-pointer text-sm text-zinc-600">Змінити</summary>
                <form action={savePayTemplate} className="mt-3 grid gap-3 sm:grid-cols-4">
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="back" value={b} />
                  <TemplateFields t={t} />
                  <div className="flex items-center justify-between gap-2 sm:col-span-4">
                    <PendingButton className="btn">Зберегти для всіх</PendingButton>
                  </div>
                </form>
                {who.length === 0 && (
                  <form action={deletePayTemplate} className="mt-2">
                    <input type="hidden" name="id" value={t.id} />
                    <input type="hidden" name="back" value={b} />
                    <PendingButton className="btn-ghost text-xs text-rose-700"><Trash2 className="size-3.5" /> Видалити шаблон</PendingButton>
                  </form>
                )}
              </details>
            </div>
          );
        })}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Хто на якому шаблоні">
          <form action={assignPayTemplates}>
            <input type="hidden" name="back" value={b} />
            <ul className="divide-y divide-zinc-100">
              {active.map((x) => {
                const terms = payTerms(x, d.payTemplates);
                return (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <Link href={`/drivers/${x.id}?tab=pay`} className="min-w-0 flex-1 truncate hover:underline">
                      {x.full_name}
                      {terms.custom && <span className="ml-1 text-xs text-sky-700">· своя ставка {terms.rate} ₴</span>}
                    </Link>
                    <select name={`t_${x.id}`} defaultValue={x.pay_template_id ?? ""} className="field w-full py-1.5 sm:w-64">
                      <option value="">Без шаблону{x.km_rate ? ` (${x.km_rate} ₴/км)` : ""}</option>
                      {d.ownTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </li>
                );
              })}
            </ul>
            <PendingButton className="btn mt-3">Зберегти</PendingButton>
          </form>
        </Card>
        <div className="space-y-3">
          {d.ownTemplates.length > 0 && <Card title="Один шаблон усім">
            <form action={assignPayTemplates} className="flex flex-wrap gap-2">
              <input type="hidden" name="back" value={b} />
              <select name="all" className="field min-w-0 flex-1">
                {d.ownTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <PendingButton className="btn">Поставити всім</PendingButton>
            </form>
            <p className="mt-2 text-xs text-zinc-500">Своя ставка окремих водіїв лишається.</p>
          </Card>}
          <Card title="Новий шаблон">
            <form action={savePayTemplate} className="grid gap-3 sm:grid-cols-4">
              <input type="hidden" name="back" value={b} />
              <TemplateFields />
              <div className="sm:col-span-4"><PendingButton className="btn">Додати шаблон</PendingButton></div>
            </form>
          </Card>
        </div>
      </div>
    </section>
  );
}
