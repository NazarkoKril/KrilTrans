import { TriangleAlert } from "lucide-react";
import { BackButton } from "@/components/back-button";

/** Сюди ведуть дії, які не вдалося виконати: показуємо причину й кнопку «Назад». */
export default async function Oops({ searchParams }: PageProps<"/oops">) {
  const sp = await searchParams;
  const m = typeof sp.m === "string" ? sp.m.slice(0, 400) : "Не вдалося виконати дію";
  return (
    <div className="mx-auto mt-24 max-w-md px-4 text-center">
      <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-amber-100 text-amber-700"><TriangleAlert className="size-7" /></div>
      <h1 className="mb-2 text-xl font-semibold">Не вийшло</h1>
      <p className="mb-6 text-zinc-600">{m}</p>
      <BackButton />
    </div>
  );
}
