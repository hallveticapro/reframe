import type { Scan } from "./model";
function surface(w: number, h: number) {
  if (typeof document === "undefined") return new OffscreenCanvas(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

export async function preview(img: HTMLImageElement | ImageBitmap, data: Scan) {
  const { width: w, height: h } = img;
  if (
    !w ||
    !h ||
    !((w === data.w && h === data.h) || (w === data.h && h === data.w))
  )
    throw Error("This photo’s dimensions could not be verified.");
  const ratio = Math.min(1, 240 / Math.max(w, h));
  const thumb = surface(
    Math.max(1, Math.round(w * ratio)),
    Math.max(1, Math.round(h * ratio)),
  );
  const ctx = thumb.getContext("2d");
  if (ctx) {
    ctx.drawImage(img, 0, 0, thumb.width, thumb.height);
    data.thumbnail =
      "convertToBlob" in thumb
        ? await thumb
            .convertToBlob({ type: "image/jpeg", quality: 0.84 })
            .catch(() => undefined)
        : await new Promise<Blob | undefined>((done) =>
            thumb.toBlob((blob) => done(blob ?? undefined), "image/jpeg", 0.84),
          );
    data.fingerprint = fingerprint(img);
    thumb.width = thumb.height = 0;
  }
  return { ...data, w, h };
}

export function fingerprint(img: HTMLImageElement | ImageBitmap) {
  const canvas = surface(9, 8);
  const context = canvas.getContext("2d");
  if (!context) return;
  context.drawImage(img, 0, 0, 9, 8);
  const data = context.getImageData(0, 0, 9, 8).data;
  const luma = (i: number) => data[i] * 3 + data[i + 1] * 6 + data[i + 2];
  return Array.from({ length: 64 }, (_, n) => {
    const i = 4 * (n + Math.floor(n / 8));
    return luma(i) > luma(i + 4);
  });
}
export function suggest<T extends { fingerprint?: boolean[] }>(
  target: T,
  choices: T[],
) {
  const sample = target.fingerprint;
  if (!sample || sample.every((bit) => bit === sample[0])) return;
  const ranked = choices
    .filter((p) => p.fingerprint)
    .map((p) => ({
      photo: p,
      distance: sample.reduce(
        (sum, bit, i) => sum + Number(bit !== p.fingerprint![i]),
        0,
      ),
    }))
    .sort((a, b) => a.distance - b.distance);
  if (
    ranked.length &&
    ranked[0].distance <= 12 &&
    ranked[0].distance !== ranked[1]?.distance
  )
    return ranked[0].photo;
}
