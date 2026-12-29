import "server-only";
import { getStore, type TableName } from "./store";

const WITH_FILES: TableName[] = ["vehicles", "documents", "expenses", "driver_ledger", "handovers", "inbox", "acts", "km_reports", "problems", "tire_events", "tire_requests", "trips"];

/** Чи записаний цей файл в одному із записів, які людина має право бачити. */
export async function fileInMyRecords(path: string): Promise<boolean> {
  const store = await getStore();
  const has = (v: unknown): boolean => (typeof v === "string" ? v === path : Array.isArray(v) ? v.some(has) : v && typeof v === "object" ? Object.values(v).some(has) : false);
  const tables = await Promise.all(WITH_FILES.map((t) => store.all(t).catch(() => [])));
  return tables.some((rows) => rows.some(has));
}
