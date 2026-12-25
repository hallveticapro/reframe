import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { zipSync, unzipSync, strFromU8 } from "fflate";
import exifr from "exifr";
import { render, analyze, decode } from "./engine";
import "./style.css";
import { fingerprint, suggest } from "./similarity";
type Tags = Record<string, unknown>;
type Photo = {
  reading?: boolean;
  fingerprint?: boolean[];
  file: File;
  url: string;
  tags: Tags;
};
type Row = Photo & {
  original?: Photo;
  w?: number;
  h?: number;
  format?: string;
  containers?: number;
  hint?: boolean;
  status: string;
  error?: boolean;
  result?: File;
  local?: File;
  report?: Tags;
  final?: Tags;
};
const defaults = {
  scale: 3,
  format: "image/png",
  quality: 95,
  location: true,
  naming: false,
  theme: "System",
};
const stem = (f: File) =>
  f.name
    .replace(/\.[^.]+$/, "")
    .replace(/[\\/]/g, "_")
    .replace(/^\.+/, "_");
const key = (f: File) =>
  stem(f)
    .normalize()
    .toLowerCase()
    .replace(/[_ -](edited|retouched)$/, "");
const size = (b: Blob) =>
  b.size < 1024 * 1024
    ? Math.ceil(b.size / 1024) + " KB"
    : (b.size / 1048576).toFixed(1) + " MB";
function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function metadata(f: Blob) {
  return (
    (await exifr
      .parse(f, { xmp: true, iptc: true, reviveValues: false })
      .catch(() => null)) || {}
  );
}
async function originalMetadata(file: File): Promise<Tags> {
  const tags = await metadata(file);
  if (tags.Make || tags.Model || tags.DateTimeOriginal) return tags;
  try {
    const capture = await exifr.parse(await file.arrayBuffer(), {
      reviveValues: false,
    });
    return { ...tags, ...capture };
  } catch {
    return tags;
  }
}

function OriginalSummary({ photo }: { photo: Photo }) {
  const {
    Make,
    Model,
    LensModel,
    DateTimeOriginal,
    CreateDate,
    latitude,
    longitude,
  } = photo.tags;
  const details = [
    Model || Make,
    LensModel,
    DateTimeOriginal || CreateDate,
    latitude != null && longitude != null ? "Location available" : null,
  ].filter(Boolean);
  return (
    <div aria-live="polite">
      {photo.reading
        ? "Reading original metadata…"
        : details.length
          ? details.join(" · ")
          : Object.keys(photo.tags).length
            ? "Metadata available in comparison"
            : "No metadata visible in this browser. Reframe will check the original on the server when you process."}
    </div>
  );
}
async function api(
  path: string,
  files: Record<string, Blob>,
  policy: Tags,
  signal: AbortSignal,
) {
  if (
    location.hostname === "reframe.ahall.dev" &&
    Object.values(files).reduce((n, f) => n + f.size, 0) > 95 * 1048576
  )
    throw Error(
      "Combined upload exceeds 95 MiB. Reduce scale or export locally.",
    );
  const form = new FormData();
  for (const [k, v] of Object.entries(files)) form.append(k, v, "photo");
  form.append("policy", JSON.stringify(policy));
  const r = await fetch("/api/" + path, { method: "POST", body: form, signal });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.action ||
        "Server unavailable. Check sign-in and upload limits.",
    );
  return r;
}
function Preview({ row }: { row: Row }) {
  const [zoom, Z] = useState(0),
    [split, S] = useState(50),
    [url, U] = useState("");
  useEffect(() => {
    if (!row.result) {
      U("");
      return;
    }
    const u = URL.createObjectURL(row.result);
    U(u);
    return () => URL.revokeObjectURL(u);
  }, [row.result]);
  return (
    <>
      <div className="viewport">
        <div
          className="pair"
          style={{
            width: zoom ? Math.round((row.w || 1) * zoom) + "px" : "100%",
          }}
        >
          <img src={row.url} alt="Edited" />
          {url && (
            <img
              className="over"
              style={{ clipPath: "inset(0 0 0 " + split + "%)" }}
              src={url}
              alt="Finished"
            />
          )}
        </div>
      </div>
      <div className="line">
        <button onClick={() => Z(0)}>Fit</button>
        <button onClick={() => Z(1)}>100%</button>
        <button onClick={() => Z((zoom || 1) * 1.5)}>+</button>
        {url && (
          <>
            Before
            <input
              aria-label="Comparison"
              type="range"
              value={split}
              onChange={(e) => S(+e.target.value)}
            />
            After
          </>
        )}
      </div>
    </>
  );
}
function App() {
  const [rows, R] = useState<Row[]>([]),
    [donors, D] = useState<Photo[]>([]),
    [index, I] = useState(0),
    [previewUrl, setPreviewUrl] = useState(""),
    [prefs, P] = useState(() => {
      try {
        return {
          ...defaults,
          ...JSON.parse(localStorage.reframe || "{}"),
        } as typeof defaults;
      } catch {
        return defaults;
      }
    }),
    [mode, M] = useState("Finish"),
    [busy, B] = useState(false),
    [ids, A] = useState(false),
    [desc, H] = useState(true),
    [msg, T] = useState("");
  const edit = useRef<HTMLInputElement>(null),
    orig = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    controller = useRef(new AbortController());
  const row = rows[index],
    rendering = mode === "Finish" || mode === "Upscale only",
    restore = mode === "Finish" || mode === "Restore only",
    clean = mode === "Clean only";
  const refresh = () => R((r) => [...r]);
  const invalidate = (r: Row) => {
    r.result = r.report = r.local = r.final = undefined;
    if (r.w) {
      r.status = "Ready";
      r.error = false;
    }
  };
  function reset() {
    rows.forEach(invalidate);
    refresh();
    T("");
  }
  function settings(ch: Partial<typeof defaults>) {
    P({ ...prefs, ...ch });
    if (!ch.theme) reset();
  }
  useEffect(() => {
    try {
      localStorage.reframe = JSON.stringify(prefs);
    } catch {}
    document.documentElement.dataset.theme =
      prefs.theme === "System"
        ? matchMedia("(prefers-color-scheme: dark)").matches
          ? "Dark"
          : "Light"
        : prefs.theme;
  }, [prefs]);
  useEffect(() => {
    const fn = (e: ClipboardEvent) => {
      if (!busy && e.clipboardData?.files.length)
        add(e.clipboardData.files, false);
    };
    window.addEventListener("paste", fn);
    return () => window.removeEventListener("paste", fn);
  });
  function assign(r: Row, p?: Photo) {
    invalidate(r);
    r.original = p;
    refresh();
  }
  async function add(list: FileList, donor: boolean) {
    if (busy || !list.length) return;
    const files = Array.from(list);
    if (files.some((f) => f.size > (donor ? 64 : 192) * 1048576)) {
      T("Photo too large for this slot.");
      return;
    }
    const photos: Photo[] = files.map((file) => ({
      file,
      url: URL.createObjectURL(file),
      tags: {} as Tags,
      reading: donor,
    }));
    const newRows: Row[] = donor
      ? []
      : photos.map((p) => ({ ...p, status: "Inspecting" }));
    const all = [...rows, ...newRows],
      pool = donor ? [...donors, ...photos] : donors;
    if (donor) {
      D(pool);
      setPreviewUrl(photos[0].url);
    } else I(rows.length);
    for (const r of all) {
      if (r.original || (!donor && !newRows.includes(r))) continue;
      if (r.result && !(donor && all.length === 1 && pool.length === 1))
        continue;
      const matches = pool.filter((p) => key(p.file) === key(r.file));
      const p =
        all.length === 1 && pool.length === 1 && (donor || !rows.length)
          ? pool[0]
          : matches.length === 1 &&
              all.filter((a) => key(a.file) === key(r.file)).length === 1
            ? matches[0]
            : undefined;
      if (p && !all.some((a) => a.original === p)) {
        if (r.result) invalidate(r);
        r.original = p;
      }
    }
    R(all);
    T("");
    for (const r of newRows)
      try {
        const info = await analyze(r.file),
          im = await decode(r.file);
        Object.assign(r, info, {
          w: im.width,
          h: im.height,
          tags: await metadata(r.file),
          fingerprint: await fingerprint(im).catch(() => undefined),
          status: "Ready",
        });
      } catch (e) {
        r.status = String(e);
        r.error = true;
      } finally {
        refresh();
      }
    if (donor)
      for (const p of photos) {
        p.tags = await originalMetadata(p.file);
        p.reading = false;
        refresh();
        if (all.length > 1 || pool.length > 1)
          p.fingerprint = await analyze(p.file)
            .then(() => fingerprint(p.file))
            .catch(() => undefined);
        refresh();
      }
  }
  function clear() {
    for (const p of [...rows, ...donors]) URL.revokeObjectURL(p.url);
    R([]);
    D([]);
    I(0);
    T("");
  }
  async function processRows(queue: Row[]) {
    B(true);
    T("");
    controller.current = new AbortController();
    const { signal } = controller.current;
    const names = new Set(
      rows.flatMap((r) => (r.result ? [r.result.name] : [])),
    );
    for (const r of queue) {
      if (signal.aborted) break;
      if (!r.w || !r.h || r.result) continue;
      const stage = (s: string) => {
        signal.throwIfAborted();
        r.status = s;
        refresh();
      };
      try {
        r.error = false;
        stage("Inspecting");
        if (
          r.containers ||
          r.hint ||
          Object.keys(r.tags).some((k) =>
            /DigitalSourceType|AIInfo|Generative/i.test(k),
          )
        )
          throw Error(
            "Possible provenance or disclosure detected. Keep this file intact. Use Inspect.",
          );
        const d = restore ? r.original : undefined;
        if (!d && mode === "Restore only")
          throw Error("Choose an original for Restore only.");
        let blob: Blob = r.file;
        if (rendering) {
          stage("Rendering");
          blob = await render(r.file, prefs.scale, prefs.format, prefs.quality);
        }
        stage("Verifying image");
        const info = await analyze(blob),
          im = await decode(blob);
        const factor = rendering ? prefs.scale : 1;
        if (
          im.width !== Math.round(r.w * factor) ||
          im.height !== Math.round(r.h * factor) ||
          info.containers
        )
          throw Error("Unexpected output dimensions or container");
        const base = stem(prefs.naming && d ? d.file : r.file) + "_optimized";
        let name = base + "." + info.format,
          i = 2;
        while (names.has(name)) name = base + "-" + i++ + "." + info.format;
        const wrap = (b: Blob) =>
          new File([b], name, {
            type: "image/" + (info.format === "jpg" ? "jpeg" : info.format),
          });
        if (d || clean) {
          stage(clean ? "Cleaning" : "Restoring");
          if (rendering) r.local = wrap(blob);
          const files: Record<string, Blob> = { target: blob };
          if (d) files.original = d.file;
          const response = await api(
            clean ? "clean" : "restore",
            files,
            {
              location: prefs.location,
              identifiers: ids,
              descriptive: desc,
              clean,
            },
            signal,
          );
          const zip = unzipSync(new Uint8Array(await response.arrayBuffer()));
          r.report = JSON.parse(strFromU8(zip["report.json"]));
          blob = new Blob([new Uint8Array(zip["image." + info.format])]);
          stage("Verifying metadata");
          const final = await analyze(blob),
            out = await decode(blob);
          if (
            final.format !== info.format ||
            final.containers ||
            out.width !== im.width ||
            out.height !== im.height
          )
            throw Error("Restoration integrity check failed");
        }
        r.report = {
          ...r.report,
          containers: {
            edited: r.containers,
            rendered: rendering ? info.containers : null,
            privacyCleanup: clean ? 0 : null,
            final: 0,
          },
          restoration: d
            ? "Reviewed"
            : clean
              ? "Not requested"
              : "Skipped · no original supplied",
        };
        r.final = await metadata(blob);
        stage(
          r.report?.status === "partial"
            ? "Partial · check metadata"
            : "Ready to save",
        );
        r.result = wrap(blob);
        names.add(name);
        r.local = undefined;
        if (rows.length === 1 && r.report?.status !== "partial")
          save(r.result, name);
      } catch (e) {
        r.error = true;
        r.status = signal.aborted ? "Cancelled" : String(e);
      }
      refresh();
    }
    B(false);
  }
  async function snapshot(p: Photo) {
    B(true);
    try {
      const r = await api(
        "inspect",
        { original: p.file },
        {},
        new AbortController().signal,
      );
      save(await r.blob(), "private-metadata.json");
    } catch (e) {
      T(String(e));
    } finally {
      B(false);
    }
  }
  const finished = rows.flatMap((r) => (r.result ? [r.result] : []));
  async function archive() {
    const entries: Record<string, Uint8Array> = Object.create(null);
    for (const f of finished)
      entries[f.name] = new Uint8Array(await f.arrayBuffer());
    save(
      new Blob([new Uint8Array(zipSync(entries, { level: 0 }))]),
      "Reframe.zip",
    );
  }
  const slot = (donor: boolean) => ({
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      add(e.dataTransfer.files, donor);
    },
  });
  const candidate =
    row && !row.original
      ? suggest<Photo>(
          row,
          donors.filter((p) => !rows.some((r) => r.original === p)),
        )
      : undefined;
  const d = row
      ? row.original
      : restore || mode === "Inspect"
        ? donors.find((p) => p.url === previewUrl) || donors[0]
        : undefined,
    server = clean || (restore && rows.some((r) => r.original)),
    columns = [d?.tags, row?.tags, row?.final];
  return (
    <>
      <header>
        <div className="brand">
          <svg width="34" aria-hidden="true" viewBox="0 0 48 48">
            <rect width="48" height="48" rx="13" fill="var(--accent)" />
            <path
              d="M10 25V11h14m14 12v14H24M17 31l14-14m-10 0h10v10"
              fill="none"
              stroke="var(--ink)"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </svg>
          Reframe
        </div>
        <nav>
          <span className="tools">Tools</span>
          <select
            aria-label="Tools"
            disabled={busy}
            value={mode}
            onChange={(e) => {
              M(e.target.value);
              reset();
            }}
          >
            {[
              "Finish",
              "Upscale only",
              "Clean only",
              "Restore only",
              "Inspect",
            ].map((m) => (
              <option key={m} value={m}>
                {m === "Finish" ? "Finish" : m}
              </option>
            ))}
          </select>
          <button disabled={busy} onClick={() => dialog.current?.showModal()}>
            Settings
          </button>
        </nav>
      </header>
      <main>
        <div className="title">
          <h1>{mode === "Finish" ? "Finish photos" : mode}</h1>
          <small>{server ? "Private server step" : "Browser only"}</small>
        </div>
        <input
          hidden
          ref={edit}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            if (e.target.files) add(e.target.files, false);
            e.target.value = "";
          }}
        />
        <input
          hidden
          ref={orig}
          type="file"
          multiple
          accept="image/*,image/heic,image/heif,.heic,.heif,.tiff"
          onChange={(e) => {
            if (e.target.files) add(e.target.files, true);
            e.target.value = "";
          }}
        />
        <div className="workspace">
          <section>
            <div className="stage" {...slot(false)}>
              {!row ? (
                <button className="empty" onClick={() => edit.current?.click()}>
                  <svg
                    width="160"
                    height="140"
                    viewBox="0 0 160 140"
                    fill="none"
                    aria-hidden
                  >
                    <g stroke="currentColor" strokeWidth="1.6">
                      <rect
                        x="21"
                        y="29"
                        width="105"
                        height="83"
                        rx="10"
                        transform="rotate(-13 73 70)"
                        opacity=".4"
                      />
                      <g transform="rotate(7 85 72)">
                        <rect
                          x="34"
                          y="28"
                          width="109"
                          height="85"
                          rx="10"
                          fill="var(--panel)"
                        />
                        <circle cx="64" cy="52" r="9" />
                        <path d="M35 94L65 72L81 83L108 55L143 91M35 103L65 81L81 92L108 64L142 100" />
                      </g>
                    </g>
                    <circle cx="127" cy="104" r="20" fill="var(--accent)" />
                    <path
                      d="M117 104h20m-10-10v20"
                      stroke="var(--ink)"
                      strokeWidth="2.5"
                    />
                  </svg>
                  <strong>Add edited photos</strong>
                  <span>Drop here, paste or choose from your device</span>
                  <b>Choose photos</b>
                  <small>PNG · JPEG · WebP</small>
                </button>
              ) : (
                <>
                  {row.w && <Preview key={row.url} row={row} />}
                  <div className="info">
                    {row.file.name} · {size(row.file)}{" "}
                    {row.w && (
                      <>
                        {row.format?.toUpperCase()} · {row.w} × {row.h}{" "}
                        {rendering && (
                          <>
                            → {Math.round(row.w * prefs.scale)} ×{" "}
                            {Math.round(row.h! * prefs.scale)} ·{" "}
                            {Math.ceil(
                              (row.w * row.h! * prefs.scale ** 2 * 16) /
                                1048576,
                            )}{" "}
                            MiB textures
                          </>
                        )}
                      </>
                    )}
                  </div>
                  <div className="line">
                    <button
                      disabled={busy}
                      onClick={() => edit.current?.click()}
                    >
                      + Add photos
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        URL.revokeObjectURL(row.url);
                        if (row.original) {
                          URL.revokeObjectURL(row.original.url);
                          D(donors.filter((p) => p !== row.original));
                        }
                        R(rows.filter((r) => r !== row));
                        I(0);
                      }}
                    >
                      Remove
                    </button>
                    <button disabled={busy} onClick={clear}>
                      Clear all
                    </button>
                  </div>
                </>
              )}
            </div>
            {rows.map((r, i) => (
              <button
                key={r.url}
                className={"item " + (row === r ? "active" : "")}
                onClick={() => I(i)}
              >
                <span>{r.file.name}</span>
                <span aria-live="polite">{r.status}</span>
              </button>
            ))}
            {(row || d) && (
              <details
                open={mode === "Inspect" || row?.report?.status === "partial"}
              >
                <summary>
                  Metadata comparison
                  {d &&
                    (d.reading
                      ? " · Reading original…"
                      : " · Original selected")}
                </summary>
                {d && <p>Original · {d.file.name}</p>}
                {d && !Object.keys(d.tags).length && (
                  <OriginalSummary photo={d} />
                )}
                {row?.containers !== undefined && (
                  <p>
                    {row.containers} matching containers · Signature hint{" "}
                    {row.hint ? "present" : "absent"}
                    {row.result && " · Final verified, no matching containers"}
                  </p>
                )}
                <table>
                  <thead>
                    <tr>
                      {["Field", "Original", "Edited", "Finished"].map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ...new Set(columns.flatMap((c) => Object.keys(c || {}))),
                    ].map((k) => (
                      <tr key={k}>
                        <td>{k}</td>
                        {columns.map((c, i) => (
                          <td key={i}>{String(c?.[k] ?? "–").slice(0, 200)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <pre>{JSON.stringify(row?.report, null, 2)}</pre>
              </details>
            )}
          </section>
          <aside>
            {(restore || mode === "Inspect") && (
              <div className="card" {...slot(true)}>
                <h2>
                  Original photo{" "}
                  <small>
                    {mode === "Restore only" ? "Required" : "Optional"}
                  </small>
                </h2>
                <p>
                  Add an iPhone HEIC or another camera original to restore the
                  date, camera settings and location.
                </p>
                <button
                  className="donor"
                  disabled={busy}
                  onClick={() => orig.current?.click()}
                >
                  ＋　Add original
                </button>
                {donors.length > 0 && (
                  <>
                    <select
                      aria-label={row ? "Pair original" : "Preview original"}
                      disabled={busy}
                      value={d?.url || ""}
                      onChange={(e) =>
                        !row
                          ? setPreviewUrl(e.target.value)
                          : assign(
                              row,
                              donors.find((p) => p.url === e.target.value),
                            )
                      }
                    >
                      {row && <option value="">No original</option>}
                      {donors.map((p) => (
                        <option
                          key={p.url}
                          value={p.url}
                          disabled={rows.some(
                            (r) => r !== row && r.original === p,
                          )}
                        >
                          {p.file.name}
                        </option>
                      ))}
                    </select>
                    {candidate && (
                      <div>
                        <p>Possible match · {candidate.file.name}</p>
                        <div className="line">
                          <img
                            width="110"
                            src={row.url}
                            alt="Edited candidate"
                          />
                          <img
                            width="110"
                            src={candidate.url}
                            alt="Original candidate"
                          />
                        </div>
                        <button
                          disabled={busy}
                          onClick={() => assign(row, candidate)}
                        >
                          Confirm pair
                        </button>
                      </div>
                    )}
                    {d && (
                      <>
                        <div className="line">
                          <img
                            key={d.url}
                            width="60"
                            src={d.url}
                            alt="Original"
                            onError={(e) => (e.currentTarget.hidden = true)}
                          />
                          <OriginalSummary photo={d} />
                        </div>
                        {!row && (
                          <p>
                            Original ready. Add your edited photo to continue.
                          </p>
                        )}
                        <label>
                          <input
                            type="checkbox"
                            checked={prefs.location}
                            disabled={busy}
                            onChange={(e) =>
                              settings({ location: e.target.checked })
                            }
                          />
                          {prefs.location
                            ? "Includes precise location if available"
                            : "Location excluded"}
                        </label>
                        <p>
                          For missing data, choose the unmodified original in
                          Files.
                        </p>
                      </>
                    )}
                    <button
                      disabled={busy}
                      onClick={() => {
                        donors.forEach((p) => URL.revokeObjectURL(p.url));
                        D([]);
                        rows.forEach((r) => assign(r));
                      }}
                    >
                      Remove originals
                    </button>
                  </>
                )}
              </div>
            )}
            {rendering && (
              <div className="card">
                <h2>
                  Upscale <em>{prefs.scale}×</em>
                </h2>
                <div className="scales">
                  {[2, 3, 4].map((s) => (
                    <button
                      disabled={busy}
                      className={prefs.scale === s ? "selected" : ""}
                      key={s}
                      onClick={() => settings({ scale: s })}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
                <label>
                  Output
                  <select
                    disabled={busy}
                    value={prefs.format}
                    onChange={(e) => settings({ format: e.target.value })}
                  >
                    <option value="image/png">PNG</option>
                    <option value="image/jpeg">JPEG</option>
                    <option value="image/webp">WebP</option>
                  </select>
                </label>
                <details>
                  <summary>Advanced</summary>
                  <label>
                    Scale
                    <input
                      type="range"
                      min="1"
                      max="10"
                      step=".5"
                      disabled={busy}
                      value={prefs.scale}
                      onChange={(e) => settings({ scale: +e.target.value })}
                    />
                  </label>
                  {prefs.format !== "image/png" && (
                    <label>
                      Quality {prefs.quality}
                      <input
                        type="range"
                        min="1"
                        max="100"
                        disabled={busy}
                        value={prefs.quality}
                        onChange={(e) => settings({ quality: +e.target.value })}
                      />
                    </label>
                  )}
                  <p>
                    Anime4K · No denoising. Canvas exports 8-bit SDR and can
                    discard HDR, wide color and metadata.
                  </p>
                </details>
              </div>
            )}
            {clean && (
              <p>
                Remove standard GPS, camera serials, MakerNotes and thumbnails.
                Text and landmarks may still reveal location.
              </p>
            )}
            {row && !d && restore && <p>Skipped · no original supplied</p>}
            {server && (
              <p>
                {clean ? "Targets" : "Paired outputs and originals"} go to your
                Unraid server on Process. Temporary files are deleted after
                processing.
              </p>
            )}
            {rows.length > 1 && (
              <p>
                {rows.length} photos · {rows.filter((r) => r.original).length}{" "}
                paired · {finished.length} finished
              </p>
            )}
            <div role="status">{msg || (row?.error && row.status)}</div>
            {mode !== "Inspect" && (
              <div className="action">
                <button
                  className="primary"
                  disabled={
                    !busy &&
                    (rows.some((r) => r.status === "Inspecting") ||
                      !rows.some((r) => r.w && !r.result))
                  }
                  onClick={() =>
                    busy ? controller.current.abort() : processRows(rows)
                  }
                >
                  {busy
                    ? "Cancel"
                    : row?.local
                      ? "Retry restoration"
                      : rows.length > 1
                        ? "Process batch"
                        : "Process & Download"}
                  　↓
                </button>
              </div>
            )}
            {row?.local && !busy && (
              <button onClick={() => save(row.local!, row.local!.name)}>
                Save without original data
              </button>
            )}
            {row?.result && (
              <>
                <button
                  className="donor"
                  onClick={() => save(row.result!, row.result!.name)}
                >
                  Save image · {size(row.result)}
                </button>
                {navigator.canShare?.({ files: [row.result] }) && (
                  <button
                    onClick={() =>
                      navigator.share({ files: [row.result!] }).catch(() => {})
                    }
                  >
                    Share
                  </button>
                )}
              </>
            )}
            {finished.length > 1 &&
              (finished.reduce((n, f) => n + f.size, 0) < 100 * 1048576 ? (
                <button className="donor" onClick={archive}>
                  Download ZIP
                </button>
              ) : (
                <p>Large batch. Save images individually.</p>
              ))}
            {mode === "Inspect" && (d || row) && (
              <button
                className="donor"
                disabled={busy}
                onClick={() => snapshot(d || row)}
              >
                Send {d ? "original" : "edited photo"} to Unraid for private
                JSON
              </button>
            )}
          </aside>
        </div>
      </main>
      <dialog ref={dialog}>
        <h2>
          Settings<button onClick={() => dialog.current?.close()}>Close</button>
        </h2>
        <label>
          Theme
          <select
            value={prefs.theme}
            onChange={(e) => settings({ theme: e.target.value })}
          >
            {["System", "Light", "Dark"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        {[
          [
            prefs.location,
            "Include location",
            () => settings({ location: !prefs.location }),
          ],
          [
            prefs.naming,
            "Use original filename",
            () => settings({ naming: !prefs.naming }),
          ],
          [
            ids,
            "Include device identifiers",
            () => {
              A(!ids);
              reset();
            },
          ],
          [
            desc,
            "Copy descriptions and rights",
            () => {
              H(!desc);
              reset();
            },
          ],
        ].map(([v, l, f]) => (
          <label key={String(l)}>
            {String(l)}
            <input
              type="checkbox"
              checked={Boolean(v)}
              onChange={f as () => void}
            />
          </label>
        ))}
        <p>
          60 MP output · 64 MiB originals · 192 MiB edited · Proxied uploads
          limited to 95 MiB combined. Free text can reveal location.
        </p>
        <button
          onClick={() => {
            A(false);
            H(true);
            P(defaults);
            reset();
          }}
        >
          Reset defaults
        </button>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
