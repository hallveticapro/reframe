import {
  Camera,
  Check,
  ChevronDown,
  CircleHelp,
  Expand,
  FileSearch,
  ImageUpscale,
  LayoutGrid,
  LockKeyhole,
  Monitor,
  Moon,
  RotateCcw,
  Server,
  Settings2,
  ShieldCheck,
  Sun,
  type LucideIcon,
} from "lucide-react";
import {
  modes,
  type MetadataPolicy,
  type Mode,
  type Preferences,
} from "./model";
import { Dialog, IconButton, Popover, Select, Toggle } from "./ui";

const icons: Record<Mode, LucideIcon> = {
  Finish: ImageUpscale,
  Upscale: Expand,
  Clean: ShieldCheck,
  Restore: Camera,
  Inspect: FileSearch,
};
export type Panel =
  | "settings"
  | "help"
  | "privacy"
  | "metadata"
  | "originals"
  | "batch"
  | "unchanged"
  | "snapshot";
type HeaderProps = {
  mode: Mode;
  chooseMode: (next: Mode) => void;
  busy: boolean;
  setPanel: (panel?: Panel) => void;
  dark: boolean;
  change: (next: Partial<Preferences>) => void;
};
export function Header({
  mode,
  chooseMode,
  busy,
  setPanel,
  dark,
  change,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="shell header-inner">
        <div className="brand">
          <svg width="35" height="35" aria-hidden="true" viewBox="0 0 48 48">
            <rect width="48" height="48" rx="13" fill="var(--accent)" />
            <path
              d="M10 26V11h15m13 11v15H23M16.5 31.5l15-15m-10 0h10v10"
              fill="none"
              stroke="var(--ink)"
              strokeWidth="4.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Reframe
        </div>
        <nav aria-label="Workspace">
          <Popover
            label="Tools"
            align="left"
            disabled={busy}
            trigger={
              <>
                <LayoutGrid />
                Tools
                <ChevronDown className="chevron" />
              </>
            }
          >
            {Object.entries(modes).map(([key, [label, description]]) => {
              const Icon = icons[key as Mode];
              return (
                <button
                  key={key}
                  onClick={() => chooseMode(key as Mode)}
                  aria-pressed={key === mode}
                >
                  <Icon />
                  <span>
                    {label}
                    <small>{description}</small>
                  </span>
                  {key === mode && <Check className="tick" />}
                </button>
              );
            })}
            <button className="compact-help" onClick={() => setPanel("help")}>
              <CircleHelp />
              Help and shortcuts
            </button>
          </Popover>
        </nav>
        <div className="header-actions">
          <IconButton
            label="Help and shortcuts"
            icon={CircleHelp}
            onClick={() => setPanel("help")}
          />
          <IconButton
            label={dark ? "Use light theme" : "Use dark theme"}
            icon={dark ? Sun : Moon}
            onClick={() => change({ theme: dark ? "Light" : "Dark" })}
          />
          <button
            className="settings-button"
            onClick={() => setPanel("settings")}
            aria-label="Settings"
          >
            <Settings2 />
            <span>Settings</span>
          </button>
        </div>
      </div>
    </header>
  );
}
type SettingsProps = {
  prefs: Preferences;
  change: (next: Partial<Preferences>) => void;
  policy: MetadataPolicy;
  setPolicy: (p: MetadataPolicy) => void;
  reset: () => void;
  busy: boolean;
  onClose: () => void;
};
export function Settings({
  prefs,
  change,
  policy,
  setPolicy,
  reset,
  busy,
  onClose,
}: SettingsProps) {
  return (
    <Dialog title="Settings" onClose={onClose}>
      <section className="options">
        <label className="setting">
          <span>Theme</span>
          <Select
            label="Theme"
            options={{ System: "System", Dark: "Dark", Light: "Light" }}
            value={prefs.theme}
            onChange={(theme) =>
              change({ theme: theme as Preferences["theme"] })
            }
          />
        </label>
        <Toggle
          label="Use original filename"
          detail="Use the camera filename when paired. Exports always end in _optimized."
          checked={prefs.naming}
          disabled={busy}
          onChange={(naming) => change({ naming })}
        />
        <Toggle
          label="Include location"
          detail="Restore available GPS coordinates when paired."
          checked={prefs.location}
          disabled={busy}
          onChange={(location) => change({ location })}
        />
        <p className="note">
          <Monitor />
          These preferences, scale, format and quality stay on this device.
          Photos and reports stay out of storage.
        </p>
      </section>
      <section className="options">
        <h3>For this session</h3>
        <Toggle
          label="Credits and descriptions"
          detail="Include photographer, rights, captions and keywords. Text can reveal a location."
          checked={policy.descriptive}
          disabled={busy}
          onChange={(descriptive) => setPolicy({ ...policy, descriptive })}
        />
        <Toggle
          label="Camera identifiers"
          detail="Include private owner names and serial numbers from the original."
          checked={policy.identifiers}
          disabled={busy}
          onChange={(identifiers) => setPolicy({ ...policy, identifiers })}
        />
      </section>
      <div className="dialog-actions">
        <button className="plain" disabled={busy} onClick={reset}>
          <RotateCcw />
          Reset defaults
        </button>
        <button className="accent" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}
export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Using Reframe" onClose={onClose}>
      <div className="prose">
        <h3>Start with either photo</h3>
        <p>
          Choose an edited PNG, JPEG or WebP. It supplies every pixel. A camera
          original, including an iPhone HEIC, can add capture details. You can
          add it first.
        </p>
        <h3>Copy metadata at 1×</h3>
        <p>
          Choose 1× to keep the edit’s format, dimensions and pixels. Pair an
          original, check the location setting, then tap Copy metadata &amp;
          download. Without an original, 1× saves an unchanged copy.
        </p>
        <h3>Finish a batch</h3>
        <p>
          Choose several files together. Matching names like IMG_2001.HEIC and
          IMG_2001_edited.png pair automatically. Review each match and its
          location before processing. Unpaired edits can still finish.
        </p>
        <h3>Check the result</h3>
        <p>
          Drag the divider between the edit and export. Zoom in to check detail,
          then open Metadata to see what transferred. On iPhone, use Share to
          save to Photos or Save image for Files.
        </p>
        <h3>Need another tool?</h3>
        <p>
          Tools lets you restore capture details or clean personal data at the
          existing size. Inspect compares files without changing them. For
          missing fields, try the unmodified camera original from Files.
        </p>
        <h3>Keyboard shortcuts</h3>
        <dl className="shortcuts">
          {[
            ["Choose edits", "O"],
            ["Paste photos", "⌘ / Ctrl + V"],
            ["Previous or next photo", "←   →"],
            ["Fit or actual pixels", "0   /   1"],
            ["Zoom out or in", "−   /   +"],
            ["Toggle full view", "F"],
            ["Compare metadata", "M"],
            ["Close or cancel", "Esc"],
          ].map(([label, key]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <kbd>{key}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Dialog>
  );
}
export function Privacy({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How your photos are handled" onClose={onClose}>
      <div className="prose">
        <h3>
          <Monitor />
          On this device
        </h3>
        <p>
          Opening files, previewing capture details and upscaling happen in your
          browser. Finishing without an original keeps your photo here. Closing
          this tab clears the workspace.
        </p>
        <h3>
          <Server />
          On your Unraid server
        </h3>
        <p>
          Paired exports send the camera original and the rendered photo to
          restore metadata. At 1× or in Restore only, the original and the
          unchanged edit are sent instead. Clean only sends the target. A
          private JSON request sends only the file you select.
        </p>
        <p>
          Temporary working files are removed when each job ends. No third-party
          image processing, analytics or photo library.
        </p>
        <h3>
          <LockKeyhole />
          What to check before sharing
        </h3>
        <p>
          Turn off location to exclude structured GPS data. Captions and visible
          landmarks may still identify a place. A private metadata file can
          include exact coordinates and device identifiers.
        </p>
        <p>
          Keep the camera file. Exports are edits. Reframe leaves detected
          content credentials and disclosures intact by blocking changes to
          those files.
        </p>
      </div>
    </Dialog>
  );
}
