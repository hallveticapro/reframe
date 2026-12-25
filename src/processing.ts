import { strFromU8, unzipSync, Zip, ZipPassThrough } from "fflate";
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
async function request(
  path: "inspect" | "clean" | "restore",
  files: Record<string, Blob>,
  policy: object,
  signal: AbortSignal,
) {
  const total = Object.values(files).reduce((sum, file) => sum + file.size, 0);
  if (location.hostname === "reframe.ahall.dev" && total > 95 * MiB)
    throw Error(
      "The upload exceeds 95 MB. Use a smaller scale or save the local export.",
    );
  if (files.original && files.original.size > 64 * MiB)
    throw Error("Choose a photo under 64 MB for server inspection.");
  const form = new FormData();
  for (const [key, file] of Object.entries(files))
    form.append(key, file, "photo");
  form.append("policy", JSON.stringify(policy));
  const abort = new AbortController();
  const cancel = () => abort.abort();
  const timer = window.setTimeout(cancel, 132000);
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const r = await fetch("/api/" + path, {
      method: "POST",
      body: form,
      signal: abort.signal,
      redirect: "error",
    });
    if (!r.ok) {
      const message = (await r.json().catch(() => null))?.action;
      throw Error(
        message ||
          (r.status === 413
            ? "Files are too large. Try a smaller scale."
            : "Check your sign-in and try again."),
      );
    }
    if (
      !r.headers
        .get("content-type")
        ?.startsWith(
          path === "inspect" ? "application/json" : "application/zip",
        )
    )
      throw Error(
        "Your session may have expired. Open Reframe in another tab to sign in, then retry.",
      );
    return await r.blob();
  } catch (err) {
    if (abort.signal.aborted)
      throw Error("The server took too long. Try a smaller image.");
    if (err instanceof TypeError)
      throw Error(
        "Can’t reach your Unraid server. Check your connection and sign-in, then retry.",
      );
    throw err;
  } finally {
    signal.removeEventListener("abort", cancel);
    window.clearTimeout(timer);
  }
}

export async function snapshot(photo: Photo, signal: AbortSignal) {
  const json = await request("inspect", { original: photo.file }, {}, signal);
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
  const remote = clean || !!source;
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
    ? await verify(blob, w, h, signal, !remote)
    : { w, h, tags, format, containers, hint, profile, highDepth, alpha };
  const ext = scan.format!;
  const type = "image/" + (ext === "jpg" ? "jpeg" : ext);
  const name = outputName(
    prefs.naming && source ? source.file : row.file,
    ext,
    names,
  );
  let report: Report | undefined;
  if (remote) {
    if (renderPhoto) update({ local: new File([blob], name, { type }) });
    stage(clean ? "Cleaning" : "Restoring");
    if (source?.problem) throw Error(source.problem);
    const files: Record<string, Blob> = { target: blob };
    if (source) files.original = source.file;
    const reply = await request(
      clean ? "clean" : "restore",
      files,
      { ...policy, location: prefs.location, clean },
      signal,
    );
    stage("Verifying metadata");
    const zip = unzipSync(new Uint8Array(await reply.arrayBuffer()));
    const image = zip["image." + ext];
    if (!image || !zip["report.json"])
      throw Error("The server returned an incomplete file. Retry this photo.");
    report = JSON.parse(strFromU8(zip["report.json"])) as Report;
    if (!["verified", "partial"].includes(report.status))
      throw Error("The server did not verify the result.");
    blob = new Blob([image as Uint8Array<ArrayBuffer>], { type });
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
