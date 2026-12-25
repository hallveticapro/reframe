# Release and recovery

The private repository is hallveticapro/reframe. Workflow release.yml checks Python, TypeScript, npm, browser processing in the built image, and high/critical fixable image findings before publishing. Use GitHub Actions, never a local registry push. Push main for latest and sha-<full commit>. Push a v-prefixed release tag for a semantic image tag. Verify the registry digest in the successful push log and use the digest for rollout. A fresh tag build can differ from main, so compare digests before promotion.

## Production configuration

The Arcane project uses deploy/arcane/compose.yaml on the local amd64 agent. Supply IMAGE as ghcr.io/hallveticapro/reframe@sha256 followed by the verified digest separator and hex value, and ACCESS_AUD from the Reframe Cloudflare Access application. Arcane has an existing GHCR registry entry. No application credentials belong in Git. Rendered project values are private. The shared hh-proxy network gives Nginx Proxy Manager access to reframe on port 8080. No host port, appdata photo mount, database, server GPU or public management interface is needed. UID 10001, two CPUs, 3 GiB memory, 128 PIDs and 1 GiB temporary filesystem. Restart unless stopped.

Use the existing Approved Emails policy and identity provider for the exact hostname. Verify the policy before routing traffic. Follow convert.ahall.dev with a proxied CNAME to home.ahall.dev. Use the existing wildcard certificate and forced HTTPS with HTTP/2. Proxy HTTP to reframe:8080, disable caching and request/response buffering and use a 96 MiB request limit, 135-second send and read timeouts. The app allows 95 MiB combined data on the public client to leave multipart headroom. No WebSockets. The backend ignores proxy-supplied scheme and uses the configured origin. Cloudflare may enforce a shorter timeout. Keep individual uploads small.

## Verification and rollback

Record the prior project revision, digest and proxy settings. Confirm a fresh pull, health, container image ID and reported revision. Verify direct unsigned requests fail, HTTP redirects, TLS validates, and the public URL challenges unauthenticated clients. In a signed-in browser, exercise synthetic local and paired exports, compare dimensions, decoded pixels and EXIF and check the network panel. Verify temporary directories are gone and no private data appears in logs. Check memory and CPU. Never disable authentication for tests.

Update the Arcane project image to the next verified digest and redeploy with the same settings. If checks fail restore the recorded prior digest through Arcane and repeat verification. A first install has no prior release. Stop the new project and disable its proxy host if unsafe. Leave other projects, credentials and DNS alone. There is no migration. See deploy/unraid/README.md for separate LAN and uninstall procedures.
