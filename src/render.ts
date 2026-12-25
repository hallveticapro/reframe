import Anime from "./anime.cjs";
import type { Progress } from "./jobs";
import { gpuLimits } from "./model";

export type RenderRequest = {
  file: Blob;
  scale: number;
  quality: number;
  format: string;
  pixelLimit: number;
};
export type RenderOutput = Blob | { availablePixels: number };

function renderTarget(gl: WebGLRenderingContext) {
  const texture = gl.createTexture();
  if (!texture)
    throw Error(
      "Couldn’t allocate an image texture. Reduce the scale and retry.",
    );
  const { width, height } = gl.canvas;
  const target = gl.TEXTURE_2D;
  gl.bindTexture(target, texture);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    target,
    0,
    gl.RGBA,
    width,
    height,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  );
  return texture;
}

function trackPasses(gl: WebGLRenderingContext, progress: Progress) {
  const sample = new Uint8Array(4);
  let done = 0;
  const drawArrays: WebGLRenderingContext["drawArrays"] = (...args) => {
    gl.drawArrays(...args);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
    if (!gl.isContextLost())
      progress({ stage: "render", passes: { done: ++done, total: 7 } });
  };
  return new Proxy(gl, {
    get(context, key) {
      if (key === "drawArrays") return drawArrays;
      const value = Reflect.get(context, key);
      return typeof value === "function" ? value.bind(context) : value;
    },
  });
}

export async function draw(
  gl: WebGLRenderingContext,
  image: HTMLImageElement | ImageBitmap,
  { scale, format, quality, pixelLimit }: RenderRequest,
  progress: Progress,
): Promise<RenderOutput> {
  const canvas = gl.canvas;
  try {
    const w = Math.round(image.width * scale),
      h = Math.round(image.height * scale);
    const { x, y } = gpuLimits(gl);
    if (w * h > pixelLimit || w > x || h > y)
      throw Error(
        "This image is too large to render here. Choose a smaller scale or use a desktop.",
      );
    canvas.width = w;
    canvas.height = h;
    const availablePixels = gl.drawingBufferWidth * gl.drawingBufferHeight;
    if (!availablePixels || gl.isContextLost())
      throw Error(
        "The graphics connection was lost. Try again at a smaller scale.",
      );
    if (availablePixels < w * h) return { availablePixels };
    const largeWorkerRender = "convertToBlob" in canvas && w * h >= 4_000_000;
    const scaler = Anime.Scaler(
      largeWorkerRender ? trackPasses(gl, progress) : gl,
    );
    scaler.inputImage(image);
    scaler.scaleTexture = renderTarget(gl);
    scaler.tempTexture = renderTarget(gl);
    scaler.tempTexture2 = renderTarget(gl);
    scaler.tempTexture3 = renderTarget(gl);
    gl.bindTexture(gl.TEXTURE_2D, null);
    scaler.render();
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
    progress({ stage: "encode" });
    const blob =
      "convertToBlob" in canvas
        ? await canvas
            .convertToBlob({ type: format, quality: quality / 100 })
            .catch(() => null)
        : await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, format, quality / 100),
          );
    if (gl.isContextLost())
      throw Error(
        "The graphics connection was lost. Try again at a smaller scale.",
      );
    if (!blob)
      throw Error("Can’t encode this image. Try a smaller scale or PNG.");
    return blob;
  } finally {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.width = canvas.height = 0;
  }
}
