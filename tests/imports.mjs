import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, webkit } from "playwright";

const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
const base = process.env.BASE || "http://localhost:8080";
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  const pickerModes = [];
  page.on("filechooser", (picker) => pickerModes.push(picker.isMultiple()));
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...rest) {
      if (message.file?.name === window.waitForPhoto && window.waitForPhoto) {
        window.waitForPhoto = undefined;
        window.releasePhoto = () => {
          delete window.releasePhoto;
          send.call(this, message, ...rest);
        };
      } else send.call(this, message, ...rest);
    };
  });
  const img = (name, subject = "cover") => ({
    name: name + ".jpg",
    mimeType: "image/jpeg",
    buffer: readFileSync("public/samples/" + subject + ".jpg"),
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const edits = page.getByLabel("Edited photos", { exact: true });
  const originals = page.getByLabel("Original photos", { exact: true });
  const choosePhoto = async (
    file,
    open = () => page.locator(".choose").click(),
  ) => {
    const [picker] = await Promise.all([
      page.waitForEvent("filechooser"),
      open(),
    ]);
    assert.equal(
      await picker.element().getAttribute("aria-label"),
      "Edited photos",
    );
    await picker.setFiles(file);
    await page.locator(".pair img").first().waitFor();
  };
  const current = page.locator(".photo-link").filter({ hasText: "Paired" });
  const ready = page.locator(".action .primary:enabled");
  await page.goto(base);
  await originals.setInputFiles(img("camera", "lagoon"));
  await page
    .locator(".first-original")
    .getByText(/Original ready/)
    .waitFor();
  await choosePhoto(img("first-edit"));
  await current.waitFor();
  await button("Photo options").click();
  await button("Remove photo").click();
  await page.locator(".choose").waitFor();
  await choosePhoto(img("unrelated", "blue-hour"), () =>
    page.keyboard.press("o"),
  );
  await ready.waitFor();
  assert.deepEqual(pickerModes, [true, true]);
  assert.equal(
    await current.count(),
    0,
    "A general picker must not reuse an earlier edit’s camera file",
  );
  await button("View metadata").click();
  assert.equal(
    await page.locator("dialog").getByText("Original", { exact: true }).count(),
    0,
  );
  await button("Close").click();
  await button("Clear all").click();
  console.log(
    "Original-first pairing and no old source after removing the last edit and opening a new file passed",
  );
  const hold = async (name) =>
    page.evaluate((name) => (window.waitForPhoto = name), name + ".jpg");
  const release = async () => page.evaluate(() => window.releasePhoto());
  const bar = page.getByRole("progressbar", { name: "Reading photos" });
  const waitForProgress = async (done, total) => {
    await page.waitForFunction(() => !!window.releasePhoto);
    await bar.waitFor();
    assert.equal(await bar.getAttribute("aria-valuenow"), String(done));
    assert.equal(await bar.getAttribute("aria-valuemax"), String(total));
    assert(await button("Stop reading").isVisible());
  };
  await hold("b_edited");
  await edits.setInputFiles([
    img("a_edited"),
    img("b_edited", "lagoon"),
    img("c_edited", "blue-hour"),
  ]);
  await waitForProgress(1, 3);
  await page.keyboard.press("Escape");
  await bar.waitFor({ state: "detached" });
  await release();
  await ready.waitFor();
  assert.equal(
    await page.locator(".file-name strong").textContent(),
    "a_edited.jpg",
  );
  assert.equal(await page.locator(".strip .item").count(), 0);
  await button("Undo").click();
  await page.locator(".strip .item").last().waitFor();
  await ready.waitFor();
  assert.equal(await page.locator(".strip .item").count(), 3);
  await hold("b");
  await originals.setInputFiles([
    img("a"),
    img("b", "lagoon"),
    img("c", "blue-hour"),
  ]);
  await waitForProgress(4, 6);
  await button("Stop reading").click();
  await release();
  await ready.waitFor();
  assert.equal(await page.locator(".strip .item").count(), 3);
  assert.equal(
    await page.locator(".strip .item[aria-label*=Paired]").count(),
    1,
  );
  await button("Undo").click();
  await ready.waitFor();
  assert.equal(
    await page.locator(".strip .item[aria-label*=Paired]").count(),
    3,
  );
  await button("Original options").click();
  await button("Remove all originals").click();
  assert.equal(
    await page.locator(".strip .item[aria-label*=Paired]").count(),
    0,
  );
  await button("Undo").click();
  assert.equal(
    await page.locator(".strip .item[aria-label*=Paired]").count(),
    3,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Inspection progress, interrupted edits and originals, late replies, resume, bulk unpair and undo passed",
  );
} finally {
  await browser.close();
}
