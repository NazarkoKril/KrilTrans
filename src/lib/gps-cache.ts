/**
 * Ключ останніх даних GPS у браузері. Свій для кожного користувача й кабінету,
 * щоб після зміни входу на тому самому пристрої не з'явились чужі фури.
 */
export const gpsCacheKey = () => `kt-gps-last:${document.querySelector<HTMLElement>("[data-cabinet]")?.dataset.cabinet ?? ""}`;
