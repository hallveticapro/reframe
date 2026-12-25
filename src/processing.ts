import { Zip, ZipPassThrough } from "fflate";
import type { Activity, Progress, Step } from "./jobs";
import { hasSourceDetails } from "./provenance";
import { localMetadata, prepareMetadata } from "./localMetadata";
import { analyze, decode, render } from "./engine";
import {
  MiB,
  outputName,
  sameRender,
  type RenderOptions,
  usesRenderer,
  restores,
  type MetadataPolicy,
  type Mode,
  type Photo,
  type Preferences,
  type Report,
  type Result,
  type Row,
  type Scan,
} from "./model";

export function save(file: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function describeError(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : "Couldn’t finish this photo. Please try again.";
}
export async function snapshot(
  photo: Photo,
  signal: AbortSignal,
  progress: Progress,
) {
  const { file: json } = await localMetadata(
    { original: photo.file },
    signal,
    progress,
  );
  signal.throwIfAborted();
  save(json, "private-metadata.json");
}

async function verify(
  blob: Blob,
  w: number,
  h: number,
  signal: AbortSignal,
  metadata: boolean,
): Promise<Scan> {
  const { decoded, ...info } = await analyze(blob, signal, { metadata });
  const image = decoded ?? (await decode(blob, signal));
  if (
    image.width !== w ||
    image.height !== h ||
    info.containers ||
    w * h !== info.w! * info.h!
  )
    throw Error("Output verification failed. No file was saved.");
  return { ...info, w, h };
}
export type JobSettings = {
  mode: Mode;
  prefs: Preferences;
  policy: MetadataPolicy;
};

let lastRender = new WeakMap<
  File,
  RenderOptions & { blob: Blob; scan: Scan }
>();

function reusablePixels(edit: File, prefs: RenderOptions) {
  const cached = lastRender.get(edit);
  return cached && sameRender(prefs, cached) ? cached : undefined;
}

export async function finish(
  row: Row,
  original: Photo | undefined,
  settings: JobSettings,
  names: Set<string>,
  signal: AbortSignal,
  update: (activity: Activity & { plan: Step[] }) => void,
  keep: (file: File) => void,
): Promise<Result> {
  const start = performance.now();
  const { mode, prefs, policy } = settings;
  const renderPhoto = usesRenderer(mode, prefs.scale),
    clean = mode === "Clean";
  const source = restores(mode) ? original : undefined;
  const edit = renderPhoto && hasSourceDetails(row) ? row.file : undefined;
  const rewrite =
    clean || !!source || !!edit || (!renderPhoto && policy.removeAI);
  const cached = renderPhoto ? reusablePixels(row.file, prefs) : undefined;
  const base = renderPhoto ? (cached?.blob ?? row.local) : undefined;
  const checked = rewrite && cached?.scan;
  const plan: Step[] = [];
  if (renderPhoto && !base) plan.push("render", "encode");
  if (renderPhoto && rewrite && !checked) plan.push("check");
  if (rewrite)
    plan.push("read", clean || (!source && policy.removeAI) ? "clean" : "copy");
  plan.push("verify");
  const progress: Progress = (activity) => {
    if (!signal.aborted) update({ ...activity, plan });
  };
  signal.throwIfAborted();
  if (!source && mode === "Restore")
    throw Error(
      "Pair this edit with its camera original to restore capture data.",
    );
  if (source?.problem) throw Error(source.problem);
  const factor = renderPhoto ? prefs.scale : 1;
  const w = Math.round(row.w! * factor),
    h = Math.round(row.h! * factor);
  let blob: Blob = base ?? row.file;
  let scan: Scan;
  const tools =
    rewrite && renderPhoto && !base ? prepareMetadata(signal) : undefined;
  try {
    if (renderPhoto && !base) {
      lastRender = new WeakMap();
      progress({ stage: "render" });
      blob = await render(
        row.file,
        factor,
        prefs.format,
        prefs.quality,
        signal,
        progress,
      );
    }
    if (renderPhoto && !checked)
      progress({ stage: rewrite ? "check" : "verify" });
    const { tags, format, containers, hint, profile, highDepth, alpha } = row;
    scan = renderPhoto
      ? checked || (await verify(blob, w, h, signal, !rewrite))
      : { w, h, tags, format, containers, hint, profile, highDepth, alpha };
  } catch (error) {
    tools?.stop();
    throw error;
  }
  if (renderPhoto && !base) {
    const budget = matchMedia("(pointer: coarse)").matches ? 16 : 48;
    const { scale, format, quality } = prefs;
    if (blob.size <= budget * MiB)
      lastRender.set(row.file, { blob, scan, scale, format, quality });
  }
  const ext = scan.format!;
  const type = "image/" + (ext === "jpg" ? "jpeg" : ext);
  const name = outputName(
    prefs.naming && source ? source.file : row.file,
    ext,
    names,
  );
  let report: Report | undefined;
  if (rewrite) {
    if (renderPhoto && !edit) keep(new File([blob], name, { type }));
    const reply = await localMetadata(
      {
        target: blob,
        edit,
        original: source?.file,
        policy: { ...policy, location: prefs.location, clean },
      },
      signal,
      progress,
      tools,
    );
    report = reply.report;
    if (!report && (source || clean))
      throw Error("The metadata couldn’t be verified.");
    if (!reply.unchanged) {
      blob = reply.file.slice(0, reply.file.size, type);
      scan = await verify(blob, w, h, signal, true);
    }
    if (scan.format !== ext)
      throw Error(
        "The format changed during metadata transfer. No file was saved.",
      );
  }
  signal.throwIfAborted();
  return {
    ...scan,
    file: new File([blob], name, { type }),
    mode,
    restored: !!source,
    rendered: renderPhoto,
    report,
    seconds: (performance.now() - start) / 1000,
  };
}
export async function archive(
  files: File[],
  signal: AbortSignal,
  progress: (i: number, done: number, size: number) => void,
) {
  const parts: Blob[] = [];
  const size = files.reduce((sum, file) => sum + file.size, 0);
  let done = 0;
  const zip = new Zip((err, data) => {
    if (err) throw err;
    if (data.length) parts.push(new Blob([data as Uint8Array<ArrayBuffer>]));
  });
  try {
    for (const [i, file] of files.entries()) {
      signal.throwIfAborted();
      progress(i + 1, done, size);
      const item = new ZipPassThrough(file.name);
      zip.add(item);
      let last = performance.now();
      for (let start = 0; start < file.size; start += MiB) {
        const end = start + MiB;
        const data = await file.slice(start, end).arrayBuffer();
        signal.throwIfAborted();
        item.push(new Uint8Array(data), end >= file.size);
        done += data.byteLength;
        if (end < file.size && performance.now() - last >= 100) {
          last = performance.now();
          progress(i + 1, done, size);
        }
      }
    }
    zip.end();
    save(new Blob(parts, { type: "application/zip" }), "Reframe.zip");
  } finally {
    zip.terminate();
  }
}
