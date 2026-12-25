# Release and recovery

The private repository is hallveticapro/reframe. Workflow release.yml checks Python, TypeScript, npm, browser processing in the built image, and high/critical fixable image findings before publishing. Use GitHub Actions, never a local registry push. Push main for latest and sha-<full commit>. Push a v-prefixed release tag for a semantic image tag. Verify the registry digest in the successful push log and use the digest for rollout. A fresh tag build can differ from main, so compare digests before promotion.

## Production configuration

The Arcane project uses deploy/arcane/compose.yaml on the local amd64 agent. Supply IMAGE as ghcr.io/hallveticapro/reframe@sha256 followed by the verified digest separator and hex value, and ACCESS_AUD from the Reframe Cloudflare Access application. Arcane has an existing GHCR registry entry. No application credentials belong in Git. Rendered project values are private. The shared hh-proxy network gives Nginx Proxy Manager access to reframe on port 8080. No host port, appdata photo mount, database, server GPU or public management interface is needed. UID 10001, two CPUs, 3 GiB memory, 128 PIDs and 1 GiB temporary filesystem. Restart unless stopped.

Use the existing Approved Emails policy and identity provider for the exact hostname. Verify the policy before routing traffic. Follow convert.ahall.dev with a proxied CNAME to home.ahall.dev. Use the existing wildcard certificate and forced HTTPS with HTTP/2. Proxy HTTP to reframe:8080, disable caching and request/response buffering and use a 96 MiB request limit, 135-second send and read timeouts. The app allows 95 MiB combined data on the public client to leave multipart headroom. No WebSockets. The backend ignores proxy-supplied scheme and uses the configured origin. Cloudflare may enforce a shorter timeout. Keep individual uploads small.

## Verification and rollback

Record the prior project revision, digest and proxy settings. Confirm a fresh pull, health, container image ID and reported revision. Verify direct unsigned requests fail, HTTP redirects, TLS validates, and the public URL challenges unauthenticated clients. In a signed-in browser, exercise synthetic local and paired exports, compare dimensions, decoded pixels and EXIF and check the network panel. Verify temporary directories are gone and no private data appears in logs. Check memory and CPU. Never disable authentication for tests.

Update the Arcane project image to the next verified digest and redeploy with the same settings. If checks fail restore the recorded prior digest through Arcane and repeat verification. A first install has no prior release. Stop the new project and disable its proxy host if unsafe. Leave other projects, credentials and DNS alone. There is no migration. See deploy/unraid/README.md for separate LAN and uninstall procedures.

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
