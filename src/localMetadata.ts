import wasm from "@6over3/zeroperl-ts/zeroperl.wasm?url";
import type { Policy } from "./capture";
import type { Report } from "./model";
import { runWorker, type Progress } from "./jobs";

type Operation =
  | { original: Blob; target?: never; policy?: never; edit?: never }
  | { original?: Blob; target: Blob; policy: Policy; edit?: Blob };
export type MetadataJob = Operation & { engine: Blob };
export type Output = { file: Blob; report?: Report; unchanged?: boolean };
let engine: Blob | undefined;
const size = Number(import.meta.env.METADATA_ENGINE_BYTES);

async function fetchEngine(
  signal: AbortSignal,
  loading: (done: number) => void,
) {
  const response = await fetch(wasm, {
    signal,
    credentials: "omit",
    redirect: "error",
  });
  if (
    !response.ok ||
    response.headers.get("Content-Type")?.split(";")[0] !== "application/wasm"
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
  return file;
}

export function prepareMetadata(signal: AbortSignal) {
  signal.throwIfAborted();
  if (engine) return;
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, 90000);
  signal.addEventListener("abort", stop, { once: true });
  let progress: Progress | undefined;
  let done = 0;
  const report = () => progress?.({ stage: "read", bytes: { done, size } });
  const pending = fetchEngine(controller.signal, (current) => {
    done = current;
    report();
  })
    .then(
      (file) => (engine = file),
      () => undefined,
    )
    .finally(() => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    });
  return {
    stop,
    read(update: Progress) {
      progress = update;
      report();
      return pending;
    },
  };
}

export async function localMetadata(
  job: Operation,
  signal: AbortSignal,
  progress: Progress,
  tools = prepareMetadata(signal),
) {
  const runtime = engine ?? (await tools?.read(progress));
  signal.throwIfAborted();
  if (!runtime)
    throw Error(
      "Couldn’t load the metadata engine. Check your connection and retry.",
    );
  progress({ stage: "read" });
  const data: MetadataJob = { ...job, engine: runtime };
  const worker = new Worker(new URL("./metadataWorker.ts", import.meta.url), {
    type: "module",
  });
  try {
    return await runWorker<Output>(worker, data, signal, 120000, progress);
  } finally {
    worker.terminate();
  }
}
