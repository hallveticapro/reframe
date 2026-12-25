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
  assert.deepEqual(p.report({}, {}).conflicts.sort(), [
    "IPTC:By-line",
    "XMP-exif:DateTimeOriginal",
  ]);
});
test("Structured XMP flash requires a full record and yields to camera EXIF", () => {
  const exif = "ExifIFD:Flash";
  const composite = "Composite:Flash";
  const xmp = "XMP-exif:Flash";
  const details = {
    Fired: false,
    Return: 0,
    Mode: 2,
    Function: false,
    RedEyeMode: false,
  };
  const original = { [composite]: 16, [xmp]: details };
  const alt = transfer(original, policy, "jpg");
  assert.ok(alt.args.includes("-ExifIFD:Flash<Composite:Flash"));
  assert.ok(alt.args.includes("-XMP-exif:Flash="));
  assert.equal(alt.report({}, { [exif]: 16 }).fields[exif], "copied");
  assert.equal(alt.report({}, { [exif]: 0 }).status, "partial");
  const camera = transfer({ ...original, [exif]: 0 }, policy, "png");
  const result = camera.report({}, { [exif]: 0 });
  assert.deepEqual(result.conflicts, [composite]);
  assert.equal(result.fields[exif], "copied");
  assert.ok(!camera.args.includes("-ExifIFD:Flash<Composite:Flash"));
  for (const broken of [
    { [composite]: 16 },
    { ...original, [xmp]: { Mode: 2 } },
    { ...original, [xmp]: { ...details, Mode: 9 } },
    { ...original, [xmp]: { ...details, Fired: "unknown" } },
    { ...original, [xmp]: { ...details, Fired: true } },
    { [xmp]: { ...details, Return: 1 }, [composite]: 18 },
    { ...original, [composite]: 256 },
  ]) {
    const partial = transfer(
      { ...broken, "IFD0:Make": "Test" },
      policy,
      "webp",
    );
    assert.ok(!partial.args.some((arg) => arg.includes("Flash")));
    assert.deepEqual(partial.report({}, {}).unsupported, [composite]);
  }
});
test("A complete XMP record preserves all seven flash bits except reserved returns", () => {
  for (let value = 0; value < 128; value++) {
    const bits = (unit, range) => Math.floor(value / unit) % range;
    const record = {
      Fired: Boolean(bits(1, 2)),
      Return: bits(2, 4),
      Mode: bits(8, 4),
      Function: Boolean(bits(32, 2)),
      RedEyeMode: Boolean(bits(64, 2)),
    };
    const original = { "XMP-exif:Flash": record, "Composite:Flash": value };
    if (record.Return === 1) {
      assert.throws(() => transfer(original, policy, "jpg"), /No eligible/);
    } else {
      const map = transfer(original, policy, "jpg");
      assert.equal(
        map.report({}, { "ExifIFD:Flash": value }).status,
        "verified",
      );
    }
  }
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
        assert.throws(() => p.report({}, tags), /Location remains/);
      },
    ),
  );
});
test("Cleaning has no donor and rejects residual identifiers", () => {
  const p = transfer({}, { ...policy, clean: true }, "jpg");
  assert.ok(!p.args.includes("-TagsFromFile"));
  assert.throws(
    () => p.report({}, { "ExifIFD:SerialNumber": "Private" }),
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

import {
  aiMetadata,
  hasSourceDetails,
  sourceHistory,
} from "../src/provenance.ts";

test("AI cleanup only selects known export fields and leaves unrelated sources intact", () => {
  const key = "XMP-iptcExt:DigitalSourceType";
  const root = "http://cv.iptc.org/newscodes/digitalsourcetype/";
  const history = "XMP-xmpMM:History";
  const ai = "trainedAlgorithmicMedia";
  for (const code of [
    ai,
    "compositeWithTrainedAlgorithmicMedia",
    "compositeSynthetic",
  ]) {
    for (const prefix of [root, "https" + root.slice(4), "digsrctype:", ""])
      assert.deepEqual(aiMetadata({ [key]: prefix + code }), [key]);
  }
  const earlier = sourceHistory(
    { "CBOR:Actions": [{ digitalSourceType: root + ai }] },
    "render",
  );
  const action = {
    Action: "edited",
    SoftwareAgent: "Reframe",
    Parameters: earlier.args[0].split("parameters=")[1].slice(0, -1),
  };
  const revise = (events) =>
    sourceHistory({ [history]: events }, "metadata", true);
  assert(revise([action]).hasAI);
  assert.match(revise([action]).args[0], /History=\{.*unsigned/);
  assert(!revise([action, { SoftwareAgent: "Other" }]).hasAI);
  assert(
    !revise([
      {
        ...action,
        Parameters: action.Parameters + " Source type digitalCapture.",
      },
    ]).hasAI,
  );
  for (const hint of ["aiinfo", "generative"]) {
    const tagged = { ["XMP:" + hint]: "example" };
    assert.match(
      sourceHistory(tagged, "render").args[0],
      /AI editing information/,
    );
    assert.doesNotMatch(
      sourceHistory(tagged, "render", true).args[0],
      /AI editing information/,
    );
  }
  const record = sourceHistory(
    { "CBOR:Actions": [{ digitalSourceType: root + ai }] },
    "render",
    true,
  );
  assert(!record.args.join(" ").includes(ai));
  fc.assert(
    fc.property(fc.string(), (value) => {
      const tags = {
        [key]: root + "digitalCapture",
        "XMP-dc:Description": value,
        "XMP-dc:Title": value,
      };
      assert.deepEqual(aiMetadata(tags), []);
      assert.deepEqual(
        sourceHistory(tags, "render", true).args,
        sourceHistory(tags, "render").args,
      );
    }),
  );
});

test("source history preserves readable codes without passing private text as a tool argument", () => {
  assert(!hasSourceDetails({ tags: { Model: "Studio" } }));
  for (const scan of [
    { tags: {}, containers: 1 },
    { tags: {}, hint: true },
    { tags: { DigitalSourceType: "camera" } },
    { tags: { "XMP:AIInfo": {} } },
  ])
    assert(hasSourceDetails(scan));
  const code =
    "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";
  const marker = "XMP-iptcExt:DigitalSourceType";
  const defaults = sourceHistory({ [marker]: code }, "render").args;
  fc.assert(
    fc.property(fc.string({ maxLength: 1024 }), (value) => {
      const privateText = "private-text:" + value;
      const fields = {
        [marker]: privateText,
        "CBOR:Actions": [
          { digitalSourceType: code + privateText, prompt: privateText },
        ],
        "XMP:Subject": privateText,
      };
      assert.deepEqual(sourceHistory(fields, "render").args, defaults);
    }),
  );
  const record = sourceHistory(
    { "CBOR:Actions": [{ digitalSourceType: code }] },
    "render",
  );
  assert(record.args.includes("-" + marker + "=" + code));
  assert.throws(() => record.verify({ [marker]: code }), /source details/);
  const event = {
    SoftwareAgent: "Reframe",
    Parameters: record.args[0].split("parameters=")[1].slice(0, -1),
  };
  const history = { "XMP-xmpMM:History": [event] };
  assert.throws(() => record.verify(history), /source details/);
  assert.throws(
    () => record.verify({ ...history, [marker]: code + "other" }),
    /source details/,
  );
  record.verify({ ...history, [marker]: code });
});
