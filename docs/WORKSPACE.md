# Workspace review

The key task is to open an edit, optionally attach an iPhone camera file, see what will transfer and save the right file. An original can arrive before the edit. The first screen also needs to work when no original ever arrives.

## Current workspace · 2.1.2

The [About dialog](evidence/about-dialog.png) opens from the information button in the header. Its controls use Lucide and Tabler icons bundled with the site. In the [footer](evidence/donate-footer.png), Donate sits on a separate line above the copyright and opens the same Buy Me a Coffee destination. No social widget, remote icon or payment script loads in the workspace.

The first decision is which photo to finish. The original is optional. Adding one first switches the main action to **Choose matching edit** and shows the camera and time. The phone toolbar keeps the next action on screen. When processing begins, this space shows progress and Cancel. After verification it becomes the save action.

The camera panel and the original column update when a file is read. **Transferred** uses the values read back from the finished file. **Review** separates conflicts and omissions. Location and identifiers stay masked in the table and in its accessible name until revealed.

In a batch, use review to find a photo by name, see unmatched edits or retry failures. One finished file can be saved without assembling a new ZIP. Search and batch filters stay in the tab. Keyboard users can navigate the menus using the arrow keys and disable single-key shortcuts in Settings.

## Initial review · 1.1.0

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

## Rendered evidence · 2.1.2

The 375 px phone view and the 1280 px batch view were captured in Chromium on [the public site](https://reframe.ahall.dev/). The 390 px and 1366 px examples used the same release from the verified ZIP with the production security headers. The earlier [desktop entry](evidence/previous-start.png) and [mobile progress](evidence/previous-progress.png) captures use the 2.0.1 build in the same browser.

[Desktop start](evidence/dark-1366.png) · [Paired workspace](evidence/dark-paired.png) · [Rendering](evidence/rendering.png) · [Rendered comparison](evidence/comparison.png) · [Phone start](evidence/dark-375.png) · [Original first](evidence/original-first.png) · [Mobile progress](evidence/progress.png) · [1× result](evidence/one-times.png) · [Transfer details](evidence/transfer.png) · [Light batch](evidence/light-batch.png)

Automated axe and geometry checks returned zero reported violations across 16 workspace states at three widths. Tests cover enlarged text, reduced motion, touch input, dropdown clearance and short landscape viewports. Physical iPhone, VoiceOver and Apple Photos import testing remain open. See [acceptance evidence](TRACEABILITY.md) and the [engineering report](ENGINEERING_REPORT.md).
