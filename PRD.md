# Reframe | Product requirements and Codex build brief

Version 1.0 · 24 December 2026 · Self-hosted photo finishing for Unraid

## 1. Assignment

Build, test and package a complete responsive web application in this repository. Deliver working code, dependency locks, automated tests, a single production Docker image build, an Unraid template and deployment documentation. Work through implementation and verification without stopping at scaffolding. Keep a short record of decisions and unverified items. Use this document as the contract when site behavior changes.

**The edited photograph is the only required input.** A person on an iPhone should be able to choose a retouched photo, tap **Process & Download**, and receive a 3× PNG. When an original camera file is also provided, extract its capture information and restore it to the finished image. The edited photo always supplies the pixels, aspect ratio and scale basis. Never modify either input.

Primary example: an original 4032 × 3024 iPhone HEIC and a 1536 × 1024 retouched PNG produce a 4608 × 3072 PNG with the original capture date, camera, lens and available location. Removing the HEIC must produce the same decoded pixels with no donor fields. A different crop is valid.

### Success criteria

- One action after selection for a normal single image, with or without a donor. No account, external processing service, paid API, server GPU, model download or database required.
- Match the inspected Waifu2x.io WebGL path at 3× and reproduce Unmade's container removal for supported valid files. Provide separate tests for both stages, even when the canvas export already removed the target data.
- Preserve the actual history of the inputs by leaving source files intact. Report what was present, what was removed and what was copied. No fabricated camera fields, assertions of human authorship, detector scores or promises about platform labels. Pixel watermark manipulation and forensic evasion are outside scope.
- Operate on a private LAN. After installation, no runtime internet dependency. Provide clear disclosure before any file goes to the user's Unraid host.

## 2. Workflows and defaults

| Mode | Required | Optional | Operations in order |
|---|---|---|---|
| Finish, initial mode | Edited photo | Original | Inspect → upscale 3× → inspect and clean encoded output → restore if supplied → verify → download |
| Upscale only | Edited photo | None | Render and export reference PNG. Canvas re-encoding can discard source metadata |
| Clean only | PNG, JPEG or WebP | None | Inspect and filter containers directly, verify unchanged encoded image payload, preserve format |
| Restore only | Target photo | Original required only for this explicit utility | Copy eligible fields without resampling. Warn when an existing signed manifest would be invalidated and offer Finish or cancel |
| Inspect | Any supported input | Second file | Read-only metadata and structure comparison, no export required |

Keep utilities under **Tools**. Never require users to select a mode before using Finish. Donor selection automatically enables restoration. Removing it clears extraction results, disables restoration and clears stale requests. When restoration is off, do not transmit the donor. If there is no donor, mark restoration **Skipped · no original supplied**. Never borrow a previous donor or implicitly copy the edited file's EXIF. No empty multipart placeholders, missing-original warnings, or disabled primary action in this path.

| Setting | Initial value | Rules |
|---|---|---|
| Engine | Anime4K.js reference | Render in browser WebGL 1 |
| Scale | 3× | 1–10 in 0.5 steps, quick picks 2×, 3×, 4×. 1× still runs shaders. Clean only bypasses rendering |
| Noise | Reference defaults | No pretend denoising. Explain inactive source controls in Advanced |
| Container cleanup | On | Run after encoding, before restoration |
| Restore capture data | Auto | Enabled only with a selected donor |
| Include location | On with donor | Show prominent “Includes precise location” when present. One-tap removal before export |
| Output | PNG | Optional JPEG quality 95 or WebP quality 95, report actual MIME. Reference parity applies to PNG |
| Filename | Edited stem + _optimized + actual extension | Optional original stem when available. Never reuse a mismatched extension |
| Verification | On | Mandatory for success |
| Metadata snapshot | Off | Separate explicit private download, never silently bundled |

Settings persist locally only for scale, output, quality, naming, theme and location preference. Include **Reset defaults**. Store no files, paths, reports, personal data or prior pairing. Restore auto state per item. Honor a saved location exclusion on future jobs.

## 3. What the reference sites actually do

Evidence from public client bundles, inspected statically. The following identifies a reproducible baseline. No browser-to-browser pixel parity claim is established by reading source alone. Do not depend on the sites at runtime, copy their UI, execute third-party bundles in production or include ads, tracking, CAPTCHA or unrelated site code.

| Artifact | Public source | Bytes | SHA-256 of downloaded source |
|---|---|---:|---|
| Waifu2x.io Nuxt page, modules 220 and 221 | [ac2d958.js](https://waifu2x.io/_nuxt/ac2d958.js) | 29245 | `af0378627ed3341a4e2f90efd59fcca0cad3ba0c8099dede05ccf49c45f4e2f7` |
| Anime4K.js upstream | [index.js](https://raw.githubusercontent.com/hex2f/Anime4K/master/index.js) | 20659 | `41ff07a4ae37fb786b80ab4a0278cdbd803301f8bc63c2f7e4dfb28fcd9256c1` |
| Unmade Next.js page | [page-9cb7b16cc75d5c56.js](https://unmadewithai.com/_next/static/chunks/app/page-9cb7b16cc75d5c56.js) | 15217 | `ce3f79e29caf8e7a6bb8d1f02e906ac476c2fe8017af3d3383b59266838170f3` |

URLs may rotate. Keep these hashes in a reference manifest. If upstream moves, search its Git history for the matching file. Verify the [upstream repository](https://github.com/hex2f/Anime4K), [package metadata](https://raw.githubusercontent.com/hex2f/Anime4K/master/package.json) and license notices. The inspected package manifest identifies anime4k 1.0.1 and MIT. Verify actual package contents before using npm, pin an immutable version or vendor the verified upstream under its license with required attribution. Do not substitute another library with a similar name. Independently implement the file parsing described below.

### 3.1 Waifu2x.io compatibility

[Public interface](https://waifu2x.io/) uses Vue/Nuxt. Its Dropper selects an image file, creates a preview object URL, reads the file with FileReader.readAsDataURL, loads a new Image and waits for onload. It creates a detached canvas, calls getContext("webgl") and constructs Scaler(gl). The convert handler calls run, measures elapsed time and passes the loaded image to scale. The selected magnification is passed to resize with an empty options object. Export is synchronous PNG via canvas.toDataURL("image/png"). Download uses an anchor, inserting _optimized before the old extension. A JPEG filename can therefore contain PNG bytes. Correct this in Reframe.

The reactive magnification starts at 1.5 despite a static range value of 2. Range min 1, max 10, step 0.5. Noise radio values "0"–"3" map to None, Low, Medium, High, initially "0". They update picked. There is no path from picked to the scaler in the inspected code. Preserve the effective rendering. Do not invent a model, weight file, server inference call, sharpening pass, face restoration, automatic smoothing or second resize.

Reference harness, assuming a fully loaded, unstyled HTMLImageElement and the verified library:

```js
function referenceRender(image, scale = 3) {
  const canvas = document.createElement("canvas")
  const gl = canvas.getContext("webgl")
  if (!gl) throw new Error("WEBGL_UNAVAILABLE")
  const scaler = Anime4K.Scaler(gl)
  scaler.inputImage(image)
  scaler.resize(scale, {})
  return canvas.toDataURL("image/png")
}
```

For production, use Blob export if decoded RGBA parity passes. Start capture immediately after drawing, before WebGL clears the drawing buffer. Reference defaults are bold = 6.0 and blur = 2.0. The scaler's resize accepts truthy overrides for these settings. Pass {}. Use intrinsic decoded dimensions with browser orientation applied exactly once. Do not CSS-resize the input element or use donor dimensions.

**Shader fingerprints.** All seven decoded site strings matched upstream template literal contents exactly, including whitespace. Hash the UTF-8 runtime strings, without quotes, escapes, trimming or newline changes. These are seven shader sources, six linked programs and seven draws because luminance runs twice.

| Shader | Bytes | SHA-256 |
|---|---:|---|
| quadVert | 194 | 2442f83268c4a66536b8478239fd5ad71e892cfba6c8ab6f998d752f1ce35cdd |
| scaleFrag | 686 | 6e218daeba0d57f2a293f88c1341104dc5e3fd950f7d31513ea16f1cd70a0f57 |
| lumFrag | 352 | 797ae0eb7d5040e3c49f81238960985da4538a24facf36ffd5ea3befd31c7839 |
| pushFrag | 3558 | 079e4f4dc26e866176a1f34f15e5e8fef7edc48af4e10af0e8736c15824bbee9 |
| gradFrag | 1564 | dff45052f4aabfc8cd779031766f64a45058b1907b74ec7ac2b78bcc00ec56a0 |
| finalFrag | 3469 | afb5466547dd0ecd16a538b47e4145b1e102a5d60e6137dd1de16aa2df946277 |
| drawFrag | 360 | 958147425ce42bba7ec5425b58cb31a68ea8457c00652ba9f1d57e6997ab7192 |

**Render contract.** Let W and H equal Math.round(input dimension × factor) independently. Use RGBA unsigned byte textures, LINEAR min and mag, CLAMP_TO_EDGE on both axes. Allocate input plus four W × H textures S, A, B and C. Bind a framebuffer for intermediate passes, set viewport to W × H, disable depth and stencil. Use quadVert with two triangles (0,0), (1,0), (0,1), (0,1), (1,0), (1,1). Each draw uses TRIANGLES, first 0, count 6. The first listed input uses texture unit 0, second uses 1. Set pt = (1/W, 1/H), scale = W/inputWidth, including fractional rounding.

| Draw | Fragment | Inputs | Destination | Additional uniforms |
|---|---|---|---|---|
| 1 | scaleFrag | input | S | u_size = input width and height |
| 2 | lumFrag | S | A | — |
| 3 | pushFrag | S, A | B | u_scale, u_pt, u_bold = 6 |
| 4 | lumFrag | B | A | — |
| 5 | gradFrag | B, A | C | u_pt |
| 6 | finalFrag | B, C | A | u_scale, u_pt, u_blur = 2 |
| 7 | drawFrag | A, input | canvas | Original texture supplies alpha |

Use the verified upstream shader math for all passes. Preserve its coordinate conventions. The strength expressions clamp scale/bold and scale/blur at 1, respectively 0.5 and 1 at 3×. Keep a reference harness separate from the optimized renderer. Catch context loss, discard incomplete output, release textures, buffers, shaders, programs, framebuffers and object URLs, and allow a fresh retry.

### 3.2 Unmade compatibility

[Unmade with AI](https://unmadewithai.com/) uses React/Next.js, local FileReader.readAsArrayBuffer, DataView, typed arrays, Blob and object URLs. It searches UTF-8 decoded bytes for the literal c2pa.signature and separately processes file structures. Download anchors use the input filename. Its public scope is PNG, JPEG and WebP. No detection model or pixel analysis was found in this path.

Implement a pure TypeScript inspect/filter module with bounded reads and a worker for large files. Detect by magic bytes. Work on immutable slices. Return format, marker hint, target types/counts, bytes removed, warnings, structural validity and output Blob. Scan for the ASCII hint in bytes, including matches across buffer boundaries. The hint is neither signature validation nor the criterion for deletion. A text comment containing that string alone must survive Clean only.

| Format | Observed removal rule | Reframe implementation |
|---|---|---|
| PNG | removeJUMBF skips every caBX chunk | Validate 8-byte signature. Read big-endian length, four-byte type, data and CRC. Omit entire matching records including CRC. Preserve all other bytes and order through IEND. Validate bounds, CRC and required structure. Never rewrite IDAT |
| JPEG | removeJUMBF skips APP11 (FF EB, decimal 65515) segments whose payload begins with ASCII JP | Preserve SOI. Walk pre-scan marker segments with big-endian lengths including the two length bytes. Drop all matching fragments, retain unrelated APP11 and APP1, APP2, APP13, comments and tables. At SOS (FF DA) preserve marker and remaining scan data byte-for-byte as reference does. Validate progressive JPEG separately and flag targets after first SOS as outside reference coverage |
| WebP | removeC2PA skips FourCC C2PA | Validate RIFF, little-endian file length and WEBP. Walk FourCC, little-endian length, payload and even-byte padding. Omit target records including pad. Preserve all retained records and padding. Write new RIFF size = output bytes minus 8. Preserve VP8, VP8L, VP8X, ALPH, EXIF, XMP and ICCP when present |

**Scope and intentional corrections**

- PNG caBX and JPEG JP rules can remove unrelated JUMBF data. Disclose this in the tool description. Report “matching containers” separately from the marker hint. Do not call every match AI-generated. The operation does not remove arbitrary EXIF/XMP or PNG text. Never claim all AI signals are gone.
- In the inspected bundle, PNG and JPEG status updates can issue a positive followed by zero, with a later error update. WebP has fragile odd-length padding handling. Implement one terminal status based on reparsing actual bytes. Handle valid padding, fill bytes and zero-length chunks correctly. Avoid large array spreads, unbounded allocations and blind byte substitution.
- The bundle also contains an ancillary PSD path looking for ASCII isUsingGenTechlong and setting the following nonzero big-endian 32-bit flag to zero. That is a separate Photoshop-specific operation outside the three advertised raster formats. Document it in the compatibility matrix. Reject PSD in v1. Never patch arbitrary binary offsets in unsupported formats.
- No targets means exact byte identity for Clean only. Invalid lengths, truncated input, invalid required structure or uncertain parsing produce a clear error and no partially modified download. Scan the final output again. Do not erase unrelated metadata as a fallback.
- Report stages separately: **Edited input**, **After upscale**, **After cleanup**, **Final file**. If source has two containers and canvas output has zero, report “2 present on input · 0 remained after rendering · 0 removed by cleanup.” A fresh PNG commonly has none. Do not silently skip the verification step.

## 4. Interaction and visual design

Use an original, restrained photo workspace. Put the photograph first. Compact header with Reframe, Tools and Settings. Light and dark themes, system default, neutral gray canvas and a single high-contrast accent. No marketing page. At desktop widths use a large edited-photo drop zone on the left and a smaller **Original photo · Optional** card and controls on the right. On mobile stack edited input, optional original, settings and a sticky primary action above the safe area. Keep optional controls collapsed. Make the first action visible without requiring donor selection.

1. Support file picker, drag/drop, paste into the active edited slot, replace, remove and clear all. Never interpret an unlabelled second drop as a donor. Show filename, thumbnail, actual type, upright dimensions, expected output and size estimate. Distinguish file size from decoded memory.
2. Donor helper copy: “Add the camera original to bring back the date, camera settings and location.” Show available categories and a location badge without displaying exact coordinates until expanded. Explain that the device file picker may supply a converted or location-stripped copy. If unavailable, advise choosing an unmodified original from Files.
3. Show **Browser only** for local jobs. When a server step is necessary, identify which files go to the configured host and when they are deleted. Never transfer files on page load or merely choosing a file. On Process, extract the donor before rendering if needed, or extract in the restore request before applying tags. Keep previews local when possible.
4. Use stages Ready → Inspecting → Rendering → Cleaning → Restoring or Skipped → Verifying → Ready to save. Show real item counts and stage names, cancel and retry. Do not invent percentages. A failed optional donor produces **Retry restoration** and **Save without original data** with an explicit choice. A failed render must never become an unscaled success.
5. Trigger download where permitted. Keep an explicit **Save image** and system share action available when mobile browsers require a second gesture. Support zoom, pan, fit, 100% and synchronized edited/finished comparison. Show donor separately when framing differs. Provide a before/after metadata table with Original, Edited, Finished and disposition. Include actual dimensions, format and bytes.
6. Ensure keyboard operation, screen-reader labels and live progress, visible focus, reduced motion, accessible slider alternatives, 44px touch controls, no horizontal page scrolling at 375px. Test iOS Safari, desktop Safari and Chromium. Do not claim real-device testing from emulation alone.

### Batch processing

Support multiple edited photos, zero or more donors, per-row override, retry failures, cancel, individual saves and ZIP. Pair exact unique normalized stems first, allowing explicit suffixes such as _edited and _retouched. Keep ambiguous rows unpaired. Suggest low-resolution perceptual matches locally for renamed photos with side-by-side confirmation. Never silently assign GPS by similarity or order. Prevent accidental donor reuse. Unpaired rows remain valid jobs. Show a summary before batch processing. Queue one render at a time, release memory after each item, stream ZIP where supported and split large archives or offer individual saves on constrained devices. Use stable collision suffixes starting at -2. Exclude private snapshots unless explicitly requested.

## 5. Metadata restoration policy

Use ExifTool on Unraid for authoritative group-qualified extraction and writing. Client exifr previews are advisory. Read duplicate-aware, grouped metadata, e.g. an argument vector for exiftool -j -G1 -a -s -n -struct -ee with bounded output and extraction time. Preserve raw precision via direct source-to-target ExifTool tag copying where possible. Do not round-trip all rational values through JavaScript. Treat embedded streams as separate from the primary image. Do not transplant entire EXIF blocks or use unrestricted -all:all.

| Group | Fields and behavior |
|---|---|
| Capture clock | DateTimeOriginal, CreateDate when it represents digitization, SubSecTimeOriginal, SubSecTimeDigitized, OffsetTimeOriginal, OffsetTimeDigitized and corresponding vetted XMP capture dates. Preserve wall clock and offset exactly. Never guess a missing timezone or use upload time |
| Equipment | Make, Model, LensMake, LensModel, LensInfo and available equivalent camera/lens fields. Put camera/lens serial numbers and owner identifiers behind a separate private-data toggle, off by default |
| Exposure | ExposureTime, FNumber, ISO, focal length, 35mm equivalent, shutter/aperture values, exposure mode/program/compensation, metering, flash, white balance, scene type, subject distance, digital zoom and compatible capture settings |
| Location | GPS latitude/longitude with both refs, altitude with ref, GPS date and time, direction with ref, speed, track, accuracy, datum and compatible location names. Copy only coherent sets. Handle western/southern coordinates, below sea level and zero coordinates |
| Authorship | Artist, creator, rights, copyright, caption, title, description, rating, keywords and IPTC/XMP equivalents. Preserve Unicode and keyword lists. Copy semantically supported fields, avoiding conflicting duplicates |
| Manufacturer data | Inspect MakerNotes and extract useful compatible named capture values. Preserve opaque blocks only when validated safe for that specific output and privacy policy. Default to snapshot for unknown offsets, serials, embedded previews or hidden location |
| Output facts | Compute final width/height and EXIF pixel dimensions from decoded result. Normalize orientation to 1 or omit for upright rendered pixels. Restore-only preserves target orientation. Use target encoding, compression, bit depth, actual color space and output profile |
| Never transplant | Donor previews, raw offsets, file sizes, filesystem dates as capture times, history, software claims, embedded signatures, content credentials, image IDs, face regions, depth maps, gain maps, Live Photo linkage or auxiliary videos |


### Rules and verification

- Maintain a versioned field map with source group, target group by format, sensitivity, validation, comparison tolerance and reason for exclusion. Prefer EXIF capture facts over conflicting XMP, then IPTC. For descriptive text prefer XMP, then IPTC, then EXIF. Report conflicts. Do not synthesize missing capture fields. Preserve target fields outside mapped groups in Restore only, subject to explicit location exclusion.
- Location off means exclude donor EXIF GPS, XMP GPS, IPTC/XMP places, geotags in opaque blocks and embedded previews. Remove equivalent structured target location in Restore only. Warn about free-text descriptions and visible landmarks. Never promise complete anonymization. Do not include the private snapshot with a location-excluded export.
- JPEG uses EXIF, XMP and compatible IPTC. PNG uses eXIf and standard XMP iTXt where supported. WebP uses EXIF and XMP chunks. Use appropriate ExifTool write groups, check warnings, then read back with ExifTool and an independent parser where available. Reader support differs across photo apps. Report loss by field and offer JPEG for interoperability. A successful metadata write does not establish Apple Photos import behavior.
- Regenerate thumbnails from finished pixels if supported, otherwise omit them. Never copy the original ICC profile onto different pixels. For the reference path match browser canvas conversion and document 8-bit SDR limitations. Warn before HDR, wide-gamut or high-bit-depth conversion. HEIC donors require metadata extraction only. Decode only the primary still for preview when necessary.
- Use a fresh disposable copy of the cleaned target. Write allowlisted tags only, then reparse. Confirm exact date strings and offsets, signed coordinates within 0.000001 degree, altitude within 0.1 m, equivalent exposure rationals and exact text after Unicode normalization. Verify orientation, dimensions, MIME, no restored target containers and no new corruption. Compare image payload bytes before and after tag insertion, plus decoded RGBA on fixtures. Never re-encode JPEG for metadata alone.
- Status per field: copied, equivalent, absent, unsupported, excluded, regenerated, conflicting or failed. Any requested but unwritable field yields a visible partial result. Failed integrity checks block download. A donor with no eligible fields yields a clear warning with the option to save the cleaned file. Distinguish EXIF time from filesystem creation and browser download time.
- Optional snapshot: downloadable JSON containing all readable donor metadata with groups, raw and display values, unknown-field inventory, binary block sizes and exclusions. Label it private. Do not claim that a JSON dump can recreate proprietary binary metadata. Retain the untouched donor as the complete archival source.

## 6. Engineering contract

Use React, TypeScript, Vite, locally bundled styles and assets, WebGL 1 and a binary parsing worker. Serve the production build and same-origin /api from one FastAPI process. Use ExifTool, libvips with libheif and a tested HEIC decoder for metadata and optional previews. No CDN, remote fonts, analytics or external processing. Include a manifest and app icons. Installability and service worker features require an appropriate secure context. Never cache API requests, photos or reports. The core UI must work without PWA installation.

Suggested layout:

```text
web/src/features/finish/
web/src/engine/           # reference adapter, optimized renderer, resource limits
web/src/containers/       # independent PNG, JPEG and WebP readers and filters
web/src/metadata/         # previews, field comparison and policy
server/app/               # API, metadata mapping, verification, cleanup
tests/fixtures/           # generated images and synthetic metadata only
tests/reference/          # source hashes, differential harness and golden outputs
deploy/unraid/            # XML, Docker run equivalent and README
Dockerfile
compose.yaml
.env.example
THIRD_PARTY_NOTICES.md
```

### Data flow and API

The default no-original path runs entirely in the browser after loading the UI. No image request to the server for supported edited inputs. Use PNG, JPEG and static WebP for editing. Accept HEIC/HEIF, JPEG, TIFF, PNG and WebP as donors. Reject SVG, HTML, PDF, unsupported raw files, animated targets and ambiguous multi-image targets with a useful explanation. For a multi-image donor use primary capture fields only. No hidden server upload fallback.

| Endpoint | Request | Result |
|---|---|---|
| GET /api/health | None | 200 with ready state and build version, 503 if required binaries or write paths fail |
| GET /api/capabilities | None | Formats, decoder availability, limits and metadata policy version |
| POST /api/inspect | Multipart file, explicit server inspection only | Grouped metadata, warnings, optional bounded preview. Use for HEIC or full snapshot on demand |
| POST /api/restore | Multipart target (already cleaned), original and validated policy JSON | Synchronous multipart response containing report JSON and final binary. Return binary even for a verified partial result, clearly marked partial |

The restore endpoint is only called when the donor exists and restoration is enabled. Use a standard multipart/mixed parser with a generated boundary or a streamed ZIP with fixed entries image.ext and report.json. Choose one documented protocol and test the client and server together. Prefer ZIP with stored image data for browser compatibility. Save the extracted image directly. The internal transport archive is separate from a user-requested batch ZIP. No durable IDs, publicly reachable download paths or base64 image JSON.

Example policy and report shapes, with representative values only:

```json
{
  "schemaVersion": 1,
  "mode": "finish",
  "includeLocation": true,
  "includeDeviceIdentifiers": false,
  "includeDescriptiveFields": true,
  "expectedWidth": 4608,
  "expectedHeight": 3072
}
```

```json
{
  "status": "verified",
  "format": "png",
  "width": 4608,
  "height": 3072,
  "containers": {"input": 1, "encoded": 0, "removed": 0, "final": 0},
  "restoration": {"state": "skipped", "reason": "no_original", "fields": []},
  "warnings": []
}
```

The client merges browser-stage measurements with the server report. Use null for unavailable measurements. Never trust client assertions about dimensions or type. Return structured errors with code, stage, human-readable action and retryable flag. Use 413 for limits, 415 for unsupported types, 422 for malformed files or invalid policy, 429 for capacity, 503 for missing dependencies and 504 for timeouts. Never expose stack traces, host paths, coordinates or raw commands.

### Resource management and privacy

- Default server caps: 64 MiB donor, 192 MiB target, 260 MiB total request, 60 million output pixels, 120 seconds per job and one concurrent server job. Expose limits in settings and configuration. Enforce streaming byte counters before multipart spooling, decoded geometry checks before full decode, bounded metadata and preview sizes, subprocess timeouts and cleanup on disconnect. Reject excessive requests early.
- Check MAX_TEXTURE_SIZE, MAX_VIEWPORT_DIMS, actual drawing buffer dimensions and framebuffer completeness. Four output textures alone cost 16 × W × H bytes. A 4608 × 3072 output uses 216 MiB for those textures alone, before canvas, input, CPU buffers and encoding. A 4032 × 3024 photo at 3× exceeds 109 MP. Show a specific limit and the largest safe factor. Never silently lower scale.
- For large images support a tiled path with overlap covering all shader neighborhoods, full-image sample coordinates, crop-to-core stitching and incremental PNG encoding. Prove matching pixels on odd sizes, transparent edges and seams before enabling. Where parity or memory cannot be assured, fail gracefully and offer a smaller factor or desktop browser. Server GPU passthrough is unnecessary. Avoid concurrent full-size previews.
- Run as a dedicated non-root user. Generate per-request private directories and random internal filenames. No shell interpolation, client-controlled command options, remote URLs or user-supplied ExifTool configuration. Use fixed executable paths, argument arrays, group allowlists and isolated subprocesses. Keep patched dependencies and record versions.
- Use same-origin requests, validate Origin and Host, reject cross-site mutations, no permissive CORS, CSP with self-hosted assets and only necessary blob/data sources, no framing, nosniff and no-store responses for sensitive data. Restrict to a trusted LAN or authenticated HTTPS reverse proxy. No public unauthenticated exposure.
- Delete temporary files in finally blocks after response streaming, abort and timeout. Sweep stale request directories at startup and after 15 minutes with active-job protection. Exclude sensitive data from access logs, analytics, exceptions and caches. Revoke object URLs on replacement, clear, completion when safe and navigation. Persist no photos to Unraid shares. Abort stale work and check revision IDs before applying any async result.

## 7. Unraid delivery

Ship one multi-stage Dockerfile for linux/amd64. Build pinned frontend dependencies and serve static assets from the final backend image. Include tested native dependencies and a non-root UID/GID such as 10001:10001. Listen on 0.0.0.0:8080 inside the container. Use one worker, a writable private /tmp, no other writable paths, and a health check using the Python standard library. Set TMPDIR and HOME to writable ephemeral locations. Ship runnable README commands and a matching Unraid XML template. Do not assume a registry image exists.

### Primary installation without Compose

1. Enable Docker in Unraid. Copy the repository to a private build directory such as /mnt/user/appdata/reframe/source. Keep personal photographs outside the build context. Include a .dockerignore.
2. Build locally from the Unraid terminal. Confirm port 8472 is available. Set LAN_IP to the server's actual private IPv4 address. Use a stable DHCP reservation. The example address is a placeholder.
3. Start the container via the supplied template or the equivalent command below, never both. Document how to import the XML into the user templates directory and configure it through Docker → Add Container. The template must use bridge networking, local repository tag, WebUI URL http://[IP]:[PORT:8080]/, host port 8472, restart unless-stopped, no privileged mode and no host photo mounts. Explain interface binding differences in the UI and apply firewall restrictions as needed.

```bash
cd /mnt/user/appdata/reframe/source
docker build --pull -t reframe:1.0.0 .
LAN_IP=192.168.1.50
docker run -d --name reframe --restart unless-stopped \
  --network bridge -p "${LAN_IP}:8472:8080" \
  --read-only --cap-drop ALL --security-opt no-new-privileges=true \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=1g,mode=1777 \
  --memory=3g --cpus=2 --pids-limit=128 \
  -e ALLOWED_ORIGINS="http://${LAN_IP}:8472" \
  -e MAX_ORIGINAL_MIB=64 -e MAX_TARGET_MIB=192 \
  -e MAX_OUTPUT_PIXELS=60000000 -e JOB_TIMEOUT_SECONDS=120 \
  reframe:1.0.0
curl -fsS "http://${LAN_IP}:8472/api/health"
```

4. Open the LAN URL from a desktop and phone. Test a local single-image job, then a synthetic HEIC donor pair. Confirm both downloads and deletion of temporary files. Do not require Compose. Include optional compose.yaml with equivalent settings, healthcheck, environment example and build context for hosts that support it.
5. For private HTTPS, document reverse proxy configuration with authentication, matching origin, proxy body limits above the app cap, request buffering disabled or confined to ephemeral storage, sufficient read timeout and trusted proxy headers only. Never instruct users to forward this port to the public internet.
6. Document upgrades and rollback: build a new versioned tag while retaining the old image, record the existing template, recreate with unchanged settings, verify health and a fixture job, switch back to the previous tag on failure. Explain that local builds require rebuilding for updates. No persistent database migration or GPU setup. Provide uninstall instructions limited to this container and its own images.

References for implementation: [Unraid Docker overview](https://docs.unraid.net/unraid-os/using-unraid-to/run-docker-containers/overview/), [Docker run](https://docs.docker.com/reference/cli/docker/container/run/), [ExifTool documentation](https://exiftool.org/exiftool_pod.html), [ExifTool tag tables](https://exiftool.org/TagNames/), [OpenAI provenance signals](https://help.openai.com/en/articles/8912793-provenance-signals-in-content-processed-by-openai-tools).

## 8. Acceptance tests and release evidence

Use generated fixtures, synthetic dates and fictional locations. No family photos, production GPS or live network dependency in CI. Provide one documented command each for unit, integration, browser, reference and container smoke tests. Test real WebGL in a browser in addition to mocked error paths.

| ID | Test | Required evidence |
|---|---|---|
| F01 | Fresh session, edited PNG only, default settings | Action enabled. 1536 × 1024 → 4608 × 3072. Zero image network requests. No donor field or warning |
| F02 | Same target plus HEIC donor with different crop | Decoded pixels identical to F01. Camera, date, lens and GPS read back. No donor dimensions, thumbnail or orientation leak |
| F03 | Select donor, remove while extraction pending, process next image | Stale response ignored. No donor fields or location in later download |
| F04 | No EXIF, damaged donor, server offline | Separate actionable states. Can save verified local result without metadata. Never silently mark restoration successful |
| F05 | Original only | Preview permitted. Finish disabled with clear request for edited image |
| R01 | Verify all seven shader hashes and effective defaults | Build-time manifest and runtime test. Fail reference suite on unreviewed drift |
| R02 | Render portrait, landscape, fine hair, gradients, checkerboard, alpha, odd dimensions and rotated JPEG | Compare upstream harness and product on same browser/GPU. Zero differing decoded RGBA bytes required for exact claim on tested cases. Report max channel delta and mismatch count otherwise |
| R03 | 1×, 1.5×, 3×, 4× and 10× small fixtures | Correct Math.round behavior and source alpha. Changing reference noise selection produces identical pixels |
| R04 | Context lost, no WebGL, oversized textures, out-of-memory simulation | Clear failure, no blank successful downloads, retry works. Tile boundaries visually and numerically checked |
| C01 | PNG with multiple caBX records, text hint only and unrelated text | Correct counts. IDAT and unrelated chunks byte-identical. Second clean is byte-identical |
| C02 | JPEG with fragmented JP APP11, unrelated APP11, EXIF, ICC, progressive scans | Only reference targets removed. Preserve entropy-coded data. Report unsupported post-SOS targets |
| C03 | WebP with multiple target chunks, odd and even lengths, alpha and metadata | Valid RIFF size and padding. Retained payloads unchanged. Decoder succeeds |
| C04 | Truncated/oversized records, invalid CRC, wrong extensions and no matches | No crashes or partial files. Valid clean files are byte-identical. All exports use actual MIME |
| C05 | Compare original input, fresh canvas and final output | Separate counts and literal hint. No false attribution to cleanup. Donor never reintroduces removed data |
| M01 | EXIF orientations 1–8, missing offsets, subseconds, negative GPS, below sea level, equator, daylight saving boundary | Correct orientation and times independent of server timezone. Ref tags and rational precision preserved |
| M02 | Location off, hidden GPS duplicates, serial numbers, Unicode creator, stale preview and conflicting XMP | Exclusions confirmed on readback. No unrelated donor previews. Report conflicts and unsupported tags |
| M03 | PNG, JPEG and WebP export, JPEG restore only | Correct type, dimensions and color. No additional lossy encode during metadata write. Compare decoded output before and after writes |
| B01 | Mixed batch with duplicate stems, ambiguous pairs, one broken file and unpaired rows | No silent cross-pairing, healthy rows finish, unique archive names, only failed rows retried |
| D01 | Run production image with documented restrictions and outbound internet blocked | Health ready, UI loads locally, dependencies available, synthetic round trip passes, no server GPU |
| D02 | Abort transfer, restart, timeout, oversized upload, path-like filename and cross-origin POST | Cleanup verified, limits enforced, no sensitive log entries or writes outside temp directory |
| U01 | iPhone-sized viewport and desktop, keyboard, light/dark, long names | Screenshots, no clipped controls, working compare, download and reset. Record real-device checks separately |

### Evidence required for the word “exact”

Separate algorithm match, pixel match, metadata equivalence and whole-file identity. Compare decoded pixels on the same browser and GPU with identical input decoding. PNG compression can change file bytes without changing pixels. Compare retained byte ranges for cleanup and normalized field values for restoration. Do not compare a restored final file's hash with an untagged reference PNG. For site-level verification, use locally captured reference outputs from synthetic fixtures if available. Record source hash, environment, fixture hash, dimensions, mismatched pixels, retained payload hashes and field differences. If original-site captures are unavailable, label results “verified against upstream harness” only when that suite passes. Never upload personal images for differential testing.

### Build sequence and definition of done

1. Establish locked dependencies, shader fingerprint check, fixture generator, independent reference harness and failing contract tests.
2. Complete edited-only Finish end to end, including container parsers, local verification and save. Prove that it functions with API access blocked.
3. Add the optional donor, restoration service, privacy controls and report. Test cancellation and cross-job isolation.
4. Add utilities, responsive comparison, batch pairing, ZIP, accessibility, performance limits and failure recovery.
5. Build the hardened container and Unraid package. Run the production image, test documented commands and record results. Perform a clean-install rehearsal where available.
6. Deliver source, licenses, reproducible builds, tests, sample outputs, screenshots, deployment guide, troubleshooting, compatibility matrix and a concise verification log. State which checks ran, which environments were unavailable, and any remaining deviations. Do not mark placeholders, mocked processing, a passing typecheck alone or an untested Unraid installation as production verification.
