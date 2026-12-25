import { chromium } from "playwright";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import fs from "node:fs";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage();
const base = process.env.BASE || "http://localhost:8080";
await page.goto(base);
const files = page.locator("input[type=file]").first();
const file = async (name) => ({
  name,
  mimeType: "image/png",
  buffer: Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 51;
      c.height = 33;
      const x = c.getContext("2d");
      x.fillStyle = "white";
      x.fillRect(10, 0, 22, 33);
      return c.toDataURL().split(",")[1];
    }),
    "base64",
  ),
});
const action = page.locator(".primary");
await files.setInputFiles(await file("one.png"));
await action.click();
await page.evaluate(() => document.querySelector(".primary").click());
await page.getByText("Cancelled", { exact: true }).first().waitFor();
await page.reload();
await page.evaluate(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (name, ...args) {
    return name === "webgl" ? null : get.call(this, name, ...args);
  };
});
await files.setInputFiles(await file("one.png"));
await action.click();
await page
  .getByText(/WebGL unavailable/)
  .first()
  .waitFor();
assert.equal(await page.locator(".over").count(), 0);
await page.reload();
await files.setInputFiles([
  await file("one.png"),
  await file("one.png"),
  {
    name: "invalid.png",
    buffer: Buffer.from("not an image"),
    mimeType: "image/png",
  },
]);
await page
  .locator("input[type=file]")
  .last()
  .setInputFiles(await file("renamed.png"));
await page.getByText("Confirm pair").waitFor();
assert.equal(await page.getByLabel("Pair original").inputValue(), "");
await page.getByText("Remove originals").click();
await action.click();
const zip = page.waitForEvent("download");
await page.getByText("Download ZIP").click();
const names = Object.keys(
  unzipSync(fs.readFileSync(await (await zip).path())),
).sort();
assert.deepEqual(names, ["one_optimized-2.png", "one_optimized.png"]);
await page.getByText("Clear all").click();
await page
  .locator("input[type=file]")
  .last()
  .setInputFiles(await file("original.png"));
assert(await action.isDisabled());
await page.getByText("Remove originals").click();
await files.setInputFiles(await file("edited.png"));
await page
  .locator("input[type=file]")
  .last()
  .setInputFiles(await file("original.png"));
await page.route("**/api/restore", (route) => route.abort());
await action.click();
await page.getByText("Save without original data").waitFor();
await browser.close();
