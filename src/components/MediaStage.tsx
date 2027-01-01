"use client";

import { mediaKind } from "@/lib/media";

export type MediaItem = {
  id: string;
  name: string;
  url: string | null;
  hint?: string;
};

export default function MediaStage({ items, empty }: { items: MediaItem[]; empty: string }) {
  const playable = items.filter((item) => item.url && mediaKind(item.name) !== "document");
  if (!playable.length) {
    if (!empty) return null;
    return <p className="rounded-[20px] border border-dashed border-line bg-paper-2 px-5 py-8 text-center text-[14px] text-mut">{empty}</p>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {playable.map((item) => {
        const kind = mediaKind(item.name);
        return (
          <figure key={item.id} className="overflow-hidden rounded-[20px] border border-line bg-white shadow-[0_10px_30px_rgba(26,25,23,0.05)]">
            {kind === "heic" && (
              <div className="px-4 py-6 text-[14px] text-mut">
                This HEIC photo is stored, but this browser cannot display HEIC. Open the file to download it.
                <a href={item.url!} target="_blank" rel="noreferrer" className="mt-2 block font-semibold text-bronze-deep underline">Open {item.name}</a>
              </div>
            )}
            {kind === "image" && (
              // Signed storage URLs are short-lived and host-specific.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.url!} alt={item.name} className="max-h-72 w-full object-cover" />
            )}
            {kind === "video" && (
              <video className="aspect-video w-full bg-ink" controls preload="metadata" src={item.url!}>
                Your browser cannot play this video.
              </video>
            )}
            {kind === "audio" && (
              <div className="px-4 py-6">
                <audio className="w-full" controls preload="metadata" src={item.url!}>
                  Your browser cannot play this audio.
                </audio>
              </div>
            )}
            <figcaption className="px-4 py-3">
              <div className="file-name text-[14px] font-medium text-ink">{item.name}</div>
              {item.hint ? <div className="mt-1 text-[12px] text-mut">{item.hint}</div> : null}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
