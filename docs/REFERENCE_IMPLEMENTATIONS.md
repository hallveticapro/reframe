# Reference audit, 24 December 2026 (Eastern)

Both live HTML documents referenced the named bundles. SHA-256 of each HTTPS response body follows.

| Source | SHA-256 |
|---|---|
| https://waifu2x.io/ | 857d22927ee50350b66fc7060765f93be668aed37d117b1a20c5837f9689690f |
| https://waifu2x.io/_nuxt/ac2d958.js | af0378627ed3341a4e2f90efd59fcca0cad3ba0c8099dede05ccf49c45f4e2f7 |
| https://raw.githubusercontent.com/hex2f/Anime4K/master/index.js | 41ff07a4ae37fb786b80ab4a0278cdbd803301f8bc63c2f7e4dfb28fcd9256c1 |
| https://raw.githubusercontent.com/hex2f/Anime4K/master/package.json | 2e008c4b9b7efbe78f66c774da4615e167adbc69f3d611cf039f87a8cc8cf9ee |
| https://unmadewithai.com/ | 1f342e4be2abb52332e0098f46b38aa97bd06ae51e4a2d72466a7ac1538e1fb8 |
| https://unmadewithai.com/_next/static/chunks/app/page-9cb7b16cc75d5c56.js | ce3f79e29caf8e7a6bb8d1f02e906ac476c2fe8017af3d3383b59266838170f3 |

The Vue/Nuxt bundle contains all seven upstream shader strings, compared in escaped form without whitespace normalization. See PRD §3.1 for the verified fingerprints and uniforms. The MIT Anime4K 1.0.1 adapter runs WebGL 1, LINEAR and CLAMP_TO_EDGE RGBA textures, scale → luminance → push → luminance → gradient → final → draw, six fragment programs sharing one vertex shader. The site starts at 1.5, passes empty options (bold 6, blur 2) and encodes a detached canvas via PNG data URL. Noise selection does not reach resize. Reframe starts at 3, uses Blob encoding, checks actual dimensions and chooses extensions by signature. No model request or worker appeared in the conversion handler.

The React/Next bundle reads local bytes and searches for a literal signature hint. Its PNG caBX, JPEG JP APP11 and RIFF C2PA removal paths can discard unrelated records. WebP odd padding and conflicting UI status updates make its success indication unreliable. Its PSD path overwrites a 32-bit flag. Reframe rejects PSD and animations. Reframe treats matches as source information and makes a new derivative in the normal workflow. Recognized digital source types from the edit survive rendering. The source keeps its original credentials. See the [export policy](../ARCHITECTURE.md#provenance-boundary). Clean removes selected personal fields via ExifTool and verifies compressed payloads. It has no pixel watermark or authentication feature. A missing marker cannot establish authenticity. Retain both source files.

This audit covers static application paths. Exact framework versions, site-wide runtime traffic and direct site output captures were not established. tests/browser.mjs compares the local data URL harness to Reframe on the same GPU. It measures decoded RGBA differences, not byte identity or site parity.

## Live browser observations

Playwright Chromium loaded both public interfaces with a synthetic red PNG. Waifu2x loaded a reCAPTCHA worker, Google Analytics and advertising resources. Its Convert button remained disabled during the attempted 3× capture. No challenge was bypassed. Unmade exposed a download after selection and sent a Fathom ping. Neither absence of an observed file POST after selection nor the static analysis guarantees site privacy. Reframe does not embed these resources.

## 1.1.0 compatibility decision

The owner requested a direct 1× setting for metadata transfer. In Finish, this now keeps the edit’s encoding, upright display orientation, size, profile and pixels. At 1× without an original, the copy retains all bytes, including any location. Upscale only at 1× continues to use the seven upstream programs for the reference comparison. Larger factors use the same upstream routine in both tools. See [acceptance evidence](TRACEABILITY.md) for the tested scope and differences.

## 2.1.0 rendering changes

The original source file remains byte-identical to the audited upstream. Reframe prepares the four output textures with null pixel data, keeps the original sampling parameters and calls the same renderer. Large worker renders report a completed pass after each of seven draws. The application uses default WebGL 1 context attributes on both the worker and page paths.

The [local reference harness](../tests/browser.mjs) runs the original texture allocation and data URL encoding. It checks the upstream defaults of bold 6 and blur 2. Chromium and WebKit on Linux each returned zero differing decoded RGBA channels and a maximum channel delta of zero on 11 comparisons. The cases include a 1 × 1 input, a rotated JPEG, translucent edges, fine curved strands, a checkerboard and fractional scaling. The full-size Chromium and WebKit runs both produced 4608 × 3072 from the 1536 × 1024 input. The WebKit CI profile also runs that case at 129 × 153 to limit memory. To repeat the large WebKit run, use `WEBKIT=1 node --test tests/browser.mjs` with the [test server](../README.md#verification) running. Other GPUs and browser encoders can differ. These comparisons do not establish byte identity with either live website.
