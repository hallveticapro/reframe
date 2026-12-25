import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import { inspect } from "../src/parse.ts";
const browser = await chromium.launch();
const base = process.env.BASE || "http://localhost:8080";
const source = fs.readFileSync("public/samples/cover.jpg");
function fixture(...tags) {
  return execFileSync(
    "exiftool",
    ["-o", "-", ...tags.map((t) => "-" + t), "-"],
    { input: source },
  );
}
const original = fixture(
  "Make=Synth",
  "DateTimeOriginal=2026:11:01 01:59:00",
  "OffsetTimeOriginal=-04:00",
  "SubSecTimeOriginal=007",
  "ISO=250",
  "ExifIFD:Flash#=0",
  "Composite:Flash#=1",
  "ExposureTime=1/200",
  "SerialNumber=TESTONLY",
  "XMP-dc:Creator=Café Example",
  "IPTC:By-line=Old",
  "GPSLatitude=5",
  "GPSLatitudeRef=S",
  "GPSLongitude=2",
  "GPSLongitudeRef=W",
  "GPSAltitude=3",
  "GPSAltitudeRef#=1",
);
const alt = fixture(
  "XMP-tiff:Model=Studio Two",
  "XMP-exifEX:LensModel=Prime",
  "XMP-exif:ISO=250",
  "Composite:Flash#=25",
  "XMP-exif:GPSLatitude=2.5 S",
  "XMP-exif:GPSLongitude=5.75 W",
  "XMP-exifEX:SerialNumber=Private",
  "XMP-exif:DateTimeOriginal=2024:08:01 08:15:59-05:00",
);
const read = (buffer) =>
  JSON.parse(
    execFileSync("exiftool", ["-j", "-G1", "-n", "-"], { input: buffer }),
  )[0];
const payload = (buffer) =>
  buffer.subarray(buffer.indexOf(Buffer.from([255, 218])));
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(45000);
  const bad = [];
  page.context().on("request", (r) => {
    const url = new URL(r.url());
    if (
      url.protocol.startsWith("http") &&
      (r.method() !== "GET" ||
        url.origin !== new URL(base).origin ||
        url.search ||
        url.pathname.startsWith("/api/") ||
        r.postDataBuffer())
    )
      bad.push(r.method());
  });
  await page.goto(base);
  const choose = async (label, buffer) => {
    const png = buffer[0] === 137;
    return page.getByLabel(label, { exact: true }).setInputFiles({
      name: png ? "photo.png" : "photo.jpg",
      mimeType: png ? "image/png" : "image/jpeg",
      buffer,
    });
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const run = async () => {
    const event = page.waitForEvent("download");
    await page.locator(".primary:enabled").click();
    return fs.readFileSync(await (await event).path());
  };
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
    await page.reload();
    await button("1×").click();
    const input = fixture(
      "Orientation#=" + n,
      "Composite:Flash#=16",
      "OffsetTimeOriginal=+03:00",
      "DateTimeOriginal=2000:01:01 10:11:12",
    );
    await choose("Original photos", n === 8 ? alt : original);
    await choose("Edited photos", input);
    await page.getByText("Copy metadata & download", { exact: true }).waitFor();
    const result = await run();
    const tags = read(result);
    assert.equal(tags["IFD0:Orientation"], n);
    assert.deepEqual(payload(result), payload(input));
    assert.equal(tags["ExifIFD:SerialNumber"], undefined);
    assert.equal(tags["ExifIFD:ISO"], 250);
    assert.equal(tags["ExifIFD:Flash"], n === 8 ? 25 : 0);
    assert.equal(tags["Composite:Flash"], undefined);
    assert.equal(tags["XMP-exif:FlashFired"], undefined);
    if (n === 8) {
      assert.equal(tags["IFD0:Model"], "Studio Two");
      assert.equal(tags["ExifIFD:LensModel"], "Prime");
      assert.equal(tags["XMP-exif:GPSLongitude"], -5.75);
      assert.equal(tags["ExifIFD:OffsetTimeOriginal"], undefined);
      assert.equal(tags["ExifIFD:DateTimeOriginal"], undefined);
    } else {
      assert.equal(tags["ExifIFD:SubSecTimeOriginal"], "007");
      assert.equal(tags["ExifIFD:OffsetTimeOriginal"], "-04:00");
      assert.equal(tags["ExifIFD:ExposureTime"], 0.005);
      assert.equal(tags["Composite:GPSLongitude"], -2);
      assert.equal(tags["Composite:GPSAltitude"], -3);
      assert.ok(tags["XMP-dc:Creator"].includes("Café Example"));
      assert.equal(tags["IPTC:By-line"], undefined);
    }
  }
  async function clean(file, review = false) {
    await page.reload();
    await button("Tools").click();
    await page.getByRole("button", { name: /Clean only/ }).click();
    await choose("Edited photos", file);
    await page.locator(".pair img").first().waitFor();
    if (!review) return run();
    let downloads = 0;
    page.on("download", () => downloads++);
    await page.locator(".primary:enabled").click();
    await page.getByText("Review metadata", { exact: true }).waitFor();
    await page.getByText(/moved metadata that some PNG readers miss/).waitFor();
    assert.equal(downloads, 0);
    const [saved] = await Promise.all([
      page.waitForEvent("download"),
      button("Save image").click(),
    ]);
    assert.equal(downloads, 1);
    return fs.readFileSync(await saved.path());
  }
  const first = await clean(original);
  assert.equal(read(first)["GPS:GPSLatitude"], undefined);
  assert.equal(read(first)["ExifIFD:SerialNumber"], undefined);
  assert.deepEqual(await clean(first), first);
  assert.deepEqual(await clean(source), source);
  const png = execFileSync("exiftool", [
    "-GPSLatitude=2",
    "-GPSLatitudeRef=N",
    "-GPSLongitude=1",
    "-GPSLongitudeRef=W",
    "-Make=Fixture",
    "-SerialNumber=TESTONLY",
    "-o",
    "-",
    "docs/evidence/input.png",
  ]);
  const start = png.indexOf("eXIf") - 4;
  assert.ok(start > 8);
  const end = start + 12 + png.readUInt32BE(start);
  const late = Buffer.concat([
    png.subarray(0, start),
    png.subarray(end, -12),
    png.subarray(start, end),
    png.subarray(-12),
  ]);
  assert.ok(late.indexOf("eXIf") > late.lastIndexOf("IDAT"));
  assert.equal(read(late)["Composite:GPSLongitude"], -1);
  const processed = await clean(late, true);
  const after = read(processed);
  assert.equal(after["GPS:GPSLongitude"], undefined);
  assert.equal(after["ExifIFD:SerialNumber"], undefined);
  assert.equal(after["IFD0:Make"], "Fixture");
  const pixels = (file) => {
    const parts = [];
    inspect(file, false, parts);
    return parts;
  };
  assert.deepEqual(pixels(processed), pixels(late));
  assert.deepEqual(bad, []);
  console.log(
    "All eight orientations, XMP alternatives, credits, signed GPS, fractional clock, exposure, unchanged JPEG scans, idempotent cleanup and trailing PNG EXIF review passed",
  );
} finally {
  await browser.close();
}
