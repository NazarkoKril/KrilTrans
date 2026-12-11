import "server-only";
import { cache } from "react";
import { todayKyiv } from "./domain";
import { getDirection, requireUser } from "./session";
import { getStore } from "./store";

/**
 * Усі дані для сторінки одним викликом. Автопарк маленький, тому так
 * простіше й швидше, ніж окремі запити під кожен екран.
 */
export const loadAll = cache(async () => {
  const user = await requireUser();
  const store = await getStore();
  const [directions, vehicles, drivers, documents, expenses, kmRates, mileage, events] =
    await Promise.all([
      store.all("directions"),
      store.all("vehicles"),
      store.all("drivers"),
      store.all("documents"),
      store.all("expenses"),
      store.all("km_rates"),
      store.all("mileage"),
      store.all("calendar_events"),
    ]);
  vehicles.sort((a, b) => a.plate.localeCompare(b.plate));
  drivers.sort((a, b) => a.full_name.localeCompare(b.full_name, "uk"));
  return {
    user,
    mode: store.mode,
    today: todayKyiv(),
    direction: await getDirection(),
    directions,
    vehicles,
    drivers,
    documents,
    expenses,
    kmRates,
    mileage,
    events,
    vehicleById: new Map(vehicles.map((v) => [v.id, v])),
    driverById: new Map(drivers.map((d) => [d.id, d])),
    directionById: new Map(directions.map((d) => [d.id, d])),
  };
});

export type AppData = Awaited<ReturnType<typeof loadAll>>;
