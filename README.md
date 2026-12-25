# Reframe

[Open Reframe](https://reframe.ahall.dev) to finish edits and restore camera details. The public site runs entirely in your browser. No account is needed.

![Dark Reframe workspace with an edited photo and its camera original](docs/evidence/dark-paired.png)

## Finish a photo

1. Add an edited PNG, JPEG or WebP. Use the picker, drop it on the canvas or paste it. **Try a sample** loads a synthetic landscape from this installation.
2. Optionally add the camera original. HEIC, HEIF, TIFF, JPEG, PNG and WebP work as metadata sources. Either photo can come first. Camera details appear locally as soon as the original is read. The edit supplies all the pixels.
3. Keep the default **3× PNG** or choose **1×** to copy metadata without resizing, converting formats or re-encoding the edit. Check the location switch before processing. At 1× an unpaired edit stays byte-for-byte unchanged, including any existing GPS.
4. Process the photo. A verified single export starts a download. **Save image** stays available, and compatible phones also offer **Share**. Drag the divider on rendered results or open **Metadata** to check exactly which fields transferred.

For a batch, select multiple edits and originals. Reframe pairs unique matching names such as `IMG_2001.HEIC` and `IMG_2001_edited.jpg`. Check the filmstrip and **Review batch** for unpaired photos. Confirm any suggested match. A 1× batch containing originals and unchanged copies requires review before saving. Download a ZIP or select individual exports.

**Tools** also offers Upscale only, Restore only, Clean only and Inspect. Restore only requires an original. Upscale only runs the reference shaders even at 1×. Clean only removes common location and device fields from the target. Inspect lets you compare details without modifying files. The optional private JSON export can contain precise location, owner names and identifiers.

### Privacy and limits

All photo processing happens on this device, including transfers from HEIC, metadata cleanup and private JSON export. Cloudflare Pages delivers static files. The first operation requiring ExifTool loads a 24.2 MiB WebAssembly file before compression. It stays in memory for the tab. Each operation uses a separate worker that is discarded when finished or cancelled. Closing the page clears the workspace. Saved files and preferences remain.

Keep edits under 192 MiB and camera files under 64 MiB. Image dimensions, device memory and browser GPU limits may impose smaller caps. 1× needs no WebGL. A phone may not have enough memory for large photos even within these limits. Keep the originals.

Rendering uses 8-bit SDR canvas output. Wide color, HDR and existing metadata may be lost. JPEG cannot preserve alpha. The download uses the actual encoded format, including browser fallbacks. A restored capture time does not change a download’s filesystem timestamp. Keep both originals. Reframe cannot establish authenticity, verify every disclosure or anonymize free text and landmarks.

## Development

Use Node 24 on Linux or macOS. The release build adapts the pinned ZeroPerl browser loader for workers. Use the built site when testing.

```sh
npm ci
npm run lint
npm test
npm run build
npm run preview
```

Open [localhost](http://localhost:8080). Only `dist/` ships. There are no server environment variables, functions, image endpoints or accounts.

## Verification

The browser suites use native ExifTool, Python 3.13 and Pillow as independent fixture and output checks. On Debian install `libimage-exiftool-perl`. Stop the preview first. The static test server applies the same CSP as Pages.

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r tests/requirements.txt
npx playwright install --with-deps chromium webkit
python tests/static.py
```

In a second terminal in the same environment, run the following.

```sh
. .venv/bin/activate
npm run test:browser
npm run test:webkit
npm run test:webkit:gpu
```

WebKit GPU tests require WebGL. Set `BASE=https://reframe.ahall.dev` to exercise production with synthetic files. The network assertions in `tests/workspace.mjs` cover metadata transfers, cleanup and JSON downloads. `tests/transfer.mjs` checks eight orientations, JPEG scans, fractional timestamps, XMP, location and idempotent cleanup.

## Troubleshooting

- **Photo too large** — choose the suggested scale, keep the edit at 1× or use a larger device. Reframe never silently reduces the selected scale.
- **Missing details** — use the unmodified camera file from Files. Inspect the original, check the pairing, then review excluded and conflicting fields. Some phones strip metadata during sharing.
- **Metadata engine failed** — check connectivity for the first download, reload the page or use a smaller edit. A failed paired upscale can still offer the verified render without restored metadata.
- **Protected photo** — retain the source and use Inspect. Processing a signed file can damage its provenance.

## Operations and evidence

Read [architecture](ARCHITECTURE.md), [release and rollback](docs/DEPLOYMENT.md), [reference findings](docs/REFERENCE_IMPLEMENTATIONS.md), [design review](docs/WORKSPACE.md), [acceptance evidence](docs/TRACEABILITY.md), [security](SECURITY.md) and [licenses](THIRD_PARTY_NOTICES.md). Verify the committed synthetic evidence with `sha256sum -c docs/evidence/SHA256SUMS`.
