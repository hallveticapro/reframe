import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  FileCheck2,
  Info,
  LockKeyhole,
  MapPinOff,
  RotateCcw,
  Scan,
  SlidersHorizontal,
} from "lucide-react";
import {
  bytes,
  dimensions,
  fileType,
  formats,
  protectedContent,
  scalable,
  usesRenderer,
  verifiedFields,
  type Format,
  type Mode,
  type Preferences,
  type Row,
} from "./model";
import { Select } from "./ui";

type ExportProps = {
  row?: Row;
  busy: boolean;
  mode: Mode;
  prefs: Preferences;
  change: (next: Partial<Preferences>) => void;
  limit: number;
  limitingPhoto?: Row;
  chooseMode: (mode: Mode) => void;
  inspect: () => void;
};
const picks = [1, 2, 3, 4];
function ExportSettings({
  row,
  mode,
  prefs,
  change,
  limit,
  limitingPhoto,
  busy,
  chooseMode,
}: ExportProps) {
  const [custom, setCustom] = useState(!picks.includes(prefs.scale));
  useEffect(() => {
    if (!picks.includes(prefs.scale)) setCustom(true);
  }, [prefs.scale]);
  const w = row?.w,
    h = row?.h;
  const scaled = w && h ? dimensions(w, h, prefs.scale) : "";
  const warn = limit < prefs.scale;
  const formatOptions = {
    "image/png": "PNG · Lossless",
    "image/jpeg": "JPEG · Compact",
    "image/webp": "WebP · Efficient",
  };
  if (!scalable(mode))
    return (
      <div className="utility-explanation">
        {mode === "Clean" ? (
          <>
            <h2>
              <MapPinOff />
              Privacy cleanup
            </h2>
            <p>
              Remove standard GPS, camera serials, manufacturer notes and
              embedded thumbnails.
            </p>
            <p>Captions and visible landmarks can still reveal a location.</p>
          </>
        ) : mode === "Restore" ? (
          <>
            <h2>
              <FileCheck2 />
              Restore capture data
            </h2>
            <p>
              Copy compatible camera details to the existing file. Pair each
              edit with its original.
            </p>
          </>
        ) : (
          <>
            <h2>
              <Scan />
              Read-only preview
            </h2>
            <p>
              Compare available metadata here. You can also request a private
              JSON file with the full server inspection.
            </p>
          </>
        )}
        {mode !== "Inspect" && (
          <p className="note">
            <LockKeyhole />
            Keep the current {row?.format ? fileType(row) + " " : ""}format,
            dimensions and encoded pixels.
          </p>
        )}
      </div>
    );
  return (
    <>
      <div className="scale-block">
        <div className="control-label">
          <span>Scale</span>
          {scaled && (
            <span className={warn ? "size-warning" : "dimensions"}>
              {scaled} px
            </span>
          )}
        </div>
        <div role="group" className="scales" aria-label="Upscale factor">
          {picks.map((scale) => (
            <button
              key={scale}
              aria-pressed={!custom && prefs.scale === scale}
              disabled={busy || scale > limit}
              title={
                scale === 1 && mode === "Finish"
                  ? "Keep original size and format. Copy metadata without re-encoding."
                  : scale > limit
                    ? "Exceeds this device’s size limit"
                    : scale + "× size"
              }
              onClick={() => {
                setCustom(false);
                change({ scale });
              }}
            >
              {scale}×
            </button>
          ))}
          <button
            aria-pressed={custom}
            disabled={busy}
            onClick={() => setCustom(!custom || !picks.includes(prefs.scale))}
          >
            {custom ? prefs.scale + "×" : "Custom"}
          </button>
        </div>
        {custom && (
          <label className="range-label">
            Custom scale
            <input
              type="range"
              min="1"
              max="10"
              step="0.5"
              value={prefs.scale}
              aria-valuetext={prefs.scale + " times"}
              disabled={busy}
              onChange={(e) => change({ scale: Number(e.target.value) })}
            />
            <strong>{prefs.scale}×</strong>
          </label>
        )}
        {warn && (
          <div className="limit-box" role="alert">
            <div className="warning">
              <AlertTriangle />
              <span>
                {limitingPhoto && (
                  <strong className="truncate">
                    {limitingPhoto.file.name}
                  </strong>
                )}
                {limit > 0
                  ? limitingPhoto
                    ? "This photo limits the batch to " +
                      limit +
                      "× on this device."
                    : "This size exceeds the safe limit for this photo and device."
                  : "This image is too large to render here. Use a desktop or keep its original size."}
              </span>
            </div>
            {limit > 0 && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => {
                  change({ scale: limit });
                  setCustom(!picks.includes(limit));
                }}
              >
                Use {limit}×{limitingPhoto ? " for all photos" : ""}{" "}
                <ArrowRight />
              </button>
            )}
            {limit <= 1 && row?.originalId && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() => chooseMode("Restore")}
              >
                Restore without resizing
              </button>
            )}
          </div>
        )}
      </div>
      {!usesRenderer(mode, prefs.scale) ? (
        <div className="keep-size">
          <p className="note">
            <FileCheck2 />
            <span>
              <strong>
                Keep edit size{row?.format ? " · " + fileType(row) : ""}
              </strong>
              Copy metadata without resizing or re-encoding the edit. Unpaired
              files stay unchanged.
            </span>
          </p>
        </div>
      ) : (
        <>
          <label className="format-control">
            <span>Format</span>
            <Select
              label="Output format"
              value={prefs.format}
              options={formatOptions}
              disabled={busy}
              onChange={(format) => change({ format: format as Format })}
            />
          </label>
          {prefs.format !== "image/png" && (
            <label className="range-label">
              Quality
              <input
                type="range"
                min="1"
                max="100"
                value={prefs.quality}
                disabled={busy}
                onChange={(e) => change({ quality: Number(e.target.value) })}
              />
              <strong>{prefs.quality}%</strong>
            </label>
          )}
          {row?.alpha && prefs.format === "image/jpeg" && (
            <p className="warning">
              <CircleAlert />
              JPEG cannot keep transparency. Choose PNG to keep the alpha
              channel.
            </p>
          )}
          {row?.highDepth && (
            <p className="warning">
              <Info />
              This high-depth image will be converted to 8-bit SDR.
            </p>
          )}
          <details className="advanced">
            <summary>
              Advanced
              <ChevronDown />
            </summary>
            <div>
              <p>
                Anime4K.js runs in your browser. There’s no separate denoising
                pass.{" "}
                {mode === "Finish"
                  ? "At 1×, Reframe skips rendering and keeps the original pixels."
                  : "Upscale only applies the shaders even at 1×."}
              </p>
              <p>
                Canvas exports 8-bit SDR and may discard HDR, wide color and
                existing metadata. PNG is the reference format.
              </p>
              {w && h && (
                <p>
                  One decoded output buffer needs about{" "}
                  {bytes(
                    Math.round(w * prefs.scale) *
                      Math.round(h * prefs.scale) *
                      4,
                  )}
                  . The GPU uses several. Download size depends on the photo.
                </p>
              )}
              <button
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setCustom(false);
                  change({ scale: 3, format: "image/png", quality: 95 });
                }}
              >
                <RotateCcw />
                Reset export settings
              </button>
            </div>
          </details>
        </>
      )}
    </>
  );
}
export function Export(props: ExportProps) {
  const { row, mode, prefs, inspect } = props;
  const result = row?.result;
  const [edit, setEdit] = useState(false);
  useEffect(() => setEdit(false), [result]);
  const rendered = usesRenderer(mode, prefs.scale);
  const copied = verifiedFields(result?.report);
  return (
    <section className="export">
      {result && mode !== "Inspect" && (
        <>
          <div className="receipt" role="status">
            <h2>
              {result.report?.status === "partial" ? (
                <>
                  <CircleAlert />
                  Review metadata
                </>
              ) : (
                <>
                  <CheckCircle2 />
                  Ready to save
                </>
              )}
            </h2>
            <strong className="truncate" title={result.file.name}>
              {result.file.name}
            </strong>
            <p>
              {fileType(result)} · {dimensions(result.w!, result.h!)} ·{" "}
              {bytes(result.file.size)} · {result.seconds.toFixed(1)} s
            </p>
            <p>
              {result.restored
                ? copied +
                  " fields restored" +
                  (result.rendered ? "" : " · Pixels unchanged")
                : mode === "Clean"
                  ? "Privacy cleanup verified"
                  : result.rendered
                    ? "Image verified on this device"
                    : "Original pixels and metadata kept"}
            </p>
            {result.report?.status === "partial" && (
              <p className="warning">
                {result.report.writeWarning
                  ? "The metadata writer flagged this file."
                  : "Some fields couldn’t be transferred."}{" "}
                Check the result before saving.
              </p>
            )}
            {!!result.report?.conflicts?.length && (
              <p>
                {result.report.conflicts.length} conflicting{" "}
                {result.report.conflicts.length === 1 ? "value" : "values"}{" "}
                skipped.
              </p>
            )}
            {result.file.type !== prefs.format && rendered && (
              <p>
                This browser exported {fileType(result)} instead of{" "}
                {formats[prefs.format]}.
              </p>
            )}
            <button className="text-button" onClick={inspect}>
              Check metadata
              <ArrowRight />
            </button>
          </div>
          {scalable(mode) && (
            <button
              className="edit-settings"
              onClick={() => setEdit(!edit)}
              aria-expanded={edit}
            >
              <SlidersHorizontal />
              Export settings
              <span>
                {prefs.scale}× ·{" "}
                {rendered ? formats[prefs.format] : fileType(result)}
              </span>
              <ChevronDown />
            </button>
          )}
        </>
      )}
      {(!result || edit || mode === "Inspect") && (
        <>
          {scalable(mode) && !result && (
            <h2>
              <SlidersHorizontal />
              Export settings
            </h2>
          )}
          <ExportSettings {...props} />
        </>
      )}
      {row && mode !== "Inspect" && protectedContent(row) && (
        <div className="limit-box">
          <p className="warning">
            <LockKeyhole />
            Possible content credentials or disclosure. Preserve this file
            intact.
          </p>
          <button className="text-button" onClick={inspect}>
            Inspect metadata
          </button>
        </div>
      )}
    </section>
  );
}
