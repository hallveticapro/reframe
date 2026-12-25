import Anime from "./anime.cjs";

export type RenderRequest = {
  file: Blob;
  scale: number;
  quality: number;
  format: string;
  pixelLimit: number;
};

export function gpuLimits(gl: WebGLRenderingContext) {
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const [x, y] = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  return { x: Math.min(x, max), y: Math.min(y, max) };
}

export async function draw(
  gl: WebGLRenderingContext,
  image: HTMLImageElement | ImageBitmap,
  { scale, format, quality, pixelLimit }: RenderRequest,
  encoding: () => void,
) {
  const canvas = gl.canvas;
  try {
    const w = Math.round(image.width * scale),
      h = Math.round(image.height * scale);
    const { x, y } = gpuLimits(gl);
    if (w * h > pixelLimit || w > x || h > y)
      throw Error(
        "This image is too large to render here. Choose a smaller scale or use a desktop.",
      );
    const scaler = Anime.Scaler(gl);
    scaler.inputImage(image);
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
    encoding();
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
