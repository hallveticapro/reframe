import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { createRoot } from "react-dom/client";
import { CircleAlert, ShieldCheck, Undo2, X } from "lucide-react";
import { Actions, BatchReview } from "./Actions";
import { Export } from "./Export";
import { About, Header, Help, Privacy, Settings, type Panel } from "./Header";
import { Metadata, Snapshot } from "./Metadata";
import { Original, OriginalLibrary } from "./Original";
import { SiteFooter } from "./Site";
import { Stage } from "./Stage";
import { editedTypes, modes, originalTypes, restores } from "./model";
import { commandKey, IconButton } from "./ui";
import { useWorkspace } from "./useWorkspace";
import "@fontsource-variable/dm-sans/wght.css";
import "./style.css";
import "./studio.css";
import "./panels.css";
import "./mobile.css";

function App() {
  const s = useWorkspace();
  const {
    rows,
    row,
    original,
    originals,
    mode,
    busy,
    prefs,
    change,
    chooseMode,
  } = s;
  const [panel, setPanel] = useState<Panel>();
  const editInput = useRef<HTMLInputElement>(null),
    originalInput = useRef<HTMLInputElement>(null);
  const target = useRef<{ replace?: number; pairWith?: number }>({});
  const showOriginal = restores(mode) || mode === "Inspect";
  const close = () => setPanel(undefined);
  const inspect = () => setPanel("metadata");
  const review = () => setPanel("batch");
  const openLibrary = () => setPanel("originals");
  function choose(source: boolean, replace?: number, pairWith?: number) {
    if (busy || s.sampleBusy) return;
    const input = (source ? originalInput : editInput).current!;
    input.multiple = !replace;
    target.current = { replace, pairWith };
    input.oncancel = () => {
      target.current = {};
      input.multiple = true;
    };
    input.click();
  }
  function fromInput(e: ChangeEvent<HTMLInputElement>, source: boolean) {
    const input = e.currentTarget;
    if (input.files?.length)
      s.add(
        input.files,
        source,
        target.current.replace,
        target.current.pairWith,
      );
    input.value = "";
    input.multiple = true;
    target.current = {};
  }
  const chooseOriginal = (id?: number, pairWith?: number) =>
    choose(true, id, pairWith);
  const chooseEdit = (id?: number) => choose(false, id);
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      const key = commandKey(e, prefs.shortcuts);
      if (
        !key ||
        panel ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof Element && e.target.closest("[role=slider]"))
      )
        return;
      const index = rows.findIndex((r) => r.id === row?.id);
      const next =
        key === "arrowleft"
          ? rows[index - 1]
          : key === "arrowright"
            ? rows[index + 1]
            : undefined;
      if (next) s.select(next.id);
      else if (key === "o") chooseEdit();
      else if (key === "m" && (row || original)) inspect();
      else if (key === "?") setPanel("help");
      else if (key === "escape" && s.job) s.cancel();
      else return;
      e.preventDefault();
    }
    function paste(e: ClipboardEvent) {
      if (
        !panel &&
        !busy &&
        !s.sampleBusy &&
        !document.querySelector("dialog[open]") &&
        e.clipboardData?.files.length
      ) {
        e.preventDefault();
        s.add(e.clipboardData.files, false);
      }
    }
    function preventNavigation(e: DragEvent) {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    }
    window.addEventListener("paste", paste);
    window.addEventListener("keydown", keyboard);
    window.addEventListener("dragover", preventNavigation);
    window.addEventListener("drop", preventNavigation);
    return () => {
      window.removeEventListener("paste", paste);
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("dragover", preventNavigation);
      window.removeEventListener("drop", preventNavigation);
    };
  });
  return (
    <>
      <Header
        mode={mode}
        chooseMode={chooseMode}
        busy={busy}
        setPanel={setPanel}
        dark={s.dark}
        change={change}
      />
      <main className={"shell" + (row ? " has-photo" : "")}>
        <div className="title">
          <h1>{modes[mode][0]}</h1>
          {!row && !original && (
            <p className="purpose">
              {mode === "Finish"
                ? "Upscale an edit, restore its camera details, or both."
                : modes[mode][1]}
            </p>
          )}
          <button className="privacy" onClick={() => setPanel("privacy")}>
            <ShieldCheck /> Browser only
          </button>
        </div>
        <input
          hidden
          aria-label="Edited photos"
          type="file"
          ref={editInput}
          multiple
          accept={editedTypes}
          onChange={(e) => fromInput(e, false)}
        />
        <input
          hidden
          aria-label="Original photos"
          type="file"
          ref={originalInput}
          multiple
          accept={originalTypes}
          onChange={(e) => fromInput(e, true)}
        />
        <div className={"workspace" + (s.batch ? " with-batch" : "")}>
          <Stage
            row={row}
            rows={rows}
            original={s.waitingOriginal}
            mode={mode}
            busy={busy}
            job={s.job}
            shortcuts={prefs.shortcuts}
            sampleBusy={s.sampleBusy}
            sample={s.sample}
            choose={chooseEdit}
            add={(files) => s.add(files, false)}
            select={s.select}
            remove={s.remove}
            clear={s.clear}
            inspect={inspect}
            useAsOriginal={s.asOriginal}
            review={review}
          />
          <aside aria-label="Photo settings">
            {showOriginal && (
              <Original
                mode={mode}
                busy={busy}
                row={row}
                assignments={s.assignments}
                original={original}
                originals={originals}
                location={prefs.location}
                setLocation={(location) => change({ location })}
                choose={chooseOriginal}
                add={(files) =>
                  s.add(
                    files,
                    true,
                    undefined,
                    row && !original ? row.id : undefined,
                  )
                }
                assign={s.assign}
                remove={s.remove}
                clear={s.clearOriginals}
                openLibrary={openLibrary}
                inspect={inspect}
              />
            )}
            <Export
              row={row}
              removeAI={s.policy.removeAI}
              busy={busy}
              mode={mode}
              prefs={prefs}
              change={change}
              limit={s.limit}
              limitingPhoto={s.limitingPhoto}
              chooseMode={chooseMode}
              inspect={inspect}
            />
            <Actions
              workspace={s}
              confirm={() => setPanel("unchanged")}
              inspect={inspect}
              showSnapshot={() => setPanel("snapshot")}
              review={review}
            />
          </aside>
        </div>
        {!!(row || originals.length) && (
          <div className="workspace-foot">
            <span>
              {s.batch ? rows.length + " edits" : row ? "1 edit" : ""}
              {rows.length && originals.length ? " · " : ""}
              {originals.length
                ? originals.length +
                  " original" +
                  (originals.length > 1 ? "s" : "")
                : ""}
            </span>
            <button className="text-button" disabled={busy} onClick={s.clear}>
              Clear all
            </button>
          </div>
        )}
      </main>
      <SiteFooter newTab={!!(row || originals.length || s.job || s.recovery)} />
      {(s.message || s.recovery) && (
        <div className="toast" role="status">
          {s.message && <CircleAlert />}
          <span>{s.message || s.recovery?.message}</span>
          {s.recovery && (
            <button onClick={s.undo}>
              <Undo2 />
              Undo
            </button>
          )}
          <IconButton icon={X} label="Dismiss" onClick={s.dismiss} />
        </div>
      )}
      {panel === "settings" && (
        <Settings
          prefs={prefs}
          change={change}
          busy={busy}
          policy={s.policy}
          setPolicy={s.updatePolicy}
          reset={s.reset}
          onClose={close}
        />
      )}
      {panel === "help" && <Help onClose={close} />}
      {panel === "about" && <About onClose={close} />}
      {panel === "privacy" && <Privacy onClose={close} />}
      {panel === "metadata" && (
        <Metadata
          original={original}
          row={row}
          busy={busy}
          onClose={close}
          openSnapshot={() => setPanel("snapshot")}
        />
      )}
      {panel === "originals" && (
        <OriginalLibrary
          originals={originals}
          assignments={s.assignments}
          original={original}
          row={row}
          choose={chooseOriginal}
          assign={s.assign}
          remove={s.remove}
          undo={s.recovery ? s.undo : undefined}
          onClose={close}
        />
      )}
      {panel === "snapshot" && (
        <Snapshot
          row={row}
          original={original}
          onClose={close}
          onExport={(photo) => {
            close();
            s.download("snapshot", photo);
          }}
        />
      )}
      {(panel === "batch" || panel === "unchanged") && (
        <BatchReview
          workspace={s}
          confirm={panel === "unchanged"}
          onClose={close}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
