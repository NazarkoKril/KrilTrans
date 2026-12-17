/** Поки сервер готує сторінку — показуємо її «скелет», щоб екран не завмирав. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Завантаження">
      <div className="skel h-3 w-28 rounded-full" />
      <div className="skel mt-3 h-10 w-72 max-w-full rounded-2xl" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${i === 0 ? "tile-dark" : "tile"} h-[118px] p-5`}>
            <div className="skel h-3 w-20 rounded-full" />
            <div className="skel mt-5 h-8 w-24 rounded-xl" />
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="tile h-56 p-5">
            <div className="skel h-4 w-40 rounded-full" />
            <div className="mt-6 space-y-3">
              <div className="skel h-3 w-full rounded-full" />
              <div className="skel h-3 w-5/6 rounded-full" />
              <div className="skel h-3 w-2/3 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
