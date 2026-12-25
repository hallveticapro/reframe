# Security

Report vulnerabilities privately to the repository owner. Include synthetic reproductions only. Never attach photos, metadata, authorization headers or environment files.

The public Cloudflare Pages site needs no login. No endpoint accepts photo data. The browser downloads app assets, including the on-demand ExifTool runtime. Cloudflare can observe requests for these files. Do not add remote scripts, analytics or photo upload fallbacks. CSP restricts scripts and connections to this origin and allows WebAssembly compilation. Use only synthetic data for tests.

Keep all credentials outside `dist/`. Verify that the release contains only intended public files. Recheck pinned WebAssembly and ExifTool versions, archive notices, file limits and network assertions when upgrading. Untrusted files can still exhaust browser resources. Browser and device updates remain important.

## Metadata-only exports

At 1× an unpaired edit is an unchanged copy. It can still carry location, device information, thumbnails and text. A mixed 1× batch explicitly asks before including these files. Use Clean only when the target itself needs privacy cleanup. The location preference controls paired transfers. It cannot remove place names from arbitrary captions or visible image content.

A private JSON download is separate from the image and ZIP. It may contain GPS, identifiers and notes regardless of export settings. Keep it private. The app masks selected fields by default in comparison, with reveal limited to the open dialog. No analytics scripts, photo caching, request-body logging or stored job IDs are required.
