import Anime from "./anime.cjs";
import type { inspect } from "./parse";
export function analyze(file: Blob): Promise<ReturnType<typeof inspect>> {
  if (file.size > 192 * 1048576) throw Error("File exceeds 192 MiB");
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (e) => {
      worker.terminate();
      if (e.data.error) reject(Error(e.data.error));
      else resolve(e.data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(Error("Inspection unavailable"));
    };
    worker.postMessage(file);
  });
}
export async function decode(file: Blob) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
export async function render(
  file: Blob,
  scale: number,
  format: string,
  quality: number,
) {
  const img = await decode(file),
    canvas = document.createElement("canvas"),
    gl = canvas.getContext("webgl");
  if (!gl)
    throw Error(
      "WebGL unavailable. Enable hardware acceleration or use another device.",
    );
  try {
    const w = Math.round(img.width * scale),
      h = Math.round(img.height * scale),
      max = gl.getParameter(gl.MAX_TEXTURE_SIZE),
      [x, y] = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const cap = matchMedia("(pointer:coarse)").matches ? 16000000 : 60000000;
    if (w * h > cap || w > Math.min(x, max) || h > Math.min(y, max))
      throw Error(
        "GPU limit. Try at most " +
          Math.floor(
            2 *
              Math.min(
                Math.sqrt(cap / (img.width * img.height)),
                Math.min(x, max) / img.width,
                Math.min(y, max) / img.height,
              ),
          ) /
            2 +
          "× or a desktop.",
      );
    const s = Anime.Scaler(gl);
    s.inputImage(img);
    s.resize(scale, {});
    if (
      gl.isContextLost() ||
      gl.getError() ||
      gl.drawingBufferWidth !== w ||
      gl.drawingBufferHeight !== h ||
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE
    )
      throw Error("GPU memory exhausted. Reduce scale and retry.");
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Encoding failed"))),
        format,
        quality / 100,
      ),
    );
    if (gl.isContextLost()) throw Error("GPU context lost");
    return blob;
  } finally {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.width = 0;
  }
}
