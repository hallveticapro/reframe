import { ArrowUpRight, Coffee } from "lucide-react";

export const repository = "https://github.com/hallveticapro/reframe";
export function Donate({ compact = false }: { compact?: boolean }) {
  return (
    <a
      className="donate"
      href="https://buymeacoffee.com/hallveticapro"
      target="_blank"
      rel="noopener noreferrer"
    >
      <Coffee aria-hidden="true" />
      {compact ? "Donate" : "Buy Me a Coffee"}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
export const pages = {
  about: "About",
  faq: "FAQ",
  privacy: "Privacy",
  terms: "Terms",
};

export function Brand() {
  return (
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
  );
}

export function SiteLinks({
  current,
  newTab,
}: {
  current?: string;
  newTab?: boolean;
}) {
  return (
    <nav aria-label="Reframe links" className="site-links">
      {Object.entries(pages).map(([path, label]) => (
        <a
          key={path}
          href={"/" + path + "/"}
          aria-current={path === current ? "page" : undefined}
          target={newTab ? "_blank" : undefined}
          rel="noopener noreferrer"
        >
          {label}
          {newTab && <span className="sr-only"> (opens in a new tab)</span>}
        </a>
      ))}
      <a href={repository} target="_blank" rel="noopener noreferrer">
        GitHub <ArrowUpRight aria-hidden="true" />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </nav>
  );
}

export function SiteFooter({
  current,
  newTab,
}: {
  current?: string;
  newTab?: boolean;
}) {
  return (
    <footer className="site-footer shell">
      <div className="site-credit">
        <span>© 2026 hallveticapro</span>
        <Donate compact />
      </div>
      <SiteLinks current={current} newTab={newTab} />
    </footer>
  );
}
