import { chromium, webkit } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = process.env.WEBKIT
  ? await webkit.launch()
  : await chromium.launch({
      args: ["--enable-unsafe-swiftshader"],
    });
const page = await browser.newPage({
  colorScheme: "dark",
  isMobile: true,
  hasTouch: true,
  viewport: { width: 375, height: 812 },
});
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
await page.goto(process.env.BASE || "http://localhost:8080");
const photos = page.locator("input[type=file]");
fs.mkdirSync("artifacts", { recursive: true });
execFileSync("python", [
  "-c",
  `import pillow_heif
from PIL import Image
pillow_heif.register_heif_opener()
Image.new("RGB",(4032,3024),"blue").save("artifacts/IMG_0123.HEIC")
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
  "artifacts/IMG_0123.HEIC",
]);
assert.match(await photos.last().getAttribute("accept"), /image\/heic/);
assert.equal(
  execFileSync("exiftool", ["-s3", "-FileType", "artifacts/IMG_0123.HEIC"])
    .toString()
    .trim(),
  "HEIC",
);
const uploads = [];
page.on("request", (request) => {
  if (request.method() === "POST") uploads.push(request.url());
});
const original = {
  name: "IMG_0123.HEIC",
  mimeType: "image/heic",
  buffer: fs.readFileSync("artifacts/IMG_0123.HEIC"),
};
await photos.last().setInputFiles(original);
await page.getByText(/Includes precise/).waitFor();
assert.equal(
  await page.locator(".photo-link strong").innerText(),
  original.name,
);
await page
  .locator(".first-original")
  .getByText(/Original ready/)
  .first()
  .waitFor();
assert(await page.locator(".primary").isDisabled());
assert(await page.locator(".capture").getByText("Fixture").isVisible());
assert(await page.locator(".capture").getByText("Prime").isVisible());
const compare = page.getByRole("button", {
  name: "Details and metadata comparison",
  exact: true,
});
await compare.click();
const originalColumn = page.locator('tbody td[data-label="Original"]');
const inView = async (locator) =>
  locator.evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    const dialog = el.closest("dialog");
    const view = el.closest(".table-wrap").getBoundingClientRect();
    return (
      top >=
        Math.max(
          view.top,
          dialog.querySelector(".dialog-head").getBoundingClientRect().bottom,
        ) &&
      bottom <=
        Math.min(
          view.bottom,
          dialog.querySelector(".dialog-actions").getBoundingClientRect().top,
          innerHeight,
        )
    );
  });
await originalColumn.filter({ hasText: "Fixture" }).waitFor();
assert(
  (await originalColumn.allTextContents()).includes("2021:09:01 12:00:00"),
);
assert.equal((await page.locator(".masked").count()) > 0, true);
assert(await inView(originalColumn.filter({ hasText: "Fixture" })));
await page.getByRole("button", { name: "Reveal private details" }).click();
assert.equal(await page.locator(".masked").count(), 0);
await page.getByRole("button", { name: "Close", exact: true }).click();
await photos.first().setInputFiles("artifacts/edit.png");
await page.locator(".pair img").waitFor();
assert.equal(
  await page.locator(".photo-link strong").innerText(),
  original.name,
);
await page
  .locator(".photo-link")
  .getByText(/Paired/)
  .waitFor();
await compare.click();
assert((await originalColumn.allTextContents()).includes("Prime"));
assert((await page.locator(".masked").count()) > 0);
const captured = originalColumn.filter({ hasText: "2021:09:01 12:00:00" });
assert(await inView(captured));
await page.setViewportSize({ width: 320, height: 568 });
await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
await captured.scrollIntoViewIfNeeded();
assert(
  await page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  ),
  "The paired export bar must fit at 200% text size",
);
assert(
  await inView(captured),
  "The capture date must remain reachable at 200% text size",
);
await page
  .getByRole("button", { name: "Private JSON" })
  .scrollIntoViewIfNeeded();
await page.evaluate(() =>
  document.documentElement.style.removeProperty("font-size"),
);
await page.setViewportSize({ width: 375, height: 812 });
await page.getByRole("button", { name: "Close", exact: true }).click();
assert.deepEqual(uploads, []);
await page.screenshot({ path: "artifacts/pair.png" });
const download = page.waitForEvent("download", { timeout: 90000 });
await page.locator(".primary").click();
await page
  .getByText("Ready to save", { exact: true })
  .first()
  .waitFor({ timeout: 90000 });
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
assert.deepEqual(uploads, []);
await page.getByRole("button", { name: "Original options" }).click();
await page
  .getByRole("button", { name: "Remove original", exact: true })
  .click();
await page.locator(".original-drop").waitFor();
assert.equal(await page.locator(".capture").count(), 0);
await page.getByRole("button", { name: "View metadata", exact: true }).click();
assert.equal(await originalColumn.count(), 0);
assert(!(await page.locator("table").innerText()).includes("Fixture"));
await page.getByRole("button", { name: "Close", exact: true }).click();
const local = page.waitForEvent("download", { timeout: 90000 });
await page.locator(".primary").click();
await page
  .getByText("Ready to save", { exact: true })
  .first()
  .waitFor({ timeout: 90000 });
const file = await local;
const plain = JSON.parse(
  execFileSync("exiftool", ["-j", "-n", await file.path()]),
)[0];
for (const k of [
  "Make",
  "LensModel",
  "DateTimeOriginal",
  "GPSLatitude",
  "GPSLongitude",
])
  assert(!(k in plain));
execFileSync("python", [
  "-c",
  `from PIL import Image
import sys
a,b=[Image.open(f) for f in sys.argv[1:]]
assert a.size==b.size==(4608,3072)
assert a.convert("RGBA").tobytes()==b.convert("RGBA").tobytes()`,
  await result.path(),
  await file.path(),
]);
assert.deepEqual(uploads, []);
await photos.last().setInputFiles(original);
await page.getByText(/Includes precise/).waitFor();
await page.locator(".primary:enabled").waitFor();
assert.equal(await page.locator(".over").count(), 0);
assert.deepEqual(errors, []);
console.log(
  "Original-first HEIC preview, fresh pairing, 3× export, GPS, no leakage and equal decoded pixels passed",
);
await browser.close();
