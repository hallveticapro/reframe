import wasm from "@6over3/zeroperl-ts/zeroperl.wasm?url";
import type { Policy } from "./capture";
import type { Report } from "./model";
import { runWorker, type Progress } from "./jobs";

type Operation =
  | { original: Blob; target?: never; policy?: never; edit?: never }
  | { original?: Blob; target: Blob; policy: Policy; edit?: Blob };
export type MetadataJob = Operation & { engine: Blob };
export type Output = { file: Blob; report?: Report };
let engine: Blob | undefined;

export async function localMetadata(
  job: Operation,
  signal: AbortSignal,
  progress: Progress,
) {
  signal.throwIfAborted();
  if (!engine) {
    const size = Number(import.meta.env.METADATA_ENGINE_BYTES);
    const loading = (done: number) =>
      progress({ stage: "read", bytes: { done, size } });
    loading(0);
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 90000);
    try {
      const response = await fetch(wasm, {
        signal: controller.signal,
        credentials: "omit",
        redirect: "error",
      });
      if (
        !response.ok ||
        response.headers.get("Content-Type")?.split(";")[0] !==
          "application/wasm"
      )
        throw Error();
      let file: Blob;
      if (response.body && typeof TransformStream === "function") {
        let done = 0,
          last = performance.now();
        const stream = response.body.pipeThrough(
          new TransformStream({
            transform(chunk: Uint8Array, output) {
              done += chunk.byteLength;
              if (done > size) throw Error();
              const now = performance.now();
              if (now - last >= 100) {
                loading(done);
                last = now;
              }
              output.enqueue(chunk);
            },
          }),
        );
        file = await new Response(stream, {
          headers: { "Content-Type": "application/wasm" },
        }).blob();
      } else file = await response.blob();
      if (file.size !== size) throw Error();
      engine = file;
    } catch {
      signal.throwIfAborted();
      throw Error(
        "Couldn’t load the metadata engine. Check your connection and retry.",
      );
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }
  signal.throwIfAborted();
  progress({ stage: "read" });
  const data: MetadataJob = { ...job, engine };
  const worker = new Worker(new URL("./metadataWorker.ts", import.meta.url), {
    type: "module",
  });
  try {
    return await runWorker<Output>(worker, data, signal, 120000, progress);
  } finally {
    worker.terminate();
  }
}
