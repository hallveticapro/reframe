import { Zip, ZipPassThrough } from "fflate";
import { localMetadata } from "./localMetadata";
import { analyze, decode, render } from "./engine";
import {
  MiB,
  outputName,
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
export async function snapshot(photo: Photo, signal: AbortSignal) {
  const { file: json } = await localMetadata({ original: photo.file }, signal);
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
  const info = await analyze(blob, signal, false, metadata);
  const image = await decode(blob);
  signal.throwIfAborted();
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
export async function finish(
  row: Row,
  original: Photo | undefined,
  settings: JobSettings,
  names: Set<string>,
  signal: AbortSignal,
  update: (patch: Partial<Row>) => void,
): Promise<Result> {
  const start = performance.now();
  const { mode, prefs, policy } = settings;
  const renderPhoto = usesRenderer(mode, prefs.scale),
    clean = mode === "Clean";
  const source = restores(mode) ? original : undefined;
  const rewrite = clean || !!source;
  const stage = (stage: string) => {
    signal.throwIfAborted();
    update({ stage });
  };
  stage("Inspecting");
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
  let blob: Blob = row.local || row.file;
  if (renderPhoto && !row.local) {
    stage("Rendering");
    if (!document.hidden)
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    blob = await render(row.file, factor, prefs.format, prefs.quality, signal);
  }
  stage("Verifying image");
  const { tags, format, containers, hint, profile, highDepth, alpha } = row;
  let scan: Scan = renderPhoto
    ? await verify(blob, w, h, signal, !rewrite)
    : { w, h, tags, format, containers, hint, profile, highDepth, alpha };
  const ext = scan.format!;
  const type = "image/" + (ext === "jpg" ? "jpeg" : ext);
  const name = outputName(
    prefs.naming && source ? source.file : row.file,
    ext,
    names,
  );
  let report: Report | undefined;
  if (rewrite) {
    if (renderPhoto) update({ local: new File([blob], name, { type }) });
    if (source?.problem) throw Error(source.problem);
    const reply = await localMetadata(
      {
        target: blob,
        original: source?.file,
        policy: { ...policy, location: prefs.location, clean },
      },
      signal,
      stage,
    );
    stage("Verifying metadata");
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
  progress: (i: number) => void,
) {
  const parts: Blob[] = [];
  const zip = new Zip((err, data) => {
    if (err) throw err;
    if (data.length) parts.push(new Blob([data as Uint8Array<ArrayBuffer>]));
  });
  try {
    for (const [i, file] of files.entries()) {
      signal.throwIfAborted();
      progress(i + 1);
      const item = new ZipPassThrough(file.name);
      zip.add(item);
      const chunk = MiB;
      for (let start = 0; start < file.size; start += chunk) {
        const end = start + chunk;
        const data = await file.slice(start, end).arrayBuffer();
        signal.throwIfAborted();
        item.push(new Uint8Array(data), end >= file.size);
      }
    }
    zip.end();
    save(new Blob(parts, { type: "application/zip" }), "Reframe.zip");
  } finally {
    zip.terminate();
  }
}
