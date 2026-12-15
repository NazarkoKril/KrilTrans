"use client";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="btn print:hidden">
      🖨 Друк / зберегти PDF
    </button>
  );
}

/** Кнопки «Excel» і «PDF» для будь-якого звіту. */
export function ExportLinks({ report, query = "" }: { report: string; query?: string }) {
  return (
    <span className="flex flex-wrap gap-2 print:hidden">
      <a href={`/export/${report}${query}`} className="btn-ghost">⬇ Excel</a>
      <a href={`/print/${report}${query}`} target="_blank" className="btn-ghost">🖨 PDF</a>
    </span>
  );
}
