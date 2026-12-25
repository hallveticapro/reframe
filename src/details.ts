import {
  bytes,
  dimensions,
  fileType,
  type Photo,
  type Result,
  type Row,
  type Tags,
} from "./model";

const labels: Record<string, string> = {
  Make: "Camera brand",
  Model: "Camera model",
  LensModel: "Lens",
  LensMake: "Lens brand",
  DateTimeOriginal: "Captured",
  CreateDate: "Created",
  ModifyDate: "Modified",
  OffsetTimeOriginal: "Capture time zone",
  SubSecTimeOriginal: "Capture subseconds",
  ISOSpeedRatings: "ISO",
  FNumber: "Aperture",
  ExposureTime: "Shutter speed",
  FocalLengthIn35mmFormat: "Focal length (35 mm)",
  GPSLatitude: "Latitude",
  GPSLongitude: "Longitude",
  GPSAltitude: "Altitude",
  ISO: "ISO",
  GPSTimeStamp: "GPS time",
  GPSDateStamp: "GPS date",
  GPSAltitudeRef: "Altitude reference",
  GPSLatitudeRef: "Latitude reference",
  GPSLongitudeRef: "Longitude reference",
  GPSHPositioningError: "GPS accuracy",
  ExifImageWidth: "EXIF width",
  ExifImageHeight: "EXIF height",
  ICCProfile: "Color profile",
};
export const isLocation = (key: string) =>
  /gps|longitude|latitude|location|geotag|(?:^|:)(city|state)$|country|sublocation|province/i.test(
    key,
  );
export const isIdentifier = (key: string) =>
  /serial|owner(name)?|uniqueid/i.test(key);
const scalar = (value: unknown) =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
export function camera(tags: Tags) {
  const make = scalar(tags.Make),
    model = scalar(tags.Model);
  return model.toLowerCase().startsWith(make.toLowerCase())
    ? model
    : [make, model].filter(Boolean).join(" ");
}
export function captureTime(tags: Tags) {
  const text = scalar(tags.DateTimeOriginal || tags.CreateDate);
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})/.exec(text);
  if (!match) return text;
  const [, year, month, day, hour, minute] = match;
  const date = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute));
  if (
    date.getUTCFullYear() !== +year ||
    date.getUTCMonth() !== +month - 1 ||
    date.getUTCDate() !== +day ||
    date.getUTCHours() !== +hour ||
    date.getUTCMinutes() !== +minute
  )
    return text;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}
function number(v: number) {
  return Number(v.toFixed(6)).toString();
}
export function textValue(key: string, value: unknown, depth = 0): string {
  if (value == null || depth > 3) return "";
  if (value instanceof Uint8Array) {
    if (
      key.endsWith("Version") &&
      value.length < 12 &&
      value.every((n) => n >= 32 && n <= 126)
    )
      return String.fromCharCode(...value);
    if (key === "GPSVersionID") return Array.from(value).join(".");
    return "Binary data · " + bytes(value.byteLength);
  }
  if (typeof value === "object") {
    if (Array.isArray(value))
      return value
        .slice(0, 20)
        .map((v) => textValue(key, v, depth + 1))
        .filter(Boolean)
        .join(", ");
    return Object.entries(value)
      .slice(0, 12)
      .map(([k, v]) => humanLabel(k) + " " + textValue(k, v, depth + 1))
      .join(" · ")
      .slice(0, 1000);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (key === "ExposureTime" && value > 0) {
      const speed = Math.round(1 / value);
      return (
        (speed >= 2 && Math.abs(value * speed - 1) < 0.01
          ? "1/" + speed
          : number(value)) + " s"
      );
    }
    if (key === "FNumber") return "ƒ/" + number(value);
    if (key === "FocalLength" || key === "FocalLengthIn35mmFormat")
      return number(value) + " mm";
    if (key === "GPSAltitude" || key === "GPSHPositioningError")
      return number(value) + " m";
    if (key === "GPSAltitudeRef")
      return value === 1 ? "Below sea level" : "Above sea level";
    if (key === "Orientation")
      return (
        [
          "",
          "Upright",
          "Mirrored",
          "180°",
          "Mirrored vertically",
          "Transposed",
          "90° clockwise",
          "Transverse",
          "90° counterclockwise",
        ][value] || String(value)
      );
    if (key === "ColorSpace")
      return value === 1
        ? "sRGB"
        : value === 65535
          ? "Uncalibrated"
          : String(value);
    return number(value);
  }
  return String(value).trim().slice(0, 2048);
}
export function exposure(tags: Tags) {
  return ["FocalLength", "FNumber", "ExposureTime", "ISO"]
    .map((k) => {
      const value = textValue(k, tags[k]);
      return value && k === "ISO" ? "ISO " + value : value;
    })
    .filter(Boolean)
    .join("  ·  ");
}
export function humanLabel(key: string) {
  return Object.hasOwn(labels, key)
    ? labels[key]
    : key
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
        .replace(/[-_]/g, " ");
}
const groups = {
  Capture: [
    "DateTimeOriginal",
    "Model",
    "Make",
    "LensModel",
    "LensMake",
    "LensInfo",
    "FNumber",
    "ExposureTime",
    "ISO",
    "FocalLength",
    "FocalLengthIn35mmFormat",
    "OffsetTimeOriginal",
    "SubSecTimeOriginal",
    "CreateDate",
    "Flash",
    "WhiteBalance",
    "ExposureMode",
    "ExposureProgram",
    "ExposureCompensation",
    "ApertureValue",
    "ShutterSpeedValue",
    "MeteringMode",
    "SceneCaptureType",
    "SubjectDistance",
    "DigitalZoomRatio",
  ],
  Location: [
    "GPSLatitude",
    "GPSLatitudeRef",
    "GPSLongitude",
    "GPSLongitudeRef",
    "GPSAltitude",
    "GPSAltitudeRef",
  ],
  Credits: [
    "Artist",
    "Creator",
    "Copyright",
    "Rights",
    "Title",
    "Caption",
    "Subject",
    "ImageDescription",
    "Description",
    "Keywords",
    "Rating",
  ],
  File: [
    "Name",
    "Format",
    "Dimensions",
    "Size",
    "Color profile",
    "Content signals",
  ],
  "Other details": [] as string[],
};
function display(photo: Photo | Result | undefined) {
  if (!photo) return {};
  const out: Record<string, string> = {
    Name: photo.file.name,
    Format: fileType(photo),
    Size:
      bytes(photo.file.size) +
      " (" +
      photo.file.size.toLocaleString() +
      " bytes)",
    Dimensions: photo.w && photo.h ? dimensions(photo.w, photo.h) + " px" : "",
    "Color profile": photo.profile ? "Embedded" : "",
    "Content signals": photo.containers
      ? photo.containers +
        " provenance container" +
        (photo.containers === 1 ? "" : "s")
      : photo.hint
        ? "Source information present"
        : photo.containers === 0
          ? "No matching containers"
          : "",
  };
  for (const [key, value] of Object.entries(photo.tags)) {
    if (
      [
        "ImageWidth",
        "ImageHeight",
        "latitude",
        "longitude",
        "ComponentsConfiguration",
      ].includes(key) ||
      Object.hasOwn(out, key)
    )
      continue;
    out[key] = textValue(key, value);
  }
  return out;
}
export function comparison(original?: Photo, row?: Row) {
  const columns = [original, row, row?.result].map(display);
  const all = new Set(columns.flatMap((tags) => Object.keys(tags)));
  const report = row?.result?.report;
  const statuses = new Map<
    string,
    { qualified: string; disposition: string }
  >();
  const short = (tag: string) => tag.split(":").at(-1)!;
  function register(qualified: string, disposition: string) {
    const name = short(qualified);
    const prior = statuses.get(name);
    const key = prior && prior.qualified !== qualified ? qualified : name;
    if (statuses.has(key)) return;
    all.add(key);
    statuses.set(key, { qualified, disposition });
  }
  for (const [field, status] of Object.entries(report?.fields || {}))
    register(field, status);
  report?.conflicts?.forEach((k) => register(k, "conflict"));
  report?.unsupported?.forEach((k) => register(k, "unsupported"));
  report?.excluded?.forEach((k) => register(k, "excluded"));
  report?.removed.forEach((k) => register(k, "removed"));
  const order: string[] = Object.values(groups).flat();
  const keys = [...new Set([...order, ...all])].filter((k) => all.has(k));
  const fields = keys
    .map((key) => {
      const field = short(key);
      const info = statuses.get(key);
      const source = info && report?.sources?.[info.qualified];
      const values = columns.map((t) => (Object.hasOwn(t, key) ? t[key] : ""));
      if (info && report) {
        const from = source ?? info.qualified;
        if (report.sourceValues && Object.hasOwn(report.sourceValues, from))
          values[0] = textValue(short(from), report.sourceValues[from]);
        if (report.values && Object.hasOwn(report.values, info.qualified))
          values[2] = textValue(field, report.values[info.qualified]);
      }
      const group = isLocation(field)
        ? "Location"
        : Object.entries(groups).find(([, keys]) =>
            keys.includes(field),
          )?.[0] || "Other details";
      const changed =
        !!row?.result &&
        (values[1] !== values[2] || info?.disposition === "removed");
      const status =
        info?.disposition ||
        (!row?.result
          ? ""
          : group === "File"
            ? changed
              ? "updated"
              : "kept"
            : !values[2]
              ? values[1]
                ? "removed"
                : "not copied"
              : changed
                ? "updated"
                : "kept");
      const label =
        humanLabel(field) +
        (field !== key ? " (" + key.split(":")[0] + ")" : "");
      return { key, values, group, status, changed, label, source };
    })
    .filter((f) => f.values.some(Boolean) || statuses.has(f.key));
  return Object.keys(groups)
    .map((group) => ({
      group,
      fields: fields.filter((f) => f.group === group),
    }))
    .filter((g) => g.fields.length);
}
