import { renderToStaticMarkup } from "react-dom/server";
import { ArrowUpRight } from "lucide-react";
import { Brand, pages, SiteFooter, SiteLinks } from "../src/Site.tsx";

const origin = "https://reframe.ahall.dev";
const metadata = {
  "": [
    "Reframe · Photo finishing in your browser",
    "Upscale a photo, restore camera details from an iPhone HEIC or other original, or remove location data. Your photos stay on your device.",
  ],
  about: [
    "About Reframe",
    "Why Reframe works in your browser, how it handles your photos, and where to find the open-source code.",
  ],
  faq: [
    "Frequently asked questions · Reframe",
    "A practical guide to photo upscaling, HEIC originals, 1× metadata transfers, location, privacy and the technology inside Reframe.",
  ],
  privacy: [
    "Privacy policy · Reframe",
    "What stays in your browser, which settings Reframe remembers, and what happens when you save or share a photo.",
  ],
  terms: [
    "Terms of service · Reframe",
    "How to use Reframe responsibly, keep your originals safe and credit the open-source project.",
  ],
};
export const guides = Object.keys(pages).map((path) => path + "/index.html");
export function documentHtml(content: string, path: string) {
  const slug = path.split("/").filter(Boolean)[0] ?? "";
  const missing = slug === "404.html";
  const guide = Object.hasOwn(pages, slug);
  const key = guide ? (slug as keyof typeof pages) : "";
  const [title, description] = metadata[key];
  const canonical = origin + "/" + (key ? key + "/" : "");
  const image = origin + "/reframe-social.png";
  const alt =
    "Reframe. Finish your photos. Keep them on your device. Three prints of alpine landscapes.";
  const head = renderToStaticMarkup(
    <>
      <title>{missing ? "Page not found · Reframe" : title}</title>
      <meta name="description" content={description} />
      <meta name="theme-color" content="#f6f7f4" />
      <meta name="application-name" content="Reframe" />
      <meta name="author" content="hallveticapro" />
      <meta
        name="robots"
        content={missing ? "noindex" : "index,follow,max-image-preview:large"}
      />
      {!missing && <link rel="canonical" href={canonical} />}
      <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      <link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png" />
      <link
        rel="apple-touch-icon"
        sizes="180x180"
        href="/apple-touch-icon.png"
      />
      <link rel="manifest" href="/manifest.webmanifest" />
      {!missing && (
        <>
          <meta property="og:type" content="website" />
          <meta property="og:site_name" content="Reframe" />
          <meta property="og:locale" content="en_US" />
          <meta property="og:url" content={canonical} />
          <meta property="og:title" content={title} />
          <meta property="og:description" content={description} />
          <meta property="og:image" content={image} />
          <meta property="og:image:type" content="image/png" />
          <meta property="og:image:width" content="1734" />
          <meta property="og:image:height" content="907" />
          <meta property="og:image:alt" content={alt} />
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:title" content={title} />
          <meta name="twitter:description" content={description} />
          <meta name="twitter:image" content={image} />
          <meta name="twitter:image:alt" content={alt} />
        </>
      )}
    </>,
  );
  if (!guide && !missing) return content.replace("</head>", head + "</head>");
  const header = renderToStaticMarkup(
    <header className="site-header">
      <div className="shell header-inner">
        <a className="home-link" href="/" aria-label="Reframe home">
          <Brand />
        </a>
        <SiteLinks current={key} />
        <a className="open-studio" href="/">
          Open Reframe <ArrowUpRight aria-hidden="true" />
        </a>
      </div>
    </header>,
  );
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${head}
<script type="module" src="/src/guide.ts"></script>
</head><body class="guide">
<a class="skip-link" href="#content">Skip to content</a>
${header}
<main class="shell guide-body" id="content">${content}</main>
${renderToStaticMarkup(<SiteFooter current={key} />)}
</body></html>`;
}
