export type MediaKind = "image" | "video" | "audio" | "document";

const IMAGE = /\.(avif|gif|jpe?g|png|webp|bmp|heic)$/i;
const VIDEO = /\.(mp4|webm|ogg|mov|m4v)$/i;
const AUDIO = /\.(mp3|wav|m4a|aac|oga)$/i;

export function mediaKind(name: string | null | undefined): MediaKind {
  const value = name ?? "";
  if (IMAGE.test(value)) return "image";
  if (VIDEO.test(value)) return "video";
  if (AUDIO.test(value)) return "audio";
  return "document";
}

export function isPlayableMedia(name: string | null | undefined) {
  const kind = mediaKind(name);
  return kind === "image" || kind === "video" || kind === "audio";
}
