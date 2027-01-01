<p align="center">
  <a href="https://reframe.ahall.dev/"><img src="public/reframe-social.png" width="100%" alt="Reframe. Finish your photos. Keep them on your device. Three prints of a mountain lake at sunset."></a>
</p>

<p align="center">
  <a href="https://reframe.ahall.dev/"><strong>Open Reframe</strong></a> ·
  <a href="https://reframe.ahall.dev/about/">About</a> ·
  <a href="https://reframe.ahall.dev/faq/">FAQ</a> ·
  <a href="https://reframe.ahall.dev/privacy/">Privacy</a> ·
  <a href="https://reframe.ahall.dev/terms/">Terms</a>
</p>

<p align="center">
  <a href="https://github.com/hallveticapro/reframe/actions/workflows/release.yml"><img alt="Build and browser checks" src="https://github.com/hallveticapro/reframe/actions/workflows/release.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/hallveticapro/reframe/tags"><img alt="Latest version" src="https://img.shields.io/github/v/tag/hallveticapro/reframe?label=version&amp;color=9561eb"></a>
  <a href="LICENSE"><img alt="Software license MIT" src="https://img.shields.io/badge/code-MIT-6840ac"></a>
  <a href="NOTICE.md"><img alt="Guide and artwork attribution CC BY 4.0" src="https://img.shields.io/badge/guides-CC%20BY%204.0-547b25"></a>
  <a href="https://github.com/hallveticapro/reframe/commits/main"><img alt="Last commit" src="https://img.shields.io/github/last-commit/hallveticapro/reframe?color=547b25"></a>
  <a href="https://github.com/hallveticapro/reframe/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/hallveticapro/reframe?style=flat&amp;color=9561eb"></a>
</p>

# Reframe

Get the right photo back into your camera roll. **Reframe** enlarges an edit, brings back the date and camera details from its original, or does both in one pass. Your browser does the work. You can try it without an account or a photo of your own.

**Try it in 30 seconds.** [Open Reframe](https://reframe.ahall.dev/), choose **Try a sample**, leave the scale at **3×** and process the photo. Drag the divider to compare the result. To restore camera details without resizing your own edit, choose **1×** in **Finish photos**.

![Reframe showing an edit and the details read from a paired iPhone-format original](docs/evidence/dark-paired.png)

## Contents

[Using Reframe](#using-reframe) · [Tools](#tools) · [Formats and limits](#formats-and-limits) · [Privacy](#privacy) · [How it works](#how-it-works) · [Development](#development) · [Verification](#verification) · [Deployment](#deployment) · [Troubleshooting](#troubleshooting) · [Contributing](#contributing) · [Credits and license](#credits-and-license)

## Using Reframe

1. **Choose the photo you edited.** Pick it from your device, drag it onto the workspace or paste it. This is the picture that supplies every pixel of the result.
2. **Optionally add the camera original.** Either file can come first. Reframe reads the original immediately. Open **Details** to check the time, lens and other fields before you process. An iPhone HEIC works even if your browser can't show its thumbnail.
3. **Choose what to keep.** The default is a 3× PNG. Choose 1× to keep the existing format and pixels. Check **Include location** before copying details. It starts on and remembers your choice.
4. **Process and save.** Watch the current step, photo number and elapsed time. Reframe checks the finished file before offering it. A verified single export starts a download. On supported phones, press and hold the upscaled photo below the settings to save it. Use **Save image** to download another copy or **Share** where your device supports it.

### Working with a batch

Select multiple edits and originals. Unique names like `IMG_2001.HEIC` and `IMG_2001_edited.jpg` pair automatically. Confirm suggested matches or pick the right original yourself. **Review batch** helps you find missing pairs and failed files.

You can cancel and retry unfinished photos without redoing successful ones. Save individual photos or download the finished batch as a ZIP. Duplicate filenames get numbered. The private JSON report stays out of the ZIP.

<p align="center">
  <img src="docs/evidence/original-first.png" width="31%" alt="An original added first with its camera and date visible">
  <img src="docs/evidence/progress.png" width="31%" alt="Actual progress loading the local metadata tools with Cancel within reach">
  <img src="docs/evidence/transfer.png" width="31%" alt="Verified capture details in the phone comparison">
</p>

### Checking the result

Zoom and pan either side of a rendered comparison together. Press **1** for actual pixels or **0** to fit. For a metadata-only copy, open the comparison to see what changed. **Transferred** shows fields that passed verification. **Review** collects conflicts and items that need attention.

Use **O** to choose photos, **M** for metadata, **←** and **→** to move through a batch, **F** for full view, **Esc** to close a panel or cancel work, and **?** for help. Single-key shortcuts can be disabled in Settings.

## Tools

| Tool | When to use it | What happens |
| --- | --- | --- |
| **Finish photos** | Everyday edits | Enlarge an edit with optional capture details, or choose 1× for a metadata-only transfer. |
| **Upscale only** | You only need a new rendering | Run the seven shader passes, even at 1×. The camera original is ignored. |
| **Restore only** | You need the original date, camera or location back | Process paired edits at their existing size. Unpaired edits wait for a match. |
| **Clean only** | You want a copy with fewer personal details | Remove supported location, owner and device fields while checking the encoded image data. |
| **Inspect** | You want to see what's in a file | Compare details locally and optionally download a private JSON report. |

**An unpaired 1× copy in Finish is byte-for-byte unchanged by default.** It keeps any GPS data already present. Use Clean only to remove existing location fields. Review mixed 1× batches before saving.

## Formats and limits

| Item | Supported | Limit |
| --- | --- | --- |
| Edited photo | Still JPEG, PNG and WebP | 192 MiB per file |
| Optional original | JPEG, PNG, WebP, HEIC, HEIF and TIFF | 64 MiB per file |
| Rendered result | PNG, JPEG or WebP where the browser supports encoding | 16 MP on coarse-pointer devices, 60 MP elsewhere, subject to GPU limits |
| Scale | 1× to 10× in half steps | Depends on the largest safe dimensions in the batch |
| ZIP | Completed images | 120 MiB on coarse-pointer devices, 512 MiB elsewhere |

Inputs are limited to 60 megapixels. Browser memory, texture size and canvas limits can be tighter. If a batch is too large, Reframe identifies the limiting photo and suggests a smaller scale. You choose whether to apply it.

- **Color and transparency.** Use 1× in Finish to keep the existing image encoding and profile. Rendering produces 8-bit SDR and can change wide color or HDR. Choose PNG for transparent photos. JPEG has no alpha channel.
- **Camera data.** Supported fields include the capture date, offset, fractional seconds, camera, lens, exposure, ISO, white balance, flash, GPS and compatible EXIF, IPTC and XMP credit fields. Opaque manufacturer data, stale thumbnails and editing history are excluded from the donor. Device identifiers require a separate opt-in.
- **Source history.** Photos with Content Credentials process normally. The original keeps its credentials. A changed export is a separate file. Reframe preserves recognized digital source labels by default and never applies the source signature to a changed photo. A capture date cannot establish authenticity.

See the [capture rules](ARCHITECTURE.md#capture-policy-v2), [source handling](ARCHITECTURE.md#provenance-boundary) and [reference comparisons](docs/REFERENCE_IMPLEMENTATIONS.md) for exact boundaries.

## Privacy

Your photos, filenames and camera data stay in the tab while you work. Reframe has no photo upload endpoint, account, ad scripts or analytics. Closing or reloading the tab ends the workspace. Downloads stay wherever you saved them.

**Settings → For this session → Remove embedded AI metadata** is off by default. Turn it on to omit supported AI source labels, prompt details and generator fields from photo exports, including unpaired 1× copies. It applies to the whole batch. All three settings under **For this session** carry over to the next photo and survive reloads in the same tab. A fresh tab starts with the defaults. Changing it clears previous results from the active batch so they can be processed again. Previously downloaded files, originals and private JSON reports stay untouched.

This setting only affects [recognized embedded fields](ARCHITECTURE.md#provenance-boundary). Watermarks, online records, proprietary tags and free text may remain. It cannot establish authenticity. Use Clean only for GPS and device details.

Changed preferences go into this browser's local storage. **Settings → Reset defaults** clears them. Cloudflare Pages serves static assets and can see ordinary web request information. The badges above are part of this repository page only. The app loads its fonts, scripts and illustrations from its own origin.

The optional **private JSON** file can contain exact coordinates, names and identifiers even when those fields are masked on screen. Keep it private. Check captions, landmarks and the final metadata before sharing.

[Privacy policy](https://reframe.ahall.dev/privacy/) · [Terms of service](https://reframe.ahall.dev/terms/) · [Security reporting](SECURITY.md)

## How it works

| Part | Technology | Responsibility |
| --- | --- | --- |
| Workspace | React, TypeScript, DM Sans, Lucide | Selection, pairing, progress, comparison and download |
| Photo worker | Web Workers, exifr, browser image decoders | Container checks, capture previews, thumbnails and output checks |
| Rendering | WebGL 1, Anime4K.js and OffscreenCanvas | Seven local passes, with a page-canvas fallback |
| Metadata | ExifTool, ZeroPerl and WebAssembly | Transfer, clean, inspect and independently read back fields in a disposable worker |
| Batches | fflate | Create ZIPs locally and keep filenames unique |
| Distribution | Vite and Cloudflare Pages | Build and serve static assets |

The first operation that needs the metadata engine downloads about 24.2 MiB before compression. Subsequent jobs reuse those tool bytes in the same tab. Worker filesystems stay separate. A regular unpaired resize does not need the metadata engine.

[Architecture](ARCHITECTURE.md) · [Product specification](PRD.md) · [Requirement coverage](docs/TRACEABILITY.md) · [Engineering report](docs/ENGINEERING_REPORT.md) · [Changelog](CHANGELOG.md)

## Development

Use Node.js 24 and npm. No API keys, database or application server are required.

```sh
git clone https://github.com/hallveticapro/reframe.git
cd reframe
npm ci
npm run lint
npm test
npm run build
npm run preview
```

Open [localhost:8080](http://localhost:8080). Use the built site when checking metadata transfers. The production build prepares the WebAssembly worker. Stop the preview before starting the test server.

## Verification

The browser suites use Playwright, native ExifTool and Pillow for independent fixture and output checks. Install ExifTool through your package manager, such as `libimage-exiftool-perl` on Debian or Ubuntu. CI uses Python 3.13.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r tests/requirements.txt
npx playwright install --with-deps chromium webkit
python tests/static.py
```

In a second terminal, use the same checkout and virtual environment.

```sh
. .venv/bin/activate
npm audit --audit-level=high
npm run test:browser
npm run test:webkit
npm run test:webkit:gpu
sha256sum -c docs/evidence/SHA256SUMS
```

The tests cover paired and unpaired exports, HEIC originals, readback, GPS exclusion, profiles, alpha, malformed images, interrupted work, repeated exports, keyboard access, responsive layouts and network privacy. The graphics suites need WebGL. Playwright WebKit is useful for regression coverage. Physical iPhone Safari and Apple Photos still need device testing.

To reproduce the performance checks, leave the test server running and run these separately.

```sh
node tests/benchmark-startup.mjs
CASES=3x,paired,1x,gps node tests/benchmark.mjs
COUNT=280 node tests/benchmark-gallery.mjs
```

The [engineering report](docs/ENGINEERING_REPORT.md) describes the fixtures, browser settings, comparisons and trade-offs.

## Deployment

Cloudflare Pages serves the contents of `dist/`. The workflow checks dependencies, types, tests, evidence and the production build. Trusted pushes archive a static bundle. The maintainer verifies a specific commit, deploys that bundle to Pages and compares the live responses with the local build.

The [latest release](https://github.com/hallveticapro/reframe/releases/latest) includes the verified Pages ZIP and a SHA-256 checksum. See [Release and recovery](docs/DEPLOYMENT.md) for the current revision, rollback point and verification commands. For your own deployment, change the canonical URLs, sitemap and project links. Keep the security headers and serve WebAssembly as `application/wasm`.

## Troubleshooting

| Symptom | Try this |
| --- | --- |
| My iPhone original shows a file tile | Open Details. A HEIC can provide camera data even when the embedded thumbnail is missing. |
| The date is missing | Select the unmodified camera original from Files. Check the pairing and the Review filter. A download's filesystem date is separate from its capture date. |
| I only want to copy metadata | Choose 1× in Finish photos or use Restore only. Neither path requires WebGL. |
| My browser reports a graphics or memory error | Accept a smaller scale, finish fewer photos at once or use a larger device. |
| The first metadata transfer stops | Check the connection, then retry. A verified render may still be available to save separately. |
| A download didn't appear | Use Save image on the finished result. Check browser download permissions or use Share on a supported phone. |

## Contributing

Start with [AGENTS.md](AGENTS.md) and the [architecture](ARCHITECTURE.md). Keep fixtures synthetic. For a bug report, include the browser, approximate dimensions, file type and steps that reproduce the problem. Please leave photos, filenames, private JSON and real metadata out of public issues. Report security issues [privately](SECURITY.md).

## Credits and license

Enjoying Reframe? [Buy me a coffee](https://buymeacoffee.com/hallveticapro) or follow [Threads](https://www.threads.net/@hallveticapro), [Instagram](https://www.instagram.com/hallveticapro) or [TikTok](https://www.tiktok.com/@hallveticapro). In the app, open the **ⓘ** button for these links or use **Donate** in the footer.

Built by [hallveticapro](https://github.com/hallveticapro). The software is available under [MIT](LICENSE). Keep its copyright and permission notices with copies or substantial portions of the software.

The original README prose, guides and listed artwork use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) where applicable. See [attribution and sample credit](NOTICE.md), [artwork notes](docs/ARTWORK.md) and [third-party licenses](THIRD_PARTY_NOTICES.md). Using Reframe on your photos doesn't require a credit.
