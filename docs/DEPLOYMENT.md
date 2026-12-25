# Release and recovery

## Cloudflare Pages

The public static site uses the A. Hall Labs Pages project `reframe`, production branch `main`, and default hostname `reframe-ew7.pages.dev`. Only `dist/` belongs in the deployment. No function, binding, secret, account or image processing server is needed at runtime.

For updates, run the checks in [README](../README.md) on a clean checkout. The GitHub workflow builds and tests the static bundle and archives it for release. Deployment uses the existing authenticated Wrangler session. Keep API credentials out of this repository. Verify the active account, project, current deployment ID and rollback target before publishing.

```sh
CI=true wrangler whoami
CI=true wrangler pages deployment list --project-name reframe
CI=true wrangler pages deploy dist --project-name reframe --branch main --commit-hash "$(git rev-parse HEAD)"
```

After publication compare asset hashes with the build. Test the custom domain and Pages address without sign-in. Confirm CSP, HTTPS, and the absence of remote processing. Run the paired, unpaired and batch suites with `BASE=https://reframe.ahall.dev`. For later rollbacks select a previous verified production deployment in Pages, then repeat these checks.

## Current release · 2.0.1 · 25 December 2026

[GitHub Actions 51806812530](https://github.com/hallveticapro/reframe/actions/runs/51806812530) passed for [v2.0.1](https://github.com/hallveticapro/reframe/tree/v2.0.1) at `ed949c7d1c355a5fa09ab91fc17dcd4f821aa93d`. The canonical Pages deployment is [544e88d3-6e8b-4a61-b103-a6ebc4a20d9d](https://544e88d3.reframe-ew7.pages.dev). Pages reported success with `uses_functions: false`. After edge propagation the custom domain and Pages hosts served the new entry point. All 20 application assets on the custom domain matched the local build and security headers. With the old service stopped, production checks passed in Chromium for HEIC preview, 3× paired and unpaired output, 1× transfers, batch ZIP isolation, cleanup and private inspection. WebKit passed the public 1× JPEG, PNG and WebP transfers. The large paired PNG took 9.9 seconds in one public run. Physical iPhone Safari remains unverified. See [export measurements](TRACEABILITY.md) for the comparison with 2.0.0.

## Public migration · 25 December 2026

Pages deployment `243a2faa-b9bc-4c4d-80a6-b444498f2421` serves as the rollback point for the browser-only release [v2.0.0](https://github.com/hallveticapro/reframe/tree/v2.0.0). The proxied CNAME for `reframe.ahall.dev` points to `reframe-ew7.pages.dev`. The site is public. The existing Reframe Access application covers only the retired `/api` path and is hidden from the launcher. The shared Approved Emails policy is unchanged.

After migration the old Arcane container was stopped. The public site still passed the synthetic paired and unpaired 3× workflows, HEIC preview, 1× transfers, mixed ZIP test and privacy checks. All 20 application assets matched the build with CSP and nosniff. Public HTTP redirected to HTTPS. No Pages Functions ran. The initial hosted WebKit run exceeded the 15-second download wait. Commit `44bdff9` extended test waits without changing the application.

For emergency recovery of the private service, first restore domain-wide Reframe Access and verify an unauthenticated challenge. Start the archived 1.1.0 digest in Arcane, verify origin health and unsigned request rejection through Nginx Proxy Manager host 75, then restore the proxied CNAME to `home.ahall.dev` and detach the Pages route if necessary. Verify Access again before allowing users back. Prefer Pages rollback for static releases.

## Archived Unraid deployment

The following record describes the previous private service. Do not use these deployment steps for Pages.

## 1.1.0 live release · 25 December 2026 at 05:28 UTC

[Reframe](https://reframe.ahall.dev) runs the following image on the local Arcane agent on DT-10310. [GitHub Actions 51730843971](https://github.com/hallveticapro/reframe/actions/runs/51730843971) verified and published [v1.1.0](https://github.com/hallveticapro/reframe/tree/v1.1.0). The release log and independent GHCR manifest reads agreed for `1.1.0`, `latest` and `sha-c52ac7fdf229f97e4786b6b6963d874664bdab15` at promotion.

```
ghcr.io/hallveticapro/reframe@sha256:5ac339dae12e852b02168999dc31ea07c481a26ec00cb17b65d5f29c32936c52
```

Arcane pulled the private SHA tag. Both the tag and digest resolved to Linux amd64 image ID `sha256:64a3863bd829ffed4415007c70b70bc423012dc30906a15c4515fde0f6e8b076`. The project update changed only the image digest. The active container matched that image ID. The HTTPS origin through NPM reported ready at revision `c52ac7fdf229f97e4786b6b6963d874664bdab15`. Use the tag to reproduce this build. The later rollout record and upload test on main do not change the deployed code.

| Scope | Recorded checks |
|---|---|
| CI | Lint, type checks, build, 16 Node tests, 34 Python tests, npm audit, Chromium, non-GPU WebKit, offline image and Trivy passed. The Trivy gate covers fixable high and critical findings |
| Isolated image on Unraid | With network disabled, HEIF metadata restoration, alpha, bad content, filename handling, 96 MiB request limit, disconnect, saturation, shortened timeout, cleanup and retry passed |
| Browser workflows on the published digest | A separate loopback-only container used the production CPU, memory, tmpfs, UID and request limits. Through a temporary SSH forward, Chromium and WebKit passed the original-first 4032 × 3024 HEIC preview, 1× JPEG/PNG/WebP metadata transfers, paired and local-only 3× exports, GPS controls and mixed ZIP inspection. Chromium matched six local reference cases. A 1536 × 1024 → 4608 × 3072 local render took 4.72 s on this client |
| Resource checks | Isolated container peak cgroup memory was 208.8 MiB. A disposable marker disappeared from tmpfs on container restart. All three 1× transfers passed again. Temporary container and SSH forward removed. Unraid reported memory limits without swap accounting |
| Production after promotion | One healthy read-only service, UID/GID 10001, 54.91 MiB at one idle sample, no OOM event, no remaining temporary items. Checked installed entry points, asset names and sizes, headers, Access signing key availability, network, no host port and proxy syntax. No flagged error or fixture markers in the startup log |
| Public domain | Proxied CNAME and NPM host 75 unchanged. Verified hostname and TLS, HTTP 301 to HTTPS, HTTP/2 302 to Access for the app, API and icon. The exact Access audience, one Approved Emails allow policy and identity provider matched the live configuration. Unsigned origin UI, static assets and photo API requests returned 403 |
| Pending verification | The public browser reached Google sign-in. No authenticated end-to-end export through Cloudflare was observed. Real iPhone Safari, VoiceOver and Apple Photos import remain manual checks |

**Rollback to 1.0.1.** In Arcane, set only the Reframe image to the following digest. Deploy the project and verify one healthy service, the pulled image ID, HTTPS origin revision `92f2e3c9cdabd695bd98c9bcc932adde81cb1926`, the public Access challenge and unsigned origin rejection. No data migration or DNS change is needed.

```
ghcr.io/hallveticapro/reframe@sha256:461d3923889ed21d4f1f355f1a0292d1a52aa3b41912554159ae2c18564be753
```

## Production configuration

The Arcane project uses deploy/arcane/compose.yaml on the local amd64 agent. Supply IMAGE as ghcr.io/hallveticapro/reframe@sha256 followed by the verified digest separator and hex value, and ACCESS_AUD from the Reframe Cloudflare Access application. Arcane has an existing GHCR registry entry. No application credentials belong in Git. Rendered project values are private. The shared hh-proxy network gives Nginx Proxy Manager access to reframe on port 8080. No host port, appdata photo mount, database, server GPU or public management interface is needed. UID 10001, two CPUs, 3 GiB memory, 128 PIDs and 1 GiB temporary filesystem. Restart unless stopped.

Use the existing Approved Emails policy and identity provider for the exact hostname. Verify the policy before routing traffic. Follow convert.ahall.dev with a proxied CNAME to home.ahall.dev. Use the existing wildcard certificate and forced HTTPS with HTTP/2. Proxy HTTP to reframe:8080, disable caching and request/response buffering and use a 96 MiB request limit, 135-second send and read timeouts. The app allows 95 MiB combined data on the public client to leave multipart headroom. No WebSockets. The backend ignores proxy-supplied scheme and uses the configured origin. Cloudflare may enforce a shorter timeout. Keep individual uploads small.

## Verification and rollback

Record the prior project revision, digest and proxy settings. Confirm a fresh pull, health, container image ID and reported revision. Verify direct unsigned requests fail, HTTP redirects, TLS validates, and the public URL challenges unauthenticated clients. In a signed-in browser, exercise synthetic local and paired exports, compare dimensions, decoded pixels and EXIF and check the network panel. Verify temporary directories are gone and no private data appears in logs. Check memory and CPU. Never disable authentication for tests.

Update the Arcane project image to the next verified digest and redeploy with the same settings. If checks fail restore the recorded prior digest through Arcane and repeat verification. A first install has no prior release. Stop the new project and disable its proxy host if unsafe. Leave other projects, credentials and DNS alone. There is no migration. See deploy/unraid/README.md for separate LAN and uninstall procedures.

### Repeat the upload lifecycle check

Set `IMAGE` to a verified local digest. This command uses a disposable network-disabled container, the public request limit and a three-second test deadline. Keep the production timeout at 120 seconds.

```sh
docker run --rm -i --pull never --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges=true --memory 3g --cpus 2 --pids-limit 128 \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=1g,mode=1777 \
  -e MAX_REQUEST_MIB=96 -e JOB_TIMEOUT_SECONDS=3 \
  "${IMAGE:?Set the verified image digest reference}" \
  sh -c 'uvicorn server:app --port 8080 --no-access-log & python -' <tests/upload_lifecycle.py
```

## Live record, 24 December 2026 Eastern

First installation, no previous release. GitHub Actions [51716252697](https://github.com/hallveticapro/reframe/actions/runs/51716252697) published 1.0.0, latest and sha-71d829dca16d16138a512d9a991edc145b7d2a49 with the same digest. Arcane project reframe initially ran the following image.

```
ghcr.io/hallveticapro/reframe@sha256:379963654b803c6c879c5ed5626f5c738c96074818dacab46d567f703af950ec
```

Arcane pulled the SHA tag using its existing GHCR credentials. The running container image ID matched the pulled digest. Its health endpoint reported 71d829dca16d16138a512d9a991edc145b7d2a49 through NPM. The container was healthy, read-only, running as 10001:10001 and using 54.62 MiB at the first idle sample. The Unraid kernel warned that swap accounting was unavailable. A separate network-disabled instance of this digest passed tests/offline.py with synthetic HEIF, alpha preservation and no residual job directories.

Cloudflare Access uses the same approved-email policy and identity provider as convert.ahall.dev. The CNAME is proxied to home.ahall.dev. NPM host 75 forwards to reframe:8080 and uses the existing wildcard certificate with HTTP/2 and forced SSL. DNS, validated TLS, HTTP 301 and HTTPS 302 to Access were observed publicly. Direct requests without an Access assertion returned 403 for the UI and capabilities. The signing key endpoint was reachable from the container.

An administrator applied the 96 MiB body limit, 135-second send and read timeouts and disabled proxy request and response buffering. The NPM API returned the configured directives, Nginx configuration validation passed and origin health remained ready. The client caps combined files at 95 MiB. Authenticated public workflow verification remains pending an approved Google login.

## 1.0.1 live release, 24 December 2026 Eastern

[GitHub Actions 51721445811](https://github.com/hallveticapro/reframe/actions/runs/51721445811) verified and published revision `92f2e3c9cdabd695bd98c9bcc932adde81cb1926`. The original-first HEIC test covered camera, lens and capture date previews before processing with no upload. Arcane pulled the SHA tag and deployed the following digest on DT-10310.

```
ghcr.io/hallveticapro/reframe@sha256:461d3923889ed21d4f1f355f1a0292d1a52aa3b41912554159ae2c18564be753
```

The isolated Unraid image passed HEIF restoration, alpha and cleanup checks. The running image ID matched the registry digest, Arcane reported one healthy service and the HTTPS origin returned the release revision. Unsigned origin access returned 403 and public HTTPS redirected to Cloudflare Access. Authenticated public browser testing remains unverified. Roll back by restoring the 1.0.0 digest above in Arcane, deploying the project and verifying health and revision.
