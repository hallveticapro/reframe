# Workspace review · 1.1.0

The key task is to open an edit, optionally attach an iPhone camera file, see what will transfer and save the right file. An original can arrive before the edit. The first screen also needs to work when no original ever arrives.

## Findings and changes

Impeccable’s initial heuristic review and independent Claude Opus 5.6 and Gemini Neon reviews identified these problems. The two reviewers rechecked the redesigned candidate on synthetic inputs. Follow-up automated tests cover the issues they surfaced.

| Observed problem | Change and check |
|---|---|
| The phone action bar hid capture details and left the most visible control disabled after completion | The photo workspace scrolls above the action region. Save, retry, cancel and ZIP replace the processing button as work advances. Automated geometry checks cover 320, 375 and 1366 px |
| Users could not tell whether an iPhone original was read | The original-first state shows camera, lens, time and location status before an upload. Details opens the original column immediately. Network assertions verify zero POST requests before processing |
| Metadata-only processing was hard to discover | A visible 1× button in Finish keeps the edit’s format and encoding. The result links to metadata comparison instead of comparing two visually identical layers |
| A replacement could discard its pairing or an unrelated photo could inherit the last original | Explicit replacement preserves the source. Removing an edit clears implicit reuse. An explicit slot selection, unique filename match or confirmed suggestion can establish a fresh link |
| A batch hid which files would retain GPS | Review lists unchanged copies. Mixed 1× batches require a decision before saving. The test opens the ZIP and verifies each file independently |
| A scale change or accidental removal could lose a finished batch | Undo keeps the previous export available across a subsequent removal. An unload guard covers unsaved work where the browser allows it |
| Large edits failed late | Predict output size and offer the largest safe half step. Identify the limiting photo in a batch |
| A phone in landscape could lose access to Tools | Measure space to the toolbar and let the menu scroll or open upward. Compact screens keep Help in Tools. Chromium and WebKit tests exercise actual menu actions |
| Raw metadata and controls were difficult to read on a narrow phone | Group related fields, stack mobile file values, mask location and identifiers, expose keyboard shortcuts, and keep dropdown arrows inset by at least 12 px |

The dark palette uses KPOP/FWD ink, surface and violet values. The light palette uses a neutral workspace and green accents. All artwork, icons and fonts are served by this installation. The built-in landscape and screenshots are synthetic. No camera roll images were used.

## Rendered evidence · 2.0.0

These synthetic examples were captured from the public Pages site. The design review above describes the original 1.1.0 redesign.

[Desktop start](evidence/dark-1366.png) · [Paired workspace](evidence/dark-paired.png) · [Rendered comparison](evidence/comparison.png) · [Phone start](evidence/dark-375.png) · [Original first](evidence/original-first.png) · [1× result](evidence/one-times.png) · [Transfer details](evidence/transfer.png) · [Light batch](evidence/light-batch.png)

The release source scan reported zero Impeccable detector findings. Axe and geometry checks returned zero reported violations across 21 tested combinations. Automated checks do not replace physical iPhone, VoiceOver, zoomed text or real Apple Photos import testing. The exact tests and remaining limits are in [TRACEABILITY.md](TRACEABILITY.md).
