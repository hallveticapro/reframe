import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  addFiles,
  captureDefaults,
  defaults,
  empty,
  invalidate,
  pair,
  removePhoto,
  removePhotos,
  sameRender,
  scalable,
  usesRenderer,
  restores,
  type Gallery,
  type MetadataPolicy,
  type Mode,
  type Photo,
  type Preferences,
  type Row,
} from "./model";
import { applyTheme, initialPrefs, isDark, systemTheme } from "./theme";
import { scaleLimit } from "./engine";
import { readPhoto } from "./photos";
import { archive, describeError, finish, save, snapshot } from "./processing";

import type { Job } from "./jobs";

function useImportProgress(
  next: Photo | undefined,
  rows: Row[],
  originals: Photo[],
) {
  const [started, setStarted] = useState<number>();
  const active = !!next;
  useEffect(() => {
    if (!active) {
      setStarted(undefined);
      return;
    }
    const start = performance.now();
    const timer = setTimeout(() => setStarted(start), 250);
    return () => clearTimeout(timer);
  }, [active]);
  if (!next || started === undefined) return;
  const photos = [...rows, ...originals];
  const checked = photos.filter((p) => p.state !== "reading").length;
  return {
    stage: "open",
    plan: ["open"],
    started,
    number: checked + 1,
    total: photos.length,
    file: next.file.name,
    id: next.id,
  } satisfies Job;
}

type Recovery = {
  gallery: Gallery;
  prefs: Preferences;
  mode: Mode;
  policy: MetadataPolicy;
  message: string;
  settings?: boolean;
  previous?: Recovery;
};
function useTheme(prefs: Preferences) {
  const [systemDark, setSystemDark] = useState(systemTheme.matches);
  const dark = isDark(prefs.theme, systemDark);
  useEffect(() => {
    const changed = () => setSystemDark(systemTheme.matches);
    systemTheme.addEventListener("change", changed);
    return () => systemTheme.removeEventListener("change", changed);
  }, []);
  useLayoutEffect(() => applyTheme(dark), [dark]);
  useEffect(() => {
    try {
      const selected = JSON.stringify(prefs);
      if (selected === JSON.stringify(defaults))
        localStorage.removeItem("reframe");
      else localStorage.setItem("reframe", selected);
    } catch {}
  }, [prefs]);
  return dark;
}

const policyKey = "reframe.metadata";

function initialPolicy(): MetadataPolicy {
  try {
    const saved = JSON.parse(sessionStorage.getItem(policyKey) ?? "null");
    return {
      identifiers: saved?.identifiers === true,
      descriptive: saved?.descriptive !== false,
      removeAI: saved?.removeAI === true,
    };
  } catch {
    return captureDefaults;
  }
}

export function useWorkspace() {
  const [gallery, setGallery] = useState<Gallery>(empty);
  const [prefs, setPrefs] = useState(initialPrefs);
  const [mode, setMode] = useState<Mode>("Finish");
  const [policy, setPolicy] = useState(initialPolicy);
  useEffect(() => {
    try {
      const selected = JSON.stringify(policy);
      if (selected === JSON.stringify(captureDefaults))
        sessionStorage.removeItem(policyKey);
      else sessionStorage.setItem(policyKey, selected);
    } catch {}
  }, [policy]);
  const [job, setJob] = useState<Job>();
  const [message, setMessage] = useState("");
  const [recovery, setRecovery] = useState<Recovery>();
  const [sampleBusy, setSampleBusy] = useState(false);
  const nextId = useRef(1);
  const saved = useRef(new WeakSet<File>());
  const controller = useRef<AbortController | null>(null);
  const dark = useTheme(prefs);
  const { rows, originals } = gallery;
  const row = rows.find((r) => r.id === gallery.selected) || rows[0];
  const hasSource = restores(mode) || mode === "Inspect";
  const sources = useMemo(
    () => new Map(originals.map((p) => [p.id, p])),
    [originals],
  );
  const sourceFor = (r: Row) =>
    r.originalId === undefined ? undefined : sources.get(r.originalId);
  const original = !hasSource
    ? undefined
    : row
      ? sourceFor(row)
      : (gallery.preview && sources.get(gallery.preview)) || originals[0];
  const assignments = useMemo(() => {
    const map = new Map<number, Row>();
    for (const r of rows) if (r.originalId) map.set(r.originalId, r);
    return map;
  }, [rows]);
  const paired = restores(mode) ? assignments.size : 0;

  const batch = rows.length > 1;
  const busy = !!job;
  const sourcePending = originals.find((r) => r.state === "reading");
  const editPending = rows.find((r) => r.state === "reading");
  const next = editPending ?? (hasSource ? sourcePending : undefined);
  const reading = !!next;
  const opening = useImportProgress(next, rows, hasSource ? originals : []);
  const finished = rows.flatMap((r) => (r.result ? [r.result.file] : []));
  const ready = useMemo(() => rows.filter((r) => r.state === "ready"), [rows]);
  const pending = ready.filter(
    (r) =>
      !r.result &&
      (mode !== "Restore" || r.originalId) &&
      !(restores(mode) && sourceFor(r)?.problem),
  );
  const render = usesRenderer(mode, prefs.scale);
  const bounds = useMemo(() => scaleLimit(ready, render), [ready, render]);
  const limit = scalable(mode)
    ? Math.max(mode === "Finish" ? 1 : 0, bounds.limit)
    : 10;
  const limitingPhoto = batch && limit < prefs.scale ? bounds.row : undefined;
  const canRun =
    !!pending.length && !reading && !sampleBusy && limit >= prefs.scale;
  function patch(id: number, change: Partial<Row>) {
    setGallery((g) => ({
      ...g,
      rows: g.rows.map((r) => (r.id === id ? { ...r, ...change } : r)),
    }));
  }
  function useRead(photo: Photo | undefined, source: boolean) {
    useEffect(() => {
      if (!photo) return;
      const control = new AbortController();
      const complete = (fields: Partial<Photo>) => {
        if (control.signal.aborted) return;
        if (!source) patch(photo.id, fields);
        else
          setGallery((g) => ({
            ...g,
            originals: g.originals.map((p) =>
              p.id === photo.id ? { ...p, ...fields } : p,
            ),
          }));
      };
      readPhoto(photo, source, control.signal).then(
        (data) => complete({ ...data, state: "ready" }),
        (error) =>
          complete({ problem: describeError(error), state: "invalid" }),
      );
      return () => control.abort();
    }, [photo?.id, source]);
  }
  useRead(sourcePending, true);
  useRead(editPending, false);
  const unsaved = (g?: Gallery) =>
    !!g?.rows.some((r) => r.result && !saved.current.has(r.result.file));
  useEffect(() => {
    const inProgress = () =>
      controller.current ||
      unsaved(gallery) ||
      unsaved(recovery?.gallery) ||
      unsaved(recovery?.previous?.gallery);
    if (!inProgress()) return;
    function leaving(e: BeforeUnloadEvent) {
      if (!inProgress()) return;
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", leaving);
    return () => window.removeEventListener("beforeunload", leaving);
  }, [gallery, recovery, busy]);
  useEffect(() => {
    if (
      !recovery ||
      recovery.settings ||
      recovery.previous ||
      unsaved(recovery.gallery)
    )
      return;
    const timer = setTimeout(() => setRecovery(undefined), 12000);
    return () => clearTimeout(timer);
  }, [recovery]);
  function dismiss() {
    setRecovery(undefined);
    setMessage("");
  }
  function remember(message: string, settings = false) {
    setMessage("");
    const previous =
      recovery?.settings || unsaved(recovery?.gallery)
        ? recovery
        : recovery?.previous;
    setRecovery({
      gallery,
      prefs,
      policy,
      mode,
      message,
      settings,
      previous: previous && { ...previous, previous: undefined },
    });
  }
  function undo() {
    if (!recovery || busy) return;
    setPrefs({
      ...recovery.prefs,
      theme: prefs.theme,
      shortcuts: prefs.shortcuts,
    });
    setMode(recovery.mode);
    setPolicy(recovery.policy);
    setGallery(recovery.gallery);
    setRecovery(recovery.previous);
    setMessage("");
  }
  function configure(
    next: Preferences,
    metadata: MetadataPolicy,
    nextMode: Mode,
  ) {
    const toolsChanged = mode !== nextMode;
    const renderChanged = !sameRender(prefs, next);
    const sourceChanged =
      next.location !== prefs.location ||
      next.naming !== prefs.naming ||
      metadata.identifiers !== policy.identifiers ||
      metadata.descriptive !== policy.descriptive;
    const affects = (r: Row) =>
      toolsChanged ||
      metadata.removeAI !== policy.removeAI ||
      (renderChanged && scalable(mode)) ||
      (sourceChanged && restores(mode) && !!r.originalId);
    if (!busy && rows.some(affects)) {
      if (
        rows.some((r) => (r.result || r.local) && affects(r)) &&
        !recovery?.settings
      )
        remember("Previous export kept. Undo to return to it.", true);
      setGallery((g) => ({
        ...g,
        rows: g.rows.map((r) =>
          affects(r) ? invalidate(r, !toolsChanged && !renderChanged) : r,
        ),
      }));
    }
    setMode(nextMode);
    setPrefs(next);
    setPolicy(metadata);
  }
  const change = (next: Partial<Preferences>) =>
    configure({ ...prefs, ...next }, policy, mode);
  const chooseMode = (next: Mode) => configure(prefs, policy, next);
  const updatePolicy = (next: MetadataPolicy) => configure(prefs, next, mode);
  const reset = () => configure(defaults, captureDefaults, mode);
  function add(
    files: FileList | File[],
    source: boolean,
    replace?: number,
    pairWith?: number,
  ) {
    if (!files.length || controller.current) return;
    const selected = Array.from(files);
    const photos = selected.map((file): Photo => ({
      id: nextId.current++,
      file,
      tags: {},
      state: "reading",
    }));
    dismiss();
    if (replace)
      remember(
        source
          ? "Original replaced"
          : row?.originalId
            ? "Edit replaced. Original still paired."
            : "Edited photo replaced",
      );
    else if (source && rows.some((r) => r.result && !r.originalId)) {
      const next = addFiles(gallery, photos, true, undefined, pairWith);
      if (next.rows.some((r, i) => rows[i].result && !r.result))
        remember("Original paired. Undo to recover the previous export.");
    }
    setGallery((g) => addFiles(g, photos, source, replace, pairWith));
  }
  function asOriginal(r: Row) {
    remember("Moved to original photos");
    const p: Photo = {
      id: nextId.current++,
      file: r.file,
      tags: {},
      state: "reading",
    };
    setGallery((g) => addFiles(removePhoto(g, r.id), [p], true));
  }
  function assign(id?: number) {
    if (busy) return;
    if (!row) {
      setGallery((g) => ({ ...g, preview: id, awaitingEdit: id }));
      return;
    }
    if (id === row.originalId) return;
    if (id && assignments.has(id)) return;
    remember(id ? "Original paired" : "Original unpaired");
    setGallery((g) => ({
      ...g,
      rows: g.rows.map((r) => (r.id === row.id ? pair(r, id) : r)),
    }));
  }
  function remove(id: number) {
    if (busy) return;
    remember(
      originals.some((p) => p.id === id) ? "Original removed" : "Edit removed",
    );
    setGallery((g) => removePhoto(g, id));
  }
  function clearOriginals() {
    if (busy) return;
    remember("Originals removed");
    setGallery((g) => removePhotos(g, new Set(g.originals.map((p) => p.id))));
  }
  function clear() {
    if (busy) return;
    remember("Workspace cleared");
    setGallery(empty);
  }
  const select = useCallback((id: number) => {
    setGallery((g) => (g.selected === id ? g : { ...g, selected: id }));
  }, []);
  async function sample() {
    if (sampleBusy || busy) return;
    setSampleBusy(true);
    try {
      const response = await fetch("/samples/alpenglow.jpg", {
        redirect: "error",
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("image/jpeg")
      )
        throw Error();
      add(
        [
          new File([await response.blob()], "Alpenglow.jpg", {
            type: "image/jpeg",
          }),
        ],
        false,
      );
    } catch {
      setMessage(
        "The sample couldn’t load. Try again when connected or choose a photo.",
      );
    } finally {
      setSampleBusy(false);
    }
  }
  function savePhoto(file: File) {
    save(file, file.name);
    saved.current.add(file);
  }
  async function run() {
    if (controller.current || !canRun || mode === "Inspect") return;
    const control = (controller.current = new AbortController());
    const { signal } = control;
    const started = performance.now();
    const names = new Set(
      finished.map((f) => f.name.normalize().toLowerCase()),
    );
    dismiss();
    try {
      for (const [i, r] of pending.entries()) {
        if (signal.aborted) break;
        const current = {
          id: r.id,
          file: r.file.name,
          number: i + 1,
          total: pending.length,
          started,
        };
        if (r.error) patch(r.id, { error: undefined });
        try {
          const result = await finish(
            r,
            sourceFor(r),
            { mode, prefs, policy },
            names,
            signal,
            (activity) => setJob({ ...current, ...activity }),
            (local) => patch(r.id, { local }),
          );
          signal.throwIfAborted();
          names.add(result.file.name.normalize().toLowerCase());
          patch(r.id, { result, local: undefined });
          if (!batch && result.report?.status !== "partial")
            savePhoto(result.file);
        } catch (err) {
          patch(r.id, {
            error: signal.aborted ? "Cancelled" : describeError(err),
          });
        }
      }
    } finally {
      controller.current = null;
      setJob(undefined);
      if (signal.aborted && batch)
        setMessage("Batch cancelled. Finished photos are still available.");
    }
  }
  async function download(kind: "zip" | "snapshot", source?: Photo) {
    if (controller.current) return;
    const control = (controller.current = new AbortController());
    const started = performance.now();
    dismiss();
    try {
      if (kind === "zip") {
        await archive(finished, control.signal, (i, done, size) =>
          setJob({
            stage: "zip",
            plan: ["zip"],
            started,
            file: finished[i - 1].name,
            number: i,
            total: finished.length,
            bytes: { done, size },
          }),
        );
        finished.forEach((file) => saved.current.add(file));
      }
      if (source) {
        await snapshot(source, control.signal, (activity) =>
          setJob({
            ...activity,
            plan: ["read", "report"],
            started,
            file: source.file.name,
            number: 1,
            total: 1,
          }),
        );
      }
    } catch (err) {
      setMessage(control.signal.aborted ? "Cancelled" : describeError(err));
    } finally {
      controller.current = null;
      setJob(undefined);
    }
  }
  function cancel() {
    if (controller.current) return controller.current.abort();
    if (!opening) return;
    remember("Stopped reading photos. Undo to resume.");
    setGallery((g) => {
      const photos = hasSource ? [...g.rows, ...g.originals] : g.rows;
      const pending = photos.filter((p) => p.state === "reading");
      return removePhotos(g, new Set(pending.map((p) => p.id)));
    });
  }
  async function share(file: File) {
    try {
      await navigator.share({ files: [file] });
      saved.current.add(file);
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError"))
        setMessage("Sharing isn’t available here. Use Save image instead.");
    }
  }
  return {
    rows,
    originals,
    assignments,
    sourceFor,
    original,
    row,
    waitingOriginal:
      original?.id === gallery.awaitingEdit ? original : undefined,
    job: job ?? opening,
    busy,
    mode,
    prefs,
    policy,
    dark,
    reading,
    paired,
    finished,
    pending,
    batch,
    limit,
    limitingPhoto,
    canRun,
    message,
    recovery,
    dismiss,
    undo,
    chooseMode,
    change,
    updatePolicy,
    reset,
    select,
    add,
    sample,
    sampleBusy,
    asOriginal,
    assign,
    remove,
    clear,
    clearOriginals,
    run,
    cancel,
    download,
    share,
    savePhoto,
    saveRequested: (file: File) => saved.current.has(file),
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
