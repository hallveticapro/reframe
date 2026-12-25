# Security

Report vulnerabilities privately to the repository owner. Include synthetic reproductions only. Never attach photos, metadata, authorization headers or environment files.

Production requires Cloudflare Access and verifies signed assertions against the configured audience and team issuer. No direct public port is permitted. Reject unexpected hosts and cross-origin writes. Health exposes readiness and version only. Keep the container non-root and read-only, with no host mounts. Avoid request logging, proxy buffering, public caches and third-party scripts. Recheck authentication after every proxy change.

The application is for trusted users. It does not sanitize arbitrary text or every vendor-specific location. Inspect exported files before sharing. The JSON snapshot is sensitive. Keep originals for provenance. Production traffic passes through Cloudflare. Choose local Finish without an original to avoid sending image data.
