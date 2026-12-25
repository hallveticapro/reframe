import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
fs.mkdirSync("artifacts", { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ colorScheme: "dark" });
await page.goto(process.env.BASE || "http://localhost:8080");
await page.waitForSelector("[data-theme=Dark]");
for (const width of [1366, 375]) {
  await page.setViewportSize({ width, height: 850 });
  await page.screenshot({ path: "artifacts/dark-" + width + ".png" });
  const sizes = await page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    return Array.from(
      document.querySelectorAll("nav select, .card label select"),
    ).map((el) => {
      const css = getComputedStyle(el);
      ctx.font = css.font;
      const text = Math.max(
        ...Array.from(el.options, (o) => ctx.measureText(o.text).width),
      );
      return [
        el.clientWidth - parseFloat(css.paddingLeft) - text,
        css.backgroundPosition,
      ];
    });
  });
  console.log(width, sizes);
  for (const [room, pos] of sizes) {
    assert(room >= 31);
    assert.match(pos, /13px/);
  }
  assert.equal(
    await page
      .locator(".primary")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(166, 107, 255)",
  );
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
}
await page.getByText("Settings", { exact: true }).first().click();
await page.getByLabel("Theme").selectOption("Light");
assert.equal(
  await page
    .locator(".primary")
    .evaluate((el) => getComputedStyle(el).backgroundColor),
  "rgb(193, 239, 102)",
);
await browser.close();
