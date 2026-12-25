# Security and photo privacy

## Report a problem privately

Use [GitHub private vulnerability reporting](https://github.com/hallveticapro/reframe/security/advisories/new) for a security concern. Describe what happened, the affected version, browser, file format and steps to reproduce with a synthetic file. If private reporting is unavailable, contact the [maintainer](https://github.com/hallveticapro) privately.

Do not post photos, filenames, coordinates, camera identifiers, private JSON reports, logs containing metadata, environment files or authorization headers. Use a made-up example and review screenshots before attaching them.

## Supported releases

Security fixes target the current browser-only release on [reframe.ahall.dev](https://reframe.ahall.dev/). Older container versions are archived. They are outside the current security and deployment model.

## What the public site can see

Cloudflare Pages serves the application and its static assets. It can see the technical request information needed to deliver those files. Reframe has no account system, photo upload endpoint, analytics or server-side photo processing. The app keeps an active workspace in browser memory. Changed preferences can persist locally.

Photo processing uses same-origin browser workers. A separate worker runs each ExifTool job with fixed virtual paths, an allowlist of metadata options, output limits and a deadline. Selected filenames never become executable commands. The app checks container structures, dimensions, decoded output and relevant image payloads. Malformed or very large files can still exhaust browser resources. Use an updated browser and operating system.

The [security policy served by Pages](public/_headers) restricts scripts, workers and connections to the site origin, allows WebAssembly compilation and prevents framing. Deploy only `dist/`. Keep the CI token read-only, keep release credentials out of the build and inspect the runtime digests and notices when updating dependencies. The [release checks](docs/DEPLOYMENT.md) cover the public bytes and response headers.

## Before sharing a finished file

- **Location.** Include location starts on for transfers. Turn it off to exclude recognized location fields from paired exports. An unpaired 1× copy in Finish retains all original bytes, including existing GPS. Clean only removes supported fields. A street sign, landmark, caption or filename can still give away a location.
- **Identifiers.** Restoring camera identifiers requires a separate choice for the session. Masking private details in the comparison only changes what appears on screen.
- **Reports.** A private JSON export may contain sensitive values regardless of your photo settings. It is a separate file and never goes into the batch ZIP.
- **Source history.** Reframe keeps the input intact and produces a separate derivative when pixels or metadata change. It does not validate cryptographic credentials or certify a photo's authenticity.
- **Copies.** Your downloads, backups, cloud libraries and sharing destinations can keep their own copies. Clearing the workspace does not delete them.

See the [privacy policy](https://reframe.ahall.dev/privacy/) and [transfer rules](ARCHITECTURE.md#capture-policy-v2).
