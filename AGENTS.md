# Reframe maintenance

Read [PRD.md](PRD.md), [ARCHITECTURE.md](ARCHITECTURE.md) and [the acceptance matrix](docs/TRACEABILITY.md) before changing processing. The matrix identifies the later decisions that replaced the original server design.

- Preserve the specification and upstream `src/anime.cjs` byte for byte. `tests/core.mjs` checks the upstream fingerprint. Extend the adapter in `src/render.ts` instead of editing the upstream file.
- Keep all photo operations in the browser. Treat photos, filenames and metadata as sensitive. Use synthetic fixtures only. Keep credentials, local settings, screenshots of personal data and private reports out of Git and test output.
- Keep Finish at 3× by default. Its 1× path preserves the image encoding. The edit always supplies the pixels. Only the paired original supplies optional capture fields.
- Preserve recognized source labels by default. Only omit supported embedded AI fields when the user explicitly opts in for the session. Leave signatures on their original files. A derivative must never claim the signature of its source. Do not block a photo for containing Content Credentials.
- Use the [README checks](README.md#verification) for the affected paths and update the acceptance evidence. Verify both engines when changing the workspace, browser workers or processing. Check dropdown text and arrow clearance at narrow and desktop widths.
- Follow [Release and recovery](docs/DEPLOYMENT.md) for an authorized deployment. Verify the prior production digest and rollback target before publishing. Ship only the reviewed static build. Never weaken Access or other infrastructure controls.
