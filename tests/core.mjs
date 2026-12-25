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
