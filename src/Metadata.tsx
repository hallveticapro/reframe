import { useMemo, useState } from "react";
import {
  CheckCheck,
  ChevronRight,
  Eye,
  EyeOff,
  FileJson,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { comparison, isIdentifier, isLocation } from "./details";
import {
  type Photo,
  type Row,
  isTransferred,
  reviewMessage,
  verifiedFields,
} from "./model";
import { Dialog, SearchField, Thumbnail } from "./ui";

type Props = {
  original?: Photo;
  row?: Row;
  busy: boolean;
  onClose: () => void;
  openSnapshot: () => void;
};
const needsReview = (status: string) =>
  status === "failed" || status === "conflict" || status === "unsupported";

export function Metadata({
  original,
  row,
  busy,
  onClose,
  openSnapshot,
}: Props) {
  const [query, setQuery] = useState("");
  const [reveal, setReveal] = useState(false);
  const [filter, setFilter] = useState<
    "All" | "Changes" | "Transferred" | "Review"
  >("All");
  const groups = useMemo(() => comparison(original, row), [original, row]);
  const columns = [
    original && "Original",
    row && "Edited",
    row?.result && "Finished",
  ];
  const normalized = query.trim().toLowerCase();
  const visible = groups
    .map(({ group, fields }) => ({
      group,
      fields: fields.filter((f) => {
        if (filter === "Changes" && !f.changed) return false;
        if (filter === "Transferred" && !isTransferred(f.status)) return false;
        if (filter === "Review" && !needsReview(f.status)) return false;
        if (!normalized) return true;
        const sensitive = isLocation(f.key) || isIdentifier(f.key);
        return [
          f.key,
          f.label,
          group,
          f.status,
          ...(reveal || !sensitive ? f.values : []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalized);
      }),
    }))
    .filter((g) => g.fields.length);
  const privateFields = groups.some((g) =>
    g.fields.some((f) => isLocation(f.key) || isIdentifier(f.key)),
  );
  const report = row?.result?.report;
  const copied = verifiedFields(report);
  const review = groups.some((g) =>
    g.fields.some((f) => needsReview(f.status)),
  );
  return (
    <Dialog title="Metadata comparison" className="metadata" onClose={onClose}>
      <div className="meta-controls">
        {row?.result ? (
          <p className="note">
            <CheckCheck />
            {row.result.restored
              ? copied + " capture fields verified."
              : row.result.mode === "Clean"
                ? "Location and device cleanup verified."
                : row.result.mode === "Upscale"
                  ? "Upscale only. No camera details were restored."
                  : row.result.rendered
                    ? "No original supplied."
                    : "Unchanged copy. All existing metadata kept."}{" "}
            {report?.status === "partial"
              ? reviewMessage(report)
              : report
                ? "The metadata step preserved the image pixels."
                : "Image type and dimensions verified."}
          </p>
        ) : (
          <p className="note">
            <ShieldCheck />
            {original?.state === "reading"
              ? "Reading your original…"
              : original &&
                  groups.some(
                    (g) =>
                      g.group === "Capture" &&
                      g.fields.some((f) => f.values[0]),
                  )
                ? "Camera details from your original. Export checks for more."
                : "Local preview. Export can find more details."}
          </p>
        )}
        <div className="meta-search">
          <SearchField
            placeholder="Search fields or values"
            label="Search metadata"
            value={query}
            onChange={setQuery}
          />
          {privateFields && (
            <button
              aria-pressed={reveal}
              className="plain"
              onClick={() => setReveal(!reveal)}
            >
              {reveal ? <EyeOff /> : <Eye />}
              {reveal ? "Hide private details" : "Reveal private details"}
            </button>
          )}
        </div>
        {row?.result && (
          <div
            className="meta-filter"
            role="group"
            aria-label="Filter metadata"
          >
            {(
              [
                "All",
                "Changes",
                ...(row.result.restored ? ["Transferred" as const] : []),
                ...(review ? ["Review" as const] : []),
              ] as const
            ).map((key) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {key}
              </button>
            ))}
          </div>
        )}
      </div>
      {visible.length > 0 ? (
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Photo metadata"
        >
          <table>
            <caption className="sr-only">Metadata values by file</caption>
            <thead>
              <tr>
                <th scope="col">Field</th>
                {columns.map((c) =>
                  c ? (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ) : null,
                )}
                {row?.result && <th scope="col">Result</th>}
              </tr>
            </thead>
            {visible.map(({ group, fields }) => (
              <tbody key={group}>
                <tr className="group-heading">
                  <th
                    colSpan={
                      1 + columns.filter(Boolean).length + Number(!!row?.result)
                    }
                    scope="rowgroup"
                  >
                    {group}
                  </th>
                </tr>
                {fields.map(({ key, label, values, status, source }) => (
                  <tr key={key}>
                    <th scope="row" title={key}>
                      {label}
                      {source && <small>From {source}</small>}
                    </th>
                    {columns.map((name, i) =>
                      name ? (
                        <td key={name} data-label={name}>
                          {!values[i] ? (
                            <span className="muted">—</span>
                          ) : !reveal &&
                            (isLocation(key) || isIdentifier(key)) ? (
                            <span className="masked">
                              <LockKeyhole />
                              Hidden
                            </span>
                          ) : (
                            values[i]
                          )}
                        </td>
                      ) : null,
                    )}
                    {row?.result && (
                      <td data-label="Result" className="outcome">
                        <span data-status={status}>{status}</span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      ) : (
        <div className="no-matches">
          <span role="status">No matching fields.</span>
          <button
            className="plain"
            onClick={(event) => {
              setFilter("All");
              setQuery("");
              event.currentTarget
                .closest("dialog")
                ?.querySelector<HTMLInputElement>("input[type=search]")
                ?.focus();
            }}
          >
            Reset filters
          </button>
        </div>
      )}
      <div className="dialog-actions">
        <button className="plain" onClick={openSnapshot} disabled={busy}>
          <FileJson />
          Private JSON
        </button>
        <button className="accent" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}
export function Snapshot({
  row,
  original,
  onClose,
  onExport,
}: {
  row?: Row;
  original?: Photo;
  onClose: () => void;
  onExport: (photo: Photo) => void;
}) {
  return (
    <Dialog title="Download private metadata" onClose={onClose}>
      <div className="prose">
        <p>
          Extract raw and formatted metadata. The JSON may contain exact
          coordinates, serial numbers and private notes, even with location
          turned off.
        </p>
        <p>
          Processing stays in your browser. Keep the original to preserve any
          binary data.
        </p>
        {([original, row] as const).map(
          (p, i) =>
            p && (
              <button
                className="list-choice"
                key={p.id}
                disabled={p.state !== "ready"}
                onClick={() => onExport(p)}
              >
                <Thumbnail photo={p} />
                <span>
                  Download {i ? "edit" : "original"} JSON
                  <small className="truncate">{p.file.name}</small>
                </span>
                <ChevronRight />
              </button>
            ),
        )}
        <button className="plain" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
