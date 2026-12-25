# Reframe

A private photo finishing utility. Select an edited PNG, JPEG or static WebP, optionally add the original, and choose Process & Download. The default output is a 3× PNG. Use Finish for an upright export, Upscale only to ignore donors, Clean only for personal metadata removal, Restore only to keep target encoding or Inspect for comparison and private JSON. A HEIC/HEIF, TIFF, JPEG, PNG or WebP original supplies metadata only.

Use matching stems, optionally suffixed _edited or _retouched, for batches. Review every pairing before enabling location. Use the row selector for renamed originals. Keep the source files. Photos without an original stay local in Finish. Clean, paired restoration and explicit JSON extraction use the server. The browser may strip HDR, high bit depth, profiles and metadata. JPEG cannot retain alpha. Use the reported output extension. A saved capture date does not change the filesystem download date.

## Development

Use Linux, Node 24, Python 3.13 and ExifTool at /usr/bin/exiftool. Run from the repository root.

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt pytest httpx ruff
npm ci
npm run build
npx playwright install --with-deps chromium webkit
uvicorn server:app --port 8080 --no-access-log
```

Open http://localhost:8080. Rebuild after client edits. In another shell activate the same virtual environment and run the relevant checks.

| Check | Command |
|---|---|
| Unit, property, fingerprints | npm test |
| API, synthetic HEIF round trips and privacy | python -m pytest -q |
| Lint and TypeScript | ruff check --select E4,E7,E9,F server.py tests && npm run build |
| Chromium reference differential and batch | node tests/browser.mjs |
| WebKit small reference suite | WEBKIT=1 SMALL=1 node tests/browser.mjs |
| Paired download and donor removal | node tests/pair.mjs |
| Dark mode and control clearances | node tests/theme.mjs |
| Cancellation, GPU failure, ZIP contents, pairing and offline recovery | node tests/resilience.mjs |
| Container smoke after stopping local Uvicorn | docker compose up -d --build --wait && curl -fsS http://localhost:8080/api/health && node tests/pair.mjs |

Screenshots and generated inputs go to ignored artifacts/. Use only synthetic test inputs. No private service credentials are required locally.

## Configuration

| Variable | Default and purpose |
|---|---|
| PORT | 8080 inside container |
| ALLOWED_ORIGINS | One exact origin, http://localhost:8080 by default |
| ACCESS_AUD | Cloudflare application audience, required for production |
| MAX_ORIGINAL_MIB / MAX_TARGET_MIB | 64 / 192 |
| MAX_REQUEST_MIB | 260 locally, 96 behind proxy |
| MAX_OUTPUT_PIXELS | 60000000 on server. Client caps rendering at 60 MP or 16 MP on coarse pointers |
| JOB_TIMEOUT_SECONDS | 120 |
| REVISION | Build SHA, local for manual builds |
| IMAGE | Compose image tag, defaults to reframe:1.0.0 |
| TMPDIR / HOME | /tmp on writable ephemeral storage |

## Troubleshooting

For a GPU error lower the scale or use a desktop. For missing location, select an unmodified camera file in Files and check the location preference. A 413 requires a smaller combined upload. A 429 means another job is active. For a 403 check the exact origin, Access login and audience. If restoration fails, retry or explicitly save the local rendered result. For a signed-file warning preserve the original.

Read [architecture](ARCHITECTURE.md), [release operations](docs/DEPLOYMENT.md), [reference audit](docs/REFERENCE_IMPLEMENTATIONS.md), [acceptance evidence](docs/TRACEABILITY.md), [security](SECURITY.md) and [notices](THIRD_PARTY_NOTICES.md).

## Release evidence

[Version 1.0.1](https://github.com/hallveticapro/reframe/tree/v1.0.1) runs at [reframe.ahall.dev](https://reframe.ahall.dev) behind Cloudflare Access. See the [deployment record](docs/DEPLOYMENT.md) for the digest, checks and outstanding verification. Synthetic downloads and screenshots are in docs/evidence. Verify them from the repository root with `sha256sum -c docs/evidence/SHA256SUMS`.

Run the isolated smoke test on a machine with the image already pulled.

```sh
docker run --rm -i --network none --read-only --cap-drop ALL --security-opt no-new-privileges=true \
  --memory 3g --cpus 2 --pids-limit 128 --tmpfs /tmp:rw,noexec,nosuid,nodev,size=1g,mode=1777 \
  "${IMAGE:?Set the verified image digest reference}" sh -c 'uvicorn server:app --port 8080 --no-access-log & python -' <tests/offline.py
```
