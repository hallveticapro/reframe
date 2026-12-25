import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  ArrowLeftRight,
  FileCheck2,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Scan,
} from "lucide-react";
import { Dialog, IconButton, useFileUrl } from "./ui";
import { dimensions, type Row } from "./model";

type Point = { x: number; y: number };
const origin = { x: 0, y: 0 };
const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);
type View = "Edited" | "Split" | "Finished";
export function Viewer({ row, inspect }: { row: Row; inspect: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [position, setPosition] = useState(origin);
  const [split, setSplit] = useState(50);
  const [view, setView] = useState<View>("Split");
  const [bounds, setBounds] = useState({ w: 1, h: 1 });
  const edited = useFileUrl(row.file),
    finished = useFileUrl(row.result?.rendered ? row.result.file : undefined);
  const host = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const sliding = useRef(false);
  const [panning, setPanning] = useState(false);
  const width = row.result?.w || row.w!,
    height = row.result?.h || row.h!;
  const fit = Math.min(bounds.w / width, bounds.h / height);
  const minZoom = Math.min(1, fit),
    maxZoom = Math.max(4, fit * 4);
  const factor = zoom ? clamp(zoom, minZoom, maxZoom) : fit;
  const size = { w: width * factor, h: height * factor };
  const limitX = Math.max(0, (size.w - bounds.w) / 2),
    limitY = Math.max(0, (size.h - bounds.h) / 2);
  const x = clamp(position.x, -limitX, limitX),
    y = clamp(position.y, -limitY, limitY);
  const canPan = limitX > 1 || limitY > 1;
  const left = (bounds.w - size.w) / 2 + x,
    top = (bounds.h - size.h) / 2 + y;
  const visibleWidth = Math.min(size.w, bounds.w);
  const divider = Math.max(0, left) + (visibleWidth * split) / 100;
  const showSplit = !!finished && view === "Split";
  const edge = showSplit
    ? clamp(((divider - left) / size.w) * 100, 0, 100)
    : !finished || view === "Edited"
      ? 100
      : 0;
  function magnify(target: number, point: Point = origin) {
    if (!target) {
      setPosition(origin);
      setZoom(0);
      return;
    }
    const next = clamp(target, minZoom, maxZoom);
    const dx = Math.max(0, (width * next - bounds.w) / 2),
      dy = Math.max(0, (height * next - bounds.h) / 2);
    setPosition({
      x: clamp(point.x - ((point.x - x) * next) / factor, -dx, dx),
      y: clamp(point.y - ((point.y - y) * next) / factor, -dy, dy),
    });
    setZoom(next);
  }
  useLayoutEffect(() => {
    const box = host.current!;
    const measure = () =>
      setBounds({
        w: Math.max(1, box.clientWidth),
        h: Math.max(1, box.clientHeight),
      });
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(box);
    return () => watcher.disconnect();
  }, [expanded]);
  useEffect(() => {
    setView("Split");
    setSplit(50);
    setPosition(origin);
    setZoom(0);
  }, [row.result]);
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        document.querySelector("dialog[open]:not(.full-view)") ||
        (e.target instanceof Element &&
          e.target.closest("input,select,textarea,[contenteditable]"))
      )
        return;
      switch (e.key.toLowerCase()) {
        case "f":
          setExpanded(!expanded);
          break;
        case "0":
          magnify(0);
          break;
        case "1":
          magnify(1);
          break;
        case "+":
        case "=":
          magnify(factor * 1.5);
          break;
        case "-":
          magnify(factor / 1.5);
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    const wheel = (e: WheelEvent) => {
      if (e.metaKey || (!expanded && !canPan && !e.altKey && !e.ctrlKey))
        return;
      const box = host.current!.getBoundingClientRect();
      e.preventDefault();
      magnify(
        factor *
          Math.exp(-clamp(e.deltaY, -110, 110) / (e.ctrlKey ? 105 : 350)),
        {
          x: e.clientX - box.left - box.width / 2,
          y: e.clientY - box.top - box.height / 2,
        },
      );
    };
    const el = host.current!;
    window.addEventListener("keydown", key);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", key);
      el.removeEventListener("wheel", wheel);
    };
  });
  function slide(clientX: number) {
    const rect = host.current!.getBoundingClientRect();
    setSplit(
      clamp(
        Math.round(
          ((clientX - rect.left - Math.max(left, 0)) / visibleWidth) * 100,
        ),
        0,
        100,
      ),
    );
  }
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const points = pointers.current;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const handle = (e.target as Element).closest(".divider");
    sliding.current =
      points.size === 1 &&
      showSplit &&
      (!!handle || (!canPan && e.pointerType === "mouse"));
    if (sliding.current) {
      if (!handle) slide(e.clientX);
      host.current
        ?.querySelector<HTMLElement>(".divider")
        ?.focus({ preventScroll: true });
    } else if (canPan) setPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const points = pointers.current;
    const last = points.get(e.pointerId);
    if (!last) return;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (sliding.current) {
      slide(e.clientX);
      return;
    }
    const other = Array.from(points.entries()).find(
      ([id]) => id !== e.pointerId,
    )?.[1];
    if (other) {
      const prev = Math.hypot(last.x - other.x, last.y - other.y);
      const next = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      const rect = e.currentTarget.getBoundingClientRect();
      if (prev > 0 && next > 0)
        magnify((factor * next) / prev, {
          x: (other.x + e.clientX - rect.width) / 2 - rect.left,
          y: (other.y + e.clientY - rect.height) / 2 - rect.top,
        });
    } else if (canPan) {
      setPosition({
        x: clamp(x + e.clientX - last.x, -limitX, limitX),
        y: clamp(y + e.clientY - last.y, -limitY, limitY),
      });
    }
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) {
      setPanning(false);
      sliding.current = false;
    }
  }
  function sliderKey(e: KeyboardEvent) {
    const step = e.shiftKey ? 10 : 2;
    const values: Record<string, number> = {
      ArrowLeft: split - step,
      ArrowDown: split - step,
      ArrowRight: split + step,
      ArrowUp: split + step,
      Home: 0,
      End: 100,
    };
    if (Object.hasOwn(values, e.key)) {
      e.preventDefault();
      e.stopPropagation();
      setSplit(clamp(values[e.key], 0, 100));
    }
  }
  const frame = (
    <>
      <div className="picture">
        <div
          className={
            "viewport" +
            (canPan ? " movable" : "") +
            (panning ? " grabbing" : "")
          }
          ref={host}
          onPointerDown={begin}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
          onDoubleClick={(e) => {
            if (!(e.target as Element).closest(".divider"))
              magnify(zoom ? 0 : 1);
          }}
          onKeyDown={(e) => {
            if (!canPan || e.target !== e.currentTarget) return;
            const step = 45;
            if (
              ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                e.key,
              )
            ) {
              e.preventDefault();
              e.stopPropagation();
              setPosition({
                x: clamp(
                  x +
                    (e.key === "ArrowLeft"
                      ? step
                      : e.key === "ArrowRight"
                        ? -step
                        : 0),
                  -limitX,
                  limitX,
                ),
                y: clamp(
                  y +
                    (e.key === "ArrowUp"
                      ? step
                      : e.key === "ArrowDown"
                        ? -step
                        : 0),
                  -limitY,
                  limitY,
                ),
              });
            }
          }}
          tabIndex={canPan ? 0 : undefined}
          role="group"
          aria-label={
            canPan ? "Photo preview. Use arrow keys to pan." : "Photo preview"
          }
        >
          <div
            className="pair"
            style={{
              width: size.w,
              height: size.h,
              transform: "translate(" + left + "px," + top + "px)",
            }}
          >
            {edited && (
              <img
                src={edited}
                alt="Edited"
                draggable={false}
                style={{ clipPath: "inset(0 " + (100 - edge) + "% 0 0)" }}
              />
            )}
            {finished && (
              <img
                className="over"
                src={finished}
                alt="Finished"
                draggable={false}
                style={{ clipPath: "inset(0 0 0 " + edge + "%)" }}
              />
            )}
          </div>
          {showSplit && (
            <>
              {split > 18 && (
                <span
                  className="compare-label"
                  style={{
                    left: Math.max(0, left) + 8,
                    top: Math.max(0, top) + 8,
                  }}
                >
                  Edited
                </span>
              )}
              {split < 78 && (
                <span
                  className="compare-label"
                  style={{
                    right: Math.max(0, left) + 8,
                    top: Math.max(0, top) + 8,
                  }}
                >
                  Finished
                </span>
              )}
              <div
                role="slider"
                tabIndex={0}
                aria-label="Comparison"
                aria-orientation="horizontal"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={split}
                aria-valuetext={
                  split + "% edited, " + (100 - split) + "% finished"
                }
                onKeyDown={sliderKey}
                className="divider"
                style={{
                  left: clamp(divider, 1, bounds.w - 1),
                  top: Math.max(0, top),
                  height: Math.min(bounds.h, size.h),
                }}
              >
                <span>
                  <ArrowLeftRight />
                </span>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="view-tools">
        {finished ? (
          <div className="view-modes" role="group" aria-label="Preview mode">
            {(["Edited", "Split", "Finished"] as View[]).map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {v}
              </button>
            ))}
          </div>
        ) : row.result && !row.result.rendered ? (
          <button
            className="text-button pixel-note"
            onClick={inspect}
            title="Compare metadata"
          >
            <FileCheck2 />
            Pixels unchanged
          </button>
        ) : (
          <span className="current-size">{dimensions(width, height)} px</span>
        )}
        <div className="zoom-tools" role="group" aria-label="Zoom">
          <IconButton
            label="Zoom out"
            icon={Minus}
            disabled={factor <= minZoom}
            onClick={() => magnify(factor / 1.5)}
          />
          <button
            title="Actual pixels"
            aria-label={
              Math.max(1, Math.round(factor * 100)) +
              "% zoom. Show actual pixels (100%)"
            }
            aria-pressed={zoom === 1}
            onClick={() => magnify(1)}
          >
            {Math.max(1, Math.round(factor * 100))}%
          </button>
          <IconButton
            label="Zoom in"
            icon={Plus}
            disabled={factor >= maxZoom}
            onClick={() => magnify(factor * 1.5)}
          />
          <IconButton
            label="Fit photo"
            icon={Scan}
            aria-pressed={!zoom}
            onClick={() => magnify(0)}
          />
          <IconButton
            label={expanded ? "Exit full view" : "Full view"}
            icon={expanded ? Minimize : Maximize}
            onClick={() => setExpanded(!expanded)}
          />
        </div>
      </div>
    </>
  );
  return expanded ? (
    <Dialog
      title={row.file.name}
      className="full-view"
      onClose={() => setExpanded(false)}
    >
      {frame}
    </Dialog>
  ) : (
    frame
  );
}
