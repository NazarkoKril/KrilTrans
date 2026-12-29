import "server-only";
import { plateDigits } from "./integrations/freetrack";
import { getRole } from "./session";
import { getServiceStore, getStore, MAIN_ORG, orgOf, supabaseConfigured } from "./store";

/**
 * Які трекери можна показати. null — усі (наша фірма). Для партнера — лише
 * цифри номерів його машин, для яких адмін дозволив GPS. Трекер знаходимо за
 * цифрами номера, тож якщо такі самі цифри має чужа машина, не показуємо.
 */
export async function gpsDigits(): Promise<Set<string | null> | null> {
  const me = await getRole();
  if (me.org === MAIN_ORG) return null;
  const mine = (await (await getStore()).all("vehicles")).filter((v) => v.kind === "truck" && v.gps_ok);
  const everyone = await (supabaseConfigured() ? getServiceStore() : await getStore()).all("vehicles");
  const foreign = new Set(everyone.filter((v) => orgOf(v) !== me.org).map((v) => plateDigits(v.plate)));
  return new Set(mine.map((v) => plateDigits(v.plate)).filter((d) => d !== null && !foreign.has(d)));
}
