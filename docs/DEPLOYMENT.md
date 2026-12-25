# Release and recovery

Reframe is a public **static Cloudflare Pages** site. The browser runs the photo workers. The deployment contains no Pages Functions, application server, database, storage bindings or runtime secrets. Access to the repository and Cloudflare account is only needed to maintain the site.

## Production

| Setting | Value |
| --- | --- |
| URL | [reframe.ahall.dev](https://reframe.ahall.dev/) |
| Source | [hallveticapro/reframe](https://github.com/hallveticapro/reframe), branch `main` |
| Cloudflare project | `reframe` on A. Hall Labs |
| Pages hostname | [reframe-ew7.pages.dev](https://reframe-ew7.pages.dev/) |
| DNS | Proxied CNAME from `reframe.ahall.dev` to `reframe-ew7.pages.dev` |
| Build | `npm ci`, then `npm run build`. Publish only `dist/` |
| Configuration | [wrangler.jsonc](../wrangler.jsonc), [response headers](../public/_headers) |
| Verification | [GitHub Actions](https://github.com/hallveticapro/reframe/actions/workflows/release.yml), [acceptance matrix](TRACEABILITY.md), [public file checks](../scripts/verify-deployment.mjs) |

A resize uses a Web Worker on the visitor's device. The hosted site never invokes a Cloudflare Worker to process photos. Cloudflare lists static Pages requests as free and unlimited under its [Pages pricing policy](https://developers.cloudflare.com/pages/functions/pricing/). A future server-side function would need a separate review.

## Verified releases

### 2.2.0 · December 25, 2026

- [Source](https://github.com/hallveticapro/reframe/tree/v2.2.0) at `d0f1d099df3c63efdf2d3caddb98afc1b53fc86f`. The [main build](https://github.com/hallveticapro/reframe/actions/runs/51857167553) and [tag build](https://github.com/hallveticapro/reframe/actions/runs/51857167919) passed. Both matched all 34 local files, including `_headers`.
- [Pages deployment](https://8f9fb8d8.reframe-ew7.pages.dev/) `8f9fb8d8-9a66-493b-a8a5-e08f54821fb3` serves the public domain with no Functions or storage bindings.
- Public file manifest SHA-256 `498a711534374c8be728eee4af11488bdbb53054935ca6a51317a6d191a94d64`. Both hostnames matched all 33 responses, including redirects, security headers, cache policy and the 404 page.
- Six production suites passed across Chromium and WebKit. Both engines verified opt-in metadata removal, unchanged 1× image data, resizing, session reset and no uploads. The setting and export action fit at 320, 390 and 1366 CSS pixels.
- The immediate rollback target is 2.1.2, deployment `1bb3dbb5-b8f0-4d04-9186-d1c6eb408dd2`. Rolling back removes the session switch.

### 2.1.2 · December 25, 2026

- [Source](https://github.com/hallveticapro/reframe/tree/v2.1.2) at `6051e0a86971506f7aa4476468960a024f0a1abd`. The [main build](https://github.com/hallveticapro/reframe/actions/runs/51852275138) and [tag build](https://github.com/hallveticapro/reframe/actions/runs/51852309507) passed. Their 34 files, including `_headers`, matched the local bundle byte for byte.
- [Pages deployment](https://1bb3dbb5.reframe-ew7.pages.dev/) `1bb3dbb5-b8f0-4d04-9186-d1c6eb408dd2`. No Pages Functions or storage bindings.
- Public file manifest SHA-256 `819bccd98ed230a4abef90a465a8c88b1bedd7eb279a303cc3b4c83d0b073b62`. Both the production domain and deployment hostname matched all 33 responses. Checks included the TLS connection, HTTP redirect, cache policy, security headers, WebAssembly type and 404 response.
- The custom domain passed 18 Chromium and 15 WebKit browser suites. [PR #2](https://github.com/hallveticapro/reframe/pull/2) added the About dialog, social links and Donate. The 2.1.1 tag included the flash fix and passed both builds. It was superseded before Pages publication. Additional checks used 24 MP and 48 MP HEIC originals to exercise XMP-only flash data and both location settings in Chromium, WebKit and Firefox. See the [engineering report](ENGINEERING_REPORT.md) for the scope.
- The immediate rollback target is 2.1.0, deployment `80e98547-9d44-47bb-8131-6eecdc5bef3d`. That build predates the XMP flash fix.

### 2.1.0 · December 25, 2026

- [Source](https://github.com/hallveticapro/reframe/tree/v2.1.0) at `f6416e58c84c03655f0f44e9a39e3bad34a2e06f`. The [main build](https://github.com/hallveticapro/reframe/actions/runs/51845058805) and [tag build](https://github.com/hallveticapro/reframe/actions/runs/51846636911) passed. Their 34 files, including `_headers`, matched the local bundle byte for byte.
- [Pages deployment](https://80e98547.reframe-ew7.pages.dev/) `80e98547-9d44-47bb-8131-6eecdc5bef3d`. No Pages Functions or storage bindings.
- Public file manifest SHA-256 `3440315fb242a2b3eca1a694930793bdc9e45dd242d21aa11900b2be2d3165bc`. Both the production domain and deployment hostname matched all 33 responses. Checks included the TLS connection, HTTP redirect, cache policy, security headers, WebAssembly type and 404 response.
- The custom domain passed 18 Chromium and 15 WebKit browser suites. The application added live progress, the new workspace and public information pages. The repository became public with this version. The preceding rollback target was 2.0.1.

### 2.0.1 · December 25, 2026

- [Source](https://github.com/hallveticapro/reframe/tree/v2.0.1) at `ed949c7d1c355a5fa09ab91fc17dcd4f821aa93d`. [Build checks](https://github.com/hallveticapro/reframe/actions/runs/51806812530) passed.
- [Pages deployment](https://544e88d3.reframe-ew7.pages.dev/) `544e88d3-6e8b-4a61-b103-a6ebc4a20d9d`. No Functions.
- Public file manifest SHA-256 `292f4789e2899e38ae379b919aa401956ce65f7a8f8bab131ebf521bba0a1a5e`. The pre-release verification checked 21 responses including the missing-page handler, cache policy, HTTPS redirect and security headers.
- Production checks covered HEIC preview, paired and independent 3× exports, 1× transfers, batch ZIP isolation, cleanup and private inspection in Chromium. WebKit passed public 1× transfers for JPEG, PNG and WebP.

### Browser-only migration

The first Pages release was [v2.0.0](https://github.com/hallveticapro/reframe/tree/v2.0.0), deployment `243a2faa-b9bc-4c4d-80a6-b444498f2421`. The old private service was stopped after the move. The public application has no dependency on the former image registry, Docker host, reverse proxy or photo API. The archived [1.1.0 runbook](https://github.com/hallveticapro/reframe/blob/v1.1.0/docs/DEPLOYMENT.md) belongs to the retired private system. Leave its access controls intact.

## Release a verified build

1. Start from a clean checkout with [the test prerequisites](../README.md#verification). Check the active GitHub account, origin, branch and exact revision. Verify the expected Cloudflare account, project, custom domain and current production deployment. Record its deployment ID and public manifest before the change.
2. Complete the [local checks](../README.md#verification) and [review the evidence](TRACEABILITY.md). Confirm the release tag matches `package.json` and the selected source revision. The workflow runs on pull requests, main pushes and version tags. Only trusted pushes archive a bundle. It cannot deploy.
3. Compare the archived bundle with the local build, including `_headers`. Never include project files outside the static output. Check the built HTML, icons, worker URLs, social image, WebAssembly type and licenses.
4. With production authorization, deploy the verified files using the existing authenticated Wrangler session. Record the successful deployment ID, commit and rollback target.

```sh
gh api user --jq .login
gh repo view --json nameWithOwner,defaultBranchRef,visibility
git remote get-url origin
git status --short --branch
git rev-parse HEAD
export CI=true WRANGLER_SEND_METRICS=false
wrangler whoami
wrangler pages project list
wrangler pages deployment list --project-name reframe --environment production
```

To retrieve a previously verified build, set `RUN_ID` to the successful GitHub Actions run for the checked-out commit. Use an empty destination directory.

```sh
revision=$(git rev-parse HEAD)
gh run download "$RUN_ID" --name "reframe-pages-$revision" --dir "artifacts/$revision"
diff -qr dist "artifacts/$revision"
```

The following command promotes the local static bundle to production. Run it only after the checks above and an explicit release decision.

```sh
wrangler pages deploy dist --project-name reframe --branch main --commit-hash "$(git rev-parse HEAD)"
```

The app has no runtime environment variables. CLI authentication stays outside the repository. `BASE` selects a test origin. `DIST` selects an alternate local directory for the deployment verifier. `REPEATS`, `CASES`, `COUNT` and `TOOL_DELAY_MS` affect benchmarks only.

## Verify the public site

Check the Pages deployment list again. Confirm the production revision and absence of Functions. Run these commands from the matching checkout with the test virtual environment active. Use only synthetic files.

```sh
npm run verify:deployment
export BASE=https://reframe.ahall.dev
node --test --test-concurrency=1 tests/pages.mjs tests/privacy.mjs tests/pair.mjs tests/keep-size.mjs tests/browser.mjs tests/provenance.mjs
WEBKIT=1 node --test --test-concurrency=1 tests/pages.mjs tests/keep-size.mjs tests/pair.mjs
```

The verifier requires a valid TLS connection and an HTTP redirect. It checks every public file against local bytes, including directory indexes and a real 404 response. It checks CSP, content sniffing protection, WebAssembly MIME type and immutable caching of fingerprinted assets. It hashes the sorted, newline-terminated list of file SHA-256 values and relative paths separated by two spaces. The `_headers` control file is checked via its effects and separately in the archive comparison.

Open the site without signing in. Inspect the browser console and requests during sample, paired and batch operations. No photo bytes or filenames should leave the browser. A stale HTML response immediately after promotion can indicate propagation. Compare the deployment-specific hostname and the custom domain before deciding to roll back.

## Recover a verified archive

The [2.2.0 release](https://github.com/hallveticapro/reframe/releases/tag/v2.2.0) includes the same 34-file Pages build as the successful CI jobs. The ZIP SHA-256 is `aec1795b5c2a6409276fc70eb7d970cf760a0b51363cff4e6bf1330551413b6a`. That digest covers the archive, including `_headers`. The public file manifest above covers HTTP response bodies.

Use an empty directory. Download the ZIP and checksum from the same release, then check the checksum against this record before extracting.

```sh
gh release download v2.2.0 --repo hallveticapro/reframe --pattern 'reframe-2.2.0-pages.zip*'
echo 'aec1795b5c2a6409276fc70eb7d970cf760a0b51363cff4e6bf1330551413b6a  reframe-2.2.0-pages.zip' | sha256sum -c -
sha256sum -c reframe-2.2.0-pages.zip.sha256
unzip -q reframe-2.2.0-pages.zip -d verified
```

From a checkout of the matching tag, set `DIST` to the absolute path of the extracted directory when running `node scripts/verify-deployment.mjs`. For a new deployment use the same account, revision, verification and authorization checks as a local build. Publish only the contents of the verified directory.

## Roll back

In Cloudflare **Workers & Pages → reframe → Deployments**, find the recorded previous successful production deployment and choose **Rollback to this deployment**. Preview deployments cannot be used. See [Cloudflare's rollback guide](https://developers.cloudflare.com/pages/configuration/rollbacks/).

Confirm the restored revision, run the verifier against that version's build using `DIST`, and repeat the public smoke checks for the restored version. If the rollback target has expired, rebuild the trusted tag in an isolated checkout and verify it before publishing it as a new production deployment. No database migration, DNS change, registry login or restart of the retired service is needed.
