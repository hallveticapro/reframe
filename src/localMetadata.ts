import wasm from "@6over3/zeroperl-ts/zeroperl.wasm?url";
import type { Policy } from "./capture";
import type { Report } from "./model";

type Operation =
  | { original: Blob; target?: never; policy?: never }
  | { original?: Blob; target: Blob; policy: Policy };
export type MetadataJob = Operation & { engine: Blob };
export type Output = { file: Blob; report?: Report };
let engine: Blob | undefined;

export async function localMetadata(
  job: Operation,
  signal: AbortSignal,
  stage?: (title: string) => void,
) {
  signal.throwIfAborted();
  if (!engine) {
    stage?.("Loading metadata engine");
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
      if (!response.ok) throw Error();
      const file = await response.blob();
      if (file.type !== "application/wasm" || file.size === 0) throw Error();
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
  stage?.(job.policy?.clean ? "Cleaning" : "Restoring");
  const data: MetadataJob = { ...job, engine };
  return new Promise<Output>((resolve, reject) => {
    const worker = new Worker(new URL("./metadataWorker.ts", import.meta.url), {
      type: "module",
    });
    const timer = setTimeout(
      () => fail(Error("Metadata processing timed out. Try a smaller photo.")),
      120000,
    );
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate();
    }
    function fail(error: unknown) {
      cleanup();
      reject(error);
    }
    function abort() {
      fail(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () =>
      fail(
        Error("Could not start the metadata engine. Reload Reframe and retry."),
      );
    worker.onmessage = ({ data }) => {
      if (data.error) return fail(Error(data.error));
      cleanup();
      resolve(data);
    };
    worker.postMessage(data);
  });
}
