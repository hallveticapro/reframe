import {
  ArrowUpRight,
  Camera,
  Check,
  ChevronDown,
  CircleHelp,
  Expand,
  FileSearch,
  ImageUpscale,
  Info,
  LayoutGrid,
  LockKeyhole,
  Monitor,
  Moon,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sun,
  type LucideIcon,
} from "lucide-react";
import {
  IconBrandGithub,
  IconBrandInstagram,
  IconBrandThreads,
  IconBrandTiktok,
} from "@tabler/icons-react";
import {
  modes,
  type MetadataPolicy,
  type Mode,
  type Preferences,
} from "./model";
import { Brand, Donate, repository } from "./Site";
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
  | "about"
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
        <Brand />
        <nav className="tools-nav" aria-label="Workspace">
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
            label="About Reframe"
            icon={Info}
            aria-haspopup="dialog"
            onClick={() => setPanel("about")}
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
        <Toggle
          label="Single-key shortcuts"
          detail="Use O to choose edits, M for metadata and F for full view."
          checked={prefs.shortcuts}
          onChange={(shortcuts) => change({ shortcuts })}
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
          label="Remove embedded AI metadata"
          detail="Removes recognized AI labels, prompts and generator fields from exported photos only. Watermarks and signals in pixels can remain. This doesn’t prove how a photo was made."
          checked={policy.removeAI}
          disabled={busy}
          onChange={(removeAI) => setPolicy({ ...policy, removeAI })}
        />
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
const profiles = [
  ["GitHub", "hallveticapro/reframe", repository, IconBrandGithub],
  [
    "Threads",
    "@hallveticapro",
    "https://www.threads.net/@hallveticapro",
    IconBrandThreads,
  ],
  [
    "Instagram",
    "@hallveticapro",
    "https://www.instagram.com/hallveticapro",
    IconBrandInstagram,
  ],
  [
    "TikTok",
    "@hallveticapro",
    "https://www.tiktok.com/@hallveticapro",
    IconBrandTiktok,
  ],
] as const;

export function About({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="About Reframe" onClose={onClose}>
      <div className="about-panel">
        <img src="/samples/cover.jpg" alt="" />
        <p>
          Enlarge an edit or bring back the date and camera details from the
          original. Your photos stay on this device.
        </p>
        <section className="support">
          <h3>Enjoying Reframe?</h3>
          <p>Your support helps me keep Reframe free.</p>
          <Donate />
        </section>
        <section className="social">
          <h3>Follow me</h3>
          {profiles.map(([name, handle, href, Icon]) => (
            <a key={name} href={href} target="_blank" rel="noopener noreferrer">
              <Icon size={23} stroke={1.8} aria-hidden="true" />
              <span>
                <strong>{name}</strong>
                <small>{handle}</small>
              </span>
              <ArrowUpRight aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ))}
        </section>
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
          download. Without an original, 1× saves an unchanged copy unless you
          enable AI metadata removal in Settings.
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
        <p>
          <a href="/faq/" target="_blank" rel="noopener noreferrer">
            Read the full FAQ
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
        <h3>Keyboard shortcuts</h3>
        <p>
          Turn off single-key shortcuts in Settings. Arrow keys, paste and
          Escape still work.
        </p>
        <dl className="shortcuts">
          {[
            ["Open help", "?"],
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
          Your photos stay in this browser. Reframe reads, upscales, cleans and
          copies camera data locally. Closing the tab clears this workspace.
        </p>
        <p>
          The first metadata export downloads the processing engine. No photos
          or metadata are sent with that download.
        </p>
        <h3>
          <LockKeyhole />
          What to check before sharing
        </h3>
        <p>
          Turn off location when transferring camera details to exclude GPS. An
          unchanged 1× copy keeps any existing GPS. Captions and visible
          landmarks may still identify a place. A private metadata file can
          include exact coordinates and device identifiers.
        </p>
        <p>
          Reframe makes a separate copy. The source file keeps its original
          credentials. Any new pixels or camera details belong to the edited
          copy.
        </p>
        <p>
          <a href="/privacy/" target="_blank" rel="noopener noreferrer">
            Read the privacy policy
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      </div>
    </Dialog>
  );
}
