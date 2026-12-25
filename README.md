# Reframe

A private photo workspace for finishing edits and restoring camera details. [Open Reframe](https://reframe.ahall.dev) through Cloudflare Access.

![Dark Reframe workspace with an edited photo and its camera original](docs/evidence/dark-paired.png)

## Finish a photo

1. Add an edited PNG, JPEG or WebP. Use the picker, drop it on the canvas or paste it. **Try a sample** loads a synthetic landscape from this installation.
2. Optionally add the camera original. HEIC, HEIF, TIFF, JPEG, PNG and WebP work as metadata sources. Either photo can come first. Camera details appear locally as soon as the original is read. The edit supplies all the pixels.
3. Keep the default **3× PNG** or choose **1×** to copy metadata without resizing, converting formats or re-encoding the edit. Check the location switch before processing. At 1× an unpaired edit stays byte-for-byte unchanged, including any existing GPS.
4. Process the photo. A verified single export starts a download. **Save image** stays available, and compatible phones also offer **Share**. Drag the divider on rendered results or open **Metadata** to check exactly which fields transferred.

For a batch, select multiple edits and originals. Reframe pairs unique matching names such as `IMG_2001.HEIC` and `IMG_2001_edited.jpg`. Check the filmstrip and **Review batch** for unpaired photos. Confirm any suggested match. A 1× batch containing originals and unchanged copies requires review before saving. Download a ZIP or select individual exports.

**Tools** also offers Upscale only, Restore only, Clean only and Inspect. Restore only requires an original. Upscale only runs the reference shaders even at 1×. Clean only removes common location and device fields from the target. Inspect lets you compare details without modifying files. The optional private JSON export can contain precise location, owner names and identifiers.

### Privacy and limits

Opening, pairing and previewing files stays local. Finishing an edit without an original uses the browser alone. Paired jobs send the output and camera file to the same-origin Unraid service. At 1× that output is the unchanged edit. Clean sends only the target. A private JSON request sends only the selected source. Working files are temporary. Closing the tab discards the workspace, including unsaved results. Save important exports before switching apps on a phone.

Rendering uses 8-bit SDR canvas output. Wide color, HDR and existing metadata may be lost. JPEG cannot preserve alpha. The download uses the actual encoded format, including browser fallbacks. A restored capture time does not change a download’s filesystem timestamp. Keep both originals. Reframe cannot establish authenticity, verify every disclosure or anonymize free text and landmarks.

## Development

Use Linux, Node 24, Python 3.13 and ExifTool at `/usr/bin/exiftool`. From the repository root run the following commands.

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt pytest httpx ruff
npm ci
npm run build
npx playwright install --with-deps chromium webkit
uvicorn server:app --port 8080 --no-access-log
```

Open [localhost](http://localhost:8080). Rebuild after changing the client and restart Uvicorn after changing the server. Activate the same virtual environment in a second shell for browser tests. Only use synthetic fixtures. Generated files go to ignored `artifacts/`.

| Check | Command |
|---|---|
| Unit, property and upstream fingerprints | `npm test` |
| API, privacy, limits and metadata round trips | `python -m pytest -q` |
| Lint, type checking and production build | `ruff check --select E4,E7,E9,F capture.py server.py tests && npm run lint && npm run build` |
| Chromium workflows, accessibility and image comparisons | `npm run test:browser` |
| WebKit metadata, mobile menus, theme and layout | `npm run test:webkit` |
| WebKit with working WebGL | `npm run test:webkit:gpu` |
| Reference renderer only | `node tests/browser.mjs` |
| 1× with WebGL disabled | `node tests/keep-size.mjs` |
| Linux verification cost and peak RSS | `python tests/benchmark.py --compare c12dbfa --runs 5` |
| Container smoke, after stopping local Uvicorn | `docker compose up -d --build --wait && curl -fsS http://localhost:8080/api/health && node tests/pair.mjs` |

The optional benchmark comparison imports server code from the specified trusted local commit. Omit `--compare` to measure only the working tree. Keep the fixture and host constant when comparing results.

## Configuration

| Variable | Default and use |
|---|---|
| PORT | 8080 inside the image. Coordinate health and proxy ports if changed |
| ALLOWED_ORIGINS | One exact origin. Defaults to `http://localhost:8080` |
| ACCESS_AUD | Cloudflare application audience, required in production |
| MAX_ORIGINAL_MIB / MAX_TARGET_MIB | 64 / 192 per file |
| MAX_REQUEST_MIB | 260 locally, 96 behind the proxy. The public client reserves 1 MiB for multipart overhead |
| MAX_OUTPUT_PIXELS | 60000000 on the server. Browser rendering also observes WebGL limits and a 16 MP cap on coarse pointers |
| JOB_TIMEOUT_SECONDS | 120, including upload and processing |
| REVISION | Commit SHA supplied at build time, defaults to local |
| IMAGE | Local Compose defaults to `reframe:1.1.0`. Arcane requires the verified GHCR digest |
| TMPDIR / HOME | /tmp on ephemeral storage |

## Troubleshooting

- **Photo too large** — choose the suggested scale, keep the edit at 1× or use a larger device. Reframe never silently reduces the selected scale.
- **Missing details** — use the unmodified camera file from Files. Inspect the original, check the pairing, then review excluded and conflicting fields. Some phones strip metadata during sharing.
- **Service error** — for 413 reduce the combined upload. For 429 wait for the active job to finish. For 403 check the exact origin and Access session. Retry restoration to reuse a verified render, or explicitly save it without camera data.
- **Protected photo** — retain the source and use Inspect. Processing a signed file can damage its provenance.

## Operations and evidence

Read [architecture](ARCHITECTURE.md), [release and rollback](docs/DEPLOYMENT.md), [reference findings](docs/REFERENCE_IMPLEMENTATIONS.md), [design review](docs/WORKSPACE.md), [acceptance evidence](docs/TRACEABILITY.md), [security](SECURITY.md) and [licenses](THIRD_PARTY_NOTICES.md). Verify the committed synthetic evidence with `sha256sum -c docs/evidence/SHA256SUMS`.

To smoke test a previously pulled image with outbound networking disabled, set `IMAGE` to its full digest reference and run the following command.

```sh
docker run --rm -i --network none --read-only --cap-drop ALL --security-opt no-new-privileges=true \
  --memory 3g --cpus 2 --pids-limit 128 --tmpfs /tmp:rw,noexec,nosuid,nodev,size=1g,mode=1777 \
  "${IMAGE:?Set the verified image digest reference}" sh -c 'uvicorn server:app --port 8080 --no-access-log & python -' <tests/offline.py
```
