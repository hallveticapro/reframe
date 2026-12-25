import Anime from "./anime.cjs";
import { MiB, maxScale, type Scan } from "./model";

function createInspector() {
  return new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  });
}
let inspector = createInspector();
let inspection = Promise.resolve();
export function analyze(
  file: Blob,
  signal?: AbortSignal,
  original = false,
  metadata = true,
): Promise<Scan> {
  const limit = original ? 64 : 192;
  if (file.size > limit * MiB)
    throw Error("Choose a photo under " + limit + " MB.");
  if (!file.size) throw Error("This file is empty. Choose another photo.");
  const task = inspection.then(
    () =>
      new Promise<Scan>((resolve, reject) => {
        signal?.throwIfAborted();
        const worker = inspector;
        const abort = () => finish(undefined, signal?.reason, true);
        const timer = setTimeout(
          () =>
            finish(
              undefined,
              Error("Reading took too long. Choose a smaller photo."),
              true,
            ),
          30000,
        );
        function finish(scan?: Scan, error?: unknown, restart = false) {
          clearTimeout(timer);
          signal?.removeEventListener("abort", abort);
          worker.onmessage = worker.onerror = null;
          if (restart) {
            worker.terminate();
            inspector = createInspector();
          }
          if (scan) resolve(scan);
          else reject(error);
        }
        signal?.addEventListener("abort", abort, { once: true });
        worker.onmessage = ({ data }) =>
          data.error ? finish(undefined, Error(data.error)) : finish(data);
        worker.onerror = () =>
          finish(
            undefined,
            Error("Photo inspection failed. Reload Reframe and try again."),
            true,
          );
        worker.postMessage({ file, original, metadata });
      }),
  );
  inspection = task.then(
    () => {},
    () => {},
  );
  return task;
}
export async function decode(file: Blob) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    return img;
  } catch {
    throw Error(
      "This browser couldn’t open the photo. Try a new copy or a different format.",
    );
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
export function pixelLimit() {
  return matchMedia("(pointer: coarse)").matches ? 16000000 : 60000000;
}
type GpuLimits = { x: number; y: number };
function gpuLimits(gl: WebGLRenderingContext): GpuLimits {
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const [x, y] = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  return { x: Math.min(x, max), y: Math.min(y, max) };
}
let limits: GpuLimits | null | undefined;
export function safeScale(photo: Scan, probe = true) {
  if (!photo.w || !photo.h) return 10;
  if (limits === undefined && probe) {
    const gl = document.createElement("canvas").getContext("webgl");
    limits = gl ? gpuLimits(gl) : null;
    if (gl) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }
  return maxScale(photo.w, photo.h, pixelLimit(), limits?.x, limits?.y);
}
export async function render(
  file: Blob,
  scale: number,
  format: string,
  quality: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const img = await decode(file);
  signal.throwIfAborted();
  const canvas = document.createElement("canvas"),
    gl = canvas.getContext("webgl");
  if (!gl)
    throw Error(
      "WebGL unavailable. Use 1× in Finish photos for metadata only, or enable hardware acceleration and retry.",
    );
  try {
    const w = Math.round(img.width * scale),
      h = Math.round(img.height * scale);
    const { x, y } = gpuLimits(gl);
    if (w * h > pixelLimit() || w > x || h > y)
      throw Error(
        "This image is too large to render here. Choose a smaller scale or use a desktop.",
      );
    const scaler = Anime.Scaler(gl);
    scaler.inputImage(img);
    scaler.resize(scale, {});
    if (
      gl.isContextLost() ||
      gl.getError() ||
      gl.drawingBufferWidth !== w ||
      gl.drawingBufferHeight !== h ||
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE
    )
      throw Error(
        "The graphics processor ran out of memory. Reduce the scale and retry.",
      );
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) =>
          b
            ? resolve(b)
            : reject(
                Error("Can’t encode this image. Try a smaller scale or PNG."),
              ),
        format,
        quality / 100,
      ),
    );
    signal.throwIfAborted();
    if (gl.isContextLost())
      throw Error(
        "The graphics connection was lost. Try again at a smaller scale.",
      );
    return blob;
  } finally {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.width = canvas.height = 0;
  }
}
