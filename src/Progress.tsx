import { useEffect, useState } from "react";
import { LoaderCircle, StopCircle } from "lucide-react";
import { steps, type Job } from "./jobs";
import { bytes } from "./model";

function Elapsed({ started }: { started: number }) {
  const elapsed = () => Math.floor((performance.now() - started) / 1000);
  const [seconds, setSeconds] = useState(elapsed);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(elapsed()), 1000);
    return () => clearInterval(timer);
  }, [started]);
  return (
    <time aria-live="off" dateTime={"PT" + seconds + "S"}>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </time>
  );
}

export function Progress({ job, cancel }: { job: Job; cancel: () => void }) {
  const { plan, stage, number, total, bytes: transfer, passes } = job;
  const opening = stage === "open";
  const count = opening ? { done: number - 1, size: total } : transfer;
  const loading = stage === "read" && transfer;
  const title = loading ? "Loading tools" : steps[stage];
  const active = plan.indexOf(stage);
  const fraction = passes ? passes.done / passes.total : 0;
  const order = !opening && total > 1 ? "Photo " + number + " of " + total : "";
  const position = "Step " + (active + 1) + " of " + plan.length;
  const detail = opening
    ? number - 1 + " of " + total + " checked"
    : transfer
      ? bytes(transfer.done) + " of " + bytes(transfer.size)
      : passes
        ? passes.done + " of " + passes.total + " passes"
        : position;
  const summary = [title, order].filter(Boolean).join(", ");
  useEffect(() => {
    const previous = document.title;
    return () => {
      document.title = previous;
    };
  }, []);
  useEffect(() => {
    document.title = summary + " · Reframe";
  }, [summary]);
  return (
    <div className="job">
      <div className="job-info">
        <div className="job-title">
          <LoaderCircle aria-hidden="true" className="spin" />
          <strong role="status" aria-atomic="true">
            {title}
            {order && <span className="sr-only">, {order}</span>}
          </strong>
          <Elapsed started={job.started} />
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-label={
            opening
              ? title
              : loading
                ? "Metadata tools download"
                : stage === "zip"
                  ? "ZIP progress"
                  : "Photo progress"
          }
          aria-valuemin={0}
          aria-valuemax={count?.size ?? plan.length}
          aria-valuenow={count?.done ?? active + fraction}
          aria-valuetext={[summary, passes && position, detail]
            .filter(Boolean)
            .join(", ")}
        >
          {count ? (
            <span data-state={count.done === 0 ? "active" : undefined}>
              <i style={{ width: (100 * count.done) / count.size + "%" }} />
            </span>
          ) : (
            plan.map((step, i) => (
              <span
                key={step}
                data-state={
                  i < active ? "done" : i === active ? "active" : "waiting"
                }
              >
                {i === active && passes && (
                  <i style={{ width: 100 * fraction + "%" }} />
                )}
              </span>
            ))
          )}
        </div>
        <div className="job-details">
          <span>{detail}</span>
          {order ? (
            <span>{order}</span>
          ) : (
            (loading || passes) && <span>{position}</span>
          )}
        </div>
        <div className="job-context">
          <span
            className={total > 1 ? "truncate" : "truncate single"}
            title={job.file}
          >
            {job.file}
          </span>
          <p className="helper">
            {opening
              ? "If you stop, photos already checked stay in the workspace."
              : loading
                ? "The tools load once per session. Your photos stay on this device."
                : stage === "zip"
                  ? "You can still save individual photos if you cancel."
                  : total > 1
                    ? "Cancelling keeps the photos already finished."
                    : "Keep this tab open until processing finishes."}
          </p>
        </div>
      </div>
      <button onClick={cancel} className="secondary">
        <StopCircle />
        {opening ? "Stop reading" : "Cancel"}
      </button>
    </div>
  );
}
