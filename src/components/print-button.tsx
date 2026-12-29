"use client";

import Link from "next/link";
import { noteLocal } from "@/lib/local-tables";
import { rememberPdf } from "@/lib/table-actions";
import { Printer, TableProperties } from "lucide-react";

/** З `query` друк записується в історію таблиць. */
export function PrintButton({ query }: { query?: string }) {
  const print = () => {
    if (query) {
      noteLocal(query, "PDF");
      void rememberPdf(query).catch(() => {});
    }
    window.print();
  };
  return (
    <button onClick={print} className="btn print:hidden">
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
