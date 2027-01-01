import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";

const browser = await (process.env.WEBKIT ? webkit : chromium).launch(
  process.env.WEBKIT ? {} : { args: ["--enable-unsafe-swiftshader"] },
);
const base = process.env.BASE || "http://localhost:8080";
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
    colorScheme: "dark",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto(base);
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const inject = async (name, event, selector) => {
    const bytes = fs.readFileSync("public/samples/" + name).toString("base64");
    await page.evaluate(
      ({ bytes, name, event, selector }) => {
        const f = new File(
          [Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))],
          name,
          { type: "image/jpeg" },
        );
        const files = new DataTransfer();
        files.items.add(f);
        const el = document.querySelector(selector);
        if (event === "drop") {
          for (const kind of ["dragenter", "dragover", "drop"])
            el.dispatchEvent(
              new DragEvent(kind, {
                dataTransfer: files,
                bubbles: true,
                cancelable: true,
              }),
            );
        } else {
          const e = new Event("paste", { bubbles: true, cancelable: true });
          Object.defineProperty(e, "clipboardData", { value: files });
          el.dispatchEvent(e);
        }
      },
      { bytes, name, event, selector },
    );
  };
  const chooser = page.waitForEvent("filechooser");
  await page.locator(".empty h2").click();
  assert((await chooser).isMultiple());
  await (await chooser).setFiles([]);
  await inject("cover.jpg", "drop", ".stage");
  await page.locator(".pair img").waitFor();
  await inject("blue-hour.jpg", "paste", "body");
  await page.locator(".strip .item").last().waitFor();
  await page.keyboard.press("ArrowLeft");
  assert.equal(
    await page.locator(".file-name strong").textContent(),
    "cover.jpg",
  );
  await page.keyboard.press("ArrowRight");
  assert.equal(
    await page.locator(".file-name strong").textContent(),
    "blue-hour.jpg",
  );
  await page.keyboard.press("m");
  await page.getByRole("dialog").waitFor();
  await page.getByRole("searchbox").fill("dimensions");
  await page
    .getByRole("rowheader", { name: "Dimensions", exact: true })
    .waitFor();
  assert.equal(await page.locator("tbody td").count(), 1);
  await page.keyboard.press("Escape");
  if (await page.locator("dialog[open]").count())
    await page.keyboard.press("Escape");
  await btn("Photo options").click();
  await btn("Remove photo").click();
  await page.locator(".strip").waitFor({ state: "detached" });
  assert.equal(
    await page.locator(".file-name strong").textContent(),
    "cover.jpg",
  );
  await btn("Undo").click();
  await page.locator(".strip .item").last().waitFor();
  await btn("Clear all").click();
  await btn("Try a sample").click();
  await page
    .locator(".file-name strong")
    .filter({ hasText: "Alpenglow.jpg" })
    .waitFor();
  await btn("2×").click();
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    window.outputs = new Map();
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      window.outputs.set(url, blob);
      return url;
    };
  });
  const save = page.waitForEvent("download", { timeout: 45000 });
  await page.locator(".primary").click();
  const output = await save;
  assert.equal(output.suggestedFilename(), "Alpenglow_optimized.png");
  const photo = page.getByRole("img", { name: "Upscaled photo" });
  const checkOutput = async () => {
    await photo.evaluate((img) => img.decode());
    const image = await photo.boundingBox();
    const button = await btn("Save image").boundingBox();
    const footer = await page.locator("footer").boundingBox();
    assert(image.height > 0 && image.y + image.height <= button.y);
    assert(button.y + button.height <= footer.y);
    assert.equal(await photo.evaluate((img) => img.naturalWidth), 2400);
  };
  await checkOutput();
  const preview = await photo.evaluate(async (img) => {
    const blob = window.outputs.get(img.src);
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(blob);
    });
  });
  assert.equal(preview, fs.readFileSync(await output.path(), "base64"));
  const divider = page.getByRole("slider", { name: "Comparison" });
  await divider.waitFor();
  const value = async () => Number(await divider.getAttribute("aria-valuenow"));
  assert.equal(await value(), 50);
  await divider.focus();
  await page.keyboard.press("Shift+ArrowRight");
  assert.equal(await value(), 60);
  await page.keyboard.press("Home");
  assert.equal(await value(), 0);
  await page.keyboard.press("End");
  assert.equal(await value(), 100);
  const pic = await page.locator(".pair").boundingBox();
  await page.mouse.move(pic.x + pic.width - 3, pic.y + pic.height / 2);
  await page.mouse.down();
  await page.mouse.move(pic.x + 0.24 * pic.width, pic.y + pic.height / 2, {
    steps: 6,
  });
  await page.mouse.up();
  assert(Math.abs((await value()) - 24) <= 1);
  await page.keyboard.press("1");
  const pair = page.locator(".pair");
  await page.waitForFunction(
    () => document.querySelector(".pair").offsetWidth === 2400,
  );
  const before = await pair.boundingBox();
  await page.locator(".viewport").focus();
  await page.keyboard.press("ArrowLeft");
  const after = await pair.boundingBox();
  assert(after.x > before.x);
  const layers = await pair.locator("img").evaluateAll((imgs) =>
    imgs.map((el) => {
      const b = el.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height];
    }),
  );
  assert.deepEqual(layers[0], layers[1]);
  await btn("Finished").click();
  assert.equal(await divider.count(), 0);
  await btn("Edited").click();
  assert.equal(await btn("Edited").getAttribute("aria-pressed"), "true");
  await btn("Split").click();
  await page.keyboard.press("0");
  await page.keyboard.press("f");
  await page.locator("dialog.full-view[open]").waitFor();
  await page.setViewportSize({ width: 375, height: 670 });
  await page.waitForFunction(
    () => document.querySelector(".pair").offsetWidth < 375,
  );
  assert.equal(await value(), 24);
  await page.keyboard.press("Escape");
  await page.locator("dialog.full-view").waitFor({ state: "detached" });
  await checkOutput();
  const second = page.waitForEvent("download");
  await btn("Save image").click();
  assert.equal(fs.readFileSync(await (await second).path(), "base64"), preview);
  await page.locator(".edit-settings").click();
  await btn("3×").click();
  assert.equal(await photo.count(), 0);
  assert.equal(await page.locator(".over").count(), 0);
  await btn("Undo").click();
  assert.equal(await page.locator(".over").count(), 1);
  assert.deepEqual(errors, []);
  console.log(
    "Picker, drop, paste, search, sample, navigation, split drag, synchronized zoom, keyboard pan, full view and Undo passed",
  );
} finally {
  await browser.close();
}
