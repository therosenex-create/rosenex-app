// Photo queue for daily reports. Each item is one picture tied to a project
// and a report. A failed upload stays queued and is tried again. After
// several failures it stays queued for a manual retry so a weak signal
// does not drop the photo.

export type PhotoItem = {
  id: string;
  projectId: string;
  reportId: string;
  /** Local file URI. The queue keeps it until the upload succeeds. */
  uri: string;
  name: string;
  description: string;
  takenAt: string;
  attempts: number;
};

export const MAX_PHOTO_ATTEMPTS = 8;

export function enqueuePhoto(items: PhotoItem[], item: PhotoItem): PhotoItem[] {
  if (items.some((x) => x.id === item.id)) return items;
  return [...items, item];
}

export function markPhotoResult(items: PhotoItem[], id: string, ok: boolean): PhotoItem[] {
  if (ok) return items.filter((x) => x.id !== id);
  return items.map((x) => (x.id === id ? { ...x, attempts: x.attempts + 1 } : x));
}

export function photosReady(items: PhotoItem[]): PhotoItem[] {
  return items.filter((x) => x.attempts < MAX_PHOTO_ATTEMPTS);
}

export type PhotoPoster = (item: PhotoItem) => Promise<void>;

export async function syncPhotos(items: PhotoItem[], post: PhotoPoster): Promise<{ left: PhotoItem[]; errors: string[] }> {
  let left = items;
  const errors: string[] = [];
  for (const item of photosReady(items)) {
    try {
      await post(item);
      left = markPhotoResult(left, item.id, true);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
      left = markPhotoResult(left, item.id, false);
    }
  }
  return { left, errors };
}
