import { chromium, webkit } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const browser = await (process.env.WEBKIT ? webkit : chromium).launch({
  args: process.env.WEBKIT ? [] : ["--enable-unsafe-swiftshader"],
});
const base = process.env.BASE || "http://localhost:8080";
const image = (name, buffer) => ({ name, mimeType: "image/jpeg", buffer });
const sample = (name) =>
  image("edit.jpg", readFileSync("public/samples/" + name + ".jpg"));
const camera = (model, location = false) =>
  image(
    "source.jpg",
    execFileSync("exiftool", [
      "-Make=Test",
      "-Model=" + model,
      ...(location
        ? [
            "-GPSLatitude=1",
            "-GPSLatitudeRef=N",
            "-GPSLongitude=2",
            "-GPSLongitudeRef=W",
          ]
        : []),
      "-o",
      "-",
      "public/samples/cover.jpg",
    ]),
  );

try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 870 },
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.renders = 0;
    window.outputScans = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (data, ...args) {
      if (data.scale) window.renders++;
      if (data.file && data.preview === false) window.outputScans++;
      return post.call(this, data, ...args);
    };
    window.stages = [];
    new MutationObserver(() => {
      const current = document.querySelector(".job [role='status']")?.innerText;
      if (current && current !== window.stages.at(-1))
        window.stages.push(current);
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await page.goto(base);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const location = page.getByRole("switch", { name: "Include location" });
  const edit = page.getByLabel("Edited photos", { exact: true });
  const original = page.getByLabel("Original photos", { exact: true });
  const save = async () => {
    await page.locator(".primary:enabled").waitFor();
    await page.evaluate(() => {
      window.stages = [];
      window.outputScans = 0;
    });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(".primary").click(),
    ]);
    const path = await download.path();
    const [tags] = JSON.parse(execFileSync("exiftool", ["-j", "-n", path]));
    const pixels = execFileSync("python", [
      "-c",
      "import hashlib,sys;from PIL import Image;print(hashlib.sha256(Image.open(sys.argv[1]).convert('RGBA').tobytes()).hexdigest())",
      path,
    ]).toString();
    return {
      tags,
      pixels,
      file: readFileSync(path),
      renders: await page.evaluate(() => window.renders),
      scans: await page.evaluate(() => window.outputScans),
      stages: await page.evaluate(() => window.stages),
    };
  };
  const replace = async (kind, photo) => {
    await button(
      kind === "edit" ? "Photo options" : "Original options",
    ).click();
    const [input] = await Promise.all([
      page.waitForEvent("filechooser"),
      button("Replace " + kind).click(),
    ]);
    await input.setFiles(photo);
  };
  await original.setInputFiles(camera("One", true));
  await edit.setInputFiles(sample("cover"));
  const first = await save();
  assert.equal(first.tags.Model, "One");
  assert.equal(first.tags.GPSLongitude, -2);
  assert.ok(first.stages.includes("Rendering photo"));
  assert.equal(first.scans, 2);
  await location.click();
  const second = await save();
  assert.equal(second.tags.GPSLongitude, undefined);
  assert.equal(second.tags.Model, "One");
  assert.equal(second.pixels, first.pixels);
  assert.equal(second.renders, first.renders);
  assert.ok(!second.stages.includes("Rendering photo"));
  assert.ok(!second.stages.includes("Checking image"));
  assert.ok(second.stages.includes("Verifying export"));
  assert.equal(second.scans, 1);
  assert.ok(second.stages.includes("Copying metadata"));
  await replace("original", camera("Two"));
  await location.check();
  const third = await save();
  assert.equal(third.tags.GPSLongitude, undefined);
  assert.equal(third.tags.Model, "Two");
  assert.equal(third.pixels, first.pixels);
  assert.equal(third.renders, first.renders);
  assert.equal(third.scans, 1);
  await replace("edit", sample("lagoon"));
  const replaced = await save();
  assert.equal(replaced.tags.Model, "Two");
  assert.notEqual(replaced.pixels, first.pixels);
  assert.ok(replaced.stages.includes("Rendering photo"));
  assert.equal(replaced.scans, 2);
  await page.getByRole("button", { name: /Export settings/ }).click();
  await button("2×").click();
  const scaled = await save();
  assert.equal(scaled.tags.ImageWidth * 3, replaced.tags.ImageWidth * 2);
  assert.ok(scaled.stages.includes("Rendering photo"));
  await page.getByRole("button", { name: /Export settings/ }).click();
  await page.getByLabel("Output format").selectOption("image/jpeg");
  const jpeg = await save();
  assert.equal(jpeg.tags.MIMEType, "image/jpeg");
  assert.equal(jpeg.tags.Model, "Two");
  assert.ok(jpeg.stages.includes("Rendering photo"));
  await page.getByRole("button", { name: /Export settings/ }).click();
  await page.getByRole("slider", { name: /Quality/ }).press("Home");
  const lowQuality = await save();
  assert.notEqual(lowQuality.pixels, jpeg.pixels);
  assert.ok(lowQuality.stages.includes("Rendering photo"));
  await button("Original options").click();
  await button("Unpair original").click();
  const unpaired = await save();
  assert.equal(unpaired.tags.Model, undefined);
  assert.equal(unpaired.tags.GPSLongitude, undefined);
  assert.equal(unpaired.pixels, lowQuality.pixels);
  assert.equal(unpaired.renders, lowQuality.renders);
  assert.equal(unpaired.scans, 1);
  assert.ok(!unpaired.file.equals(lowQuality.file));
  await page.getByRole("button", { name: /Export settings/ }).click();
  await button("1×").click();
  const unchanged = await save();
  assert.deepEqual(unchanged.file, sample("lagoon").buffer);
  assert.equal(unchanged.renders, unpaired.renders);
  assert.deepEqual(errors, []);
  console.log(
    "Re-export verified. GPS and source changes reused the untagged pixels. Same-name replacement, scale and format changes rendered again.",
  );
} finally {
  await browser.close();
}
