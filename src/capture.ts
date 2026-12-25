import fields from "./fields.json" with { type: "json" };
import type { Tags, MetadataPolicy, Report } from "./model";

export const metadataLimit = 2 * 1024 * 1024;
export function fileTags(json: string, paths: string[]): Tags[] {
  const files: unknown = JSON.parse(json);
  if (
    !Array.isArray(files) ||
    files.length !== paths.length ||
    files.some((file, i) => file?.SourceFile !== paths[i])
  )
    throw Error("Couldn’t identify which photo the camera details belong to.");
  return files.map((file) => {
    if (
      json.length > metadataLimit &&
      JSON.stringify(file).length > metadataLimit
    )
      throw Error("Metadata exceeds the preview limit.");
    return Object.fromEntries(
      Object.entries(file).filter(
        ([key]) => key.includes(":") && !/^(System|ExifTool):/.test(key),
      ),
    );
  });
}

export type Policy = MetadataPolicy & { location: boolean; clean: boolean };
export const locationField = (tag: string) =>
  /gps|latitude|longitude/i.test(tag) ||
  fields.structured_places.includes(tag) ||
  tag.startsWith("XMP-iptcExt:Location");
function completeFlash(record: unknown, value: unknown) {
  if (!record || typeof record !== "object" || typeof value !== "number")
    return false;
  const flash = record as Tags;
  return (
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 127 &&
    flash.Fired === Boolean(value & 1) &&
    flash.Return !== 1 &&
    flash.Return === ((value >> 1) & 3) &&
    flash.Mode === ((value >> 3) & 3) &&
    flash.Function === Boolean(value & 32) &&
    flash.RedEyeMode === Boolean(value & 64)
  );
}
function compare(key: string, a: unknown, b: unknown) {
  if (b == null) return "failed";
  if (JSON.stringify(a) === JSON.stringify(b)) return "copied";
  if (typeof a === "number" && typeof b === "number") {
    const tolerance =
      key === "GPS:GPSAltitude"
        ? 0.1
        : /GPS(Latitude|Longitude)$/.test(key)
          ? 1e-6
          : 1e-9;
    if (Math.abs(a - b) <= tolerance) return "equivalent";
  }
  const normalized = (v: unknown) =>
    JSON.stringify(Array.isArray(v) ? v : [v]).normalize();
  return normalized(a) === normalized(b) ? "equivalent" : "failed";
}
export function transfer(tags: Tags, p: Policy, format: string) {
  const sources: Record<string, string> = {},
    conflicts = new Set<string>(),
    unsupported = new Set<string>();
  const allowed = new Set([
    ...fields.equipment,
    ...(p.descriptive ? fields.descriptions : []),
    ...(p.identifiers ? fields.identifiers : []),
    ...(p.location ? fields.places : []),
  ]);
  const has = (k: string) => Object.hasOwn(tags, k);
  const coordinate = (key: string, lower: number, upper: number) => {
    const n = tags[key];
    return typeof n === "number" && n >= lower && n <= upper;
  };
  const gps =
    coordinate("GPS:GPSLatitude", 0, 90) &&
    coordinate("GPS:GPSLongitude", 0, 180) &&
    ["N", "S"].includes(String(tags["GPS:GPSLatitudeRef"])) &&
    ["E", "W"].includes(String(tags["GPS:GPSLongitudeRef"]));
  const xmp =
    coordinate("XMP-exif:GPSLatitude", -90, 90) &&
    coordinate("XMP-exif:GPSLongitude", -180, 180);
  if (p.location) {
    for (const k of fields.gps.filter(has)) {
      if (
        gps &&
        !fields.gps_pairs.some((pair) => pair.includes(k) && !pair.every(has))
      )
        allowed.add(k);
      else unsupported.add(k);
    }
    if (!gps)
      for (const k of fields.xmp_coordinates.filter(has))
        (xmp ? allowed : unsupported).add(k);
  }
  const clocks = [
    ["Original", "DateTimeOriginal"],
    ["Digitized", "CreateDate"],
  ];
  for (const [suffix, clock] of clocks)
    if (!has("ExifIFD:" + clock))
      for (const kind of ["OffsetTime", "SubSecTime"])
        allowed.delete("ExifIFD:" + kind + suffix);
  const date = "ExifIFD:DateTimeOriginal",
    other = "XMP-exif:DateTimeOriginal";
  if (has(date) && has(other)) {
    allowed.delete(other);
    if (tags[date] !== tags[other]) conflicts.add(other);
  }
  for (const [k, alternates] of Object.entries(fields.credits)) {
    const best = alternates.find(has);
    if (
      allowed.has(k) &&
      has(k) &&
      best &&
      compare(k, tags[k], tags[best]) === "failed"
    ) {
      allowed.delete(k);
      conflicts.add(k);
    }
  }
  for (const k of allowed) if (has(k)) sources[k] = k;
  for (const [dst, aliases] of Object.entries(fields.aliases))
    if (allowed.has(dst))
      for (const src of aliases.filter(has)) {
        const value = tags[src];
        if (
          src === "Composite:Flash" &&
          !completeFlash(tags["XMP-exif:Flash"], value)
        ) {
          unsupported.add(src);
        } else if (sources[dst]) {
          if (compare(dst, tags[sources[dst]], value) === "failed")
            conflicts.add(src);
        } else if (
          typeof value === "string" ||
          (typeof value === "number" && !/^(Canon|Nikon):/.test(src)) ||
          (src === "XMP-exif:ISO" &&
            Array.isArray(value) &&
            value.length === 1 &&
            Number.isInteger(value[0]))
        )
          sources[dst] = src;
        else unsupported.add(src);
      }
  for (const [k, dst] of Object.entries(fields.iptc)) {
    if (!has(k) || !allowed.has(dst)) continue;
    if (has(dst) && compare(k, tags[k], tags[dst]) === "failed")
      conflicts.add(k);
    else if (format === "jpg") sources[k] = k;
    else if (!has(dst)) sources[dst] = k;
  }
  const remove: string[] = [];
  if (sources["ExifIFD:Flash"]) remove.push("XMP-exif:Flash");
  if (p.clean || !p.location || gps || xmp)
    remove.push(
      "GPS:all",
      "XMP-exif:GPS*",
      "XMP-iptcExt:Location*",
      ...fields.structured_places,
    );
  if (p.clean || !p.location) remove.push("MakerNotes", "IFD1:all");
  if (p.clean) remove.push(...fields.clean_ids);
  for (const [suffix, clock] of clocks)
    if (sources["ExifIFD:" + clock])
      for (const kind of ["OffsetTime", "SubSecTime"]) {
        const key = "ExifIFD:" + kind + suffix;
        if (!sources[key]) remove.push(key);
      }
  if (sources[date]) remove.push(other);
  else if (sources[other])
    remove.push(
      date,
      "ExifIFD:OffsetTimeOriginal",
      "ExifIFD:SubSecTimeOriginal",
    );
  const entries = Object.entries(sources);
  if (!p.clean && !entries.length)
    throw Error(
      "No eligible capture fields. Choose another original or save without its data.",
    );
  const args = remove.map((k) => "-" + k + "=");
  if (!p.clean)
    args.push(
      "-TagsFromFile",
      "/original",
      ...entries.map(
        ([dst, src]) => "-" + dst + (dst === src ? "" : "<" + src),
      ),
    );
  function report(
    before: Tags,
    after: Tags,
    warning?: Report["warning"],
  ): Report {
    const keys = Object.keys(after);
    if ((p.clean || !p.location) && keys.some(locationField))
      throw Error("Location remains. Export a fresh PNG instead.");
    if (p.clean && keys.some((k) => fields.clean_ids.includes(k)))
      throw Error("Some device identifiers remain.");
    const results = Object.fromEntries(
      entries.map(([dst, src]) => [dst, compare(dst, tags[src], after[dst])]),
    );
    const used = new Set([
      ...Object.values(sources),
      ...unsupported,
      ...conflicts,
    ]);
    return {
      fields: results,
      values: Object.fromEntries(entries.map(([k]) => [k, after[k]])),
      sourceValues: Object.fromEntries([...used].map((k) => [k, tags[k]])),
      sources: Object.fromEntries(entries.filter(([dst, src]) => dst !== src)),
      status:
        warning || unsupported.size || Object.values(results).includes("failed")
          ? "partial"
          : "verified",
      warning,
      removed: Object.keys(before).filter((k) => !Object.hasOwn(after, k)),
      excluded: fields.all_fields.filter((k) => has(k) && !used.has(k)),
      unsupported: [...unsupported],
      conflicts: [...conflicts],
    };
  }
  return { args, report };
}
