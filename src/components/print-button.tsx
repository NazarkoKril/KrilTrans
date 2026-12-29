"use client";

import Link from "next/link";
import { Printer, TableProperties } from "lucide-react";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="btn print:hidden">
      <Printer className="size-4" /> Друк / зберегти PDF
    </button>
  );
}

/** Веде в конструктор: там вибирають, що саме піде в Excel чи PDF. */
export function ExportLinks({ report, query = "" }: { report: string; query?: string }) {
  return (
    <Link href={`/report?t=${report}${query}`} className="btn-ghost print:hidden">
      <TableProperties className="size-4" /> Таблиця: Excel і PDF
    </Link>
  );
}
