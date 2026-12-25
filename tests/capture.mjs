import { test } from "node:test";
import assert from "node:assert/strict";
import { transfer } from "../src/capture.ts";
import * as fc from "fast-check";
const policy = {
  location: true,
  identifiers: false,
  descriptive: true,
  clean: false,
};
test("Only qualified and coherent camera fields reach the destination", () => {
  const t = transfer(
    {
      "IFD0:Make": "Camera",
      "Canon:LensModel": "Prime",
      "Canon:SerialNumber": "Private",
      "GPS:GPSLatitude": 42,
      "ExifIFD:SubSecTimeOriginal": "007",
      "ExifIFD:SerialNumber": "Private",
    },
    policy,
    "jpg",
  );
  assert.deepEqual(
    t.args.filter((x) => !x.endsWith("=")),
    [
      "-TagsFromFile",
      "/original",
      "-IFD0:Make",
      "-ExifIFD:LensModel<Canon:LensModel",
    ],
  );
  const r = t.report(
    {},
    { "IFD0:Make": "Camera", "ExifIFD:LensModel": "Prime" },
    false,
  );
  assert.deepEqual(r.unsupported, ["GPS:GPSLatitude"]);
  assert.ok(r.excluded.includes("ExifIFD:SubSecTimeOriginal"));
  assert.ok(r.excluded.includes("ExifIFD:SerialNumber"));
  assert.equal(r.status, "partial");
});
test("Conflicting timestamps and credits prefer camera EXIF and XMP credits", () => {
  const p = transfer(
    {
      "ExifIFD:DateTimeOriginal": "2020:09:01 10:00:00",
      "XMP-exif:DateTimeOriginal": "2010:09:01 10:00:00",
      "XMP-dc:Creator": "Example",
      "IPTC:By-line": "Old",
      "IPTC:Keywords": ["one", "two"],
    },
    policy,
    "png",
  );
  assert.ok(p.args.includes("-ExifIFD:OffsetTimeOriginal="));
  assert.ok(p.args.includes("-ExifIFD:SubSecTimeOriginal="));
  assert.ok(p.args.includes("-XMP-dc:Subject<IPTC:Keywords"));
  assert.deepEqual(p.report({}, {}, false).conflicts.sort(), [
    "IPTC:By-line",
    "XMP-exif:DateTimeOriginal",
  ]);
});
test("GPS exclusion removes location and fails closed on residual coordinates", () => {
  fc.assert(
    fc.property(
      fc.double({ min: -90, max: 90, noNaN: true }),
      fc.double({ min: -180, max: 180, noNaN: true }),
      (lat, lon) => {
        const tags = {
          "XMP-exif:GPSLatitude": lat,
          "XMP-exif:GPSLongitude": lon,
          "IFD0:Make": "A",
        };
        assert.ok(
          transfer(tags, policy, "webp").args.includes("-XMP-exif:GPSLatitude"),
        );
        const p = transfer(tags, { ...policy, location: false }, "webp");
        assert.ok(p.args.includes("-GPS:all="));
        assert.ok(!p.args.includes("-XMP-exif:GPSLatitude"));
        assert.throws(() => p.report({}, tags, false), /Location remains/);
      },
    ),
  );
});
test("Cleaning has no donor and rejects residual identifiers", () => {
  const p = transfer({}, { ...policy, clean: true }, "jpg");
  assert.ok(!p.args.includes("-TagsFromFile"));
  assert.throws(
    () => p.report({}, { "ExifIFD:SerialNumber": "Private" }, false),
    /identifiers/,
  );
  assert.throws(() => transfer({}, policy, "png"), /No eligible/);
});
