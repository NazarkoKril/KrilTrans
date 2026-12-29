import { PendingButton } from "@/components/pending-button";
import { FileInput } from "@/components/file-input";
import { attachReceipt, setExpensePaid } from "@/lib/actions";
import { hasDocument } from "@/lib/alerts";
import { formatDate, formatMoney, vehicleName } from "@/lib/domain";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import type { Expense, Vehicle } from "@/lib/types";
import { Badge } from "./ui";

/** Рядок витрати з позначками: без документа, в борг, звідки платили, дубль. */
export function ExpenseRow({
  e,
  vehicle,
  showVehicle = false,
  back,
  duplicate = false,
}: {
  e: Expense;
  vehicle?: Vehicle;
  showVehicle?: boolean;
  back: string;
  duplicate?: boolean;
}) {
  const doc = hasDocument(e);
  return (
    <li className="flex justify-between gap-3 py-2 text-sm">
      <span className="min-w-0">
        <span className="text-xs text-zinc-500">{formatDate(e.spent_on)} · </span>
        {showVehicle && <>{vehicle ? vehicleName(vehicle) : "загальні"} · </>}
        {EXPENSE_CATEGORY[e.category]}
        {e.description && <span className="text-zinc-500"> · {e.description}</span>}
        <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
          {e.deduct_from_driver && <Badge tone="bg-amber-100 text-amber-800">з водія</Badge>}
          {!doc && <Badge tone="bg-zinc-200 text-zinc-700">без документа</Badge>}
          {e.unpaid && <Badge tone="bg-rose-100 text-rose-800">в борг</Badge>}
          {duplicate && <a href="/alerts#dup"><Badge tone="bg-orange-100 text-orange-800">можливий дубль</Badge></a>}
          {e.wallet && <Badge tone="bg-sky-50 text-sky-800">{e.wallet}</Badge>}
        </span>
        <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
          {e.receipt_path && <a href={`/files/${e.receipt_path}`} target="_blank" className="text-sky-700 underline">чек</a>}
          {e.inbox_id && <a href={`/inbox?open=${e.inbox_id}#mail-${e.inbox_id}`} className="text-sky-700 underline">з пошти · перенести</a>}
          {e.unpaid && (
            <form action={setExpensePaid} className="inline">
              <input type="hidden" name="id" value={e.id} />
              <input type="hidden" name="back" value={back} />
              <button className="text-emerald-700 underline">позначити оплаченим</button>
            </form>
          )}
          {!doc && (
            <details className="inline">
              <summary className="cursor-pointer text-zinc-500 underline">додати чек</summary>
              <form action={attachReceipt} className="mt-1 flex gap-2">
                <input type="hidden" name="id" value={e.id} />
                <input type="hidden" name="back" value={back} />
                <FileInput name="receipt" label="Фото чека" accept="image/*,application/pdf" required />
                <PendingButton className="btn py-1 text-xs">OK</PendingButton>
              </form>
            </details>
          )}
        </span>
      </span>
      <span className="shrink-0 tabular-nums">{formatMoney(Number(e.amount), e.currency)}</span>
    </li>
  );
}
