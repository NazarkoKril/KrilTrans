"use client";

import { Check, Copy, Eye, KeyRound, UserPlus } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { PendingButton } from "@/components/pending-button";
import { giveAccess, newPassword, showPassword, type IssuedLogin } from "@/lib/owner-actions";

type Opt = { id: string; name: string };

/** Картка з логіном і паролем, щоб одразу переслати людині. */
function LoginCard({ login }: { login: IssuedLogin }) {
  const [copied, setCopied] = useState(false);
  const site = typeof window === "undefined" ? "" : window.location.origin;
  const text = `Вхід у KrilTrans\n${site}\nЛогін: ${login.email}\nПароль: ${login.password}`;
  return (
    <div className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-950" data-login-card="">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt className="text-emerald-800">Логін</dt><dd className="font-medium break-all select-all">{login.email}</dd>
        <dt className="text-emerald-800">Пароль</dt><dd className="font-mono font-semibold break-all select-all">{login.password}</dd>
      </dl>
      <button
        type="button"
        className="btn mt-3 py-1.5 text-xs"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch { /* браузер не дав доступу: текст можна виділити й скопіювати вручну */ }
        }}
      >
        {copied ? <><Check className="size-3.5" /> Скопійовано</> : <><Copy className="size-3.5" /> Скопіювати все для людини</>}
      </button>
    </div>
  );
}

/** Показати збережений пароль або зробити новий. */
export function PasswordButtons({ email, known }: { email: string; known: boolean }) {
  const [login, setLogin] = useState<IssuedLogin | null>(null);
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const run = (fn: (email: string) => Promise<IssuedLogin | null>, empty: string) =>
    start(async () => {
      const r = await fn(email);
      setLogin(r);
      setNote(r ? "" : empty);
    });
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        {known && (login
          ? <button type="button" className="btn-ghost py-1 text-xs" onClick={() => setLogin(null)}>Сховати</button>
          : <button type="button" disabled={busy} className="btn-ghost py-1 text-xs" onClick={() => run(showPassword, "Не вдалося прочитати пароль. Зробіть новий.")}><Eye className="size-3.5" /> Показати пароль</button>)}
        <button
          type="button"
          disabled={busy}
          className="btn-ghost py-1 text-xs"
          onClick={() => {
            if (window.confirm(`Зробити новий пароль для ${email}? Старий перестане працювати.`)) run(newPassword, "Не вдалося зробити пароль.");
          }}
        >
          <KeyRound className="size-3.5" /> {known ? "Новий пароль" : "Зробити пароль"}
        </button>
        {!known && !login && <span className="text-xs text-zinc-400">старий пароль програмі невідомий</span>}
      </div>
      {note && <p className="mt-1 text-xs text-rose-700">{note}</p>}
      {login && <div className="mt-2"><LoginCard login={login} /></div>}
    </div>
  );
}

const ROLES = [
  { id: "driver", label: "Водій", hint: "Бачить лише свій кабінет водія: фуру, витрати, зарплату." },
  { id: "partner", label: "Власник фур", hint: "Має всю програму, але лише зі своїми фурами. Ваших даних не бачить." },
  { id: "admin", label: "Адмін", hint: "Бачить усе по вашій фірмі, але доступів не дає." },
] as const;

/** Пошта + роль = готовий вхід із паролем. */
export function AccessForm({ drivers, partners }: { drivers: Opt[]; partners: Opt[] }) {
  const [state, action] = useActionState(giveAccess, null);
  const [role, setRole] = useState<(typeof ROLES)[number]["id"]>("driver");
  const [driver, setDriver] = useState("");
  const [partner, setPartner] = useState("");
  const isNew = role === "admin" || (role === "driver" ? !driver : !partner);
  return (
    <>
      {state && <div className="mb-4"><p className="mb-2 text-sm font-medium">✓ Доступ готовий: {state.name}</p><LoginCard login={state} /></div>}
      <form action={action} className="grid gap-3 sm:grid-cols-2">
        <fieldset className="sm:col-span-2">
          <legend className="label">Хто це</legend>
          <div className="flex flex-wrap gap-1 rounded-2xl bg-zinc-100 p-1">
            {ROLES.map((r) => (
              <label key={r.id} className={`flex-1 cursor-pointer rounded-xl px-3 py-2 text-center text-sm whitespace-nowrap has-focus-visible:ring-2 ${role === r.id ? "bg-white font-medium shadow-sm" : "text-zinc-600"}`}>
                <input type="radio" name="role" value={r.id} checked={role === r.id} onChange={() => setRole(r.id)} className="sr-only" />
                {r.label}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-zinc-500">{ROLES.find((r) => r.id === role)!.hint}</p>
        </fieldset>
        <div className="sm:col-span-2"><label className="label">Пошта (це буде логін)</label><input name="email" type="email" required autoComplete="off" className="field" placeholder="name@gmail.com" /></div>
        {role === "driver" && (
          <div className="sm:col-span-2">
            <label className="label">Водій</label>
            <select name="driver_id" value={driver} onChange={(e) => setDriver(e.target.value)} className="field">
              <option value="">Новий водій</option>
              {drivers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
        )}
        {role === "partner" && (
          <div className="sm:col-span-2">
            <label className="label">Власник</label>
            <select name="owner_id" value={partner} onChange={(e) => setPartner(e.target.value)} className="field">
              <option value="">Новий власник</option>
              {partners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
        )}
        {isNew && <div className={role === "driver" ? "" : "sm:col-span-2"}><label className="label">Ім&apos;я та прізвище</label><input name="name" required className="field" /></div>}
        {role === "driver" && isNew && <div><label className="label">Телефон</label><input name="phone" type="tel" className="field" placeholder="для входу в Telegram-бот" /></div>}
        {role === "driver" && isNew && partners.length > 0 && (
          <div className="sm:col-span-2">
            <label className="label">На чиїх фурах</label>
            <select name="org_id" defaultValue="" className="field">
              <option value="">Наша фірма</option>
              {partners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
        )}
        {role === "partner" && isNew && (
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="shared" defaultChecked className="mt-0.5 size-4 shrink-0 accent-zinc-900" />
            <span>Показувати його фури в мене й вести як свої<span className="block text-xs text-zinc-500">Без галочки вони будуть лише в його кабінеті. Можна змінити будь-коли.</span></span>
          </label>
        )}
        <div className="sm:col-span-2"><PendingButton className="btn"><UserPlus className="size-4" /> Створити вхід і пароль</PendingButton></div>
      </form>
    </>
  );
}
