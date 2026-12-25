import { analyze, decode } from "./engine";
import { fingerprint } from "./similarity";
import type { Photo, Scan } from "./model";

export async function readPhoto(
  photo: Photo,
  original: boolean,
  signal: AbortSignal,
): Promise<Scan> {
  const data = await analyze(photo.file, signal, original);
  if (original && ["heic", "heif", "tiff"].includes(data.format!)) {
    if (data.thumbnail) {
      try {
        data.fingerprint = await fingerprint(await decode(data.thumbnail));
      } catch {
        data.thumbnail = undefined;
      }
    }
    return data;
  }
  signal.throwIfAborted();
  const img = await decode(photo.file);
  signal.throwIfAborted();
  if (!img.width || !img.height || img.width * img.height !== data.w! * data.h!)
    throw Error("This photo’s dimensions could not be verified.");
  const ratio = Math.min(1, 240 / Math.max(img.width, img.height));
  const thumb = document.createElement("canvas");
  thumb.width = Math.max(1, Math.round(img.width * ratio));
  thumb.height = Math.max(1, Math.round(img.height * ratio));
  const ctx = thumb.getContext("2d");
  if (ctx) {
    ctx.drawImage(img, 0, 0, thumb.width, thumb.height);
    data.thumbnail = await new Promise<Blob | undefined>((done) =>
      thumb.toBlob((blob) => done(blob || undefined), "image/jpeg", 0.84),
    );
  }
  return {
    ...data,
    w: img.width,
    h: img.height,
    fingerprint: await fingerprint(img).catch(() => undefined),
  };
}
