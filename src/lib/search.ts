import { normalizePlate } from "./act";
import { formatDate, formatMoney, vehicleName } from "./domain";
import { EXPENSE_CATEGORY } from "./labels";
import type { DocumentRecord, Driver, Expense, InboxMail, Vehicle } from "./types";

export interface SearchHit {
  kind: "vehicle" | "driver" | "document" | "expense" | "mail";
  title: string;
  detail: string;
  href: string;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[\s\-–.'’ʼ]/g, "");

/** Пошук і по кирилиці, і по латиниці в номерах: «ВС3031» знайде «BC 3031 HI». */
function plateHit(v: Vehicle, q: string) {
  const p = normalizePlate(v.plate);
  const nq = normalizePlate(q);
  return p.includes(nq) || norm(v.alias).includes(norm(q));
}

/** Шукає по номеру фури, прізвищу, документах, витратах і листах. */
export function search(
  q: string,
  data: { allVehicles: Vehicle[]; drivers: Driver[]; documents: DocumentRecord[]; expenses: Expense[]; inbox: InboxMail[] },
  limit = 40,
): SearchHit[] {
  const query = q.trim();
  if (query.length < 2) return [];
  const nq = norm(query);
  const vById = new Map(data.allVehicles.map((v) => [v.id, v]));
  const dById = new Map(data.drivers.map((d) => [d.id, d]));
  const hitVehicles = data.allVehicles.filter((v) => plateHit(v, query) || norm(v.vin).includes(nq) || norm(`${v.make} ${v.model}`).includes(nq));
  const hitDrivers = data.drivers.filter((d) => norm(d.full_name).includes(nq) || norm(d.phone).includes(nq));
  const vIds = new Set(hitVehicles.map((v) => v.id));
  const dIds = new Set(hitDrivers.map((d) => d.id));

  const hits: SearchHit[] = [
    ...hitVehicles.map((v) => ({
      kind: "vehicle" as const,
      title: vehicleName(v),
      detail: [v.kind === "truck" ? "Фура" : "Причіп", v.make, v.model, v.current_driver_id ? dById.get(v.current_driver_id)?.full_name : null].filter(Boolean).join(" · "),
      href: `/fleet/${v.id}`,
    })),
    ...hitDrivers.map((d) => {
      const truck = data.allVehicles.find((v) => v.current_driver_id === d.id || v.second_driver_id === d.id);
      return {
        kind: "driver" as const,
        title: d.full_name,
        detail: ["Водій", d.phone, truck ? vehicleName(truck) : null].filter(Boolean).join(" · "),
        href: `/drivers/${d.id}`,
      };
    }),
    ...data.documents
      .filter((doc) => !doc.archived_at)
      .filter((doc) => (doc.vehicle_id && vIds.has(doc.vehicle_id)) || (doc.driver_id && dIds.has(doc.driver_id)) || norm(doc.doc_type).includes(nq) || norm(doc.number).includes(nq))
      .map((doc) => ({
        kind: "document" as const,
        title: doc.doc_type,
        detail: [doc.vehicle_id ? vehicleName(vById.get(doc.vehicle_id)) : dById.get(doc.driver_id!)?.full_name, doc.number, doc.expires_on ? `до ${formatDate(doc.expires_on)}` : null].filter(Boolean).join(" · "),
        href: doc.vehicle_id ? `/fleet/${doc.vehicle_id}?tab=documents` : `/drivers/${doc.driver_id}`,
      })),
    ...data.expenses
      .filter((e) => (e.vehicle_id && vIds.has(e.vehicle_id)) || (e.driver_id && dIds.has(e.driver_id)) || norm(e.description).includes(nq) || norm(e.supplier).includes(nq))
      .sort((a, b) => (a.spent_on < b.spent_on ? 1 : -1))
      .slice(0, 15)
      .map((e) => ({
        kind: "expense" as const,
        title: `${formatMoney(Number(e.amount), e.currency)} · ${EXPENSE_CATEGORY[e.category]}`,
        detail: [formatDate(e.spent_on), e.vehicle_id ? vehicleName(vById.get(e.vehicle_id)) : "загальні", e.description].filter(Boolean).join(" · "),
        href: e.vehicle_id ? `/fleet/${e.vehicle_id}?tab=money` : "/expenses",
      })),
    ...data.inbox
      .filter((m) => norm(m.subject).includes(nq) || norm(m.supplier).includes(nq) || m.items.some((i) => (i.vehicle_id && vIds.has(i.vehicle_id)) || norm(i.description).includes(nq)))
      .slice(0, 10)
      .map((m) => ({
        kind: "mail" as const,
        title: m.supplier ?? m.subject ?? "Лист",
        detail: `Вхідні · ${formatDate(m.received_at.slice(0, 10))}`,
        href: `/inbox?open=${m.id}#mail-${m.id}`,
      })),
  ];
  return hits.slice(0, limit);
}
