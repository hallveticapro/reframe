import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({
  colorScheme: "dark",
  viewport: { width: 375, height: 812 },
});
await page.goto(process.env.BASE || "http://localhost:8080");
const photos = page.locator("input[type=file]");
fs.mkdirSync("artifacts", { recursive: true });
execFileSync("python", [
  "-c",
  `import pillow_heif
from PIL import Image
pillow_heif.register_heif_opener()
Image.new("RGB",(401,301),"blue").save("artifacts/camera.heif")
Image.new("RGB",(1536,1024),"red").save("artifacts/edit.png")`,
]);
execFileSync("exiftool", [
  "-overwrite_original",
  "-Make=Fixture",
  "-LensModel=Prime",
  "-DateTimeOriginal=2021:09:01 12:00:00",
  "-GPSLatitude=0",
  "-GPSLatitudeRef=N",
  "-GPSLongitude=2",
  "-GPSLongitudeRef=W",
  "artifacts/camera.heif",
]);
await photos.first().setInputFiles("artifacts/edit.png");
await photos.last().setInputFiles("artifacts/camera.heif");
await page.getByText(/Includes precise/).waitFor();
await page.screenshot({ path: "artifacts/pair.png", fullPage: true });
const download = page.waitForEvent("download", { timeout: 90000 });
await page.locator(".primary").click();
await page.waitForFunction(
  () => /Ready to save|Partial|Error/.test(document.body.innerText),
  null,
  { timeout: 90000 },
);
console.log(await page.innerText("body"));
const result = await download;
assert.equal(result.suggestedFilename(), "edit_optimized.png");
const tags = JSON.parse(
  execFileSync("exiftool", ["-j", "-n", await result.path()]),
)[0];
assert.deepEqual(
  [
    tags.Make,
    tags.ImageWidth,
    tags.ImageHeight,
    tags.GPSLongitude,
    tags.LensModel,
  ],
  ["Fixture", 4608, 3072, -2, "Prime"],
);
await page.getByText("Remove originals").click();
await page.locator(".primary").click();
await page
  .getByText("Ready to save", { exact: false })
  .first()
  .waitFor({ timeout: 90000 });
assert.equal(await page.getByText("Remove originals").count(), 0);
await browser.close();
