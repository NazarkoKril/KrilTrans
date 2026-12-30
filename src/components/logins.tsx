"use client";

import { Check, Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import { useState, useTransition } from "react";
import { PendingButton } from "@/components/pending-button";
import { allPasswords, newPassword, revokeAccess } from "@/lib/owner-actions";

export type LoginRow = { id: string; type: string; known: boolean; email: string; name: string; what: string; head: boolean };

/** Усі логіни й паролі. Паролі не вбудовані в сторінку: приходять після «Показати», лише головному адміну. */
export function LoginsTable({ rows }: { rows: LoginRow[] }) {
  const [passwords, setPasswords] = useState<Record<string, string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState("");
  const [busy, start] = useTransition();

  const show = () => start(async () => {
    try {
      setPasswords(await allPasswords());
      setFailed(false);
      setShown(true);
    } catch { setFailed(true); }
  });

  const copy = async (r: LoginRow) => {
    try {
      await navigator.clipboard.writeText(`Вхід у KrilTrans\n${window.location.origin}\nЛогін: ${r.email}\nПароль: ${passwords?.[r.email]}`);
      setCopied(r.email);
      setTimeout(() => setCopied(""), 2000);
    } catch { /* браузер не дав доступу: текст можна виділити вручну */ }
  };
  const renew = (r: LoginRow) => {
    if (!window.confirm(`Зробити новий пароль для «${r.name}»? Старий перестане працювати.`)) return;
    start(async () => {
      const made = await newPassword(r.email);
      if (!made) return;
      setPasswords({ ...(await allPasswords()), [r.email]: made.password });
      setShown(true);
    });
  };

  return (
    <section className="tile p-4 sm:p-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-semibold">Хто має вхід: {rows.length}</h3>
        <button type="button" disabled={busy} className={shown ? "btn-ghost" : "btn"} onClick={() => (shown ? setShown(false) : show())}>
          {shown ? <><EyeOff className="size-4" /> Сховати паролі</> : <><Eye className="size-4" /> Показати паролі</>}
        </button>
      </div>
      {failed && <p className="mb-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">Не вдалося завантажити паролі. Спробуйте ще раз.</p>}
      <ul className="divide-y divide-zinc-100">
        {rows.map((r) => {
          const password = passwords?.[r.email];
          return (
            <li key={r.email} data-login={r.email} className="grid gap-x-4 gap-y-2 py-3 text-sm lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)_21rem] lg:items-center">
              <div className="min-w-0"><div className="font-medium">{r.name}</div><div className="text-xs text-zinc-500">{r.what}</div></div>
              <div className="min-w-0"><span className="text-xs text-zinc-500">Логін</span><div className="break-all select-all">{r.email}</div></div>
              <div className="min-w-0">
                <span className="text-xs text-zinc-500">Пароль</span>
                {r.head ? <div className="text-zinc-500">ваш власний, тут не зберігається</div>
                  : shown && password ? <div data-password="" className="font-mono font-semibold break-all select-all">{password}</div>
                  : r.known && !shown ? <div className="font-mono text-zinc-400">••••••••••</div>
                  : <div className="text-zinc-500">невідомий, зробіть новий</div>}
              </div>
              {!r.head && (
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  {shown && password && <button type="button" className="btn-ghost py-1.5 text-xs" onClick={() => copy(r)}>{copied === r.email ? <><Check className="size-3.5" /> Скопійовано</> : <><Copy className="size-3.5" /> Скопіювати</>}</button>}
                  <button type="button" disabled={busy} className="btn-ghost py-1.5 text-xs" onClick={() => renew(r)}><KeyRound className="size-3.5" /> Новий пароль</button>
                  <form action={revokeAccess}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="type" value={r.type} />
                    <PendingButton className="btn-ghost py-1.5 text-xs text-rose-700" confirm={`Забрати доступ у «${r.name}»? Дані лишаться.`}>Забрати</PendingButton>
                  </form>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
