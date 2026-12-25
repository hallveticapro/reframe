# Architecture

Cloudflare Pages delivers an HTML entry point, styles, fonts, samples, scripts and WebAssembly. This public site does not need any application server.

```text
edit → worker validation → 1× unchanged or WebGL render → verification
                                                             ↓
original → local preview → confirmed pair → ExifTool in a dedicated worker
                                                             ↓
           saved file or local ZIP ← verification and transfer report
```

## Browser

- `main.tsx` assembles the workspace. `useWorkspace.ts` coordinates selection, reading, undo, preferences, cancellation, local fallback and downloads. A row references one original by stable ID. A file replacement gets a fresh ID and drops stale results. Replacing an edit preserves its pairing. Removing the last edit clears automatic reuse of its source. Selecting a matching edit or an original explicitly establishes a fresh pairing.
- `model.ts` indexes normalized unique stems and handles explicit choices. `similarity.ts` compares low-resolution differences to suggest matches. A similarity match needs confirmation. No original is automatically reused on another row. `Original.tsx` renders the selected source, its advisory capture summary and the location preference.
- `engine.ts` serializes scans in a reusable module worker. `parse.ts` validates the supported still-image containers, CRCs and bounds. `containers.ts` reads HEIF primary dimensions and rotation and locates WebP metadata. `worker.ts` reads EXIF, IPTC and XMP with exifr. `photos.ts` creates small previews. Missing or unreadable camera thumbnails do not block extraction. HEIC/HEIF and TIFF are source-only formats. The browser may show a format tile when an embedded thumbnail is unavailable.
- In **Finish**, 1× reuses the validated file. No shader, canvas conversion or second initial decode is needed. A paired transfer uses the unchanged edit as the target. An unpaired copy retains every existing byte unless the user selects AI metadata removal and the worker finds a supported field. **Restore only** takes the same path with a mandatory original. **Upscale only** retains the reference 1× shader behavior for compatibility testing.
- Other Finish scales use the unchanged seven-pass implementation in `src/anime.cjs`. The photo worker includes the renderer. Browsers without the required worker canvas APIs load the separate page renderer immediately so a temporary disconnection does not interrupt ordinary upscales. If a worker cannot create its WebGL context, the page can also load that fallback on demand.
- Preflight uses the batch's tightest half-step limit across pixel budget, texture, renderbuffer and viewport dimensions. Some browsers silently allocate a smaller drawing surface. Reframe checks the actual dimensions before allocating the four render targets. If the surface is smaller, the tab remembers its pixel area and offers a new scale. Only the user can apply it. Zero-sized or lost contexts leave this limit unchanged. A final check covers dimensions, GL errors, framebuffer status and context state. The reference suite compares the same source and GPU with the upstream data-URL path.
- `processing.ts` checks the encoded file signature and upright dimensions, dispatches local operations to a worker and reparses the result. If restoration fails, a verified render can be saved separately or retried. A render still awaiting its source labels is only available through retry. One render runs at a time. Cancellation stops future work and rejects interrupted results. Synchronous GPU work and browser encoding cannot be interrupted mid-call.
- `Viewer.tsx` shares position, scale and clipping geometry between both layers. Identical-pixel operations show a metadata shortcut. `Actions.tsx` puts phone actions in a separate flex region beside the scrolling workspace. ZIP output uses uncompressed chunks and collision-safe names. Above the combined size budget of 120 MiB on coarse pointers or 512 MiB elsewhere, individual saves remain available.
- The app retains bounded undo state in memory and asks the browser to warn about losing unsaved results. A browser can suppress the warning, especially on mobile. It never saves image data to local storage.

## Progress and repeating exports

`jobs.ts` defines the messages accepted from a worker. A job reports the current file, its position, the planned steps and the active step. `Progress.tsx` displays a running clock. The tool loader and ZIP writer report actual bytes. The batch reader counts checked files. The user sees separate steps for rendering, encoding, copying and verification. Each step can take a different amount of time. Cancel terminates the active worker. A missed response times out and releases the queue.

`render.ts` allocates four RGBA textures directly with WebGL. This avoids a full-size JavaScript array of zeros and four uploads. On a worker canvas with at least four million output pixels, a local WebGL adapter reads a single pixel after each of the seven draw calls. This waits for the graphics queue to reach that point before reporting a completed pass. Only the count reaches the page. Readback can stall a GPU, so small images and the page-thread fallback skip it. The app never estimates time remaining.

`processing.ts` keeps at most one reusable pre-transfer image and its successful scan. It uses the exact edit File as a weak key and matches scale, format and lossy quality. The budget is 16 MiB on coarse pointers and 48 MiB elsewhere. Changing GPS or replacing a paired camera file can reuse those pixels. Every new transfer gets a fresh metadata operation, payload check and final decode. Final files and recoverable failures belong to their own rows.

## Local metadata operations

`localMetadata.ts` downloads the pinned ZeroPerl module on demand. A job that requires both a render and a metadata write starts the static asset request when rendering starts. The UI reports rendering first, then any outstanding download using the latest byte count. Cancelling or failing the render stops the fetch. A download failure can still leave a verified render available to save. Selecting files, browsing the guides and ordinary unpaired renders never start the download.

The tab reuses the engine bytes. Each operation starts a new worker with an in-memory filesystem. Only fixed internal paths are used. `metadataWorker.ts` runs the ExifTool CLI using that module. It passes an allowlist of qualified tag names to TagsFromFile so arbitrary file contents never become command options. Snapshot mode exports raw and formatted fields with a private-data warning. Cancelling terminates the worker. Loading has a 90-second deadline and each worker has 120 seconds.

The worker compares encoded dimensions, EXIF orientation, compressed image content, alpha and embedded profiles before returning an export. JPEG checks include tables and the scan tail. PNG checks include palette, transparency and color chunks. WebP checks include image, ICC and alpha chunks. The reusable image worker decodes the export, records its upright size and closes the bitmap. If worker decoding is unavailable the page decodes a temporary image URL. Both paths check the display dimensions and format. A verification failure blocks download. No image or private metadata is stored in local storage, cache storage or a remote service.

The Vite worker plugin adapts the pinned ZeroPerl environment check to support a dedicated browser worker. The adapter enables binary stdout so ExifTool can write image chunks directly into a Blob without repeatedly copying a growing virtual file. The worker reads the assembled bytes back for validation. Build checks verify the exact runtime and ExifTool digests and the Pages 25 MiB asset limit. Review the adapter and licenses on upgrades.

## Capture policy v2

`src/capture.ts` and `src/fields.json` own qualified source names, destination aliases and comparisons. ExifTool transfers values directly from the camera file. The browser’s preview is advisory and does not supply values for writing.

| Data | Rule |
|---|---|
| Capture time | EXIF wall clock, offset and subseconds travel together. Clear stale target offsets when the source omits them. EXIF takes precedence over a conflicting XMP capture time. Preserve an XMP-only capture timestamp including its offset |
| Camera and exposure | Prefer IFD0 and ExifIFD. Accept vetted XMP alternatives and explicitly named text lens fields from supported maker groups. Serial numbers and owner names require a separate session opt-in |
| Flash | Prefer the camera’s EXIF value, including zero. For XMP-only flash settings, compare ExifTool’s numeric result with all five source fields before mapping it to EXIF. An incomplete or contradictory record cannot supply missing facts. Replacing flash data clears stale XMP flash settings on the edit |
| GPS | Require coherent EXIF coordinates and both hemisphere references or a complete signed XMP pair. Optional EXIF altitude, speed, time and direction fields require their partners. Location off removes standard GPS and place fields, manufacturer blocks and embedded previews from the transfer target. If a recognized location remains, block the download |
| Descriptions | Prioritize XMP over conflicting IPTC or EXIF. Use compatible JPEG IPTC fields and map them to XMP on PNG/WebP. The session toggle controls copying from the source. Free text may reveal personal information |
| Output | Write encoded dimensions from the target. Preserve orientation and profile on metadata-only transfers. Rendering uses browser-oriented pixels and can reduce color depth or discard HDR. Do not transplant donor thumbnails, opaque maker blocks, signatures, editing history or profile |
| Verification | Exact equality, NFC-equivalent text, a scalar and its singleton list, or accepted numerical tolerance. GPS tolerance is 0.000001° and altitude tolerance is 0.1 m. The comparison distinguishes conflicts, policy exclusions, unsupported fields and failures |

An unpaired 1× copy keeps existing metadata, including GPS. In a mixed 1× batch the user reviews this before proceeding. Turning off **Camera identifiers** controls restoration from the original. Use **Clean only** for common serials and owner tags already in an edit. The private JSON option is a separate local export. It cannot reconstruct proprietary binary data.

## Provenance boundary

Reframe processes edits with source information in the same queue as any photo. The default 1× unpaired path keeps the entire file. Changes create a separate derivative. Originals and edits are read-only. No signature is extended to new pixels or changed metadata.

By default, for rendered files with a recognized disclosure or provenance container, the metadata worker reads the edit separately from the optional camera donor. It preserves the edit’s [IPTC Digital Source Type](https://iptc.org/std/photometadata/specification/IPTC-PhotoMetadata-2025.1.html) when present. Otherwise it uses a readable IPTC type from the source action records if available. An XMP history entry identifies the copy as unsigned, includes readable source codes and records Reframe’s role. Free-text prompts and personal identifiers are excluded from that entry. For metadata changes on a credentialed edit the worker writes a separate file without transplanting the old signed container. It checks the output against the input’s encoded image payload and verifies the history and declared type by reading them back.

The optional session policy in `src/provenance.ts` omits three [IPTC digital source types](https://cv.iptc.org/newscodes/digitalsourcetype/) from new exports. These are `trainedAlgorithmicMedia`, `compositeWithTrainedAlgorithmicMedia` and `compositeSynthetic`. The export also excludes IPTC Extension AI prompt information, prompt writer, system name and version. A previous XMP history is eligible for removal only when all events are Reframe AI notes. Mixed histories and other applications’ custom data may remain. Captions, rights and unrelated source types are outside this filter. No camera label substitutes for a removed label.

The switch applies to all photo exports in the tab. Switching it invalidates existing results, including unpaired edits. The worker verifies supported fields after writing. At 1× without an original, a scan with no matching field reuses the validated input. Changed copies of credentialed images retain an unsigned edit record. Private JSON inspection is separate.

A container match is a hint. The app does not verify cryptographic claims, recover every possible disclosure or inspect embedded pixel watermarks. Keep the input to retain its complete history.
