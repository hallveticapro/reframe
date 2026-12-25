import { createPortal } from "react-dom";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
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
  Share,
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
  restores,
  verifiedFields,
} from "./model";
import { Dialog, IconButton, Thumbnail } from "./ui";
import { PhotoList } from "./PhotoList";
import { Progress } from "./Progress";
import { steps } from "./jobs";
import { save } from "./processing";
import type { Workspace } from "./useWorkspace";

const small = matchMedia("(max-width: 820px), (max-height: 550px)");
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
  if (s.row?.local) return "Retry restoration";
  if (retry) return "Try again";
  if (s.mode === "Finish" && s.prefs.scale === 1)
    return s.original
      ? "Copy metadata & download"
      : s.policy.removeAI
        ? "Clean & download"
        : "Save unchanged copy";
  if (s.mode === "Clean") return "Clean & download";
  if (s.mode === "Restore") return "Restore & download";
  return s.mode === "Finish" && s.original
    ? "Finish & download"
    : "Upscale & download";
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
      : s.policy.removeAI
        ? "AI metadata checked · keeps any GPS"
        : "Unchanged copy · keeps any GPS";
  }
  if (r.problem || r.error) return r.problem || r.error;
  if (s.mode === "Clean" || s.mode === "Upscale") return "";
  const source = s.sourceFor(r);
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
  const controls = useRef<HTMLDivElement>(null);
  const wasRunning = useRef(!!job);
  useLayoutEffect(() => {
    if (
      wasRunning.current !== !!job &&
      document.activeElement === document.body
    )
      controls.current
        ?.querySelector<HTMLButtonElement>(".job button, .primary:enabled")
        ?.focus({ preventScroll: true });
    wasRunning.current = !!job;
  }, [!!job]);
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
  const retry = pending.some((r) => r.error);
  const overLimit = s.limit < s.prefs.scale;
  const keep = mode === "Finish" && !usesRenderer(mode, s.prefs.scale);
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
    <div className="action" ref={controls}>
      {job ? (
        <Progress job={job} cancel={s.cancel} />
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
              {s.policy.removeAI
                ? "any GPS. Only supported AI metadata is removed."
                : "all metadata, including any GPS."}
            </p>
          )}
          {mobile && row?.error && !overLimit && (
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
          {overLimit && s.limit > 0 && !reading ? (
            <button
              className="primary accent"
              onClick={() => s.change({ scale: s.limit })}
            >
              Use {s.limit}×
              {batch ? " for all photos" : mobile ? " to fit this device" : ""}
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
        {row?.error && !job && !overLimit && (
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
  const [latest, setLatest] = useState<File>();
  const issue = (r: Row) =>
    !!(
      r.problem ||
      r.error ||
      r.result?.report?.status === "partial" ||
      (restores(s.mode) && s.sourceFor(r)?.problem)
    );
  return (
    <Dialog
      title={
        confirm
          ? s.policy.removeAI
            ? "Review unpaired copies"
            : "Review unchanged copies"
          : "Review batch"
      }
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
            {s.policy.removeAI
              ? "any GPS, even with location off. Only supported AI metadata is removed."
              : "all existing metadata, including any GPS, even with location off."}{" "}
            Select a photo to pair it or remove it from the batch.
          </p>
        )}
        <PhotoList
          photos={s.rows}
          related={(r) => s.sourceFor(r)?.file.name}
          filters={{
            Unpaired: (r) => restores(s.mode) && !r.originalId,
            Issues: issue,
          }}
        >
          {(r) => {
            const description = batchDescription(s, r);
            const file = r.result?.file;
            const saved = file && s.saveRequested(file);
            const problem = issue(r);
            const state = problem
              ? "Needs attention"
              : file
                ? saved
                  ? "Save requested"
                  : "Ready to save"
                : s.job?.id === r.id
                  ? steps[s.job.stage]
                  : s.mode === "Restore" && !r.originalId
                    ? "Skipped"
                    : status(r);
            return (
              <div className="library-row" key={r.id}>
                <button
                  className="list-choice"
                  aria-current={r.id === s.row?.id}
                  onClick={() => {
                    s.select(r.id);
                    onClose();
                  }}
                >
                  <Thumbnail photo={r} />
                  <span>
                    <strong className="truncate" title={r.file.name}>
                      {r.file.name}
                    </strong>
                    {description && (
                      <small className="truncate" title={description}>
                        {description}
                      </small>
                    )}
                    <small
                      className={
                        problem ? "problem-label" : file ? "verified-label" : ""
                      }
                    >
                      {problem ? (
                        <AlertTriangle />
                      ) : file ? (
                        <CheckCircle2 />
                      ) : null}
                      {state}
                    </small>
                  </span>
                  {!file || problem ? <ChevronRight /> : null}
                </button>
                {file && !problem && (
                  <IconButton
                    icon={Download}
                    label={"Save " + file.name}
                    disabled={s.busy}
                    onClick={() => {
                      s.savePhoto(file);
                      setLatest(file);
                    }}
                  />
                )}
              </div>
            );
          }}
        </PhotoList>
        <span className="sr-only" role="status">
          {latest && "Save requested for " + latest.name}
        </span>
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
              {s.policy.removeAI
                ? "Include unpaired copies"
                : "Include unchanged copies"}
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
