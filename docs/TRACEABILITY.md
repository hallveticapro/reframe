# Requirements and verification

The supplied PRD is retained unchanged. This matrix groups related clauses by section and uses the supplied acceptance IDs. Partial means the remaining checks or behavior listed here are open.

| Requirement | Implementation | Evidence and limits |
|---|---|---|
| §§1–2, F01 | main.tsx, engine.ts, worker.ts | browser.mjs passed, no POST, 1536 × 1024 to 4608 × 3072 PNG |
| F02 | server.py and pair.mjs | Synthetic 4032 × 3024 HEIC (image/heic) plus 1536 × 1024 PNG in Chromium and WebKit. Verified 4608 × 3072, make, lens and signed longitude. Verified original-first camera, date and lens preview before processing with zero POST requests, automatic pairing and re-pairing after a finished export. test_api.py checks decoded equality on all three target formats. Physical iPhone capture pending |
| F03–F05 | Row-owned donor, invalidation, local save, disabled action | pair.mjs removes donor then reruns. resilience.mjs covers offline recovery and donor-only UI. Pending slow extraction and no eligible fields |
| §2 tools and defaults | main.tsx | Five modes, local preferences and private snapshot. Partial, cleanup policy superseded, no independent Finish cleanup switch |
| §3.1 R01 | anime.cjs | core.mjs checks all seven shaders and complete upstream hash. Source defaults verified |
| R02–R03 | engine.ts | browser.mjs compares same-browser data URL versus Blob at 1, 1.5, 3, 4 and 10. Alpha, fine stripes, gradient and odd sizes. No direct site capture, natural hair or rotated reference set |
| R04 | engine.ts | Resource checks, loss handling and explicit failure. No tiling. resilience.mjs passed unavailable WebGL and cancellation. Actual loss and physical mobile limits pending |
| §3.2 C01–C03 | parse.ts, server.py | Intentional divergence. Count and guard provenance instead of deleting matching records. Clean targets personal metadata. Payload hashes and decoded checks in server.py. Progressive scan and unusual padding coverage incomplete |
| C04–C05 | parse.ts, core.mjs, main.tsx | Malformed input properties, PNG truncation and CRC, output signature and reparse. No full per-stage count table. Hint-only files conservatively blocked |
| §4 U01 | main.tsx and style.css | Chromium and WebKit automation, 1366 × 850 and 375 × 812 screenshots, light/dark review. theme.mjs checks KPOP/FWD dark colors and control spacing. Physical iPhone, desktop Safari, screen reader and complete keyboard audit pending |
| §4 B01 | main.tsx | browser.mjs verifies two duplicate names reach ZIP availability. Explicit pairing and no reuse, one render at a time. Low-resolution local suggestions require confirmation. No streaming archive. Above 100 MiB save individually. resilience.mjs verifies mixed failure, suggested pairing, cancellation and duplicate archive names |
| §5 M01 | server.py groups and gps | test_api.py checks HEIF donor offset, subseconds, west longitude and zero latitude. Restore-only orientations 1–8 and progressive JPEG ICC passed. Rendered rotations, altitude and DST validation pending |
| M02 | server.py, ARCHITECTURE.md | GPS exclusion and clean readback tested. Partial, no exhaustive vendor extraction, alias/conflict inventory, text normalization, equivalent rational tolerances or snapshot binary inventory |
| M03 | image and payload in server.py | Three target formats, pixel and payload integrity. Wide-gamut fixture, more IPTC mappings and Apple Photos import pending |
| §6 API | server.py | pytest and pair.mjs. Stored ZIP, policy booleans, bounded requests, health and capabilities. No server thumbnails, hard thread termination, periodic sweeper or dynamic client limits |
| §6 security D02 | guard in server.py | test_access.py covers synthetic signed assertions, wrong issuer, audience, expiry, missing configuration and cross-site rejection. Host, Origin, size, capacity, paths, no shell, disposable storage. Invalid content, oversized donor, path-like names and cross-site POST tested. Disconnect, forced timeout and restart suite incomplete |
| §7 D01 | Dockerfile, compose.yaml, deploy/unraid, release.yml | CI non-root image smoke. tests/offline.py passed in an isolated network-disabled container on Unraid. XML install rehearsal pending |
| §8 release | docs/DEPLOYMENT.md | Live status recorded separately. Authenticated production tests require an approved session |

## Local measurements

On this Linux VM, Playwright 1.66.0 Chromium with SwiftShader took 3.54 seconds from before the action click to ready (including waiting for action enablement), 1536 × 1024 to 4608 × 3072. One run, no hardware performance claim. All five Chromium and five small WebKit runs reported zero differing decoded RGBA bytes and zero max channel delta against the local harness. No general pixel-perfect claim. One startup per suite. The worker CRC is linear in file size. The JavaScript suite has three tests, the Python suite seventeen. The Starlette test client emitted a deprecation warning for httpx.
