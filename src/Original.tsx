import {
  Camera,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  Ellipsis,
  FileSearch,
  ImagePlus,
  Link,
  MapPin,
  MapPinOff,
  Plus,
  RefreshCw,
  Trash2,
  Unlink,
} from "lucide-react";
import { camera, captureTime, exposure, textValue } from "./details";
import {
  dimensions,
  fileType,
  hasLocation,
  type Mode,
  type Photo,
  type Row,
} from "./model";
import { Dialog, Popover, Thumbnail } from "./ui";
import { suggest } from "./similarity";
import { PhotoList } from "./PhotoList";
import { DropArea } from "./DropArea";

type Props = {
  mode: Mode;
  busy: boolean;
  row?: Row;
  assignments: ReadonlyMap<number, Row>;
  original?: Photo;
  originals: Photo[];
  location: boolean;
  setLocation: (value: boolean) => void;
  choose: (replace?: number, pairWith?: number) => void;
  add: (files: FileList) => void;
  assign: (id?: number) => void;
  remove: (id: number) => void;
  clear: () => void;
  openLibrary: () => void;
  inspect: () => void;
};
function Capture({ photo }: { photo: Photo }) {
  const title = camera(photo.tags),
    date = captureTime(photo.tags),
    lens = textValue("LensModel", photo.tags.LensModel),
    settings = exposure(photo.tags);
  if (photo.state === "reading")
    return (
      <div role="status" className="loading-capture">
        Reading original metadata…
      </div>
    );
  if (photo.problem)
    return (
      <p className="warning">
        <CircleAlert />
        {photo.problem}
      </p>
    );
  return (
    <div className="capture" aria-live="polite">
      {title && <strong>{title}</strong>}
      {date && (
        <span className="capture-date">
          <CalendarDays />
          {date}
        </span>
      )}
      {lens && <span>{lens}</span>}
      {settings && <span className="exposure">{settings}</span>}
      {!title && !date && !lens && !settings && (
        <small>
          No camera details visible. Try the unmodified original from Files, or
          let Reframe check it when you process.
        </small>
      )}
    </div>
  );
}
export function Original({
  mode,
  busy,
  row,
  assignments,
  original,
  originals,
  location,
  setLocation,
  choose,
  add,
  assign,
  remove,
  clear,
  openLibrary,
  inspect,
}: Props) {
  const unpaired = originals.filter((p) => !assignments.has(p.id));
  const candidate =
    row && !original ? suggest<Photo>(row, unpaired) : undefined;
  const linked = !!(row && original);
  const showLocation = mode !== "Inspect" && !!original && !original.problem;
  const found = original && hasLocation(original.tags);
  return (
    <DropArea
      className="original-section"
      onFiles={add}
      disabled={busy}
      label="Drop camera originals"
    >
      <div className="section-title">
        <h2>
          {originals.length > 1 ? (
            <button
              className="library-heading"
              disabled={busy}
              onClick={openLibrary}
            >
              <Camera />
              Originals ({originals.length})<ChevronRight />
            </button>
          ) : (
            <>
              <Camera />
              Original photo
            </>
          )}
        </h2>
        {originals.length === 0 ? (
          <span className="optional">
            {mode === "Restore" ? "Required" : "Optional"}
          </span>
        ) : (
          <div className="row-actions">
            {original && (
              <button
                className="original-details"
                aria-label="Details and metadata comparison"
                title="Metadata comparison"
                onClick={inspect}
              >
                <FileSearch />
                Details
              </button>
            )}
            <Popover
              label="Original options"
              disabled={busy}
              trigger={<Ellipsis />}
            >
              <button onClick={() => choose()}>
                <Plus />
                Add originals
              </button>
              {original && (
                <button onClick={() => choose(original.id)}>
                  <RefreshCw />
                  Replace original
                </button>
              )}
              {linked && (
                <button onClick={() => assign()}>
                  <Unlink />
                  Unpair original
                </button>
              )}
              {(original || originals.length === 1) && (
                <button onClick={() => remove((original || originals[0]).id)}>
                  <Trash2 />
                  Remove original
                </button>
              )}
              {originals.length > 1 && (
                <button onClick={clear}>
                  <Trash2 />
                  Remove all originals
                </button>
              )}
            </Popover>
          </div>
        )}
      </div>
      {!originals.length ? (
        <>
          <p className="helper">
            {mode === "Inspect"
              ? "Compare the edit with another file, including an iPhone HEIC."
              : "Bring back the capture date, camera settings and location."}
          </p>
          <button
            className="original-drop"
            disabled={busy}
            onClick={() => choose(undefined, row?.id)}
          >
            <span className="plus-tile">
              <Plus />
            </span>
            <span>
              Add original<small>HEIC, JPEG, PNG, WebP or TIFF</small>
            </span>
          </button>
        </>
      ) : original ? (
        <>
          <div className="original-file">
            <button
              className="photo-link"
              onClick={openLibrary}
              disabled={busy}
            >
              <Thumbnail photo={original} />
              <span>
                <strong className="truncate">{original.file.name}</strong>
                <small>
                  {original.state === "ready" && (
                    <>
                      {linked ? (
                        <>
                          <Link />
                          Paired
                        </>
                      ) : (
                        "Original ready"
                      )}
                      {original.w && original.h
                        ? " · " + dimensions(original.w, original.h)
                        : ""}
                    </>
                  )}
                </small>
              </span>
              <ChevronRight />
            </button>
            <Capture photo={original} />
            {original.problem && (
              <div>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => choose(original.id)}
                >
                  Replace original
                </button>
                {linked && mode === "Finish" && (
                  <button
                    className="plain"
                    disabled={busy}
                    onClick={() => assign()}
                  >
                    Continue without it
                  </button>
                )}
              </div>
            )}
            {showLocation && original.state === "ready" && (
              <label className="location-setting">
                {location ? <MapPin /> : <MapPinOff />}
                <span>
                  {location
                    ? found
                      ? "Includes precise location"
                      : "Include location if found"
                    : "Location excluded"}
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="Include location"
                  checked={location}
                  disabled={busy}
                  onChange={(e) => setLocation(e.target.checked)}
                />
              </label>
            )}
          </div>
        </>
      ) : candidate ? (
        <div className="suggestion">
          <p>Similar framing. Confirm before copying details.</p>
          <div>
            <Thumbnail photo={row!} />
            <Thumbnail photo={candidate} />
          </div>
          <strong className="truncate">{candidate.file.name}</strong>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => assign(candidate.id)}
          >
            <Link />
            Confirm pair
          </button>
          <button className="plain" disabled={busy} onClick={openLibrary}>
            Review originals
          </button>
        </div>
      ) : (
        <>
          <p className="helper">
            {unpaired.length
              ? mode === "Restore"
                ? "Choose the camera file for this edit."
                : "Choose the camera file for this edit, or continue without one."
              : "All originals are paired with other edits."}
          </p>
          {unpaired.length === 1 && !unpaired[0].problem && (
            <button
              className="photo-link"
              disabled={busy}
              onClick={() => assign(unpaired[0].id)}
            >
              <Thumbnail photo={unpaired[0]} />
              <span>
                <strong className="truncate">{unpaired[0].file.name}</strong>
                <small>Pair with this edit</small>
              </span>
              <Link />
            </button>
          )}
          <button
            className="secondary wide"
            onClick={() =>
              unpaired.length ? openLibrary() : choose(undefined, row?.id)
            }
            disabled={busy}
          >
            <ImagePlus />
            {unpaired.length ? "Choose original" : "Add original"}
          </button>
        </>
      )}
    </DropArea>
  );
}
type LibraryProps = Pick<
  Props,
  | "assignments"
  | "row"
  | "original"
  | "originals"
  | "choose"
  | "assign"
  | "remove"
> & { onClose: () => void; undo?: () => void };
export function OriginalLibrary({
  assignments,
  row,
  original,
  originals,
  choose,
  assign,
  remove,
  undo,
  onClose,
}: LibraryProps) {
  return (
    <Dialog title={row ? "Pair original" : "Original photos"} onClose={onClose}>
      <div className="prose">
        {row && (
          <div className="library-edit">
            <Thumbnail photo={row} />
            <div>
              <strong className="truncate">{row.file.name}</strong>
              <small>Choose the original for this edit.</small>
            </div>
          </div>
        )}
        <PhotoList
          photos={originals}
          related={(photo) => assignments.get(photo.id)?.file.name}
          filters={{
            Available: (photo) => !assignments.has(photo.id) && !photo.problem,
          }}
        >
          {(photo) => {
            const assigned = assignments.get(photo.id);
            const taken = assigned && assigned.id !== row?.id;
            const active = original?.id === photo.id;
            const info = [camera(photo.tags), captureTime(photo.tags)]
              .filter(Boolean)
              .join(" · ");
            return (
              <div className="library-row" key={photo.id}>
                <button
                  className="list-choice"
                  aria-pressed={active}
                  disabled={!!taken || !!photo.problem}
                  onClick={() => {
                    assign(photo.id);
                    onClose();
                  }}
                >
                  <Thumbnail photo={photo} />
                  <span>
                    <strong className="truncate">{photo.file.name}</strong>
                    <small>
                      {taken
                        ? "Paired with " + assigned.file.name
                        : photo.problem || info || fileType(photo)}
                    </small>
                  </span>
                  {active && <Link />}
                </button>
                <button
                  className="icon-button"
                  title="Remove original"
                  aria-label={"Remove " + photo.file.name}
                  onClick={() => {
                    remove(photo.id);
                    if (originals.length === 1) onClose();
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            );
          }}
        </PhotoList>
      </div>
      {undo && (
        <button className="plain wide" onClick={undo}>
          Undo last change
        </button>
      )}
      <div className="dialog-actions">
        {row && original && (
          <button
            className="plain"
            onClick={() => {
              assign();
              onClose();
            }}
          >
            <Unlink />
            Unpair original
          </button>
        )}
        <button
          className="accent"
          onClick={() => {
            onClose();
            choose(undefined, !original ? row?.id : undefined);
          }}
        >
          <Plus />
          Add originals
        </button>
      </div>
    </Dialog>
  );
}
