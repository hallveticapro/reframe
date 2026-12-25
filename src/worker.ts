import { parse, sidecar, thumbnail } from "exifr";
import { inspect } from "./parse";
import { preview } from "./similarity";
import { heif, webpMetadata } from "./containers";
import type { Scan, Tags } from "./model";
import type { Inspection } from "./engine";
import { draw, type RenderRequest } from "./render";

const options = { xmp: true, iptc: true, reviveValues: false };
async function readTags(data: Uint8Array, format: string): Promise<Tags> {
  if (format === "webp") {
    const { exif, xmp } = webpMetadata(data);
    const raw = xmp && (await sidecar(xmp, options, "xmp").catch(() => null));
    const entries = Object.entries(raw || {}).flatMap(([name, group]) =>
      name !== "xmlns" && group && typeof group === "object"
        ? Object.entries(group)
        : [],
    );
    const capture = exif && (await parse(exif, options).catch(() => null));
    return { ...Object.fromEntries(entries), ...capture };
  }
  return (await parse(data, options).catch(() => null)) || {};
}

async function scan(
  file: Blob,
  original: boolean,
  metadata: boolean,
  thumbnailRequested: boolean,
): Promise<Inspection> {
  const data = new Uint8Array(await file.arrayBuffer());
  const type = (i: number) => String.fromCharCode(...data.subarray(i, i + 4));
  const iso = type(4) === "ftyp";
  const tiff = ["II*\0", "MM\0*"].includes(type(0));
  if (!original && (iso || tiff))
    throw Error(
      "This format works as an original. For the edit, choose a PNG, JPEG or WebP.",
    );
  const info = iso
    ? heif(data)
    : tiff
      ? { format: "tiff" }
      : inspect(data, original);
  const tags = metadata ? await readTags(data, info.format) : {};
  for (const name of ["creator", "subject", "title", "description", "rights"]) {
    const field = name[0].toUpperCase() + name.slice(1);
    if (tags[name] != null && tags[field] == null) {
      tags[field] = tags[name];
      delete tags[name];
    }
  }
  if (tiff) {
    const w = Number(tags.ImageWidth),
      h = Number(tags.ImageHeight);
    if (
      !Number.isSafeInteger(w) ||
      !Number.isSafeInteger(h) ||
      w < 1 ||
      h < 1 ||
      w * h > 60000000
    )
      throw Error("Choose a valid TIFF original up to 60 megapixels.");
    Object.assign(info, { w, h });
  }
  const result: Scan = { ...info, tags };
  if (
    original &&
    !iso &&
    Number(tags.Orientation) >= 5 &&
    Number(tags.Orientation) <= 8
  ) {
    [result.w, result.h] = [result.h, result.w];
  }
  if (original && (iso || tiff)) {
    const thumb = await thumbnail(data).catch(() => undefined);
    if (thumb && thumb.byteLength < 1048576) {
      try {
        const image = inspect(thumb);
        if (image.format === "jpg" && image.w * image.h < 1000000)
          result.thumbnail = new Blob([new Uint8Array(thumb)], {
            type: "image/jpeg",
          });
      } catch {}
    }
  } else if (
    typeof createImageBitmap === "function" &&
    (!thumbnailRequested ||
      (typeof OffscreenCanvas === "function" &&
        typeof OffscreenCanvas.prototype.convertToBlob === "function"))
  ) {
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (bitmap) {
      try {
        if (thumbnailRequested) return await preview(bitmap, result);
        const { width, height } = bitmap;
        return { ...result, decoded: { width, height } };
      } finally {
        bitmap.close();
      }
    }
  }
  return result;
}

async function offscreen(job: RenderRequest) {
  if (
    typeof OffscreenCanvas !== "function" ||
    typeof createImageBitmap !== "function"
  )
    return null;
  const canvas = new OffscreenCanvas(1, 1);
  if (!canvas.convertToBlob) return null;
  const gl = canvas.getContext("webgl");
  if (!gl) return null;
  const image = await createImageBitmap(job.file, {
    premultiplyAlpha: "none",
    imageOrientation: "from-image",
  }).catch(() => null);
  if (!image) {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  try {
    return await draw(gl, image, job, () =>
      postMessage({ progress: { stage: "encode" } }),
    );
  } finally {
    image.close();
  }
}

onmessage = async ({ data }) => {
  try {
    const result =
      "scale" in data
        ? await offscreen(data)
        : await scan(data.file, data.original, data.metadata, data.preview);
    postMessage({ result });
  } catch (err) {
    postMessage({
      error:
        err instanceof Error && !(err instanceof RangeError)
          ? err.message
          : "This image is incomplete or damaged. Select a different file.",
    });
  }
};
