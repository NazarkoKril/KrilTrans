import Link from "next/link";
import { formatDate } from "@/lib/domain";
import type { DocumentRecord } from "@/lib/types";
import { ReplaceDocumentForm } from "./forms";
import { Empty, ExpiryBadge } from "./ui";

/** Список документів: термін, файл, заміна. Архівні показуються окремо. */
export function DocList({
  docs,
  today,
  ownerLabel,
  back,
}: {
  docs: DocumentRecord[];
  today: string;
  ownerLabel?: (doc: DocumentRecord) => { label: string; href: string } | null;
  back?: string;
}) {
  const active = docs.filter((d) => !d.archived_at);
  const archived = docs.filter((d) => d.archived_at);
  if (active.length === 0 && archived.length === 0) return <Empty>Документів ще немає</Empty>;

  return (
    <div>
      <ul className="divide-y divide-zinc-100">
        {active
          .sort((a, b) => (a.expires_on ?? "9999") < (b.expires_on ?? "9999") ? -1 : 1)
          .map((doc) => {
            const owner = ownerLabel?.(doc);
            return (
              <li key={doc.id} className="py-2.5">
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                    <div className="min-w-0 text-sm">
                      <div className="font-medium">
                        {owner && (
                          <Link href={owner.href} className="hover:underline">{owner.label}</Link>
                        )}
                        {owner && <span className="text-zinc-400"> · </span>}
                        {doc.doc_type}
                      </div>
                      <div className="text-xs text-zinc-500">
                        {doc.number && `№ ${doc.number} · `}
                        {doc.issued_on ? `${formatDate(doc.issued_on)} – ${formatDate(doc.expires_on)}` : `до ${formatDate(doc.expires_on)}`}
                        {doc.file_path && (
                          <>
                            {" · "}
                            <a href={`/files/${doc.file_path}`} target="_blank" className="text-sky-700 underline">
                              відкрити файл
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <ExpiryBadge date={doc.expires_on} today={today} />
                      <span className="hidden text-xs text-zinc-400 group-open:hidden sm:inline">замінити ▾</span>
                    </div>
                  </summary>
                  <div className="mt-3 rounded-xl bg-zinc-50 p-3">
                    <p className="mb-2 text-xs text-zinc-500">
                      Новий документ стане актуальним, а старий піде в архів (не видаляється).
                    </p>
                    <ReplaceDocumentForm doc={doc} back={back} />
                  </div>
                </details>
              </li>
            );
          })}
      </ul>
      {archived.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs text-zinc-500">Архів ({archived.length})</summary>
          <ul className="mt-2 space-y-1 text-xs text-zinc-500">
            {archived.map((doc) => (
              <li key={doc.id}>
                {doc.doc_type} {doc.number && `№ ${doc.number}`} · до {formatDate(doc.expires_on)}
                {doc.file_path && (
                  <a href={`/files/${doc.file_path}`} target="_blank" className="ml-1 underline">файл</a>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
