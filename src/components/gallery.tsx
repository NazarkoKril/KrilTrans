import { PendingButton } from "@/components/pending-button";
import { FileInput } from "@/components/file-input";
import { addVehiclePhotos, setMainPhoto } from "@/lib/actions";
import type { Vehicle } from "@/lib/types";
import { Card } from "./ui";

/** Галерея фото машини: головне фото показується в шапці й у списку автопарку. */
export function Gallery({ v, back }: { v: Vehicle; back: string }) {
  const photos = v.photos?.length ? v.photos : v.photo_path ? [v.photo_path] : [];
  return (
    <Card title={`Фото: ${photos.length}`}>
      <div id="gallery" className="scroll-mt-24" />
      {photos.length > 0 && (
        <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((p) => {
            const main = p === v.photo_path;
            return (
              <div key={p} className={`group relative overflow-hidden rounded-xl ${main ? "ring-2 ring-zinc-900" : ""}`}>
                <a href={`/files/${p}`} target="_blank">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/files/${p}`} alt="" className="aspect-square w-full bg-zinc-100 object-cover" />
                </a>
                {main && <span className="absolute top-1 left-1 rounded-full bg-zinc-900 px-1.5 text-[10px] font-semibold text-white">головне</span>}
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-black/60 p-1">
                  {!main ? (
                    <form action={setMainPhoto}>
                      <input type="hidden" name="vehicle_id" value={v.id} />
                      <input type="hidden" name="path" value={p} />
                      <input type="hidden" name="back" value={back} />
                      <button title="Зробити головним" className="rounded-full bg-white/90 px-1.5 text-[11px] font-medium text-zinc-900">★</button>
                    </form>
                  ) : <span />}
                  <form action={setMainPhoto}>
                    <input type="hidden" name="vehicle_id" value={v.id} />
                    <input type="hidden" name="path" value={p} />
                    <input type="hidden" name="remove" value="yes" />
                    <input type="hidden" name="back" value={back} />
                    <button title="Прибрати фото" className="rounded-full bg-white/90 px-1.5 text-[11px] font-medium text-rose-700">✕</button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <form action={addVehiclePhotos} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="vehicle_id" value={v.id} />
        <input type="hidden" name="back" value={`${back}#gallery`} />
        <FileInput name="photos" accept="image/*" multiple required className="max-w-sm" />
        <PendingButton className="btn py-1.5 text-sm">Додати фото</PendingButton>
      </form>
      <p className="mt-2 text-xs text-zinc-500">Можна вибрати кілька фото одразу. Головне фото видно в шапці і в списку автопарку.</p>
    </Card>
  );
}
