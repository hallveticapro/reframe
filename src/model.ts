export const modes = {
  Finish: [
    "Finish photos",
    "Upscale edits and restore optional camera details.",
  ],
  Upscale: ["Upscale only", "Enlarge photos on this device. Ignore originals."],
  Restore: ["Restore only", "Copy capture details without re-encoding pixels."],
  Clean: ["Clean only", "Remove location and device IDs without resizing."],
  Inspect: ["Inspect", "Read and compare photo metadata without exporting."],
} as const;
export type Mode = keyof typeof modes;
export const scalable = (mode: Mode) => mode === "Finish" || mode === "Upscale";
export const usesRenderer = (mode: Mode, scale: number) =>
  mode === "Upscale" || (mode === "Finish" && scale !== 1);
export const restores = (mode: Mode) => mode === "Finish" || mode === "Restore";
export const formats = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
} as const;
export type Format = keyof typeof formats;
export type RenderOptions = {
  scale: number;
  format: Format;
  quality: number;
};
export const sameRender = (a: RenderOptions, b: RenderOptions) =>
  a.scale === b.scale &&
  a.format === b.format &&
  (a.format === "image/png" || a.quality === b.quality);

export type Preferences = RenderOptions & {
  location: boolean;
  naming: boolean;
  shortcuts: boolean;
  theme: "Light" | "Dark" | "System";
};
export const defaults: Preferences = {
  scale: 3,
  format: "image/png",
  quality: 95,
  location: true,
  naming: false,
  shortcuts: true,
  theme: "System",
};
export function preferences(stored: string | null): Preferences {
  const prefs = { ...defaults };
  try {
    const p = JSON.parse(stored || "{}");
    if (
      p.scale >= 1 &&
      p.scale <= 10 &&
      typeof p.scale === "number" &&
      Number.isInteger(p.scale * 2)
    )
      prefs.scale = p.scale;
    if (typeof p.format === "string" && Object.hasOwn(formats, p.format))
      prefs.format = p.format;
    if (p.quality >= 1 && p.quality <= 100 && Number.isInteger(p.quality))
      prefs.quality = p.quality;
    if (typeof p.location === "boolean") prefs.location = p.location;
    if (typeof p.naming === "boolean") prefs.naming = p.naming;
    if (typeof p.shortcuts === "boolean") prefs.shortcuts = p.shortcuts;
    if (["Light", "Dark", "System"].includes(p.theme)) prefs.theme = p.theme;
  } catch {}
  return prefs;
}
export type Tags = Record<string, unknown>;
export type MetadataPolicy = { identifiers: boolean; descriptive: boolean };
export const captureDefaults = { identifiers: false, descriptive: true };
export type Scan = {
  tags: Tags;
  w?: number;
  h?: number;
  format?: string;
  containers?: number;
  hint?: boolean;
  profile?: boolean;
  highDepth?: boolean;
  alpha?: boolean;
  thumbnail?: Blob;
  fingerprint?: boolean[];
};
export type Photo = Scan & {
  id: number;
  file: File;
  state: "reading" | "ready" | "invalid";
  problem?: string;
};
export type Report = {
  status: "verified" | "partial";
  fields: Record<string, string>;
  removed: string[];
  excluded?: string[];
  unsupported?: string[];
  conflicts?: string[];
  sources?: Record<string, string>;
  warning?: "layout" | "writer";
  values?: Tags;
  sourceValues?: Tags;
};
export function reviewMessage(report: Report) {
  if (report.warning === "layout")
    return "Reframe moved metadata that some PNG readers miss. Check the details before saving.";
  if (report.warning === "writer")
    return "Reframe couldn’t confirm every metadata change. Check the details before saving.";
  return "Review fields marked failed or unsupported before saving.";
}
export const isTransferred = (status: string) =>
  status === "copied" || status === "equivalent";
export const verifiedFields = (report?: Report) =>
  Object.values(report?.fields || {}).filter(isTransferred).length;
export type Result = Scan & {
  file: File;
  report?: Report;
  restored: boolean;
  rendered: boolean;
  mode: Mode;
  seconds: number;
};
export type Row = Photo & {
  originalId?: number;
  manual?: boolean;
  error?: string;
  local?: File;
  result?: Result;
};
export type Gallery = {
  rows: Row[];
  originals: Photo[];
  selected?: number;
  preview?: number;
  awaitingEdit?: number;
};
export const empty: Gallery = { rows: [], originals: [] };
export const editedTypes =
  "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";
export const originalTypes =
  editedTypes + ",image/heic,image/heif,image/tiff,.heic,.heif,.tif,.tiff";
export const MiB = 1048576;
export const editLimitMiB = 192;
export const bytes = (n: number) =>
  n < 1024
    ? n + " B"
    : n < MiB
      ? Math.ceil(n / 1024) + " KB"
      : (n / MiB).toFixed(1) + " MB";
export const dimensions = (w: number, h: number, scale = 1) =>
  Math.round(w * scale) + " × " + Math.round(h * scale);
export const fileType = (photo: Scan) =>
  photo.format === "jpg"
    ? "JPEG"
    : photo.format === "webp"
      ? "WebP"
      : photo.format?.toUpperCase() || "";
export const hasLocation = (tags: Tags) =>
  (tags.latitude != null && tags.longitude != null) ||
  (tags.GPSLatitude != null && tags.GPSLongitude != null);
const stem = (f: File) =>
  f.name
    .replace(/\.[^.]+$/, "")
    .replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, "_")
    .replace(/^\.+/, "_")
    .trim() || "photo";
export const matchKey = (file: File) =>
  stem(file)
    .normalize()
    .toLowerCase()
    .replace(/[_ -](edited|retouched)$/, "");
export function outputName(file: File, extension: string, used: Set<string>) {
  const base = Array.from(stem(file)).slice(0, 55).join("") + "_optimized";
  let suffix = "",
    i = 2;
  while (used.has((base + suffix + "." + extension).normalize().toLowerCase()))
    suffix = "-" + i++;
  return base + suffix + "." + extension;
}
export function invalidate(r: Row, retainRender = false): Row {
  return {
    ...r,
    error: undefined,
    result: undefined,
    local: retainRender ? r.local : undefined,
  };
}
export function pair(row: Row, originalId?: number): Row {
  return { ...invalidate(row), originalId, manual: true };
}
export function autoPair(rows: Row[], originals: Photo[], single: boolean) {
  const taken = new Set(rows.map((r) => r.originalId));
  const unique = (photos: Photo[]) => {
    const index = new Map<string, Photo | null>();
    for (const p of photos) {
      const key = matchKey(p.file);
      index.set(key, index.has(key) ? null : p);
    }
    return index;
  };
  const edits = unique(rows),
    sources = unique(originals);
  return rows.map((r) => {
    if (r.originalId || r.manual || r.state === "invalid") return r;
    const key = matchKey(r.file);
    const source =
      single && rows.length === 1 && originals.length === 1
        ? originals[0]
        : edits.get(key)?.id === r.id
          ? sources.get(key)
          : undefined;
    if (!source || taken.has(source.id) || source.state === "invalid") return r;
    taken.add(source.id);
    return { ...invalidate(r), originalId: source.id };
  });
}
export function addFiles(
  gallery: Gallery,
  photos: Photo[],
  original: boolean,
  replace?: number,
  pairWith?: number,
): Gallery {
  const { rows, originals } = gallery;
  if (replace && !original) {
    const next = rows.map((r) =>
      r.id !== replace
        ? r
        : r.originalId || r.manual
          ? pair(photos[0], r.originalId)
          : photos[0],
    );
    return {
      ...gallery,
      rows: autoPair(next, originals, false),
      selected: photos[0].id,
    };
  }
  if (replace && original) {
    return {
      ...gallery,
      originals: originals.map((p) => (p.id === replace ? photos[0] : p)),
      rows: rows.map((r) =>
        r.originalId === replace ? pair(r, photos[0].id) : r,
      ),
      preview: photos[0].id,
      awaitingEdit: rows.length ? undefined : photos[0].id,
    };
  }
  const pool = original ? [...originals, ...photos] : originals;
  let next = original ? rows : [...rows, ...photos];
  if (photos.length === 1) {
    if (original && pairWith) {
      const key = matchKey(photos[0].file);
      const elsewhere = rows.some(
        (r) => r.id !== pairWith && matchKey(r.file) === key,
      );
      const duplicate = originals.some((p) => matchKey(p.file) === key);
      if (!elsewhere && !duplicate)
        next = rows.map((r) =>
          r.id === pairWith && !r.originalId ? pair(r, photos[0].id) : r,
        );
    } else if (!original && !rows.length) {
      const chosen = gallery.awaitingEdit;
      if (
        chosen &&
        originals.some((p) => p.id === chosen && p.state !== "invalid")
      )
        next = [pair(photos[0], chosen)];
    }
  }
  return {
    rows: autoPair(next, pool, original),
    awaitingEdit:
      original && !rows.length && pool.length === 1 ? pool[0].id : undefined,
    originals: pool,
    preview: original ? photos[0].id : gallery.preview,
    selected: original ? gallery.selected : photos[0].id,
  };
}
export function removePhoto(g: Gallery, id: number): Gallery {
  return removePhotos(g, new Set([id]));
}
export function removePhotos(g: Gallery, ids: ReadonlySet<number>): Gallery {
  const keep = (photo: Photo) => !ids.has(photo.id);
  const originals = g.originals.filter(keep);
  const rows = g.rows
    .filter(keep)
    .map((r) =>
      r.originalId && ids.has(r.originalId)
        ? { ...invalidate(r), originalId: undefined, manual: false }
        : r,
    );
  const removed = (id?: number) => id !== undefined && ids.has(id);
  const index = g.rows.findIndex((r) => r.id === g.selected);
  return {
    rows,
    originals,
    awaitingEdit: removed(g.awaitingEdit) ? undefined : g.awaitingEdit,
    preview: removed(g.preview) ? originals[0]?.id : g.preview,
    selected: removed(g.selected)
      ? (g.rows.slice(index + 1).find(keep) ?? rows.at(-1))?.id
      : g.selected,
  };
}
export function status(row: Row) {
  if (row.state === "reading") return "Reading photo…";
  if (row.problem) return "Invalid file";
  if (row.error)
    return row.error === "Cancelled" ? row.error : "Needs attention";
  if (row.result)
    return row.result.report?.status === "partial"
      ? "Review metadata"
      : "Ready to save";
  return "Ready";
}
export function gpuLimits(gl: WebGLRenderingContext) {
  const max = Math.min(
    gl.getParameter(gl.MAX_TEXTURE_SIZE),
    gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
  );
  const [x, y] = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  return { x: Math.min(x, max), y: Math.min(y, max) };
}
export function maxScale(
  w: number,
  h: number,
  maxPixels: number,
  maxWidth = Infinity,
  maxHeight = Infinity,
) {
  for (let factor = 10; factor >= 1; factor -= 0.5) {
    const x = Math.round(w * factor),
      y = Math.round(h * factor);
    if (x <= maxWidth && y <= maxHeight && x * y <= maxPixels) return factor;
  }
  return 0;
}
