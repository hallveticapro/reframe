# Architecture

Reframe serves a React and TypeScript client plus a same-origin FastAPI API from one container. The browser owns the queue and the only persistent client state is the small set of preferences in `src/model.ts`. There is no job database, service worker, remote processing provider or server-side image library.

```text
edit → worker scan → upright browser decode ─┬─ scale > 1× → WebGL 1 → encode → verify
                                            └─ keep size → validated File
                                                                  │
                         no original in Finish → local download ←─┤
                                                                  ↓
camera file → local preview → confirmed pair → same-origin multipart
                                                                  ↓
                         temporary files → ExifTool → integrity checks
                                                                  ↓
                             stored ZIP → client reparse → save or batch ZIP
```

## Browser

- `main.tsx` assembles the workspace. `useWorkspace.ts` coordinates selection, reading, undo, preferences, cancellation, local fallback and downloads. A row references one original by stable ID. A file replacement gets a fresh ID and drops stale results. Replacing an edit preserves its pairing. Removing the last edit clears automatic reuse of its source. Selecting a matching edit or an original explicitly establishes a fresh pairing.
- `model.ts` indexes normalized unique stems and handles explicit choices. `similarity.ts` compares low-resolution differences to suggest matches. A similarity match needs confirmation. No original is automatically reused on another row. `Original.tsx` renders the selected source, its advisory capture summary and the location preference.
- `engine.ts` serializes scans in a reusable module worker. `parse.ts` validates the supported still-image containers, CRCs and bounds. `containers.ts` reads HEIF primary dimensions and rotation and locates WebP metadata. `worker.ts` reads EXIF, IPTC and XMP with exifr. `photos.ts` creates small previews. Missing or unreadable camera thumbnails do not block extraction. HEIC/HEIF and TIFF are source-only formats. The browser may show a format tile when an embedded thumbnail is unavailable.
- In **Finish**, 1× reuses the validated file. No shader, canvas conversion or second initial decode is needed. A paired transfer uses the unchanged edit as the target. An unpaired copy retains every existing byte. **Restore only** takes the same path with a mandatory original. **Upscale only** retains the reference 1× shader behavior for compatibility testing.
- Other Finish scales use the unchanged seven-program implementation in `src/anime.cjs`. Preflight checks the tightest safe half-step scale in the batch against a conservative pixel budget, maximum texture dimensions and viewport limits. The user must accept a smaller scale. Rendering verifies drawing buffer size, GL errors, framebuffer status and context state before accepting the encoded blob. The reference suite compares the same source and GPU with the upstream data-URL path.
- `processing.ts` checks the encoded file signature and upright dimensions, sends only required files for server operations, validates the returned archive and reparses the result. A failed restore after rendering retains the verified local image for explicit saving or retry. One render runs at a time. Cancellation stops future work and rejects interrupted results. Synchronous GPU work and browser encoding cannot be interrupted mid-call.
- `Viewer.tsx` shares position, scale and clipping geometry between both layers. Identical-pixel operations show a metadata shortcut. `Actions.tsx` puts phone actions in a separate flex region beside the scrolling workspace. ZIP output uses uncompressed chunks and collision-safe names. Above the combined size budget of 120 MiB on coarse pointers or 512 MiB elsewhere, individual saves remain available.
- The app retains bounded undo state in memory and asks the browser to warn about losing unsaved results. A browser can suppress the warning, especially on mobile. It never saves image data to local storage.

## API and safety

The public origin requires a signed Cloudflare Access assertion with the configured issuer, audience and expiry. A bare production hostname without its audience fails closed. Only health is available without an assertion on the origin. Writes require the exact Host and Origin and same-origin fetch metadata. Responses include no-store, same-origin resource policy, a restrictive content security policy and no-referrer.

| Operation | Inputs | Result |
|---|---|---|
| GET /api/health | None | Readiness and build revision |
| GET /api/capabilities | None | Limits, formats and policy version |
| POST /api/inspect | original | Private grouped metadata snapshot, unknown fields and binary sizes |
| POST /api/restore | original, target, optional policy | Image and transfer report |
| POST /api/clean | target, optional policy | Cleaned image and verification report |

A request lock protects upload parsing. A second lock stays with the processing thread through cleanup even when its HTTP request times out. The client receives 429 while another job is active. A monotonic deadline includes reading the body. Starlette streams the multipart request into bounded, spooled file parts, then the API checks field names, duplicates, lengths and policy types before reading the accepted files. It never uses uploaded names as paths.

Each operation gets a fresh temporary directory on tmpfs. ExifTool receives fixed argument vectors, a disabled configuration file and a timeout. Output is bounded to 2 MiB per read. Write diagnostics trigger a review state without returning raw diagnostic text. Pillow and pillow-heif validate still formats, replacing libvips for this no-resize backend. The server compares dimensions, existing EXIF orientation, ICC bytes, compressed image payload and a decoded RGBA digest before returning an image. It hashes bounded horizontal strips so a large extra full-frame RGBA copy is unnecessary. JPEG payload checks include tables and the entire scan tail. PNG checks include IDAT, palette and transparency. WebP checks include image and alpha chunks. Failed integrity checks block download.

The ZIP contains `image.jpg`, `image.png` or `image.webp` and `report.json`. The server keeps no result URLs. Normal completion and errors clean the temporary directory. A disconnected worker can finish its current operation. An abrupt process kill can leave temporary data until container replacement discards the tmpfs.

## Capture policy v2

`capture.py` owns qualified source names, destination aliases and comparisons. ExifTool transfers values directly from the camera file. The browser’s preview is advisory and does not supply values for writing.

| Data | Rule |
|---|---|
| Capture time | EXIF wall clock, offset and subseconds travel together. Clear stale target offsets when the source omits them. EXIF takes precedence over a conflicting XMP capture time. Preserve an XMP-only capture timestamp including its offset |
| Camera and exposure | Prefer IFD0 and ExifIFD. Accept vetted XMP alternatives and explicitly named text lens fields from supported maker groups. Serial numbers and owner names require a separate session opt-in |
| GPS | Require coherent EXIF coordinates and both hemisphere references or a complete signed XMP pair. Optional EXIF altitude, speed, time and direction fields require their partners. Location off removes standard GPS and place fields, manufacturer blocks and embedded previews from a server target. If a recognized location remains, block the download |
| Descriptions | Prioritize XMP over conflicting IPTC or EXIF. Use compatible JPEG IPTC fields and map them to XMP on PNG/WebP. The session toggle controls copying from the source. Free text may reveal personal information |
| Output | Write encoded dimensions from the target. Preserve orientation and profile on metadata-only transfers. Rendering uses browser-oriented pixels and can reduce color depth or discard HDR. Do not transplant donor thumbnails, opaque maker blocks, signatures, editing history or profile |
| Verification | Exact equality, NFC-equivalent text, a scalar and its singleton list, or accepted numerical tolerance. GPS tolerance is 0.000001° and altitude tolerance is 0.1 m. The comparison distinguishes conflicts, policy exclusions, unsupported fields and failures |

An unpaired 1× copy bypasses the server and keeps existing metadata, including GPS. In a mixed 1× batch the user reviews this before proceeding. Turning off **Camera identifiers** controls restoration from the original. Use **Clean only** for common serials and owner tags already in an edit. The private JSON option is a separate, explicit upload. It cannot reconstruct proprietary binary data.

## Provenance boundary

The current preservation requirement supersedes the reference cleaner. Suspected signed containers and recognized disclosure signals block edits. Inspection remains available. Detection is heuristic and can miss signals or flag an unrelated match. There is no authentication claim or pixel watermark processing. Keep source files intact.
