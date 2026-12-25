import { MemoryFileSystem, ZeroPerl } from "@6over3/zeroperl-ts";
import script from "exiftool-vendored.pl/bin/exiftool?raw";
import { fileTags, metadataLimit, transfer } from "./capture";
import fields from "./fields.json";
import { aiMetadata, onlyReframeAINotes, sourceHistory } from "./provenance";
import { editLimitMiB, MiB } from "./model";
import { inspect, samePayload } from "./parse";
import type { MetadataJob, Output } from "./localMetadata";
import type { Step } from "./jobs";
const stage = (stage: Step) => postMessage({ progress: { stage } });
async function processFile({
  engine,
  edit,
  original,
  target,
  policy,
}: MetadataJob): Promise<Output> {
  const fs = new MemoryFileSystem({ "/": "" });
  fs.addFile("/exiftool", script);
  if (original) fs.addFile("/original", original);
  let out = "",
    err = "",
    limit = metadataLimit;
  let binary: Uint8Array<ArrayBuffer>[] | undefined;
  let written = 0;
  const decoder = new TextDecoder();
  const text = (chunk: string | Uint8Array) =>
    typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
  const perl = await ZeroPerl.create({
    fileSystem: fs,
    fetch: async () => new Response(engine),
    stdout: (chunk) => {
      if (binary) {
        if (typeof chunk === "string" || !(chunk.buffer instanceof ArrayBuffer))
          throw Error("The metadata engine returned an invalid image.");
        written += chunk.byteLength;
        if (written > editLimitMiB * MiB)
          throw Error("The export is too large. Try a smaller photo or scale.");
        binary.push(
          new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength),
        );
        return;
      }
      out += text(chunk);
      if (out.length > limit)
        throw Error("Metadata exceeds the preview limit.");
    },
    stderr: (chunk) => {
      if (err.length < 4096)
        err +=
          typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk);
    },
  });
  async function run(args: string[]) {
    out = err = "";
    await perl.reset();
    const result = await perl.runFile("/exiftool", ["-config", "", ...args]);
    perl.flush();
    if (!result.success || result.exitCode !== 0)
      throw Error(
        "Couldn’t process metadata. Try a different original or a smaller edit.",
      );
    return out + decoder.decode();
  }
  async function read(paths: string[], ...options: string[]) {
    limit = paths.length * metadataLimit;
    const json = await run([
      "-j",
      "-G1",
      "-a",
      "-s",
      "-struct",
      ...options,
      ...paths,
    ]);
    return fileTags(json, paths);
  }
  if (!target) {
    const [raw] = await read(["/original"], "-n", "-u");
    stage("report");
    const [display] = await read(["/original"], "-u");
    const binaryBytes = Object.fromEntries(
      Object.entries(raw).flatMap(([key, v]) => {
        const m = typeof v === "string" && /^\(Binary data (\d+) bytes/.exec(v);
        return m ? [[key, Number(m[1])]] : [];
      }),
    );
    return {
      file: new Blob(
        [
          JSON.stringify(
            {
              raw,
              display,
              private: true,
              policy: 2,
              binaryBytes,
              unmapped: Object.keys(raw).filter(
                (k) => !fields.all_fields.includes(k),
              ),
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    };
  }
  if (!policy) throw Error("Choose a metadata operation.");
  const parts: Uint8Array[] = [];
  const input = new Uint8Array(await target.arrayBuffer());
  const facts = inspect(input, false, parts);
  const path = "/target." + facts.format,
    output = "/result." + facts.format;
  fs.addFile(path, input);
  const paths = [path];
  if (original) paths.push("/original");
  if (edit) {
    fs.addFile("/edit", edit);
    paths.push("/edit");
  }
  const records = await read(paths, "-n");
  const before = records[0];
  const capture =
    original || policy.clean
      ? transfer(original ? records[1] : {}, policy, facts.format)
      : undefined;
  const provenance = edit
    ? sourceHistory(records.at(-1)!, "render", policy.removeAI)
    : facts.containers || (policy.removeAI && onlyReframeAINotes(before))
      ? sourceHistory(before, "metadata", policy.removeAI)
      : undefined;
  const removed = policy.removeAI ? aiMetadata(before) : [];
  if (!capture && !edit && !removed.length && !provenance?.hasAI) {
    stage("verify");
    return { file: target, unchanged: true };
  }
  const args = [
    ...removed.map((key) => "-" + key + "="),
    ...(capture?.args ?? []),
    ...(provenance?.args ?? []),
  ];
  if (facts.format === "png" && !facts.trailingChunks) args.unshift("-fast1");
  if (original)
    args.push(
      "-ExifIFD:ExifImageWidth=" + facts.w,
      "-ExifIFD:ExifImageHeight=" + facts.h,
    );
  stage(policy.clean || (!original && policy.removeAI) ? "clean" : "copy");
  binary = [];
  await run(["-n", ...args, "-o", "-", path]);
  stage("verify");
  const result = new Blob(binary);
  binary = undefined;
  if (!result.size) throw Error("Could not save the metadata changes.");
  const bytes = new Uint8Array(await result.arrayBuffer());
  fs.addFile(output, bytes);
  const warnings = err
    .split("\n")
    .filter((line) => line.trim() && !line.startsWith("No such signal:"));
  const warning = !warnings.length
    ? undefined
    : facts.trailingChunks &&
        warnings.length === 1 &&
        warnings[0].includes("Text/EXIF chunk(s) found after PNG IDAT (fixed)")
      ? "layout"
      : "writer";
  const [after] = await read([output], "-n");
  const check: Uint8Array[] = [];
  const saved = inspect(bytes, false, check);
  if (
    facts.format !== saved.format ||
    facts.w !== saved.w ||
    facts.h !== saved.h ||
    before["IFD0:Orientation"] !== after["IFD0:Orientation"] ||
    !samePayload(parts, check) ||
    (original &&
      (after["ExifIFD:ExifImageWidth"] !== facts.w ||
        after["ExifIFD:ExifImageHeight"] !== facts.h))
  )
    throw Error("Image data or orientation changed. No file was saved.");
  provenance?.verify(after);
  if (policy.removeAI && aiMetadata(after).length)
    throw Error("Some supported AI metadata remains. No file was saved.");
  return { file: result, report: capture?.report(before, after, warning) };
}
onmessage = async ({ data }) => {
  try {
    postMessage({ result: await processFile(data) });
  } catch (error) {
    postMessage({
      error:
        error instanceof Error && error.constructor === Error
          ? error.message
          : "Could not finish metadata locally. Try a smaller photo or reload Reframe.",
    });
  }
};
