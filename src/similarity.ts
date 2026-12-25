import { decode } from "./engine";
export async function fingerprint(file: File | HTMLImageElement) {
  const img = file instanceof File ? await decode(file) : file;
  const canvas = document.createElement("canvas");
  canvas.width = 9;
  canvas.height = 8;
  const context = canvas.getContext("2d")!;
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
