import { createPortal } from "react-dom";
import { useSyncExternalStore } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Download,
  FileArchive,
  FileJson,
  FileSearch,
  LoaderCircle,
  RefreshCw,
  Server,
  Share,
  StopCircle,
} from "lucide-react";
import {
  bytes,
  dimensions,
  fileType,
  formats,
  scalable,
  usesRenderer,
  MiB,
  status,
  type Row,
  verifiedFields,
  protectedContent,
} from "./model";
import { Dialog, Thumbnail } from "./ui";
import { save } from "./processing";
import type { Workspace } from "./useWorkspace";

const small = matchMedia("(max-width: 820px)");
function subscribe(change: () => void) {
  small.addEventListener("change", change);
  return () => small.removeEventListener("change", change);
}
const isSmall = () => small.matches;
type Props = {
  workspace: Workspace;
  confirm: () => void;
  inspect: () => void;
  showSnapshot: () => void;
  review: () => void;
};
function processingLabel(s: Workspace, confirm: boolean, retry: boolean) {
  if (s.reading) return "Reading photos…";
  const count = s.pending.length;
  if (confirm) return "Review " + count + (count === 1 ? " photo" : " photos");
  if (s.batch) {
    if (!count) return "No edits ready";
    return (
      (retry ? "Retry " : "Process ") +
      count +
      (count === 1 ? " photo" : " photos")
    );
  }
  if (s.mode === "Restore" && !s.original) return "Pair an original first";
  if (s.row?.problem) return "Choose a valid edit";
  if (s.row && s.original?.problem) return "Check the original";
  if (s.row && protectedContent(s.row)) return "Protected photo";
  if (s.row?.local) return "Retry restoration";
  if (retry) return "Try again";
  if (s.mode === "Finish" && s.prefs.scale === 1)
    return s.original ? "Copy metadata & download" : "Save unchanged copy";
  return "Process & Download";
}
function batchDescription(s: Workspace, r: Row) {
  if (r.result) {
    if (r.result.report?.status === "partial")
      return "Check the metadata comparison";
    if (r.result.restored)
      return verifiedFields(r.result.report) + " capture fields restored";
    if (r.result.mode === "Clean") return "Cleaned";
    return r.result.rendered
      ? "Upscaled only"
      : "Unchanged copy · keeps any GPS";
  }
  if (r.problem || r.error) return r.problem || r.error;
  if (protectedContent(r)) return "Protected photo · inspection only";
  if (s.mode === "Clean" || s.mode === "Upscale") return "";
  const source = s.originals.find((p) => p.id === r.originalId);
  if (source) return source.problem || source.file.name;
  if (s.mode === "Restore") return "Pair an original";
  if (s.mode === "Finish" && s.prefs.scale === 1)
    return "Unpaired · keeps any GPS";
  return s.mode === "Finish" ? "No pairing" : "";
}
export function Actions({
  workspace: s,
  inspect,
  showSnapshot,
  review,
  confirm,
}: Props) {
  const { row, mode, job, canRun, batch, finished, pending, reading } = s;
  const mobile = useSyncExternalStore(subscribe, isSmall);
  const dock = mobile && (row || job) ? document.getElementById("dock") : null;
  const file = row?.result?.file;
  const single = finished.length === 1;
  const zip =
    finished.length > 1 &&
    finished.reduce((total, f) => total + f.size, 0) <=
      (matchMedia("(pointer: coarse)").matches ? 120 : 512) * MiB;
  const completed = finished.length > 0 && !pending.length && !reading;
  const partial = s.rows.filter(
    (r) => r.result?.report?.status === "partial",
  ).length;
  const failures = s.rows.filter((r) => r.error || r.problem).length;
  const blocked = s.rows.length - pending.length - finished.length;
  const canShare = file && navigator.canShare?.({ files: [file] });
  const progress =
    job &&
    (job.total > 1
      ? job.stage + " · " + job.number + " of " + job.total
      : job.stage);
  const retry = pending.some((r) => r.error);
  const upload =
    mode === "Clean" || pending.some((r) => r.originalId && mode !== "Upscale");
  const keep = mode === "Finish" && !usesRenderer(mode, s.prefs.scale);
  const notice =
    mode === "Clean"
      ? "Edits go to Unraid."
      : mode === "Restore" || keep
        ? "Edits and originals go to Unraid."
        : "Exports and originals go to Unraid.";
  const unchanged = keep ? pending.filter((r) => !r.originalId).length : 0;
  const confirmUnchanged = batch && unchanged > 0 && s.originals.length > 0;
  const label = processingLabel(s, confirmUnchanged, retry);
  const downloadZip = (
    <button
      className={completed ? "primary accent" : "secondary wide"}
      onClick={() => s.download("zip")}
    >
      <FileArchive />
      Download ZIP
    </button>
  );
  const saveOne = (f: File, primary: boolean) => (
    <button
      className={primary ? "primary accent" : "secondary wide"}
      onClick={() => s.savePhoto(f)}
    >
      <Download />
      {primary && batch ? "Save 1 finished photo" : "Save image"}
      {!primary ? " · " + bytes(f.size) : ""}
    </button>
  );
  const action = (
    <div className="action">
      {job ? (
        <div className="job">
          <span role="status">
            <LoaderCircle className="spin" />
            {progress}
          </span>
          <button onClick={s.cancel} className="primary secondary">
            <StopCircle />
            Cancel
          </button>
        </div>
      ) : mode === "Inspect" ? (
        <>
          <button
            className="primary accent"
            onClick={inspect}
            disabled={reading || (!row && !s.original)}
          >
            <FileSearch />
            Compare metadata
          </button>
          {(row || s.original) && (
            <button className="plain wide" onClick={showSnapshot}>
              <FileJson />
              Private JSON
            </button>
          )}
        </>
      ) : completed ? (
        <>
          {mobile && (
            <span className="mobile-receipt">
              <CheckCircle2 />
              {partial
                ? "Review metadata before saving"
                : batch
                  ? finished.length + " of " + s.rows.length + " finished"
                  : row?.result &&
                    dimensions(row.result.w!, row.result.h!) +
                      " · " +
                      bytes(row.result.file.size) +
                      (row.result.restored
                        ? " · " +
                          verifiedFields(row.result.report) +
                          " fields copied"
                        : "")}
            </span>
          )}
          <div className="save-row">
            {zip ? (
              downloadZip
            ) : single ? (
              saveOne(finished[0], true)
            ) : (
              <button className="primary accent" onClick={review}>
                <FileSearch />
                Review finished photos
              </button>
            )}
            {canShare && !batch && (
              <button className="share secondary" onClick={() => s.share(file)}>
                <Share />
                Share
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {mobile && !reading && !batch && row?.w && scalable(mode) && (
            <div className="dock-output">
              <button
                onClick={() =>
                  document
                    .querySelector(".export")
                    ?.scrollIntoView({ block: "start" })
                }
              >
                {s.prefs.scale}× ·{" "}
                {keep ? fileType(row) : formats[s.prefs.format]} ·{" "}
                {dimensions(row.w, row.h!, s.prefs.scale)}
                <ChevronRight />
              </button>
              {s.original && (
                <button
                  className="gps-button"
                  aria-pressed={s.prefs.location}
                  onClick={() => s.change({ location: !s.prefs.location })}
                >
                  {s.prefs.location ? "GPS on" : "GPS off"}
                </button>
              )}
            </div>
          )}
          {unchanged > 0 && row && (
            <p className="transfer">
              {batch
                ? unchanged +
                  (unchanged === 1
                    ? " unpaired copy keeps"
                    : " unpaired copies keep")
                : "This copy keeps"}{" "}
              all metadata, including any GPS.
            </p>
          )}
          {upload && (
            <p className="transfer">
              <Server />
              {batch && mode !== "Clean"
                ? "Only paired photos go to Unraid."
                : notice}{" "}
              Copies are deleted after processing.
            </p>
          )}
          {mobile && row?.error && (
            <button
              className="show-error"
              onClick={() =>
                document
                  .querySelector(".action-support")
                  ?.scrollIntoView({ block: "center" })
              }
            >
              <AlertTriangle />{" "}
              {row.error === "Cancelled"
                ? "Cancelled"
                : "View processing issue"}
              <ChevronRight />
            </button>
          )}
          {mobile && s.limit < s.prefs.scale && s.limit > 0 && !reading ? (
            <button
              className="primary accent"
              onClick={() => s.change({ scale: s.limit })}
            >
              Use {s.limit}× {batch ? "for all photos" : "to fit this device"}
            </button>
          ) : (
            <button
              className="primary accent"
              disabled={!canRun}
              onClick={confirmUnchanged ? confirm : s.run}
            >
              {reading ? (
                <LoaderCircle className="spin" />
              ) : retry ? (
                <RefreshCw />
              ) : (
                <Download />
              )}
              {label}
            </button>
          )}
        </>
      )}
    </div>
  );
  return (
    <div
      className={
        "action-area" + (row ? " active" : "") + (job ? " working" : "")
      }
    >
      <div className="action-support">
        {batch && mode !== "Inspect" && (
          <button className="batch-info" onClick={review}>
            {failures > 0 || partial > 0 ? <CircleAlert /> : <FileSearch />}
            <span>
              {finished.length} of {s.rows.length} finished
              {s.paired > 0 ? " · " + s.paired + " paired" : ""}
              {blocked > 0 && !reading ? " · " + blocked + " skipped" : ""}
              {partial > 0 ? " · " + partial + " to review" : ""}
            </span>
            <ChevronRight />
          </button>
        )}
        {row?.error && !job && (
          <div role="alert" className="warning">
            <AlertTriangle />
            {row.error}
          </div>
        )}
        {row?.local && !job && (
          <button
            className="secondary wide"
            onClick={() => save(row.local!, row.local!.name)}
          >
            <Download />
            Save without original data
          </button>
        )}
        {batch && !job && mode !== "Inspect" && (
          <>
            {file && !(completed && single) && saveOne(file, false)}
            {canShare && (
              <button className="secondary wide" onClick={() => s.share(file)}>
                <Share />
                Share selected photo
              </button>
            )}
            {zip && !completed && downloadZip}
            {!zip && finished.length > 1 && (
              <span className="helper">
                Large batch. Select each photo to save it individually.
              </span>
            )}
          </>
        )}
      </div>
      {dock ? createPortal(action, dock) : action}
    </div>
  );
}
export function BatchReview({
  workspace: s,
  onClose,
  confirm = false,
}: {
  workspace: Workspace;
  onClose: () => void;
  confirm?: boolean;
}) {
  const copies = s.pending.filter((r) => !r.originalId).length;
  return (
    <Dialog
      title={confirm ? "Review unchanged copies" : "Review batch"}
      onClose={onClose}
    >
      <div className="prose">
        <p>
          {s.rows.length} edits · {s.paired} paired · {s.finished.length}{" "}
          finished
        </p>
        {confirm && (
          <p className="warning">
            <AlertTriangle />
            {copies === 1
              ? "One unpaired photo will keep"
              : "These " + copies + " unpaired photos will keep"}{" "}
            all existing metadata, including any GPS, even with location off.
            Select a photo to pair it or remove it from the batch.
          </p>
        )}
        {s.rows.map((r) => {
          const description = batchDescription(s, r);
          return (
            <button
              className="list-choice"
              key={r.id}
              onClick={() => {
                s.select(r.id);
                onClose();
              }}
            >
              <Thumbnail photo={r} />
              <span>
                <strong className="truncate">{r.file.name}</strong>
                <small className="truncate">{description}</small>
                <small>
                  {r.result && r.result.report?.status !== "partial"
                    ? s.saveRequested(r.result.file)
                      ? "Save requested"
                      : "Not saved yet"
                    : status(r)}
                </small>
              </span>
              {r.error ||
              r.problem ||
              r.result?.report?.status === "partial" ? (
                <AlertTriangle />
              ) : r.result ? (
                <CheckCircle2 />
              ) : (
                <ChevronRight />
              )}
            </button>
          );
        })}
      </div>
      <div className="dialog-actions">
        {confirm ? (
          <>
            <button className="plain" onClick={onClose}>
              Back
            </button>
            <button
              className="accent"
              onClick={() => {
                onClose();
                s.run();
              }}
              disabled={s.busy || !s.canRun}
            >
              Include unchanged copies
            </button>
          </>
        ) : (
          <button className="accent" onClick={onClose}>
            Done
          </button>
        )}
      </div>
    </Dialog>
  );
}
