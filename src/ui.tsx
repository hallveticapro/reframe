import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import {
  Camera,
  ChevronDown,
  CircleAlert,
  Image,
  LoaderCircle,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
import { fileType, type Photo } from "./model";

export function commandKey(event: KeyboardEvent, shortcuts: boolean) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    (!shortcuts && event.key.length === 1) ||
    (event.repeat && ["f", "o", "m", "?"].includes(event.key.toLowerCase())) ||
    (event.target instanceof Element &&
      event.target.closest("input,select,textarea,[contenteditable]")) ||
    document.querySelector(".menu-toggle[aria-expanded=true]")
  )
    return;
  return event.key.toLowerCase();
}

export function useFileUrl(file?: Blob) {
  const [url, setUrl] = useState("");
  useLayoutEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}
export function Thumbnail({
  photo,
  queued,
}: {
  photo: Photo;
  queued?: boolean;
}) {
  const src = useFileUrl(photo.thumbnail);
  return (
    <span className="thumbnail" aria-hidden="true">
      {src ? (
        <img src={src} loading="lazy" alt="" />
      ) : queued ? (
        <Image />
      ) : photo.state === "reading" ? (
        <LoaderCircle className="spin" />
      ) : photo.problem ? (
        <CircleAlert />
      ) : (
        <>
          <Camera />
          {fileType(photo) && <b>{fileType(photo)}</b>}
        </>
      )}
    </span>
  );
}
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;
export function IconButton({
  label,
  icon: Icon,
  className = "",
  ...props
}: ButtonProps & { label: string; icon: LucideIcon }) {
  return (
    <button
      type="button"
      className={"icon-button " + className}
      title={label}
      aria-label={label}
      {...props}
    >
      <Icon />
    </button>
  );
}
export function Select({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <span className="select-wrap">
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {Object.entries(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" />
    </span>
  );
}
export function SearchField({
  label,
  placeholder = label,
  value,
  onChange,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="search">
      <Search />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={label}
        value={value}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Toggle({
  label,
  checked,
  detail,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  detail?: string;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const description = useId();
  return (
    <label className="toggle">
      <span>
        {label}
        {detail && <small id={description}>{detail}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-describedby={detail ? description : undefined}
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
export function Dialog({
  title,
  onClose,
  children,
  className = "",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={className}
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const bounds = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < bounds.left ||
            e.clientX > bounds.right ||
            e.clientY < bounds.top ||
            e.clientY > bounds.bottom
          )
            onClose();
        }
      }}
    >
      <div className="dialog-head">
        <h2 id={id}>{title}</h2>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}
export function Popover({
  trigger,
  label,
  children,
  align = "right",
  disabled = false,
}: {
  trigger: ReactNode;
  label: string;
  children: ReactNode;
  align?: "left" | "right";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<"Home" | "End" | null>(null);
  function moveFocus(key: string) {
    const items = Array.from(
      menu.current!.querySelectorAll<HTMLButtonElement>("button:enabled"),
    ).filter((item) => item.getClientRects().length);
    if (!items.length) return;
    const current = items.findIndex((item) => item === document.activeElement);
    if (key === "Home" || key === "End")
      items.at(key === "Home" ? 0 : -1)?.focus();
    else if (key === "ArrowDown") items[(current + 1) % items.length].focus();
    else items.at(current <= 0 ? -1 : current - 1)?.focus();
  }

  const id = useId();
  useLayoutEffect(() => {
    if (!open) return;
    const el = menu.current!;
    const position = () => {
      const trigger = button.current!.getBoundingClientRect();
      const dock = document.getElementById("dock")!;
      const bottom = Math.min(
        window.innerHeight,
        dock.offsetHeight
          ? dock.getBoundingClientRect().top
          : window.innerHeight,
      );
      const below = bottom - trigger.bottom - 16;
      const above = trigger.top - 16;
      const up = above > below && below < el.scrollHeight + 2;
      el.dataset.side = up ? "up" : "down";
      el.style.maxHeight = Math.max(72, up ? above : below) + "px";
    };
    position();
    if (focusOnOpen.current) {
      moveFocus(focusOnOpen.current);
      focusOnOpen.current = null;
    }
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", position, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (e.target instanceof Node && !wrapper.current?.contains(e.target))
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  return (
    <div
      ref={wrapper}
      className="popover"
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing)
          return;
        if (
          e.key === "ArrowDown" ||
          e.key === "ArrowUp" ||
          (open && (e.key === "Home" || e.key === "End"))
        ) {
          e.preventDefault();
          if (open) moveFocus(e.key);
          else {
            focusOnOpen.current = e.key === "ArrowUp" ? "End" : "Home";
            setOpen(true);
          }
        } else if (open && e.key === "Escape") {
          e.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        type="button"
        className="menu-toggle"
        ref={button}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={menu}
          className={"menu " + align}
          id={id}
          onClick={(e) => {
            if ((e.target as Element).closest("button")) {
              button.current?.focus();
              setOpen(false);
            }
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
