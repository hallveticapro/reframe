# Requirements and verification

[PRD.md](../PRD.md) is unchanged. This matrix uses its sections and acceptance IDs. The owner’s subsequent request makes **1× in Finish** a metadata-only operation. The supplied brief also requires preservation of disclosures and signed content. Those instructions take precedence over the earlier shader-at-1× and destructive cleanup behaviors. See [reference findings](REFERENCE_IMPLEMENTATIONS.md), [architecture](../ARCHITECTURE.md) and the [verified rollout and remaining checks](DEPLOYMENT.md).

## 2.1.0 acceptance matrix

The public browser app supersedes the original server deployment. Photo processing, verification and downloads run on the visitor's device. The current release uses public Cloudflare Pages for static files. For timing, screenshots, test conditions and limitations see the [engineering report](ENGINEERING_REPORT.md). The [release record](DEPLOYMENT.md) distinguishes live checks from local ones.

Source paths below are relative to [src](../src/), test names to [tests](../tests/). Each ID refers to section 8 of the [original requirements](../PRD.md).

| ID | Implementation | Evidence and boundaries |
| --- | --- | --- |
| F01 | `processing.ts`, `render.ts`, `worker.ts` | `browser.mjs` checks 1536 × 1024 → 4608 × 3072 at 3× in Chromium. `resilience.mjs` finishes unpaired photos offline after loading the app. |
| F02 | `Original.tsx`, `photos.ts`, `capture.ts` | `pair.mjs` uses a synthetic 4032 × 3024 HEIC original, checks the capture preview, compares paired and unpaired pixels, and reads back camera, lens, date, GPS and output dimensions. |
| F03 | `useWorkspace.ts`, `engine.ts` | `imports.mjs` and `resilience.mjs` interrupt reads, release late messages, replace or remove sources and check isolation on the next edit. |
| F04 | File validation, actionable errors, unpair, retry and local render reuse | `resilience.mjs` tests offline and failed tool downloads, unreadable files and successful recovery. `repeat.mjs` exercises retries and changed metadata. |
| F05 | Original-first stage and capture comparison | `pair.mjs` opens the original details before adding an edit. `imports.mjs` checks the chooser and the O shortcut each open the edited-photo input exactly once, including after the only edit is removed. |
| R01 | Audited `anime.cjs` and unchanged default uniforms | `core.mjs` checks all seven shader digests and lengths. `scripts/check-pages.mjs` checks the upstream file at build time. `browser.mjs` checks bold 6 and blur 2. |
| R02 | Browser decode, WebGL 1, worker or page canvas and Blob encoding | `browser.mjs` compares all decoded channels against the upstream harness on the same engine, including hair-like lines, checkerboard, alpha, odd dimensions, a rotated JPEG and gradients. [Reference details](REFERENCE_IMPLEMENTATIONS.md). |
| R03 | 1×–10× with half steps and rounded dimensions | `browser.mjs` uses Upscale only at 1×. `keep-size.mjs` disables WebGL and verifies the separate 1× Finish and HEIC transfer behavior. The upstream noise selection never reaches rendering. Reframe omits that control. |
| R04 | `engine.ts`, `render.ts`, `model.ts` | `resilience.mjs` exercises WebGL absence, context loss, allocation failure and retries. `core.mjs` generates combinations of limits. Oversized work is blocked with a smaller scale suggestion. There is no tiled renderer. |
| C01 | PNG records and checksum validation in `parse.ts` | `core.mjs` checks multiple caBX records, literal hints, CRC, split image data and color chunks. `transfer.mjs` checks trailing metadata. |
| C02 | JPEG segments, dimensions, tables and encoded scan data | `core.mjs`, `containers.mjs`, `keep-size.mjs` and `transfer.mjs` cover JP APP11 detection, truncated segments, progressive scans and profile retention. Post-scan data is kept in the checked payload. |
| C03 | RIFF/WebP layout, provenance records and alpha | `core.mjs` and `containers.mjs` exercise padding, bounds and repeated records. `keep-size.mjs` and `provenance.mjs` verify WebP pixels and declared source type. |
| C04 | Read by byte signature, enforce size limits and verify output | `core.mjs`, `containers.mjs`, `workspace.mjs` and `transfer.mjs` check malformed data, mismatched extensions, unchanged copies and repeat cleanup. |
| C05 | `provenance.ts`, `metadataWorker.ts`, `processing.ts` | `provenance.mjs` verifies direct processing without a protection prompt, unchanged source bytes, editable labels and distinct unsigned derivatives. Credential stripping and invented removal counts are outside the product. Detection cannot authenticate a photo. |
| M01 | `capture.ts` and `fields.json` | `transfer.mjs`, `keep-size.mjs` and `pair.mjs` exercise orientations 1–8, daylight-saving time, offsets, subseconds, the equator, southern and western coordinates and negative altitude. |
| M02 | Policy-controlled field mapping and readback | `capture.mjs`, `privacy.mjs`, `repeat.mjs` and `transfer.mjs` cover identifiers, residual location, Unicode credit, aliases and conflicting timestamps. Opaque maker data and old previews are excluded from restoration. |
| M03 | `metadataWorker.ts`, `parse.ts`, `worker.ts` | `keep-size.mjs` verifies all three editable containers, ICC and decoded pixels. `transfer.mjs` compares encoded streams. Rendered images are SDR. HDR and wide-gamut display behavior are device-dependent. |
| B01 | `photos.ts`, `PhotoList.tsx`, `useWorkspace.ts`, ZIP output | `core.mjs` generates batches and archive names. `workspace.mjs` inspects ZIP contents. `batch.mjs` and `progress.mjs` exercise manual pairing, filters, cancellation, individual saving and retry. |
| D01 | Static Pages build, local browser workers and site headers | Supersedes container startup. `scripts/check-pages.mjs`, `scripts/verify-deployment.mjs`, `pages.mjs` and `privacy.mjs` check the bundle, live responses and local-only processing. Initial asset requests require connectivity. |
| D02 | Size and time limits, worker teardown, path-safe names and privacy checks | Supersedes host file and API tests. `resilience.mjs`, `imports.mjs`, `progress.mjs`, `privacy.mjs` and `core.mjs` cover cancellation, cleanup, errors, object URL lifecycle, private data and name safety. No upload handler exists. |
| U01 | Workspace, viewer, preferences and static guides | `viewer.mjs`, `mobile.mjs`, `theme.mjs`, `keyboard.mjs`, `pages.mjs` and `accessibility.mjs` check the main user journeys. [Screenshots](WORKSPACE.md). Physical iPhone, VoiceOver and Apple Photos testing remain open. |

## 2.1.0 regression coverage

| Scope | Implementation and evidence |
|---|---|
| U01, R01–04 | `tests/keyboard.mjs` verifies menu movement, dialog focus, IME isolation, typed search and a persisted shortcut opt-out in Chromium and WebKit. `tests/accessibility.mjs` audits 16 workspace states at three widths. `tests/mobile.mjs` and `tests/progress.mjs` check the fixed toolbar stays at the viewport edge. |
| U01, B01, R01–04 | `jobs.ts`, `Progress.tsx` and the workers report completed steps, byte counts when known, current batch item and elapsed time. `tests/progress.mjs` holds a real engine download at half its decoded length, cancels it and retries a 1× copy in Chromium and WebKit. It also interrupts the second render in Chromium and checks the final ZIP. |
| F01, U01 | `render.ts` uses the same seven shaders on a worker canvas where supported and on the page canvas otherwise. `tests/browser.mjs` compares decoded channels to the reference. `tests/resilience.mjs` exercises offline selection, cancellation and graphics failures on the fallback. |
| C01–05, M01–03 | `parse.ts` requires nonempty, matching payloads and validates each PNG chunk checksum. The PNG writer skips the duplicate Perl checksum pass only when there are no chunks after image data except IEND. `tests/transfer.mjs` places camera details after IDAT, requires a manual review and verifies the GPS and serial removal, unchanged pixels and retained camera make. `tests/core.mjs` mutates pixels, profiles and chunk order. `tests/keep-size.mjs` verifies color profiles in JPEG, PNG and WebP, including translucent inputs. |
| U01, B01 | `PhotoList.tsx`, `Stage.tsx` and `useWorkspace.ts` keep large batches searchable and allow stopping a read, undoing and saving individual exports. `tests/imports.mjs` and `tests/batch.mjs` verify these flows, including the case where an unrelated upload could previously inherit an old original. |
| U01, public guides | `Site.tsx`, `site/document.tsx` and the four HTML guides share navigation and a server-independent document head. `tests/pages.mjs` checks canonical URLs, share previews, active edits, the no-script path, screen sizes and WCAG rules. `tests/theme.mjs` measures select spacing through 200% text sizing in both engines. |
| §§6–8, public distribution | `public/_headers`, local assets and `scripts/check-pages.mjs` restrict the bundle to static content. `NOTICE.md` identifies the MIT code, CC BY 4.0 guides and artwork. The build verifies icon and banner dimensions. [Artwork notes](ARTWORK.md) record the ImageGen sources and digests. |
| M01–03, R01–04 | `fileTags` checks the identity, count, sequence and size of paired ExifTool records. `tests/capture.mjs` covers swapped, duplicate, missing, oversized and random records. `tests/repeat.mjs` checks GPS changes and replacement originals against native ExifTool plus decoded pixel hashes. A one-entry weak cache holds only verified pixels before the metadata write. |
| C01–05, F04 | `tests/containers.mjs` exercises box and image-header bounds, HEIC primary item rotation and 16/32-bit IDs, WebP version and padding, PNG checksums, truncated JPEG segments and 1,000 generated binary inputs. See the [PNG image header](https://www.w3.org/TR/png-3/#11IHDR), [WebP container](https://developers.google.com/speed/webp/docs/riff_container) and [lossless format](https://developers.google.com/speed/webp/docs/webp_lossless_bitstream_specification). |
| C01–05, F01–02, updated source handling | `provenance.ts`, `processing.ts` and `metadataWorker.ts` handle declared source types and credentialed edits without a blocking prompt. `tests/provenance.mjs` uses the credentialed project illustration and a labeled synthetic camera image to verify a 3× derivative, 1× untouched and paired copies, editable labels, separation of camera and source claims, GPS exclusion and cleanup. `tests/workspace.mjs` checks byte identity for 1× copies in three formats. This supersedes the 1.x blocking behavior below. |
| §§6–8, privacy | `tests/privacy.mjs` checks the request allowlist, storage, masked search, private text in the accessibility tree, escaped metadata, preference reset, object URL cleanup and operation when local storage is blocked in Chromium and WebKit. Only changed preferences create an entry. |
| M01–03, U01, R01–04 | `details.ts` puts capture data first. The comparison uses the qualified source and destination values after verification. `pair.mjs` checks HEIC capture details in the first viewport and at 200% text size. `privacy.mjs` checks that Transferred shows only verified values and that Review shows a conflicting XMP date separately from the EXIF date. |
| F01–02, U01 | `repeat.mjs` counts both scans of a new paired image, then one final scan when only GPS or the original changes. `resilience.mjs` simulates a browser refusing to start a worker, then re-enables it and imports a file. The metadata writer enforces the edit byte limit while receiving output. |
| F01, R01–04 | `worker.ts` decodes the output and closes the bitmap. `processing.ts` compares dimensions and falls back to the browser image decoder. `resilience.mjs` rejects a mismatched width, then exercises that fallback. `benchmark.mjs` measures elapsed time, timer gaps and frame gaps separately. |
| U01, B01 | `progress.mjs` checks the busy indicator before the first byte, a measured half download, tab navigation protection during work, focus recovery, cancellation and a retry with no duplicate export. |
| F01, U01, R01–04 | `render.ts` allocates native WebGL targets. `resilience.mjs` checks the null pixel argument on the fallback path and on retry. `browser.mjs` compares decoded RGBA with the original on eleven fixtures and checks the seven worker messages plus visible in-step progress on a 14.2 MP render in Chromium. |
| U01, R01–04 | `index.html` displays the workspace launch status before JavaScript arrives. `tests/pages.mjs` interrupts the main script, follows the reload link, checks the recovered workspace and verifies the separate JavaScript-disabled guide links. |
| F01–02, R01–04 | `localMetadata.ts` loads the engine alongside a render when the job requires metadata processing. `tests/progress.mjs` pauses a real transfer during a paused render, cancels both and verifies a single successful retry. It also verifies zero engine requests during a regular unpaired batch. `tests/benchmark.mjs` accepts `TOOL_DELAY_MS` for repeatable slow-response tests. |
| F01, R04 | `engine.ts` defers the page renderer on devices with worker canvas support. `browser.mjs` verifies that the worker path skips this script. `resilience.mjs` requires it on browsers missing OffscreenCanvas and finishes two unpaired exports offline. `benchmark-startup.mjs` records paint and chooser availability independently. |

## 2.0.1 export performance

The worker collects binary ExifTool output in chunks. The keep-size and transfer suites verify image data, color profiles, orientation, timestamps, GPS and cleanup across the new output path.

Local comparison on 25 December 2026 used a synthetic 1536 × 1024 noisy JPEG paired with a synthetic 4032 × 3024 HEIC. Each trial launched fresh Chromium with SwiftShader against a loopback static build, added the original first, and timed the process click to the download event for a 4608 × 3072 PNG. Three trials per version, order A B B A A B. The first baseline trial overlapped another browser test.

| Version | Times (seconds) | Median |
|---|---|---|
| A · 2.0.0 | 30.853, 20.321, 19.686 | 20.321 |
| B · 2.0.1 | 9.442, 9.625, 9.208 | 9.442 |

All six 15,914,854-byte downloads had SHA-256 `7c04ec312c4fcb43d7650f301b32ef6ce93fc82a3591c0787c7bd7ee19db79b6`. The measurement describes this fixture and client only.

## 2.0.0 browser-only release

The owner replaced the Unraid, GHCR, app authentication and server-processing requirements with a public static Pages deployment. The original acceptance IDs below remain the baseline. The following rows supersede server-specific entries and tests. The old code and test evidence remain at tag `v1.1.0`.

| Scope | Current implementation and evidence |
|---|---|
| F01–05, U01, B01 and R01–04 | Existing Chromium and WebKit suites run against static files. `tests/resilience.mjs` interrupts the WebAssembly download to verify recovery. `tests/workspace.mjs` limits requests to same-origin static GETs during pairing, download, batch, cleanup and private snapshot operations |
| C01–05 | Protection checks use `parse.ts`, `model.ts` and a second inspection in `metadataWorker.ts`. `tests/transfer.mjs` verifies byte-identical no-op cleanup, repeat cleanup and unchanged JPEG scans |
| M01–03 | `src/capture.ts` and `fields.json` implement capture policy. `tests/capture.mjs` covers GPS, aliases, time conflicts and exclusions. `tests/transfer.mjs` checks all orientations and native readback. `tests/keep-size.mjs` verifies HEIC transfers, decoded pixels and profiles in three formats |
| §§6–8, D01–02 | No image service, uploads, server jobs or temporary host paths remain. Worker isolation, cancellation, file and GPU limits, CSP, build digest checks and public Pages smoke tests replace server controls. See [release record](DEPLOYMENT.md) |

## Archive

<details>
<summary>Historical 1.1.0 acceptance matrix and VM tests for the retired service</summary>

These paths and results belong to the [archived release](https://github.com/hallveticapro/reframe/tree/v1.1.0). All current deployment and testing instructions appear above.


| Requirement | Implementation | Evidence and limits |
|---|---|---|
| §§1–2 F01, edit only | `src/processing.ts`, `engine.ts`, `worker.ts` | `tests/browser.mjs` verifies 1536 × 1024 → 4608 × 3072 at 3× with zero uploads. `resilience.mjs` exports two files offline after page load |
| F02, optional original | `Original.tsx`, `photos.ts`, `containers.ts`, `capture.py` | `pair.mjs` checks a 4032 × 3024 synthetic HEIC first, camera, lens, timestamp and masked GPS before any POST. Checks pairing, signed west longitude, zero latitude, 3× output, equality to the unpaired render and late re-pairing |
| F03, remove during read | `useWorkspace.ts`, stable photo IDs, worker termination | `resilience.mjs` holds a worker message, removes the original, releases it and processes a new same-name edit without an upload. `core.mjs` tests invalidation and stale source isolation |
| F04, failed original or service | Explicit invalid-file state, replace and unpair, render cache and retry | `resilience.mjs` interrupts the API and verifies recovery without rendering twice. `test_api.py` and `test_capture.py` exercise invalid files, incomplete coordinates and malformed requests |
| F05, original only | Original-first stage and local details | `pair.mjs` checks a disabled Finish button, original name, date, lens and metadata comparison before adding an edit |
| §2 tools, defaults and preferences | `Header.tsx`, `model.ts`, `Export.tsx`, `useWorkspace.ts` | `workspace.mjs` covers Clean, Inspect, private JSON and Restore. `theme.mjs` checks saved and system appearance, reset and dropdown clearance. `core.mjs` checks malformed settings. The renderer has no working noise control upstream, so the advanced explanation replaces it |
| 1× user change | Finish skips WebGL and format selection. Restore uses the same no-render path | `keep-size.mjs` disables WebGL and counts access attempts. Tests a byte-identical local copy, HEIC to JPEG, PNG and WebP, filenames, pixels, orientation, progressive scans, profile, capture date, offset and subseconds in Chromium and WebKit |
| §3.1 R01 | Unmodified `src/anime.cjs` with default parameters | `core.mjs` checks upstream SHA-256 and all seven shader lengths and hashes from the PRD |
| R02–R03 | Upright browser decode, upstream passes and immediate Blob capture | `browser.mjs` compares decoded RGBA against the local upstream data-URL harness. 1× in Upscale only, 1.5×, 3×, 4× and 10×, stripes, gradient, alpha, odd sizes and a rotated JPEG labeled PNG. No live-site parity claim |
| R04, GPU and limits | `engine.ts`, device-aware batch limit and explicit smaller-scale action | `resilience.mjs` checks unavailable WebGL, real context loss, simulated memory pressure, no blank success and successful retries. `workspace.mjs` tests a 4032 × 3024 edit on a coarse pointer. No tiling |
| §3.2 C01–C03, protected content | PNG caBX, JPEG JP APP11, WebP C2PA and disclosure checks in `parse.ts`, `worker.ts`, `server.py` | Preservation supersedes destructive removal. `core.mjs` checks container markers, fragmented JPEG records and literal hints. `workspace.mjs` checks disclosure handling in all three formats. Inspection remains available. Detection is heuristic and does not validate a signature |
| C04–C05, structure and reporting | Worker validation, output reparse, ExifTool readback and server hashes | `core.mjs` covers malformed bytes, CRC, truncation and filenames. `test_capture.py` checks byte-identical no-op clean and idempotence in all three formats. The UI compares input and final signals. No separate destructive cleanup stage or fabricated removal counts |
| §4 U01 | Responsive workspace, readable metadata, synchronized viewer, sample, accessible controls | `viewer.mjs` checks file picker, drop, paste, search, keyboard and pointer operation, full view and undo. `mobile.mjs` checks menus and pinch. `accessibility.mjs` checks 21 states. [Rendered evidence](WORKSPACE.md). Real iPhone Safari and VoiceOver remain unverified |
| §4 B01 | Stable queue, exact-name and user-selected pairing, similarity confirmation, ZIP | `core.mjs` checks randomized pairing, no reuse and name collisions. `workspace.mjs` opens the ZIP and checks independent camera and GPS results, warnings, replacement and unsaved state. `resilience.mjs` checks a bad file, cancellation, duplicate stems and offline retry. Large archives use individual saves |
| §5 M01 | Qualified clock, orientation and coherent GPS policy | `test_api.py` checks EXIF orientations 1–8 and progressive JPEG. `test_capture.py` checks exact wall clock and offsets, subsecond padding, stale offsets, coherent sets, negative and zero coordinates, altitude below sea level and XMP-only GPS |
| M02 | `capture.py` allowlists and priority rules, masked details and snapshot | `test_capture.py` covers excluded identifiers, target place fields, Unicode, conflicting dates and credits, equivalent numbers, selected lens aliases and unmapped fields. No wholesale MakerNotes transplant. Synthetic named maker transfer is policy-tested, actual device coverage is incomplete |
| M03 | Encoded size, signature, ICC, orientation, compressed payload and decoded RGBA checks | `keep-size.mjs`, `test_api.py`, `test_capture.py` cover all three targets, alpha, profiles and IPTC fallback. HDR, wide-gamut display and Apple Photos import require separate hardware checks |
| §6 API and resources | FastAPI middleware, bounded stream, spooled parts, single worker, deadlines, tmpfs | `test_capture.py` checks duplicate fields, wrong parts, stale jobs after timeout, no temporary directories after success or failure and readback. A worker may finish after disconnect. No external job storage or periodic database cleanup |
| §6 D02, security | Host and Origin checks, Access verification, defensive headers, safe paths and restricted image | `test_access.py` exercises synthetic signed assertions, issuer, expiry, audience and fail-closed configuration. `test_api.py` covers cross-site posts, oversized files, invalid data and path-like filenames. `upload_lifecycle.py` checks an actual spooled upload, abort, 429, 504, cleanup and retry in the published image. A test container restart cleared tmpfs and passed repeat transfers. No physical host restart or power-loss rehearsal |
| §7 D01, delivery | `Dockerfile`, `compose.yaml`, `deploy/arcane`, `deploy/unraid`, release workflow | `tests/offline.py` exercises the isolated image, non-root UID, no network, HEIF transfer, alpha and cleanup. The private installation uses Arcane. The alternative DockerMan XML has no live installation rehearsal |
| §8, promotion and rollback | Tag-triggered GitHub Actions, GHCR digest, Arcane, Cloudflare and NPM | [Release record](DEPLOYMENT.md) captures image identity, checks and any public authentication limits separately |

### Historical test evidence on the development VM

- 16 Node tests and 34 Python tests passed. The Starlette test client warned that its httpx integration is deprecated. That package is test-only.
- The six Chromium reference cases and six WebKit cases each reported zero differing decoded channels and maximum difference zero against their own local harness. WebKit used small WebGL fixtures plus the rotated JPEG. The full 1536 × 1024 paired/unpaired workflow also ran in WebKit.
- A Chromium SwiftShader run took 4.03 seconds from waiting for the primary action to ready for the 4608 × 3072 export. The same fixture took 3.27 seconds in an earlier run. These timings do not predict phone GPU performance.
- `python tests/benchmark.py --compare c12dbfa --runs 5` alternated five fresh Linux processes per revision on the same 4608 × 3072 RGBA PNG. Median peak process RSS fell from 273.7 MiB to 128.3 MiB. Median backend verification time fell from 427 ms to 392 ms. Every decoded pixel hash matched. The benchmark measures one verification pass, excluding HTTP and ExifTool.
- Chromium reported zero automated axe and layout findings across seven states at each of 1366, 375 and 320 pixels. Chromium and WebKit exercised 320, 375, 390, 820, 1024 and 1366 px dropdown geometry. The chevron inset was 14 px. Short landscape menus were checked at 667 × 375 and 812 × 375. The local axe and independent reference harnesses permit script injection in their isolated browser contexts. Production CSP stays enabled.

</details>
