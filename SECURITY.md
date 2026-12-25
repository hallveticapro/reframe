# Security

Report vulnerabilities privately to the repository owner. Include synthetic reproductions only. Never attach photos, metadata, authorization headers or environment files.

Production requires Cloudflare Access and verifies signed assertions against the configured audience and team issuer. No direct public port is permitted. Reject unexpected hosts and cross-origin writes. Health exposes readiness and version only. Keep the container non-root and read-only, with no host mounts. Avoid request logging, proxy buffering, public caches and third-party scripts. Recheck authentication after every proxy change.

The application is for trusted users. It does not sanitize arbitrary text or every vendor-specific location. Inspect exported files before sharing. The JSON snapshot is sensitive. Keep originals for provenance. Production traffic passes through Cloudflare. Choose local Finish without an original to avoid sending image data.

## Metadata-only exports

At 1× an unpaired edit is an unchanged copy. It can still carry location, device information, thumbnails and text. A mixed 1× batch explicitly asks before including these files. Use Clean only when the target itself needs privacy cleanup. The location preference controls paired transfers. It cannot remove place names from arbitrary captions or visible image content.

A private JSON download is separate from the image and ZIP. It may contain GPS, identifiers and notes regardless of export settings. Keep it private. The app masks selected fields by default in comparison, with reveal limited to the open dialog. No analytics scripts, photo caching, request-body logging or stored job IDs are required.

The production deployment uses a read-only filesystem and tmpfs for spooled multipart data, ExifTool output and working copies. Verify that the proxy has buffering disabled and logs never include request bodies or private headers. Never expose a staging container to obtain an unauthenticated production test.
