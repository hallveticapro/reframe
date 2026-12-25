# Architecture

```text
edited still → worker container scan → upright browser decode → WebGL 1
     │                                                        ↓
     └── metadata-only target ────────────────────────→ verified Blob
                                                              │
                         no original, Finish → local file ←───┤
                                                              ↓
optional original → same-origin multipart → FastAPI → ExifTool on tmpfs
                                                ↓
                       readback + compressed payload + decoded pixels
                                                ↓
                       stored ZIP → client reparse → download or batch ZIP
```

A queue row owns the edited File, optional donor, preview URL, stage, advisory tags and verified output. Only the selected edited image enters the scaler. Each queued item gets a new WebGL context. The render captures the drawing buffer immediately, then releases the context. Container inspection runs in a module worker. Settings persist in localStorage. Files and reports live in memory. No service worker or database.

The server accepts one POST at a time. The request byte counter precedes multipart parsing. The body is memory buffered within the configured cap. Each operation uses a new temporary directory and fixed internal names. The server verifies dimensions, ICC profile, EXIF orientation, SHA-256 of decoded RGBA and encoded payloads. JPEG checks tables and the complete tail starting at SOS. PNG checks IDAT, palette and transparency. WebP checks image and alpha chunks. A failed integrity check blocks return. ZIP entries are image.jpg, image.png or image.webp and report.json. No server download URLs.

## Policy v1

server.py groups, gps and private are the authoritative qualified allowlists. Source and destination groups match. IFD0 and ExifIFD supply equipment, clock and exposure. EXIF capture time wins over duplicate XMP. XMP-dc, XMP-xmp and JPEG IPTC supply descriptions. Disable descriptions to limit copying to capture facts. The serial toggle starts off. GPS starts on, requires both coordinates and both references, and pairs optional values with references. Disabling it removes common target GPS, place tags, MakerNotes and thumbnails. Text may disclose location. Device exclusions govern donor transfers, not preexisting target identifiers. The clean utility removes common target serial tags.

ExifTool copies directly. Exact numeric or string readback is reported as copied. Other values are marked failed and require manual review before saving. This deliberately conservative comparison can flag equivalent values. Unmapped fields are omitted. No opaque MakerNotes, previews, donor profile, signatures, auxiliary streams or software history are copied. Output EXIF dimensions come from encoded geometry. Restore only preserves existing orientation. Browser rendering produces upright SDR. The explicit private JSON snapshot includes raw and formatted grouped ExifTool output, not proprietary binary backups.

## Decisions and limits

The current brief overrides destructive reference cleanup. Reframe refuses suspected signed targets rather than silently invalidating their manifests. Detection is heuristic. No claim of authentication, anonymization or forensic removal is made. Files without recognized signals can still lose metadata during rendering. Keep the source.

Pillow with pillow-heif replaces libvips for bounded validation and HEIF extraction. No server resize is needed. Untested tiling is disabled. Max textures and conservative mobile limits cause explicit errors. Canvas encoding, batch ZIP and GPU draws cannot be preempted mid-call. Cancellation discards pending work at the next stage. A disconnected server job may finish in its worker thread before temporary cleanup. The isolated tmpfs expires with the container. Cloudflare Access adds a production internet dependency for authentication. Local installs do not require it.
