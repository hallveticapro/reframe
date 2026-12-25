import { Zip, ZipPassThrough } from "fflate";
import { photoSteps, type Progress, type Job } from "./jobs";
import { localMetadata } from "./localMetadata";
import { analyze, decode, render } from "./engine";
import {
  MiB,
  outputName,
  sameRender,
  type RenderOptions,
  protectedContent,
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
  const info = await analyze(blob, signal, { metadata });
  const image = await decode(blob, signal);
  if (
    image.width !== w ||
    image.height !== h ||
    info.containers ||
    info.hint ||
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

let lastRender = new WeakMap<File, RenderOptions & { blob: Blob }>();

function reusablePixels(edit: File, prefs: RenderOptions) {
  const cached = lastRender.get(edit);
  return cached && sameRender(prefs, cached) ? cached.blob : undefined;
}

export async function finish(
  row: Row,
  original: Photo | undefined,
  settings: JobSettings,
  names: Set<string>,
  signal: AbortSignal,
  update: (activity: Pick<Job, "plan" | "stage" | "bytes">) => void,
  keep: (file: File) => void,
): Promise<Result> {
  const start = performance.now();
  const { mode, prefs, policy } = settings;
  const renderPhoto = usesRenderer(mode, prefs.scale),
    clean = mode === "Clean";
  const source = restores(mode) ? original : undefined;
  const rewrite = clean || !!source;
  const base = renderPhoto
    ? (row.local ?? reusablePixels(row.file, prefs))
    : undefined;
  const plan = photoSteps(renderPhoto, !!base, clean, !!source);
  const progress: Progress = (activity) => {
    if (!signal.aborted) update({ ...activity, plan });
  };
  signal.throwIfAborted();
  if (protectedContent(row))
    throw Error(
      "This photo may have content credentials or a disclosure. Keep the file intact and use Inspect.",
    );
  if (!source && mode === "Restore")
    throw Error(
      "Pair this edit with its camera original to restore capture data.",
    );
  const factor = renderPhoto ? prefs.scale : 1;
  const w = Math.round(row.w! * factor),
    h = Math.round(row.h! * factor);
  let blob: Blob = base ?? row.file;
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
  if (renderPhoto) progress({ stage: rewrite ? "check" : "verify" });
  const { tags, format, containers, hint, profile, highDepth, alpha } = row;
  let scan: Scan = renderPhoto
    ? await verify(blob, w, h, signal, !rewrite)
    : { w, h, tags, format, containers, hint, profile, highDepth, alpha };
  if (renderPhoto && !base) {
    const budget = matchMedia("(pointer: coarse)").matches ? 16 : 48;
    const { scale, format, quality } = prefs;
    if (blob.size <= budget * MiB)
      lastRender.set(row.file, { blob, scale, format, quality });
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
    if (renderPhoto) keep(new File([blob], name, { type }));
    if (source?.problem) throw Error(source.problem);
    const reply = await localMetadata(
      {
        target: blob,
        original: source?.file,
        policy: { ...policy, location: prefs.location, clean },
      },
      signal,
      progress,
    );
    report = reply.report;
    if (!report) throw Error("The metadata couldn’t be verified.");
    blob = reply.file.slice(0, reply.file.size, type);
    scan = await verify(blob, w, h, signal, true);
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
