/** GPS-сервіси, які відкриваються в програмі на весь екран. */
export const GPS_SOURCES: Record<string, { name: string; url: string; tone: string }> = {
  freetrack: { name: "FreeTrack", url: "https://gps.freetrack.ua", tone: "bg-sky-100 text-sky-800" },
  wialon: { name: "Wialon", url: "https://hosting.wialon.com", tone: "bg-violet-100 text-violet-800" },
};
