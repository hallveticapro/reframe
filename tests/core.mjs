import { test } from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";
import { inspect } from "../src/parse.ts";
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
  for (const raw of [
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
