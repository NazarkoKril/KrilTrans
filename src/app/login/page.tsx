import { Wordmark } from "@/components/brand";
import { logout } from "@/lib/actions";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const denied = Boolean((await searchParams).denied);
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-9" />
          <h1><Wordmark className="h-6 w-auto" /></h1>
        </div>
        {denied ? (
          <div className="space-y-3 text-sm">
            <p className="rounded-xl bg-rose-50 p-3 text-rose-800">У цього акаунта немає доступу. Попросіть адміна додати вашу пошту.</p>
            <form action={logout}><button className="btn w-full">Вийти</button></form>
          </div>
        ) : (
          <LoginForm />
        )}
      </div>
    </main>
  );
}
