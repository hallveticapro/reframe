# Reframe 2.1.2 engineering report

December 25, 2026 · [Run the app](https://reframe.ahall.dev/) · [Release record](DEPLOYMENT.md) · [Raw measurements](evidence/benchmarks.json) · [Acceptance matrix](TRACEABILITY.md)

## The change a photographer sees

Processing stays visible. During a large render Reframe displays the current photo, completed passes, current step and elapsed time. The first metadata operation shows how much of the tool has downloaded. Work without a measurable total has an active step. Cancel stops the current operation and keeps finished photos available.

| Previous phone view | Current phone view |
| --- | --- |
| <img alt="A spinner and Loading metadata engine" src="evidence/previous-progress.png" width="300"> | <img alt="Loading tools, 12.1 of 24.2 MB, elapsed time, step one of three and Cancel" src="evidence/progress.png" width="300"> |

Both captures use the same 390 × 844 viewport, example photo and synthetic original. The test holds a real tool download halfway through. [Before](evidence/previous-start.png) and [after](evidence/dark-1366.png) show desktop entry. See [rendering](evidence/rendering.png), [finished comparison](evidence/comparison.png) and [all workspace states](WORKSPACE.md).

- Add a HEIC original first and see the camera and time immediately. Check what changed in **Metadata**, with conflicts separated from verified transfers. Use **1×** in Finish for a metadata-only copy.
- Find an unpaired or failed edit in batch review. Correct the match, save one file, or retry unfinished work. Removing an edit keeps its original from automatically pairing with an unrelated photo.
- Photos with Content Credentials can be processed directly. Reframe keeps the input intact. A changed export is an unsigned derivative. The [source handling policy](../ARCHITECTURE.md#provenance-boundary) describes which labels carry forward.
- Keyboard navigation, dialog focus, pinch and trackpad zoom, the mobile action bar and enlarged text all have dedicated tests. About, FAQ, Privacy and Terms are readable without opening a project or running JavaScript.

[About and support](WORKSPACE.md) shows the header dialog and footer. The native dialog opens without losing the selected edit. In Chromium, Firefox and WebKit, an isolated navigation check intercepted each of six link clicks. It confirmed no opener, referrer or request body, and verified the edit was still present after closing the destination.

## Measured results

All times are medians of three runs per build in milliseconds. Each run used a fresh Chromium 160 browser on Linux with Playwright 1.66.0, SwiftShader and the same machine. A is [2.0.1 with its release notes](https://github.com/hallveticapro/reframe/tree/c0a8563). B is the [2.1.2 application build](https://github.com/hallveticapro/reframe/tree/138070d). Its Git tree matches the [published merge](https://github.com/hallveticapro/reframe/tree/v2.1.2). The sequence for each workload was A B, B A, A B. Both builds ran on loopback. The [underlying measurements](evidence/benchmarks.json) include times and output SHA-256 digests.

| Workload | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| 3× edit only | 3,395 | 3,167 | 7% |
| 3× edit with HEIC original | 15,082 | 5,628 | 63% |
| 1× HEIC metadata transfer | 1,531 | 1,382 | 10% |
| Repeat a paired 3× export with GPS turned off | 15,275 | 2,566 | 83% |
| Import and pair 280 small edits and originals | 7,130 | 1,613 | 77% |

The [export benchmark](../tests/benchmark.mjs) times the click until the finished receipt appears. It uses a seeded 1536 × 1024 JPEG and, for paired runs, a synthetic 4032 × 3024 HEIC selected first. The 3× PNG is 4608 × 3072. Each of the four workloads produced one distinct file hash across its six downloads. Native ExifTool checked that the location was present and then absent for the repeat case.

The [gallery benchmark](../tests/benchmark-gallery.mjs) uses 560 separate file objects with distinct paired names, all from the same small sample. It includes pairing and preview work. Browser task time fell from 6,477 to 1,121 ms. A batch of full-resolution phone photos will have different memory and timing characteristics.

### Where the time went

The worker creates previews, renders where OffscreenCanvas is supported and decodes results. The page can service input and update the progress display during processing. The following metrics are the median of each run's longest gap. The 20 ms timer measures event loop availability. Animation frames also depend on the graphics pipeline. Neither is a direct measurement of tap latency.

| Export | Timer gap before | Timer gap after | Frame gap before | Frame gap after |
| --- | ---: | ---: | ---: | ---: |
| 3× edit only | 2,220 | 25 | 2,232 | 607 |
| 3× paired | 2,223 | 30 | 2,230 | 602 |
| 1× paired | 25 | 32 | 18 | 29 |
| Repeat with GPS off | 2,589 | 29 | 2,590 | 31 |

Large renders can still skip visible frames. The paired test's median total time above the first 50 ms of each long main-thread task went from 2,206 to 0 ms. On a browser without worker canvas support, the page renderer still runs locally and may pause the controls.

Reframe now loads the metadata engine alongside a paired render. With a deliberate four-second delay on the WebAssembly request, a separate three-run comparison of [sequential](https://github.com/hallveticapro/reframe/tree/0234416) and [overlapping](https://github.com/hallveticapro/reframe/tree/d624125) loading took 10,001 and 6,609 ms respectively. The files matched. A normal unpaired resize skips this download.

The metadata worker reads both photos in one local operation and checks that the returned records belong to the selected files. It skips an extra checksum pass only for validated PNG layouts. Reframe keeps at most one reusable intermediate render, keyed to the actual edit and its pixel settings. Metadata-only changes always run the transfer and output checks again. Tests replace the original and change GPS to guard against cross-photo leaks.

### Startup and size

The [startup test](../tests/benchmark-startup.mjs) emulates a 390 × 844 phone in dark mode, 4 Mbit/s download, 80 ms latency and threefold CPU slowdown. Local HTTP serves uncompressed resources.

| Median | Before | After |
| --- | ---: | ---: |
| First contentful paint | 1,108 ms | 396 ms |
| Enabled file chooser in the DOM | 1,015 ms | 1,052 ms |
| Largest contentful paint | 1,392 ms | 1,424 ms |
| Cumulative layout shift | 0.0022 | 0.0039 |
| Initial subresource bodies | 562,315 B | 593,913 B |
| Subresource requests | 7 | 10 |

The earlier paint is a lightweight startup message with a reload path. Chooser readiness and largest paint are reported separately. With only three runs per build, small variations should be treated cautiously. The startup body grew by 31,598 bytes. The page-only renderer now loads on demand, saving a second copy of the shader code on browsers that render in a worker.

| Source and build measure | Before | After |
| --- | ---: | ---: |
| Lines under `src/` | 9,331 | 11,392 |
| TypeScript and TSX | 5,690 | 6,946 |
| CSS | 2,660 | 3,461 |
| Direct production packages | 8 | 9 |
| Main entry and shared style JS | 332,768 B | 333,989 B |
| Same JS, gzip level 9 | 103,815 B | 107,406 B |
| Photo worker JS | 81,247 B | 102,551 B |

Source counts use newline totals and exclude tests, documentation, static page templates outside `src/` and build output. The diff under `src/` added 2,990 lines and removed 929. It includes new progress, batch review, navigation, privacy, input validation and recovery behavior. The four brand icons in the About dialog use the new MIT-licensed Tabler package. The information and donation buttons use the existing Lucide library. Icons load locally and there are no external embeds. No runtime package was removed. Simplifications included shared preference handling, fewer repeated reads and checks, and native texture allocation without a full blank input buffer.

## Production checks on 2.1.2

The [deployment record](DEPLOYMENT.md) lists the exact commit, public file digest, automated suites and rollback point. Additional browser runs against the custom domain used synthetic files. These spot checks used the release build over HTTPS and were separate from the local timing comparison.

- **About and Donate.** At 390 × 844 on the live site, the header opened [About](evidence/about-dialog.png) and the [footer](evidence/donate-footer.png) showed Donate on its own line above the copyright. A sample 1200 × 900 JPEG produced a verified 3600 × 2700 PNG. The session recorded no console messages, failed requests or third-party requests. Before publication, 12 selected-photo layouts per engine in Chromium and WebKit also confirmed the mobile action bar left Donate reachable.
- **Progress over a slow connection.** At a 390 × 844 viewport with reduced motion, the Chromium test limited a fresh connection to 4 Mbit/s with 85 ms latency. Cancelling the first metadata tool download returned the controls in 80 ms in this run. The test then retried the export. The bar restarted at zero and showed 145 distinct byte counts over 14.9 seconds. Only the retry produced a downloaded image. Its SHA-256 matched the loopback result. Network speed and compression affect these single-run numbers.
- **High-resolution originals.** Two synthetic HEIC images at 5712 × 4284 and 8064 × 6048 carried different camera models, dates, photographers and synthetic coordinates. Adding them before the edits in reverse order exercised name matching. Chromium, WebKit and Firefox each produced a pair of 1× ZIPs with location enabled and disabled. The four corresponding JPEGs agreed across engines. Camera, lens, fractional time, offset, exposure, flash, white balance and credit fields survived. The exports excluded camera serial numbers. The JPEG scans and source files stayed intact.
- **Device limits.** Each browser had to wait for a smaller-scale choice before saving an oversized 4032 × 3024 edit. Both touch profiles produced the same full-resolution 1× JPEG. Desktop Chromium needed a second adjustment after reporting a smaller graphics surface and saved 6048 × 4536 at 1.5×. Desktop WebKit saved 8064 × 6048 at 2×. Headless Firefox 162.0 had no usable WebGL context. It recovered at 1×, exported again without GPS and kept only the chosen settings after reload.
- **Repeated processing.** The test cycled the sample JPEGs, alternated 1× and 3×, occasionally paired a HEIC and checked each download before clearing the workspace. Chromium completed 32 downloads and released all 76 object URLs. WebKit completed 24 downloads and released all 66. Each browser fetched the metadata engine once. We counted live URLs after the undo window closed. A separate physical device test would be needed to assess memory pressure on a phone.

## Verification and limits

- [Local verification instructions](../README.md#verification) passed on a clean install. Verification included npm audit with zero known vulnerabilities, format and type checks, 35 unit and property tests, the static bundle, 17 evidence checksums, 18 Chromium suites and 15 WebKit suites. [Production verification](DEPLOYMENT.md) separately identifies the deployed revision.
- Chromium's axe and layout checks cover 16 workspace states at 320, 375 and 1366 pixels. The guide suite exercises page titles, canonical URLs, share previews, keyboard interaction, text scaling, reduced motion, no-script access and asset requests.
- [Reference results](REFERENCE_IMPLEMENTATIONS.md) compare decoded RGBA against the local audited renderer in each browser. We did not compare pixels with the live reference site or test a physical iPhone, VoiceOver or wide-gamut hardware.
- Photo bytes stay in the browser. The application keeps changed preferences on this device, and the static host receives ordinary requests. Downloaded files and private JSON remain under the user's control. [Privacy details](https://reframe.ahall.dev/privacy/).

The numbers describe these test cases and this client. Browser build, GPU, compression, available memory, the selected format and phone temperature can change results substantially.
