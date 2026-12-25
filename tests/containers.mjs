import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import * as fc from "fast-check";
import { inspect } from "../src/parse.ts";
import { heif } from "../src/containers.ts";

const be = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const box = (name, ...parts) => {
  const bytes = Buffer.concat([Buffer.from(name), ...parts]);
  return Buffer.concat([be(bytes.length + 4), bytes]);
};
function camera({
  primary = Buffer.from([0, 0, 0, 0, 0, 1]),
  map,
  version = 0,
  indexBytes = 1,
  width = 4032,
  height = 3024,
  rotation = 1,
} = {}) {
  const index = (i) =>
    indexBytes === 1 ? Buffer.from([0x80 | i]) : Buffer.from([0x80, i]);
  return Buffer.concat([
    box("ftyp", Buffer.from("heic"), be(0), Buffer.from("mif1")),
    box(
      "meta",
      be(0),
      box("pitm", primary),
      box(
        "iprp",
        box(
          "ipco",
          box("ispe", be(0), be(width), be(height)),
          box("irot", Buffer.from([rotation])),
        ),
        box(
          "ipma",
          map ??
            Buffer.concat([
              Buffer.from([version, 0, 0, indexBytes - 1]),
              be(1),
              version ? be(1) : Buffer.from([0, 1]),
              Buffer.from([2]),
              index(1),
              index(2),
            ]),
        ),
      ),
    ),
    box("mdat", Buffer.from([1])),
  ]);
}
test("HEIC respects the primary property list, item widths and rotation", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 6000 }),
      fc.integer({ min: 1, max: 6000 }),
      fc.integer({ min: 0, max: 3 }),
      fc.integer({ min: 0, max: 1 }),
      fc.integer({ min: 1, max: 2 }),
      (width, height, rotation, version, indexBytes) => {
        const primary = version
          ? Buffer.concat([be(1 << 24), be(1)])
          : undefined;
        const result = heif(
          camera({ width, height, rotation, version, indexBytes, primary }),
        );
        assert.deepEqual(result, {
          format: "heic",
          w: rotation % 2 ? height : width,
          h: rotation % 2 ? width : height,
        });
      },
    ),
  );
  assert.throws(
    () => heif(camera({ width: 10000, height: 6001 })),
    /60 megapixels/,
  );
});
test("HEIC rejects missing and truncated box contents without reading the next box", () => {
  const valid = camera();
  for (let end = 0; end < valid.length; end++)
    assert.throws(
      () => heif(valid.subarray(0, end)),
      /HEIF file is incomplete/,
    );
  for (const data of [
    Buffer.from("0000000166747970", "hex"),
    camera({ map: Buffer.concat([be(0), be(0xffffffff)]) }),
    camera({ map: Buffer.from("000000000000000100010281", "hex") }),
    camera({ map: Buffer.from("0000000000000001000102818200", "hex") }),
    camera({ map: Buffer.from("00000000000000010001028184", "hex") }),
    camera({ primary: Buffer.from("00000000000100", "hex") }),
    camera({ primary: Buffer.from("0000000000", "hex") }),
  ])
    assert.throws(() => heif(data), /HEIF file is incomplete/);
});
test("truncated files and arbitrary marker lengths produce actionable errors", () => {
  const jpeg = readFileSync("public/samples/cover.jpg");
  for (const bytes of [
    Buffer.from("ffd8ffe1", "hex"),
    Buffer.from("ffd8ffff", "hex"),
    Buffer.from("52494646050000005745425001", "hex"),
    Buffer.from("524946460a000000574542505650384c0000", "hex"),
  ])
    assert.throws(() => inspect(bytes), /Invalid or incomplete photo/);
  fc.assert(
    fc.property(fc.integer({ min: 0, max: jpeg.length - 1 }), (n) => {
      assert.throws(
        () => inspect(jpeg.subarray(0, n)),
        /Invalid or incomplete photo/,
      );
    }),
  );
  fc.assert(
    fc.property(
      fc.constantFrom("png", "jpg", "webp", "heif"),
      fc.uint8Array({ maxLength: 1000 }),
      (format, payload) => {
        const header = Buffer.from(
          {
            png: "89504e470d0a1a0a",
            jpg: "ffd8",
            webp: "524946460000000057454250",
            heif: "0000000166747970",
          }[format],
          "hex",
        );
        const bytes = Buffer.concat([header, payload]);
        if (format === "webp") bytes.writeUInt32LE(bytes.length - 8, 4);
        try {
          (format === "heif" ? heif : inspect)(bytes);
        } catch (err) {
          assert.equal(err.constructor, Error);
          assert.doesNotMatch(err.message, /DataView|undefined|RangeError/);
        }
      },
    ),
    { numRuns: 1000 },
  );
});
test("PNG rejects an invalid image header even with a recalculated checksum", () => {
  const tiny = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC",
    "base64",
  );
  for (const [offset, value] of [
    [24, 0],
    [24, 1],
    [24, 255],
    [25, 1],
    [25, 5],
    [25, 7],
    [26, 1],
    [27, 2],
    [28, 3],
  ]) {
    const data = Buffer.from(tiny);
    data[offset] = value;
    data.writeUInt32BE(crc32(data.subarray(12, 29)), 29);
    assert.throws(() => inspect(data), /Invalid or incomplete photo/);
  }
});
test("WebP rejects nonzero padding, unsupported bitstream versions and inconsistent canvases", () => {
  const webp = Buffer.from(
    "5249464612000000574542505650384c050000002f0000000000",
    "hex",
  );
  assert.deepEqual([inspect(webp).w, inspect(webp).h], [1, 1]);
  for (const [offset, value] of [
    [25, 1],
    [24, 0x20],
    [24, 0xe0],
  ]) {
    const data = Buffer.from(webp);
    data[offset] = value;
    assert.throws(() => inspect(data), /Invalid or incomplete photo/);
  }
  const extended = Buffer.from("565038580a00000000000000010000000000", "hex");
  const data = Buffer.concat([
    webp.subarray(0, 12),
    extended,
    webp.subarray(12),
  ]);
  data.writeUInt32LE(data.length - 8, 4);
  assert.throws(() => inspect(data), /Invalid or incomplete photo/);
});
