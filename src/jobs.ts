export const steps = {
  open: "Reading photos",
  render: "Rendering photo",
  encode: "Encoding image",
  check: "Checking image",
  read: "Reading metadata",
  copy: "Copying metadata",
  clean: "Removing private details",
  verify: "Verifying export",
  report: "Creating report",
  zip: "Creating ZIP",
};
export type Step = keyof typeof steps;
export type Activity = {
  stage: Step;
  bytes?: { done: number; size: number };
};
export type Progress = (activity: Activity) => void;
export type Job = Activity & {
  plan: Step[];
  started: number;
  file: string;
  number: number;
  total: number;
  id?: number;
};

export function photoSteps(
  render: boolean,
  cached: boolean,
  clean: boolean,
  restore: boolean,
) {
  const plan: Step[] = [];
  if (render && !cached) plan.push("render", "encode");
  if (render && (clean || restore)) plan.push("check");
  if (clean || restore) plan.push("read", clean ? "clean" : "copy");
  plan.push("verify");
  return plan;
}

type Reply<T> = { result: T } | { error: string } | { progress: Activity };
export function runWorker<T>(
  worker: Worker,
  request: object,
  signal: AbortSignal,
  timeout: number,
  progress?: Progress,
  discard?: () => void,
) {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => fail(signal.reason);
    const timer = setTimeout(
      () => fail(Error("Processing took too long. Try a smaller photo.")),
      timeout,
    );
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
    }
    function fail(error: unknown) {
      cleanup();
      worker.terminate();
      discard?.();
      reject(error);
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<Reply<T>>) => {
      if ("progress" in data) return progress?.(data.progress);
      cleanup();
      if ("error" in data) reject(Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = worker.onmessageerror = () =>
      fail(Error("Local processing failed. Reload Reframe and try again."));
    try {
      worker.postMessage(request);
    } catch (error) {
      fail(error);
    }
  });
}
