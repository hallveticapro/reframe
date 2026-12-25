import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import * as fc from "fast-check";
import { inspect, samePayload } from "../src/parse.ts";
import Anime from "../src/anime.cjs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const contract = readFileSync("PRD.md", "utf8");
const hash = (b) => createHash("sha256").update(b).digest("hex");
test("upstream and seven shader fingerprints", () => {
  assert(contract.includes(hash(readFileSync("src/anime.cjs"))));
  assert.equal(Object.keys(Anime.shaders).length, 7);
  for (const [k, v] of Object.entries(Anime.shaders))
    assert(
      contract.includes(k + " | " + Buffer.byteLength(v) + " | " + hash(v)),
      k,
    );
});
test("arbitrary bytes never pass as an image", () =>
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 200 }), (b) =>
      assert.throws(() => inspect(b)),
    ),
  ));
test("PNG rejects truncation and CRC changes", () => {
  const b = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC",
    "base64",
  );
  assert.equal(inspect(b).w, 1);
  for (let i = 0; i < b.length; i++) {
    assert.throws(() => inspect(b.subarray(0, i)));
    const copy = Buffer.from(b);
    copy[i] ^= 2;
    assert.throws(() => inspect(copy));
  }
});

import {
  addFiles,
  autoPair,
  defaults,
  empty,
  maxScale,
  outputName,
  pair,
  preferences,
  removePhoto,
  removePhotos,
  sameRender,
  usesRenderer,
} from "../src/model.ts";
import { heif } from "../src/containers.ts";

const photo = (id, name) => ({
  id,
  file: new File(["synthetic"], name),
  state: "ready",
  tags: {},
});
test("default 3× and explicit 1× metadata-only keep rendering decisions separate", () => {
  assert.equal(preferences(null).scale, 3);
  assert.equal(usesRenderer("Finish", 1), false);
  for (const n of [1.5, 2, 3, 4, 10]) assert(usesRenderer("Finish", n));
  assert.equal(usesRenderer("Upscale", 1), true);
  for (const mode of ["Inspect", "Clean", "Restore"])
    assert(!usesRenderer(mode, 3));
});
test("only supported non-file preferences survive malformed storage", () => {
  assert.equal(preferences('{"shortcuts":false}').shortcuts, false);
  for (const raw of [
    '{"shortcuts":"false"}',
    "{",
    "null",
    "false",
    '{"scale":0.1,"theme":"no","format":"constructor","quality":101,"path":"sensitive"}',
  ])
    assert.deepEqual(preferences(raw), defaults);
  fc.assert(
    fc.property(fc.json(), (raw) => {
      const p = preferences(raw);
      assert.deepEqual(Object.keys(p), Object.keys(defaults));
      assert(p.scale >= 1 && p.scale <= 10 && Number.isInteger(p.scale * 2));
    }),
  );
});
test("original-first and edit-first link one pair, never silently reuse the previous camera file", () => {
  const source = photo(1, "camera.HEIC"),
    first = photo(2, "frame.png");
  for (const originalFirst of [true, false]) {
    let g = addFiles(empty, [originalFirst ? source : first], originalFirst);
    g = addFiles(g, [originalFirst ? first : source], !originalFirst);
    assert.equal(g.rows[0].originalId, source.id);
    g = removePhoto(g, first.id);
    g = addFiles(g, [photo(3, "different.png")], false);
    assert.equal(g.rows[0].originalId, undefined);
    assert.equal(g.originals.length, 1);
  }
});
test("ambiguous stems, explicit unpairing and unrelated images suppress automatic assignment", () => {
  const a = photo(1, "Camera.heic"),
    b = photo(2, "CAMERA.jpg"),
    r = photo(3, "camera_edited.webp"),
    other = photo(4, "other.png");
  assert.equal(autoPair([r], [a, b], true)[0].originalId, undefined);
  assert.equal(autoPair([pair(r)], [a], true)[0].originalId, undefined);
  assert.deepEqual(
    autoPair([r, other], [a], false).map((r) => r.originalId),
    [1, undefined],
  );
  assert.deepEqual(
    autoPair([r, photo(5, "CAMERA_retouched.jpg")], [a], false).map(
      (r) => r.originalId,
    ),
    [undefined, undefined],
  );
});
test("generated batches never assign an original twice or by order", () => {
  fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 0, max: 8 }), { maxLength: 24 }),
      fc.array(fc.integer({ min: 0, max: 8 }), { maxLength: 24 }),
      (edits, donors) => {
        const rows = edits.map((n, i) => photo(i + 1, n + "_edited.png"));
        const sources = donors.map((n, i) => photo(i + 100, n + ".heic"));
        const paired = autoPair(rows, sources, false);
        const ids = paired.map((r) => r.originalId).filter(Boolean);
        assert.equal(ids.length, new Set(ids).size);
        paired.forEach((r, i) => {
          if (!r.originalId) return;
          assert.equal(donors[r.originalId - 100], edits[i]);
          assert.equal(donors.filter((n) => n === edits[i]).length, 1);
          assert.equal(edits.filter((n) => n === edits[i]).length, 1);
        });
      },
    ),
  );
});
test("removing a source invalidates only its own result and cached render", () => {
  const originals = [photo(1, "a.jpg"), photo(2, "b.jpg")];
  const rows = [photo(3, "a.png"), photo(4, "b.png")].map((r, i) => ({
    ...r,
    originalId: i + 1,
    local: r.file,
    result: { file: r.file },
  }));
  const next = removePhoto({ rows, originals }, 1);
  assert.equal(next.rows[0].result, undefined);
  assert.equal(next.rows[0].local, undefined);
  assert.equal(next.rows[0].originalId, undefined);
  assert.equal(next.rows[1], rows[1]);
});
test("archive names remain unique across case, Unicode normalization and path characters", () => {
  const used = new Set();
  for (const name of [
    "Café.jpg",
    "CAFE\u0301.jpg",
    "café.jpg",
    "../../evil.jpg",
    "..\\..\\evil.jpg",
    "..",
    "\u202eevil.jpg",
  ]) {
    const result = outputName(new File([], name), "png", used);
    assert(!/[\\/\p{Cf}]/u.test(result));
    assert(!result.startsWith("."));
    assert(result.endsWith(".png"));
    assert(!used.has(result.normalize().toLowerCase()));
    used.add(result.normalize().toLowerCase());
  }
  assert(used.has("café_optimized-2.png"));
  assert(used.has("café_optimized-3.png"));
});
test("largest safe scale uses rounded dimensions, pixel count and GPU viewport bounds", () => {
  assert.equal(maxScale(4032, 3024, 16000000), 1);
  assert.equal(maxScale(4032, 3024, 60000000), 2);
  assert.equal(maxScale(1536, 1024, 16000000), 3);
  fc.assert(
    fc.property(
      fc.nat({ max: 16000 }),
      fc.nat({ max: 16000 }),
      fc.nat({ max: 60000000 }),
      (width, height, cap) => {
        const w = width + 1,
          h = height + 1;
        const max = maxScale(w, h, cap, 8192, 4096);
        for (let scale = 1; scale <= 10; scale += 0.5) {
          const x = Math.round(w * scale),
            y = Math.round(h * scale);
          assert.equal(scale <= max, x <= 8192 && y <= 4096 && x * y <= cap);
        }
      },
    ),
  );
});
test("HEIF checks reject truncated ftyp boxes, AVIF and images without a primary item", () => {
  const bad = Buffer.from(
    "000000186674797068656963000000006d69663168656963000000086d646174",
    "hex",
  );
  for (let i = 0; i <= bad.length; i++)
    assert.throws(() => heif(bad.subarray(0, i)));
  const avif = Buffer.from(bad);
  avif.write("avif", 8);
  assert.throws(() => heif(avif));
});

test("a replacement preserves its confirmed source without retaining stale pixels", () => {
  const source = photo(1, "camera.heic"),
    first = photo(2, "finished.png");
  const chosen = addFiles(addFiles(empty, [source], true), [first], false);
  chosen.rows[0].result = { file: first.file };
  chosen.rows[0].local = first.file;
  const replacement = addFiles(
    chosen,
    [photo(3, "different.png")],
    false,
    first.id,
  );
  assert.equal(replacement.rows[0].originalId, source.id);
  assert.equal(replacement.rows[0].result, undefined);
  assert.equal(replacement.rows[0].local, undefined);
  assert.equal(replacement.selected, 3);
  const changed = addFiles(
    replacement,
    [photo(4, "new.heic")],
    true,
    source.id,
  );
  assert.equal(changed.rows[0].originalId, 4);
  assert.equal(changed.originals.length, 1);
});

test("single picks in a specific slot pair to the intended photo and multi-file drops use unique names", () => {
  const a = photo(1, "one.jpg"),
    b = photo(2, "two.jpg");
  const donor = photo(3, "camera.heic"),
    other = photo(4, "more.heic");
  const edits = addFiles(empty, [a, b], false);
  assert.deepEqual(
    addFiles(edits, [donor], true, undefined, b.id).rows.map(
      (r) => r.originalId,
    ),
    [undefined, 3],
  );
  assert.deepEqual(
    addFiles(edits, [donor, other], true, undefined, b.id).rows.map(
      (r) => r.originalId,
    ),
    [undefined, undefined],
  );
  const library = addFiles(empty, [donor, other], true);
  assert.equal(addFiles(library, [a], false).rows[0].originalId, undefined);
  assert.equal(
    addFiles({ ...library, awaitingEdit: other.id }, [a], false).rows[0]
      .originalId,
    4,
  );
});

test("JPEG application segments, PNG and WebP provenance chunks remain detectable", () => {
  const jpg = readFileSync("public/samples/cover.jpg");
  const app11 = Buffer.from([255, 235, 0, 10, 74, 80, 0, 1, 0, 0, 0, 1]);
  const flagged = Buffer.concat([
    jpg.subarray(0, 2),
    app11,
    Buffer.from([255, 235, 0, 6, 65, 66, 67, 68]),
    app11,
    jpg.subarray(2),
  ]);
  assert.equal(inspect(flagged).containers, 2);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC",
    "base64",
  );
  const marker = Buffer.alloc(12);
  marker.write("caBX", 4);
  marker.writeUInt32BE(crc32(marker.subarray(4, 8)), 8);
  assert.equal(
    inspect(
      Buffer.concat([png.subarray(0, -12), marker, marker, png.subarray(-12)]),
    ).containers,
    2,
  );
  const webp = Buffer.from(
    "524946461a000000574542505650384c050000002f00000000004332504100000000",
    "hex",
  );
  assert.equal(inspect(webp).containers, 1);
  const multiple = Buffer.concat([
    webp,
    Buffer.from("43325041030000006162630043325041020000006465", "hex"),
  ]);
  multiple.writeUInt32LE(multiple.length - 8, 4);
  assert.equal(inspect(multiple).containers, 3);
  assert.throws(() => inspect(multiple.subarray(0, -1)));
  const hint = Buffer.from("DigitalSourceType");
  const markerLength = Buffer.from([255, 225, 0, 2 + hint.length]);
  assert.equal(
    inspect(
      Buffer.concat([jpg.subarray(0, 2), markerLength, hint, jpg.subarray(2)]),
    ).hint,
    true,
  );
});

test("a filename match elsewhere in the batch takes priority over the visible upload slot", () => {
  const edits = addFiles(
    empty,
    [photo(1, "alpha.jpg"), photo(2, "beta.jpg")],
    false,
  );
  const paired = addFiles(edits, [photo(3, "beta.heic")], true, undefined, 1);
  assert.deepEqual(
    paired.rows.map((r) => r.originalId),
    [undefined, 3],
  );
  const ambiguous = addFiles(
    paired,
    [photo(4, "beta.heic")],
    true,
    undefined,
    1,
  );
  assert.deepEqual(
    ambiguous.rows.map((r) => r.originalId),
    [undefined, 3],
  );
});

const chunk = (name, data) => {
  const block = Buffer.alloc(12 + data.length);
  block.writeUInt32BE(data.length);
  block.write(name, 4);
  block.set(data, 8);
  block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4);
  return block;
};
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC",
  "base64",
);
const pixels = (image) => {
  const parts = [];
  inspect(image, false, parts);
  return parts.map((part) => Buffer.from(part));
};
test("PNG verification binds compressed pixels and color information but permits metadata edits", () => {
  const base = pixels(png);
  assert.deepEqual(
    base.map((part) => part.toString("ascii", 4, 8)),
    ["IHDR", "IDAT"],
  );
  const add = (...blocks) =>
    Buffer.concat([png.subarray(0, 33), ...blocks, png.subarray(33)]);
  for (const name of ["eXIf", "tEXt", "iTXt", "zTXt"])
    assert.deepEqual(pixels(add(chunk(name, Buffer.from("metadata")))), base);
  for (const name of [
    "iCCP",
    "sRGB",
    "gAMA",
    "cHRM",
    "tRNS",
    "PLTE",
    "sBIT",
    "cICP",
    "bKGD",
    "cLLI",
    "mDCV",
  ]) {
    const bytes = Buffer.from([0, 1, 2]);
    assert.notDeepEqual(pixels(add(chunk(name, bytes))), base, name);
  }
  fc.assert(
    fc.property(fc.uint8Array({ minLength: 1, maxLength: 128 }), (data) => {
      const extra = chunk("IDAT", data);
      assert.deepEqual(pixels(add(extra)), [base[0], extra, base[1]]);
    }),
  );
});
test("PNG detects metadata following the final image chunk", () => {
  assert.equal(inspect(png).trailingChunks, false);
  for (const name of ["eXIf", "iTXt", "zTXt", "tEXt"]) {
    const trailing = Buffer.concat([
      png.subarray(0, -12),
      chunk(name, [1, 2, 3]),
      png.subarray(-12),
    ]);
    assert.equal(inspect(trailing).trailingChunks, true);
    assert.deepEqual(pixels(trailing), pixels(png));
  }
});
test("PNG rejects split image data interrupted by a different chunk", () => {
  assert.throws(() =>
    inspect(
      Buffer.concat([
        png.subarray(0, 33),
        chunk("IDAT", [1]),
        chunk("tEXt", [0]),
        png.subarray(33),
      ]),
    ),
  );
});
test("metadata verification fails closed on missing or changed image bytes", () => {
  assert.equal(samePayload([], []), false);
  fc.assert(
    fc.property(
      fc.uint8Array({ minLength: 1, maxLength: 4096 }),
      fc.nat(),
      (data, at) => {
        const copy = data.slice();
        const prefix = data.subarray(0, 1);
        assert(samePayload([prefix, data], [prefix, copy]));
        copy[at % copy.length] ^= 1;
        assert(!samePayload([prefix, data], [prefix, copy]));
        assert(!samePayload([prefix, data], [prefix]));
        assert(!samePayload([prefix, data], [prefix, data.slice(1)]));
      },
    ),
  );
});

test("bulk removals preserve survivor order, drop stale results and never leave a dangling selection or pairing", () => {
  fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.boolean(), fc.boolean()), {
        minLength: 1,
        maxLength: 60,
      }),
      fc.nat(),
      (actions, index) => {
        const originals = actions.map((_, i) => photo(2 * i + 1, i + ".heic"));
        const rows = actions.map((_, i) => {
          const row = photo(2 * i + 2, i + ".jpg");
          return {
            ...row,
            originalId: originals[i].id,
            result: { file: row.file },
            local: row.file,
          };
        });
        const selected = index % actions.length;
        const ids = new Set(
          actions.flatMap(([dropSource, dropEdit], i) => [
            ...(dropSource ? [originals[i].id] : []),
            ...(dropEdit ? [rows[i].id] : []),
          ]),
        );
        const starting = {
          originals,
          rows,
          selected: rows[selected].id,
          preview: originals[selected].id,
        };
        const next = removePhotos(starting, ids);
        assert.deepEqual(
          next.rows.map((r) => r.id),
          rows.filter((r) => !ids.has(r.id)).map((r) => r.id),
        );
        assert.deepEqual(
          next.originals,
          originals.filter((p) => !ids.has(p.id)),
        );
        for (const row of next.rows) {
          const old = rows[row.id / 2 - 1];
          if (!ids.has(old.originalId)) assert.equal(row, old);
          else {
            assert.equal(row.originalId, undefined);
            assert.equal(row.result, undefined);
            assert.equal(row.local, undefined);
          }
        }
        assert.equal(
          next.selected,
          (rows.slice(selected).find((r) => !ids.has(r.id)) ?? next.rows.at(-1))
            ?.id,
        );
        assert.equal(
          next.preview,
          ids.has(starting.preview) ? next.originals[0]?.id : starting.preview,
        );
        assert.deepEqual(removePhotos(next, ids), next);
      },
    ),
    { numRuns: 300 },
  );
});

test("only edits with equivalent pixel settings can share a render", () => {
  const setting = fc.record({
    scale: fc.integer({ min: 2, max: 20 }).map((i) => i / 2),
    quality: fc.integer({ min: 1, max: 100 }),
    format: fc.constantFrom("image/png", "image/jpeg", "image/webp"),
  });
  fc.assert(
    fc.property(setting, (initial) => {
      const edited = {
        ...initial,
        location: false,
        naming: true,
        theme: "Light",
      };
      assert(sameRender(initial, edited));
      assert(
        !sameRender(initial, { ...edited, scale: initial.scale === 1 ? 2 : 1 }),
      );
      for (const format of ["image/png", "image/jpeg", "image/webp"])
        assert.equal(
          sameRender(initial, { ...edited, format }),
          initial.format === format,
        );
      const quality = initial.quality === 1 ? 100 : 1;
      assert.equal(
        sameRender(initial, { ...edited, quality }),
        initial.format === "image/png",
      );
    }),
  );
});
