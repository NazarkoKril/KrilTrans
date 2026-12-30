import type { ReactNode } from "react";

/**
 * Аркуш для друку. Поля сторінки нульові, тому браузер не дописує свою дату, назву й адресу сайту,
 * а відступи на кожній сторінці тримають порожні шапка й підвал таблиці, які повторюються.
 */
export function PrintSheet({ wide = false, className = "", children }: { wide?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={`mx-auto bg-white p-6 text-[13px] text-black print:max-w-none print:p-0 ${className}`}>
      <style>{`@page { size: A4 ${wide ? "landscape" : "portrait"}; margin: 0; }
@media screen { .sheet-wrap, .sheet-wrap > tbody, .sheet-body, .sheet { display: block; } .sheet-wrap > thead, .sheet-wrap > tfoot { display: none; } }
@media print { html, body { background: #fff; } .sheet { padding: 0 12mm; } .sheet-gap { height: 12mm; } thead { display: table-header-group; } tfoot.sheet-foot { display: table-footer-group; } tr { break-inside: avoid; } tr.sheet-body { break-inside: auto; } }`}</style>
      <table className="sheet-wrap w-full border-collapse">
        <thead aria-hidden><tr><td className="sheet-gap p-0" /></tr></thead>
        <tfoot aria-hidden className="sheet-foot"><tr><td className="sheet-gap p-0" /></tr></tfoot>
        <tbody><tr className="sheet-body"><td className="sheet p-0">{children}</td></tr></tbody>
      </table>
    </div>
  );
}
