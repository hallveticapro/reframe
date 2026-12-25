import { useState, type ReactNode } from "react";
import { Upload } from "lucide-react";
export function DropArea({
  children,
  onFiles,
  disabled,
  label,
  className,
}: {
  children: ReactNode;
  onFiles: (files: FileList) => void;
  disabled: boolean;
  label: string;
  className: string;
}) {
  const [active, setActive] = useState(false);
  return (
    <section
      className={className + (active ? " dragging" : "")}
      onDragEnter={(e) => {
        e.preventDefault();
        if (!disabled && e.dataTransfer.types.includes("Files"))
          setActive(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = disabled ? "none" : "copy";
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setActive(false);
        if (!disabled) onFiles(e.dataTransfer.files);
      }}
    >
      {children}
      {active && (
        <div className="drop-notice">
          <Upload />
          {label}
        </div>
      )}
    </section>
  );
}
