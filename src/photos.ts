import { analyze, decode } from "./engine";
import { fingerprint, preview } from "./similarity";
import type { Photo, Scan } from "./model";

export async function readPhoto(
  photo: Photo,
  original: boolean,
  signal: AbortSignal,
): Promise<Scan> {
  const data = await analyze(photo.file, signal, { original, preview: true });
  if (original && ["heic", "heif", "tiff"].includes(data.format!)) {
    if (data.thumbnail) {
      try {
        data.fingerprint = fingerprint(await decode(data.thumbnail, signal));
      } catch {
        signal.throwIfAborted();
        data.thumbnail = undefined;
      }
    }
    return data;
  }
  if (data.thumbnail) return data;
  return preview(await decode(photo.file, signal), data);
}
