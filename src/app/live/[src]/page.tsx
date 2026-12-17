import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/session";
import { GPS_SOURCES } from "@/lib/gps-sources";
import { LiveFrame } from "@/components/live-frame";

export const dynamic = "force-dynamic";

/**
 * GPS-сервіс (FreeTrack, Wialon) усередині програми на весь екран.
 * Логін і пароль зберігає сам сервіс у своєму вікні (як у браузері) — програма їх не бачить і не тримає.
 */
export default async function LivePage({ params }: PageProps<"/live/[src]">) {
  await requireAdmin();
  const src = GPS_SOURCES[(await params).src];
  if (!src) notFound();
  return <LiveFrame name={src.name} url={src.url} />;
}
