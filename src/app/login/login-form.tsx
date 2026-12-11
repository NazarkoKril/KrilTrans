"use client";

import { useActionState } from "react";
import { login } from "@/lib/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label">Пошта</label>
        <input name="email" type="email" autoComplete="email" required className="field" />
      </div>
      <div>
        <label className="label">Пароль</label>
        <input name="password" type="password" autoComplete="current-password" required className="field" />
      </div>
      {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
      <button className="btn w-full" disabled={pending}>{pending ? "Вхід…" : "Увійти"}</button>
    </form>
  );
}
