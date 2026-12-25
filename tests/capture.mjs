import { test } from "node:test";
import assert from "node:assert/strict";
import { fileTags, transfer } from "../src/capture.ts";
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

test("combined reads require exactly one record for each file, in order", () => {
  const paths = ["/target.png", "/original"];
  const records = paths.map((SourceFile, id) => ({
    SourceFile,
    "System:Name": "ignored",
    "ExifTool:Warning": "ignored",
    "IFD0:Model": "Test " + id,
  }));
  const read = (data) => fileTags(JSON.stringify(data), paths);
  assert.deepEqual(read(records), [
    { "IFD0:Model": "Test 0" },
    { "IFD0:Model": "Test 1" },
  ]);
  for (const wrong of [
    records.toReversed(),
    records.slice(0, 1),
    [...records, records[0]],
    [records[0], records[0]],
    [records[0], null],
    {},
    null,
  ])
    assert.throws(() => read(wrong), /identify/);
  assert.throws(
    () =>
      read([
        records[0],
        { ...records[1], "XMP-dc:Description": "x".repeat(2097152) },
      ]),
    /limit/,
  );
  fc.assert(
    fc.property(fc.string(), (name) => {
      fc.pre(name !== paths[1]);
      assert.throws(
        () => read([records[0], { ...records[1], SourceFile: name }]),
        /identify/,
      );
    }),
  );
});
