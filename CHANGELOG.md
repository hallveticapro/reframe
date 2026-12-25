# Changelog

## 2.2.0

- Added **Remove embedded AI metadata** in Settings. It applies to photo exports for this session and starts off. The switch explains what can remain, including pixel watermarks. Existing photos and private JSON reports stay untouched.
- Added export checks for supported AI fields, including when copying camera metadata at 1×. Unpaired copies keep any existing GPS.

## 2.1.2

- Open About Reframe from the header to find Buy Me a Coffee, GitHub, Threads, Instagram and TikTok. Donate is also available in the workspace and guide footers. All icons load locally. Following a link leaves the photo session open.

## 2.1.1

- Recover flash information from complete XMP records, including HEIC originals. Prefer the camera's EXIF setting when the two disagree, and clear a stale flash setting on the edit during transfer.

## 2.1.0

- See the current step, file, elapsed time and real progress during imports, large renders, tool downloads and ZIP creation. Stop a batch and keep finished photos.
- Process photos that contain Content Credentials without a prompt. The input remains intact. Reframe preserves recognized digital source labels and never transfers a signature to a changed file.
- Start with an iPhone original, check camera details immediately, review conflicts and find unpaired or failed edits in a batch.
- Move rendering, preview work and verification off the page where supported. Reuse one verified render when only the original or location setting changes.
- Validate image containers, file identity and transfer output more closely. Catch a browser shrinking its drawing surface before rendering and offer a smaller scale without changing the selection.
- Improve the mobile action bar, keyboard navigation, 200% text layouts, privacy controls and light and dark themes.
- Add public About, FAQ, Privacy and Terms pages, social previews, attribution, an illustrated project guide and release verification.

## 2.0.1

- Collect binary ExifTool output in chunks to speed up large exports. Keep the independent image and metadata checks before download.

## 2.0.0

- Move all metadata operations into isolated browser workers with ExifTool and WebAssembly. Preserve 1× copy and default 3× rendering.
- Serve the public app from Cloudflare Pages. Retire photo uploads, server settings, GitHub container publishing and the application login.
- Check the release asset list, network requests, metadata policy, transfer accuracy and cleanup in automated tests.

## 1.1.0

- Choose 1× in Finish for metadata-only copies without WebGL, format conversion or pixel changes. The default remains 3×.
- Add either photo first. Preview HEIC details, confirm uncertain matches and review GPS choices before processing.
- Use the responsive filmstrip, side-by-side metadata, shared zoom, keyboard controls, real sample, native sharing, retry and undo.
- Improve XMP-only capture, IPTC mappings, location exclusions, verification, timeout isolation and server memory use.
- Add mobile, accessibility, browser, GPU recovery, security and metadata regression checks. See [verification](docs/TRACEABILITY.md) for test scope.

## 1.0.1

Preview original metadata locally before pairing, show the selected iPhone HEIC and reset a completed single export when adding its first original.

## 1.0.0

Initial photo finishing workspace with a browser WebGL pipeline, optional server capture restoration, inspection, personal metadata cleanup, batch pairing, comparison, ZIP and protected container delivery. See docs/TRACEABILITY.md for acceptance gaps.
