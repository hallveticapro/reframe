# Reframe 2.1.0 engineering report

December 25, 2026 · [Run the app](https://reframe.ahall.dev/) · [Release record](DEPLOYMENT.md) · [Raw measurements](evidence/benchmarks.json) · [Acceptance matrix](TRACEABILITY.md)

## The change a photographer sees

Processing stays visible. During a large render Reframe displays the current photo, completed passes, current step and elapsed time. The first metadata operation shows how much of the tool has downloaded. Work without a measurable total has an active step. Cancel stops the current operation and keeps finished photos available.

| Previous phone view | Current phone view |
| --- | --- |
| <img alt="A spinner and Loading metadata engine" src="evidence/previous-progress.png" width="300"> | <img alt="Loading tools, 12.1 of 24.2 MB, elapsed time, step one of three and Cancel" src="evidence/progress.png" width="300"> |

Both captures use the same 390 × 844 viewport, example photo and synthetic original. The test holds a real tool download halfway through. [Before](evidence/previous-start.png) and [after](evidence/dark-1366.png) show desktop entry. See [rendering](evidence/rendering.png), [finished comparison](evidence/comparison.png) and [all workspace states](WORKSPACE.md).

- Add a HEIC original first and see the camera and time immediately. Check what changed in **Metadata**, with conflicts separated from verified transfers. Use **1×** in Finish for a metadata-only copy.
- Find an unpaired or failed edit in batch review. Correct the match, save one file, or retry unfinished work. A removed edit cannot implicitly donate its original to an unrelated photo.
- Photos with Content Credentials can be processed directly. Reframe keeps the input intact. A changed export is an unsigned derivative. The [source handling policy](../ARCHITECTURE.md#provenance-boundary) describes which labels carry forward.
- Keyboard navigation, dialog focus, pinch and trackpad zoom, the mobile action bar and enlarged text all have dedicated tests. About, FAQ, Privacy and Terms are readable without opening a project or running JavaScript.

## Measured results

All times are medians of three runs per build in milliseconds. Each run used a fresh Chromium 160 browser on Linux with Playwright 1.66.0, SwiftShader and the same machine. A is [2.0.1 with its release notes](https://github.com/hallveticapro/reframe/tree/c0a8563). B is the [2.1.0 application build](https://github.com/hallveticapro/reframe/tree/0bf0088). The sequence for each workload was A B, B A, A B. Both builds ran on loopback. The [underlying measurements](evidence/benchmarks.json) include times and output SHA-256 digests.

| Workload | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| 3× edit only | 3,390 | 3,179 | 6% |
| 3× edit with HEIC original | 14,900 | 5,829 | 61% |
| 1× HEIC metadata transfer | 1,505 | 1,409 | 6% |
| Repeat a paired 3× export with GPS turned off | 15,221 | 2,551 | 83% |
| Import and pair 280 small edits and originals | 7,204 | 1,579 | 78% |

The [export benchmark](../tests/benchmark.mjs) times the click until the finished receipt appears. It uses a seeded 1536 × 1024 JPEG and, for paired runs, a synthetic 4032 × 3024 HEIC selected first. The 3× PNG is 4608 × 3072. Each of the four workloads produced one distinct file hash across its six downloads. Native ExifTool checked that the location was present and then absent for the repeat case.

The [gallery benchmark](../tests/benchmark-gallery.mjs) uses 560 separate file objects with distinct paired names, all from the same small sample. It includes pairing and preview work. Browser task time fell from 6,500 to 1,077 ms. A batch of full-resolution phone photos will have different memory and timing characteristics.

### Where the time went

The worker creates previews, renders where OffscreenCanvas is supported and decodes results. The page can service input and update the progress display during processing. The following metrics are the median of each run's longest gap. The 20 ms timer measures event loop availability. Animation frames also depend on the graphics pipeline. Neither is a direct measurement of tap latency.

| Export | Timer gap before | Timer gap after | Frame gap before | Frame gap after |
| --- | ---: | ---: | ---: | ---: |
| 3× edit only | 2,266 | 25 | 2,269 | 627 |
| 3× paired | 2,247 | 28 | 2,251 | 610 |
| 1× paired | 29 | 30 | 19 | 29 |
| Repeat with GPS off | 2,681 | 22 | 2,686 | 33 |

Large renders can still skip visible frames. The paired test's median total time above the first 50 ms of each long main-thread task went from 2,223 ms to zero. On a browser without worker canvas support, the page renderer still runs locally and may pause the controls.

Reframe now loads the metadata engine alongside a paired render. With a deliberate four-second delay on the WebAssembly request, a separate three-run comparison of [sequential](https://github.com/hallveticapro/reframe/tree/0234416) and [overlapping](https://github.com/hallveticapro/reframe/tree/d624125) loading took 10,001 and 6,609 ms respectively. The files matched. A normal unpaired resize skips this download.

The metadata worker reads a new pair in one request and checks both record identities. It skips an extra checksum pass only for validated PNG layouts. Reframe keeps at most one reusable intermediate render, keyed to the actual edit and its pixel settings. Metadata-only changes always run the transfer and output checks again. Tests replace the original and change GPS to guard against cross-photo leaks.

### Startup and size

The [startup test](../tests/benchmark-startup.mjs) emulates a 390 × 844 phone in dark mode, 4 Mbit/s download, 80 ms latency and threefold CPU slowdown. Local HTTP serves uncompressed resources.

| Median | Before | After |
| --- | ---: | ---: |
| First contentful paint | 1,104 ms | 392 ms |
| Enabled file chooser in the DOM | 1,015 ms | 1,036 ms |
| Largest contentful paint | 1,388 ms | 1,408 ms |
| Cumulative layout shift | 0.0022 | 0.0039 |
| Initial subresource bodies | 562,315 B | 588,386 B |
| Subresource requests | 7 | 10 |

The earlier paint is a lightweight startup message with a reload path. Chooser readiness and largest paint were about 20 ms later in this small sample. No improvement in those two metrics is established. The startup body grew by 26,071 bytes. The page-only renderer now loads on demand, saving a second copy of the shader code on browsers that render in a worker.

| Source and build measure | Before | After |
| --- | ---: | ---: |
| Lines under `src/` | 9,331 | 11,178 |
| TypeScript and TSX | 5,690 | 6,822 |
| CSS | 2,660 | 3,375 |
| Direct production packages | 8 | 8 |
| Main entry and shared style JS | 332,768 B | 329,927 B |
| Same JS, gzip level 9 | 103,815 B | 105,975 B |
| Photo worker JS | 81,247 B | 102,313 B |

Source counts use newline totals and exclude tests, documentation, static page templates outside `src/` and build output. The diff under `src/` added 2,756 lines and removed 909. It includes new progress, batch review, navigation, privacy, input validation and recovery behavior. No runtime dependency was added or removed. Simplifications included shared preference handling, fewer repeated reads and checks, and native texture allocation without a full blank input buffer.

## Verification and limits

- [Local verification instructions](../README.md#verification) passed on a clean install. Verification included npm audit with zero known vulnerabilities, format and type checks, 33 unit and property tests, the static bundle, 15 evidence checksums, 18 Chromium suites and 15 WebKit suites. [Production verification](DEPLOYMENT.md) separately identifies the deployed revision.
- Chromium's axe and layout checks cover 16 workspace states at 320, 375 and 1366 pixels. The guide suite exercises page titles, canonical URLs, share previews, keyboard interaction, text scaling, reduced motion, no-script access and asset requests.
- [Reference results](REFERENCE_IMPLEMENTATIONS.md) compare decoded RGBA against the local audited renderer in each browser. A live site comparison, a physical iPhone test, VoiceOver and wide-gamut hardware checks remain outside this evidence.
- Photo bytes stay in the browser. The application keeps changed preferences on this device, and the static host receives ordinary requests. Downloaded files and private JSON remain under the user's control. [Privacy details](https://reframe.ahall.dev/privacy/).

The numbers describe these test cases and this client. Browser build, GPU, compression, available memory, the selected format and phone temperature can change results substantially.
