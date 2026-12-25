import { memo, useEffect, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CircleAlert,
  Ellipsis,
  FileSearch,
  ImageOff,
  ImagePlus,
  Images,
  Link,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  bytes,
  editLimitMiB,
  fileType,
  status,
  type Mode,
  type Photo,
  type Row,
} from "./model";
import { camera, captureTime } from "./details";
import { DropArea } from "./DropArea";
import { IconButton, Popover, Thumbnail } from "./ui";
import { Viewer } from "./Viewer";
import { steps, type Job, type Step } from "./jobs";

type StageProps = {
  row?: Row;
  rows: Row[];
  original?: Photo;
  mode: Mode;
  busy: boolean;
  job?: Job;
  shortcuts: boolean;
  sampleBusy: boolean;
  choose: (replace?: number) => void;
  add: (files: FileList) => void;
  sample: () => void;
  select: (id: number) => void;
  remove: (id: number) => void;
  clear: () => void;
  inspect: () => void;
  useAsOriginal: (row: Row) => void;
  review: () => void;
};
function Empty({
  original,
  mode,
  choose,
  sample,
  sampleBusy,
}: Pick<StageProps, "original" | "mode" | "choose" | "sample" | "sampleBusy">) {
  const edit = mode === "Finish" || mode === "Restore";
  const title =
    original && edit
      ? "Add the edited photo"
      : edit
        ? "Add edited photos"
        : mode === "Clean"
          ? "Add photos to clean"
          : mode === "Inspect"
            ? "Choose photos to inspect"
            : "Add photos to upscale";
  return (
    <div
      className={"empty" + (original ? " with-original" : "")}
      onClick={(e) => {
        if (
          !sampleBusy &&
          !(e.target as Element).closest("button") &&
          !getSelection()?.toString()
        )
          choose();
      }}
    >
      <div className="focus-corners" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      {original ? (
        <div className="first-original" role="status">
          <Thumbnail photo={original} />
          <span>
            {original.problem
              ? "Check original"
              : original.state === "reading"
                ? "Reading original…"
                : "Original ready"}
            <strong className="truncate">
              {camera(original.tags) || original.file.name}
            </strong>
            {captureTime(original.tags) && (
              <small>{captureTime(original.tags)}</small>
            )}
          </span>
        </div>
      ) : (
        <div className="prints" aria-hidden="true">
          <img
            src="/samples/lagoon.jpg"
            width="200"
            height="150"
            alt=""
            draggable={false}
          />
          <img
            src="/samples/blue-hour.jpg"
            width="200"
            height="150"
            alt=""
            draggable={false}
          />
          <img
            src="/samples/cover.jpg"
            width="200"
            height="150"
            alt=""
            draggable={false}
          />
        </div>
      )}
      <h2>{title}</h2>
      <p className="drop-copy">
        {original ? (
          "Your edit sets the look. This original adds the camera details."
        ) : (
          <>Drag and drop here or paste from your clipboard</>
        )}
      </p>
      <div className="choose-actions">
        <button
          className="accent choose"
          onClick={() => choose()}
          disabled={sampleBusy}
        >
          <Upload />
          {original && edit ? "Choose matching edit" : "Choose photos"}
        </button>
        {!original && (
          <button className="sample" onClick={sample} disabled={sampleBusy}>
            {sampleBusy ? <LoaderCircle className="spin" /> : <Images />}Try a
            sample
          </button>
        )}
      </div>
      <span className="file-types">
        PNG, JPEG or WebP <span>·</span> Up to {editLimitMiB} MB each
      </span>
    </div>
  );
}
const FilmstripItem = memo(function FilmstripItem({
  row: r,
  selected,
  position,
  stage,
  showPair,
  select,
}: {
  row: Row;
  selected: boolean;
  position: number;
  stage?: Step;
  showPair: boolean;
  select: (id: number) => void;
}) {
  const active = !!stage;
  const label = stage
    ? steps[stage]
    : r.state === "reading"
      ? "Queued"
      : status(r);
  return (
    <button
      className="item"
      aria-busy={active}
      aria-current={selected}
      onClick={() => select(r.id)}
      title={r.file.name}
      aria-label={[position, r.file.name, label, showPair ? "Paired" : ""].join(
        " ",
      )}
    >
      <Thumbnail photo={r} queued={r.state === "reading"} />
      <span className="sr-only">{label}</span>
      {active ? (
        <span className="flag active">
          <LoaderCircle className="spin" />
        </span>
      ) : r.error || r.problem || r.result?.report?.status === "partial" ? (
        <span className="flag error">
          <CircleAlert />
        </span>
      ) : r.result ? (
        <span className="flag success">
          <Check />
        </span>
      ) : showPair ? (
        <span className="flag">
          <Link />
        </span>
      ) : null}
    </button>
  );
});

function Filmstrip({
  row,
  rows,
  mode,
  select,
  choose,
  busy,
  job,
  review,
}: StageProps) {
  const list = useRef<HTMLDivElement>(null);
  const index = rows.findIndex((r) => r.id === row?.id);
  useEffect(() => {
    const strip = list.current;
    const el = strip?.querySelector<HTMLElement>("[aria-current=true]");
    if (!strip || !el) return;
    const b = el.getBoundingClientRect(),
      outer = strip.getBoundingClientRect();
    if (b.left < outer.left) strip.scrollLeft += b.left - outer.left;
    if (b.right > outer.right) strip.scrollLeft += b.right - outer.right;
  }, [index]);
  return (
    <div className="batch">
      <div className="batch-toolbar">
        <button className="text-button" onClick={review}>
          <Images />
          {rows.length} photos
          {(mode === "Finish" || mode === "Restore") && (
            <span>· {rows.filter((r) => r.originalId).length} paired</span>
          )}
        </button>
        <span className="batch-steps">
          <IconButton
            icon={ArrowLeft}
            label="Previous photo"
            onClick={() => select(rows[index - 1].id)}
            disabled={index === 0}
          />
          <span>
            {index + 1} / {rows.length}
          </span>
          <IconButton
            icon={ArrowRight}
            label="Next photo"
            onClick={() => select(rows[index + 1].id)}
            disabled={index === rows.length - 1}
          />
        </span>
      </div>
      <div
        ref={list}
        className="strip"
        aria-label="Photos in batch"
        role="group"
      >
        {rows.map((r, i) => (
          <FilmstripItem
            key={r.id}
            row={r}
            selected={row?.id === r.id}
            position={i + 1}
            select={select}
            stage={job?.id === r.id ? job.stage : undefined}
            showPair={!!r.originalId && mode !== "Upscale" && mode !== "Clean"}
          />
        ))}
        <IconButton
          icon={Plus}
          label="Add photos to batch"
          className="add-tile"
          disabled={busy}
          onClick={() => choose()}
        />
      </div>
    </div>
  );
}
export function Stage(props: StageProps) {
  const {
    row,
    rows,
    mode,
    add,
    busy,
    choose,
    clear,
    remove,
    inspect,
    useAsOriginal,
  } = props;
  return (
    <div className="work-area">
      <DropArea
        className={"stage" + (!row ? " vacant" : "")}
        onFiles={add}
        disabled={busy || props.sampleBusy}
        label="Drop edited photos"
      >
        {row ? (
          <>
            <div className="photo-bar">
              <div className="file-name">
                <strong className="truncate" title={row.file.name}>
                  {row.file.name}
                </strong>
                <small>
                  {[fileType(row), bytes(row.file.size)]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </div>
              <div className="row-actions">
                <button
                  aria-label="View metadata"
                  title="View metadata"
                  onClick={inspect}
                  disabled={row.state !== "ready"}
                >
                  <FileSearch />
                  <span>Metadata</span>
                </button>
                <button
                  aria-label="Add photos"
                  title="Add photos"
                  disabled={busy}
                  onClick={() => choose()}
                >
                  <ImagePlus />
                  <span>Add photos</span>
                </button>
                <Popover
                  label="Photo options"
                  trigger={<Ellipsis />}
                  disabled={busy}
                >
                  <button onClick={() => choose(row.id)}>
                    <RefreshCw />
                    Replace edit
                  </button>
                  <button onClick={() => remove(row.id)}>
                    <Trash2 />
                    Remove photo
                  </button>
                  <button onClick={clear}>
                    <Trash2 />
                    Clear all
                  </button>
                </Popover>
              </div>
            </div>
            {row.state === "reading" ? (
              <div className="reading" role="status">
                <LoaderCircle className="spin" />
                Reading photo…
              </div>
            ) : row.problem ? (
              <div className="file-problem">
                <ImageOff />
                <h2>Can’t open this edit</h2>
                <p>{row.problem}</p>
                <div>
                  {(/\.(hei[cf]|tiff?)$/i.test(row.file.name) ||
                    /works as an original/.test(row.problem)) &&
                    (mode === "Finish" ||
                      mode === "Restore" ||
                      mode === "Inspect") && (
                      <button
                        className="secondary"
                        onClick={() => useAsOriginal(row)}
                        disabled={busy}
                      >
                        <Camera />
                        Use as original
                      </button>
                    )}
                  <button
                    className="accent"
                    disabled={busy}
                    onClick={() => choose(row.id)}
                  >
                    Choose another
                  </button>
                </div>
              </div>
            ) : (
              <Viewer
                key={row.id}
                row={row}
                inspect={inspect}
                shortcuts={props.shortcuts}
              />
            )}
          </>
        ) : (
          <Empty {...props} />
        )}
      </DropArea>
      {rows.length > 1 && <Filmstrip {...props} />}
    </div>
  );
}
