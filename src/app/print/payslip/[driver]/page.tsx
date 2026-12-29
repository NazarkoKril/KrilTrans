import { PrintSheet } from "@/components/print-sheet";
import { BackLink } from "@/components/back-button";
import { notFound } from "next/navigation";
import { PayslipTable } from "@/components/ledger";
import { PrintButton } from "@/components/print-button";
import { loadAll } from "@/lib/data";
import { formatDate, vehicleName } from "@/lib/domain";
import { draftPayslip } from "@/lib/payroll";
import { getRole } from "@/lib/session";

export const metadata = { title: "Розрахунковий лист" };
export const dynamic = "force-dynamic";

/** Розрахунковий лист водія для друку чи PDF. Водій бачить лише свій. */
export default async function PayslipPrint({ params, searchParams }: PageProps<"/print/payslip/[driver]">) {
  const { driver } = await params;
  const sp = await searchParams;
  const role = await getRole();
  if (role.role === "driver" && role.driverId !== driver) notFound();
  const d = await loadAll();
  const x = d.driverById.get(driver);
  if (!x) notFound();
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : d.today.slice(0, 7);
  const slip = d.payslips.find((p) => p.driver_id === x.id && p.month === month);
  const p = slip ?? draftPayslip(x, month, d.payData);
  const truck = d.vehicles.find((v) => v.current_driver_id === x.id || v.second_driver_id === x.id);
  const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <PrintSheet className="max-w-2xl">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="text-xs text-zinc-500">KrilTrans · розрахунковий лист</div>
          <h1 className="text-2xl font-semibold">{x.full_name}</h1>
          <div className="capitalize">{label}{truck ? ` · ${vehicleName(truck)}` : ""}</div>
          <div className="text-xs text-zinc-500">
            {slip ? `Місяць закрито ${formatDate(slip.closed_at.slice(0, 10))}${slip.closed_by ? `, ${slip.closed_by}` : ""}` : "Попередній розрахунок: місяць ще не закрито"}
          </div>
        </div>
        <span className="flex flex-wrap items-center justify-end gap-2 print:hidden"><BackLink href={role.role === "driver" ? "/me" : `/drivers/${x.id}?tab=pay&month=${month}`} className="">Назад</BackLink><PrintButton /></span>
      </div>
      <p className="mb-3">Км з актів: <b>{p.km.toLocaleString("uk-UA")}</b> × ставка <b>{p.km_rate ?? "—"} ₴</b> = <b>{p.km_pay.toLocaleString("uk-UA")} ₴</b></p>
      <PayslipTable p={p} />
      <div className="mt-12 grid grid-cols-2 gap-8 text-xs text-zinc-500">
        <div className="border-t border-zinc-400 pt-1">Видав</div>
        <div className="border-t border-zinc-400 pt-1">Отримав, з розрахунком згоден</div>
      </div>
    </PrintSheet>
  );
}
