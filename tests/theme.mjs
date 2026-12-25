import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
fs.mkdirSync("artifacts", { recursive: true });
const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
const base = process.env.BASE || "http://localhost:8080";
try {
  const page = await browser.newPage({
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(12000);
  await page.goto(base);
  await page.waitForSelector("[data-theme=Dark]");
  await page.evaluate(() => document.fonts.ready);
  async function clearance(label) {
    const size = await page
      .getByLabel(label, { exact: true })
      .evaluate((el) => {
        const ctx = document.createElement("canvas").getContext("2d");
        const css = getComputedStyle(el);
        ctx.font = css.fontWeight + " " + css.fontSize + " " + css.fontFamily;
        const widest = Math.max(
          ...Array.from(
            el.options,
            (option) => ctx.measureText(option.text).width,
          ),
        );
        const arrow = el.nextElementSibling.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return {
          inset: box.right - arrow.right,
          gap: arrow.left - box.left - parseFloat(css.paddingLeft) - widest,
          room:
            el.clientWidth -
            parseFloat(css.paddingRight) -
            parseFloat(css.paddingLeft) -
            widest,
        };
      });
    console.log(label, size);
    assert(size.inset >= 12);
    assert(size.gap >= 10);
    assert(size.room >= 0);
  }
  const button = (label) =>
    page.getByRole("button", { name: label, exact: true });
  for (const width of [1366, 1024, 820, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 850 });
    if ([1366, 375].includes(width))
      await page.screenshot({
        path: "artifacts/dark-" + width + ".png",
        fullPage: true,
      });
    await clearance("Output format");
    const colors = await page.evaluate(() => [
      getComputedStyle(
        document.querySelector(innerWidth > 820 ? ".primary" : ".choose"),
      ).backgroundColor,
      getComputedStyle(document.querySelector(".site-header")).backgroundColor,
      getComputedStyle(document.documentElement).backgroundColor,
    ]);
    assert.deepEqual(colors, [
      "rgb(166, 107, 255)",
      "rgb(20, 17, 29)",
      "rgb(13, 11, 20)",
    ]);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await button("Settings").click();
    await clearance("Theme");
    await button("Done").click();
  }
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(
      () => (document.documentElement.style.fontSize = "200%"),
    );
    await clearance("Output format");
    await button("Settings").click();
    await clearance("Theme");
    await button("Done").click();
  }
  await page.evaluate(() =>
    document.documentElement.style.removeProperty("font-size"),
  );
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.waitForSelector("[data-theme=Light]");
  await page.waitForFunction(
    () =>
      getComputedStyle(
        document.querySelector(innerWidth > 820 ? ".primary" : ".choose"),
      ).backgroundColor === "rgb(193, 239, 102)",
  );
  assert.equal(
    await page
      .locator(".choose")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(193, 239, 102)",
  );
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await page.reload();
  await page.waitForSelector("[data-theme=Dark]");
  await button("Settings").click();
  await page.getByLabel("Theme", { exact: true }).selectOption("Light");
  await page.waitForSelector("[data-theme=Light]");
  await button("Reset defaults").click();
  assert.equal(
    await page.getByLabel("Theme", { exact: true }).inputValue(),
    "System",
  );
  await button("Done").click();
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.waitForSelector("[data-theme=Dark]");
} finally {
  await browser.close();
}
