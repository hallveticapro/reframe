import { chromium, webkit } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import { unzipSync } from "fflate";

const browser = await (process.env.WEBKIT ? webkit : chromium).launch({
  args: process.env.WEBKIT ? [] : ["--enable-unsafe-swiftshader"],
});
const base = process.env.BASE || "http://localhost:8080";
const dir = "artifacts/workspace";
fs.mkdirSync(dir, { recursive: true });
execFileSync("python", [
  "-c",
  `import pillow_heif
from PIL import Image
pillow_heif.register_heif_opener()
a=Image.open("public/samples/cover.jpg")
b=Image.open("public/samples/lagoon.jpg")
a.save("${dir}/a.heic")
b.save("${dir}/b.heic")
a.save("${dir}/alpha.jpg")
b.save("${dir}/beta.png")
a.save("${dir}/gamma.webp",lossless=True)
a.resize((4032,3024)).save("${dir}/large.jpg")
for ext in ["jpg","webp","png"]:
    b.save("${dir}/protected."+ext)`,
]);
const exif = (name, ...fields) =>
  execFileSync("exiftool", [
    "-overwrite_original",
    ...fields,
    dir + "/" + name,
  ]);
for (const [name, model] of [
  ["a.heic", "Test A"],
  ["b.heic", "Test B"],
  ["gamma.webp", "Test C"],
]) {
  exif(
    name,
    "-Make=Lab",
    "-Model=" + model,
    "-DateTimeOriginal=2019:01:01 01:02:03",
    "-GPSLatitude=3",
    "-GPSLatitudeRef=N",
    "-GPSLongitude=5",
    "-GPSLongitudeRef=W",
    "-XMP-dc:Creator=Example Photographer",
  );
}
for (const ext of ["jpg", "webp", "png"])
  exif(
    "protected." + ext,
    "-XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture",
  );
const read = (file) =>
  JSON.parse(execFileSync("exiftool", ["-j", "-n", "-"], { input: file }))[0];
const photo = (name, saveAs = name) => ({
  name: saveAs,
  mimeType: "image/" + (name.endsWith(".jpg") ? "jpeg" : name.split(".").pop()),
  buffer: fs.readFileSync(dir + "/" + name),
});
const errors = [],
  requests = [];
try {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  context.on("request", (r) => {
    if (
      new URL(r.url()).protocol.startsWith("http") &&
      new URL(r.url()).origin !== new URL(base).origin
    )
      errors.push("Unexpected external request");
    const url = new URL(r.url());
    if (
      url.protocol.startsWith("http") &&
      (r.method() !== "GET" ||
        url.search ||
        !/^\/(?:assets\/[\w.-]+\.(?:js|wasm|css|woff2)|samples\/[\w.-]+\.jpg|icon.svg|manifest.webmanifest|apple-touch-icon.png|favicon.ico)?$/.test(
          url.pathname,
        ))
    )
      requests.push(url.pathname);
  });
  await page.goto(base);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const edits = page.getByLabel("Edited photos", { exact: true });
  const originals = page.getByLabel("Original photos", { exact: true });
  const action = page.locator(".primary");
  const select = async (el, file) => {
    const picker = page.waitForEvent("filechooser");
    await el.click();
    await (await picker).setFiles(file);
  };
  const download = async (el) => {
    const event = page.waitForEvent("download", { timeout: 90000 });
    await el.click();
    return fs.readFileSync(await (await event).path());
  };
  const expectPaired = async (title) => {
    await page.locator(".photo-link").filter({ hasText: "Paired" }).waitFor();
    assert.equal(await page.locator(".photo-link strong").innerText(), title);
  };
  await button("1×").click();
  await originals.setInputFiles([photo("a.heic"), photo("b.heic")]);
  await page.locator(".photo-link").click();
  await page
    .locator("dialog .list-choice")
    .filter({ hasText: "b.heic" })
    .click();
  await edits.setInputFiles(photo("alpha.jpg"));
  await expectPaired("b.heic");
  await button("Photo options").click();
  await select(button("Replace edit"), photo("beta.png"));
  await expectPaired("b.heic");
  assert.deepEqual(requests, []);
  const changed = read(await download(action));
  assert.equal(changed.Model, "Test B");
  await button("Pixels unchanged").click();
  await page.getByText("Camera model", { exact: true }).waitFor();
  await button("Close").click();
  await button("Clear all").click();
  await edits.setInputFiles([
    photo("alpha.jpg"),
    photo("beta.png"),
    photo("gamma.webp"),
  ]);
  await button("Next photo").click();
  await select(page.locator(".original-drop"), photo("b.heic"));
  await expectPaired("b.heic");
  await button("Previous photo").click();
  await select(
    page
      .locator(".original-section")
      .getByRole("button", { name: "Add original", exact: true }),
    photo("a.heic"),
  );
  await expectPaired("a.heic");
  const location = page.getByRole("switch", { name: "Include location" });
  await location.click();
  assert.equal(await location.isChecked(), false);
  await page.getByText(/1 unpaired copy keeps all metadata/).waitFor();
  await action.click();
  await page.getByText(/all existing metadata, including any GPS/).waitFor();
  assert.equal(requests.length, 0);
  await button("Include unchanged copies").click();
  await button("Download ZIP").waitFor({ timeout: 120000 });
  const guard = () =>
    page.evaluate(
      () =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  assert(await guard());
  await page.getByRole("button", { name: /Export settings/ }).click();
  await button("2×").click();
  await button("Photo options").click();
  await button("Remove photo").click();
  await button("Undo").click();
  await button("Undo").click();
  await button("Download ZIP").waitFor();
  const files = unzipSync(await download(button("Download ZIP")));
  const names = Object.keys(files).sort();
  assert.deepEqual(names, [
    "alpha_optimized.jpg",
    "beta_optimized.png",
    "gamma_optimized.webp",
  ]);
  const [a, b, c] = names.map((n) => read(files[n]));
  assert.equal(a.Model, "Test A");
  assert.equal(b.Model, "Test B");
  assert.equal(a.GPSLongitude, undefined);
  assert.equal(b.GPSLongitude, undefined);
  assert.equal(c.Model, "Test C");
  assert.equal(c.GPSLongitude, -5);
  assert.deepEqual(Buffer.from(files[names[2]]), photo("gamma.webp").buffer);
  assert.equal(await guard(), false);
  assert.deepEqual(requests, []);
  console.log(
    "Original selection, replacement, location warning, mixed batch isolation, export recovery and ZIP contents passed",
  );
  await button("Clear all").click();
  await button("3×").click();
  await edits.setInputFiles([
    photo("alpha.jpg"),
    photo(
      "large.jpg",
      "Very long filename for the device limit test".repeat(3) + ".jpg",
    ),
  ]);
  await action.filter({ hasText: "Use 1× for all photos" }).waitFor();
  assert(await button("3×").isDisabled());
  assert(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.getElementById("root").scrollWidth <= innerWidth,
    ),
  );
  await action.click();
  assert.equal(await button("1×").getAttribute("aria-pressed"), "true");
  await button("Clear all").click();
  for (const format of ["webp", "jpg", "png"]) {
    const source = photo("protected." + format);
    await edits.setInputFiles(source);
    await page.locator(".pair img").first().waitFor();
    assert(await action.isEnabled());
    assert.doesNotMatch(
      await page.locator("main").innerText(),
      /protected photo|possible content credentials/i,
    );
    assert.deepEqual(await download(action), source.buffer);
    await button("View metadata").click();
    await page.getByText("Digital Source Type", { exact: true }).waitFor();
    await button("Close").click();
    await button("Clear all").click();
  }
  console.log(
    "Mobile batch limits and disclosure handling in WebP, PNG and JPEG passed",
  );
  await button("Tools").click();
  await page.getByRole("button", { name: /Clean only/ }).click();
  await edits.setInputFiles(photo("gamma.webp"));
  const cleaned = read(await download(action));
  assert.equal(cleaned.Model, "Test C");
  assert.equal(cleaned.GPSLongitude, undefined);
  assert.equal(cleaned.Creator, "Example Photographer");
  await button("Tools").click();
  await page.getByRole("button", { name: /Inspect Read/ }).click();
  await action.click();
  await page.locator("table").getByText("Example Photographer").waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Private JSON", exact: true })
    .click();
  assert.deepEqual(requests, []);
  const json = JSON.parse(
    await download(page.getByRole("button", { name: /Download edit/ })),
  );
  assert.equal(json.raw["IFD0:Model"], "Test C");
  assert.equal(json.private, true);
  await button("Tools").click();
  await page.getByRole("button", { name: /Restore only/ }).click();
  assert(await action.isDisabled());
  await originals.setInputFiles(photo("a.heic"));
  const restored = read(await download(action));
  assert.equal(restored.Model, "Test A");
  assert.equal(restored.GPSLongitude, undefined);
  assert.equal(restored.MIMEType, "image/webp");
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log(
    "Clean, read-only comparison, private snapshot, WebP credits and Restore only passed",
  );
} finally {
  await browser.close();
}
