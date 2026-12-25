import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { inspect, samePayload } from "../src/parse.ts";
const base = process.env.BASE || "http://localhost:8080";
const banner = "public/reframe-social.png";
const source = fs.readFileSync(banner);
const xmp = "XMP-iptcExt:DigitalSourceType";
const codes = "http://cv.iptc.org/newscodes/digitalsourcetype/";
const read = (file) =>
  JSON.parse(
    execFileSync("exiftool", ["-j", "-G1", "-n", "-s", "-struct", "-"], {
      input: file,
    }),
  )[0];
const payload = (file) => {
  const parts = [];
  inspect(file, false, parts);
  return parts;
};
const jpg = fs.readFileSync("public/samples/cover.jpg");
const tag = (file, ...pairs) =>
  execFileSync("exiftool", ["-o", "-", ...pairs, "-"], {
    input: file,
    maxBuffer: 5000000,
  });
const edit = tag(
  jpg,
  "-" + xmp + "=" + codes + "digitalCapture",
  "-GPSLatitude=3",
  "-GPSLatitudeRef=N",
  "-GPSLongitude=5",
  "-GPSLongitudeRef=W",
);
const original = tag(
  jpg,
  "-Model=Studio Camera",
  "-Make=Sample",
  "-" + xmp + "=" + codes + "compositeSynthetic",
);
assert(inspect(source).containers > 0);
const browser = await (process.env.WEBKIT ? webkit : chromium).launch(
  process.env.WEBKIT
    ? {}
    : { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] },
);
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  const issues = [];
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => issues.push(e.message));
  p.on("request", (r) => {
    const u = new URL(r.url());
    if (
      u.protocol.startsWith("http") &&
      (u.origin !== new URL(base).origin || r.method() !== "GET" || u.search)
    )
      issues.push("Unexpected network request");
  });
  await p.goto(base);
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const edits = p.getByLabel("Edited photos", { exact: true });
  const originals = p.getByLabel("Original photos", { exact: true });
  const upload = (buffer, name = "edit.jpg") =>
    edits.setInputFiles({
      name,
      mimeType: "image/" + (name.endsWith(".png") ? "png" : "jpeg"),
      buffer,
    });
  async function save() {
    await p.locator(".pair img").first().waitFor();
    const action = p.locator(".primary");
    assert(!(await action.isDisabled()), await action.innerText());
    assert.doesNotMatch(
      await p.locator("main").innerText(),
      /protected photo|possible content credentials|inspection only/i,
    );
    const ev = p.waitForEvent("download", { timeout: 90000 });
    await action.click();
    const download = await ev;
    const out = fs.readFileSync(await download.path());
    assert.match(
      download.suggestedFilename(),
      new RegExp("\\." + inspect(out).format + "$"),
    );
    return out;
  }
  function history(out, type) {
    const tags = read(out);
    assert.equal(tags[xmp], codes + type);
    assert.equal(tags["XMP-xmpMM:History"]?.at(-1)?.SoftwareAgent, "Reframe");
    assert.equal(inspect(out).containers, 0);
    assert.equal(
      Object.keys(tags).some((key) => key.startsWith("JUMBF:")),
      false,
    );
    return tags;
  }
  await p.route("**/*.wasm", (route) => route.abort());
  await upload(edit);
  await p.locator(".pair img").first().waitFor();
  await p.locator(".primary:enabled").click();
  await p
    .getByText(/Couldn’t load the metadata engine/)
    .waitFor({ timeout: 45000 });
  assert.equal(await btn("Save without original data").count(), 0);
  await p.unroute("**/*.wasm");
  const retry = await save();
  history(retry, "digitalCapture");
  await btn("Clear all").click();

  await upload(source, "creator.png");
  const enlarged = await save();
  const info = inspect(enlarged);
  assert.deepEqual([info.w, info.h], [1734 * 3, 907 * 3]);
  const tags = history(enlarged, "trainedAlgorithmicMedia");
  assert.match(tags["XMP-xmpMM:History"].at(-1).Parameters, /unsigned/i);
  console.log(
    "3× credentialed PNG exported with source type, separate unsigned history and no stale signature",
  );
  await btn("Clear all").click();
  await btn("1×").click();
  await upload(source, "creator.png");
  assert.deepEqual(await save(), source);
  await btn("Clear all").click();
  await upload(source, "creator.png");
  await originals.setInputFiles({
    name: "camera.jpg",
    mimeType: "image/jpeg",
    buffer: original,
  });
  await p
    .locator(".capture")
    .getByText(/Studio Camera/)
    .waitFor();
  const copied = await save();
  assert(samePayload(payload(source), payload(copied)));
  assert.equal(
    history(copied, "trainedAlgorithmicMedia")["IFD0:Model"],
    "Studio Camera",
  );
  assert.deepEqual(fs.readFileSync(banner), source);
  console.log(
    "1× output preserves exact file bytes when unchanged and exact image bytes when paired",
  );
  for (const format of ["jpeg", "webp", "png"]) {
    await btn("Clear all").click();
    await btn("2×").click();
    await p.getByLabel("Output format").selectOption("image/" + format);
    await upload(edit);
    if (format === "png") {
      await originals.setInputFiles({
        name: "camera.jpg",
        mimeType: "image/jpeg",
        buffer: original,
      });
      await p.locator(".capture").waitFor();
    }
    const result = await save();
    const facts = inspect(result);
    assert.deepEqual([facts.w, facts.h], [992, 744]);
    const written = history(result, "digitalCapture");
    assert.equal(written["GPS:GPSLongitude"], undefined);
    assert.equal(
      written["IFD0:Model"],
      format === "png" ? "Studio Camera" : undefined,
    );
    await btn("View metadata").click();
    await p.getByText("Digital Source Type", { exact: true }).waitFor();
    await btn("Close").click();
    console.log(
      "Editable IPTC source label retained on",
      facts.format,
      "with no GPS or donor source claim",
    );
  }
  await btn("Clear all").click();
  await btn("Tools").click();
  await p.getByRole("button", { name: /Clean only/ }).click();
  await upload(edit);
  const cleaned = await save();
  assert(samePayload(payload(edit), payload(cleaned)));
  assert.equal(read(cleaned)[xmp], codes + "digitalCapture");
  assert.equal(read(cleaned)["GPS:GPSLongitude"], undefined);
  assert.deepEqual(issues, []);
  console.log(
    "Cleanup retained the source label and pixels, removed GPS and made no upload",
  );
} finally {
  await browser.close();
}
