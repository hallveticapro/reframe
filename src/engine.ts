import { draw, gpuLimits, type RenderRequest } from "./render";
import { runWorker, type Progress } from "./jobs";
import { MiB, editLimitMiB, maxScale, type Row, type Scan } from "./model";

function createWorker() {
  try {
    return new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
  } catch {
    return undefined;
  }
}
let worker = createWorker();
if (worker)
  worker.onerror = () => {
    worker = undefined;
  };
let queue = Promise.resolve();
export type Inspection = Scan & { decoded?: { width: number; height: number } };
export function analyze(
  file: Blob,
  signal: AbortSignal,
  { original = false, metadata = true, preview = false } = {},
): Promise<Inspection> {
  const limit = original ? 64 : editLimitMiB;
  if (file.size > limit * MiB)
    throw Error("Choose a photo under " + limit + " MB.");
  if (!file.size) throw Error("This file is empty. Choose another photo.");
  return request<Inspection>({ file, original, metadata, preview }, signal);
}

function request<T extends Scan | Blob | null>(
  input:
    | RenderRequest
    | { file: Blob; original: boolean; metadata: boolean; preview: boolean },
  signal: AbortSignal,
  progress?: Progress,
): Promise<T> {
  const task = queue.then(() => {
    signal.throwIfAborted();
    worker ??= createWorker();
    if (!worker)
      throw Error(
        "This browser blocked local processing. Reload Reframe or try another browser.",
      );
    return runWorker<T>(
      worker,
      input,
      signal,
      "scale" in input ? 120000 : 30000,
      progress,
      () => {
        worker = undefined;
      },
    );
  });
  queue = task.then(
    () => {},
    () => {},
  );
  return task;
}
export async function decode(file: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  const img = new Image();
  const url = URL.createObjectURL(file);
  const abort = () => img.removeAttribute("src");
  signal.addEventListener("abort", abort, { once: true });
  img.src = url;
  try {
    await img.decode();
    signal.throwIfAborted();
    return img;
  } catch {
    signal.throwIfAborted();
    throw Error(
      "This browser couldn’t open the photo. Try a new copy or a different format.",
    );
  } finally {
    signal.removeEventListener("abort", abort);
    URL.revokeObjectURL(url);
  }
}
const coarse = matchMedia("(pointer: coarse)");
function pixelLimit() {
  return coarse.matches ? 16000000 : 60000000;
}
let limits: ReturnType<typeof gpuLimits> | null | undefined;
export function scaleLimit(photos: Row[], probe: boolean) {
  if (photos.length && limits === undefined && probe) {
    const gl = document.createElement("canvas").getContext("webgl");
    limits = gl ? gpuLimits(gl) : null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  const pixels = pixelLimit();
  let limit = 10,
    row: Row | undefined;
  for (const photo of photos) {
    if (!photo.w || !photo.h) continue;
    const size = maxScale(photo.w, photo.h, pixels, limits?.x, limits?.y);
    if (size < limit) {
      limit = size;
      row = photo;
    }
  }
  return { limit, row };
}
export async function render(
  file: Blob,
  scale: number,
  format: string,
  quality: number,
  signal: AbortSignal,
  progress: Progress,
) {
  signal.throwIfAborted();
  const job = { file, scale, format, quality, pixelLimit: pixelLimit() };
  if (
    typeof OffscreenCanvas === "function" &&
    typeof createImageBitmap === "function" &&
    limits !== null
  ) {
    const output = await request<Blob | null>(job, signal, progress);
    signal.throwIfAborted();
    if (output) return output;
  }
  const img = await decode(file, signal);
  const gl = document.createElement("canvas").getContext("webgl");
  if (!gl)
    throw Error(
      "WebGL unavailable. Use 1× in Finish photos for metadata only, or enable hardware acceleration and retry.",
    );
  const blob = await draw(gl, img, job, () => progress({ stage: "encode" }));
  signal.throwIfAborted();
  return blob;
}
