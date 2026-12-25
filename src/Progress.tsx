import { useEffect, useState } from "react";
import { StopCircle } from "lucide-react";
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
  const { plan, stage, number, total, bytes: transfer } = job;
  const loading = stage === "read" && transfer;
  const title = loading ? "Loading tools" : steps[stage];
  const active = plan.indexOf(stage);
  const order = total > 1 ? "Photo " + number + " of " + total : "";
  const detail = transfer
    ? bytes(transfer.done) + " of " + bytes(transfer.size)
    : "Step " + (active + 1) + " of " + plan.length;
  const summary = [title, order].filter(Boolean).join(", ");
  useEffect(() => {
    const previous = document.title;
    document.title = summary + " · Reframe";
    return () => {
      document.title = previous;
    };
  }, [summary]);
  return (
    <div className="job">
      <div className="job-info">
        <div className="job-title">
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
            loading
              ? "Metadata tools download"
              : stage === "zip"
                ? "ZIP progress"
                : "Photo progress"
          }
          aria-valuemin={0}
          aria-valuemax={transfer?.size ?? plan.length}
          aria-valuenow={transfer?.done ?? active}
          aria-valuetext={summary + ", " + detail}
        >
          {transfer ? (
            <span>
              <i
                style={{ width: (100 * transfer.done) / transfer.size + "%" }}
              />
            </span>
          ) : (
            plan.map((step, i) => (
              <span
                key={step}
                data-state={
                  i < active ? "done" : i === active ? "active" : "waiting"
                }
              />
            ))
          )}
        </div>
        <div className="job-details">
          <span>{detail}</span>
          {order && <span>{order}</span>}
        </div>
        {total > 1 && (
          <small className="truncate" title={job.file}>
            {job.file}
          </small>
        )}
      </div>
      <button onClick={cancel} className="secondary">
        <StopCircle />
        Cancel
      </button>
    </div>
  );
}
