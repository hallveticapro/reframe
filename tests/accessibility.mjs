import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const base = process.env.BASE || "http://localhost:8080";
const findings = [];
const errors = [];
fs.mkdirSync("artifacts", { recursive: true });
try {
  for (const [width, colorScheme] of [
    [1366, "dark"],
    [375, "light"],
    [320, "dark"],
  ]) {
    const mobile = width <= 600;
    const context = await browser.newContext({
      viewport: { width, height: mobile ? 812 : 850 },
      bypassCSP: true,
      colorScheme,
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(12000);
    await page.goto(base);
    await page.waitForSelector("h1");
    const button = (name) => page.getByRole("button", { name, exact: true });
    const audit = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      const pageLabel = width + " " + name;
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      for (const v of violations) {
        findings.push([
          pageLabel,
          v.id,
          v.nodes.map((n) => [n.target, n.failureSummary]),
        ]);
      }
      const defects = await page.evaluate(() => {
        const failures = [];
        const width = innerWidth;
        for (const el of document.querySelectorAll(
          "html,body,#root,main,aside,dialog[open],.workspace,.action,.dialog-body,.table-wrap",
        )) {
          if (el.scrollWidth > el.clientWidth + 1)
            failures.push([
              el.className || el.tagName,
              el.scrollWidth,
              el.clientWidth,
            ]);
        }
        for (const el of document.querySelectorAll(
          "button,select,summary,[role=slider],.toggle,.location-setting",
        )) {
          const b = el.getBoundingClientRect();
          if (
            b.width === 0 ||
            b.height === 0 ||
            (el.closest("details:not([open])") && el.tagName !== "SUMMARY")
          )
            continue;
          if ((b.width < 43.9 || b.height < 43.9) && b.width > 0)
            failures.push([
              el.getAttribute("aria-label") || el.textContent.slice(0, 45),
              b.width,
              b.height,
            ]);
          if (!el.closest(".strip") && (b.left < -0.5 || b.right > width + 0.5))
            failures.push(["Outside page", el.className, b.left, b.right]);
        }
        const dock = document.querySelector("#dock>.action");
        if (
          dock &&
          document.querySelector("#root").getBoundingClientRect().bottom >
            dock.getBoundingClientRect().top + 0.5
        )
          failures.push(["Toolbar overlaps the workspace"]);
        if (
          dock &&
          (scrollY !== 0 ||
            Math.abs(dock.getBoundingClientRect().bottom - innerHeight) > 1)
        )
          failures.push(["Toolbar moved away from the viewport edge"]);
        return failures;
      });
      for (const defect of defects)
        findings.push([pageLabel, "geometry", defect]);
      console.log(
        pageLabel,
        violations.length,
        "axe issues,",
        defects.length,
        "layout issues",
      );
    };
    await audit("empty");
    await button("Tools").click();
    await audit("tools");
    await page.keyboard.press("Escape");
    assert(
      await button("Tools").evaluate((el) => el === document.activeElement),
    );
    await button("Settings").click();
    await audit("settings");
    await page.keyboard.press("Escape");
    await page.keyboard.press("?");
    await audit("help");
    await page.keyboard.press("Escape");
    await button("Browser only").click();
    await audit("privacy");
    await page.keyboard.press("Escape");
    const edits = page.getByLabel("Edited photos", { exact: true });
    const originals = page.getByLabel("Original photos", { exact: true });
    await originals.setInputFiles("public/samples/blue-hour.jpg");
    await page.locator(".capture").waitFor();
    await audit("original first");
    await page.locator(".photo-link").click();
    await audit("original library");
    await page.keyboard.press("Escape");
    await button("Clear all").click();
    await audit("undo");
    await edits.setInputFiles("public/samples/cover.jpg");
    await page.locator(".pair img").first().waitFor();
    await audit("photo");
    await page.evaluate(() => {
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...args) {
        if (message.scale)
          window.startRender = () => post.call(this, message, ...args);
        else post.call(this, message, ...args);
      };
    });
    await page.locator(".primary:enabled").click();
    await page.getByRole("progressbar").waitFor();
    await audit("processing");
    await page.evaluate(() => window.startRender());
    await page.locator(".receipt").waitFor();
    await audit("finished");
    await button("View metadata").click();
    await audit("metadata");
    await button("Done").click();
    await page
      .getByLabel("Edited photos", { exact: true })
      .setInputFiles([
        "public/samples/lagoon.jpg",
        "public/samples/blue-hour.jpg",
      ]);
    await page.locator(".strip .item").last().waitFor();
    await audit("batch");
    await edits.setInputFiles([
      "public/samples/cover.jpg",
      "public/samples/lagoon.jpg",
      "public/samples/blue-hour.jpg",
    ]);
    await page.locator(".primary:enabled").waitFor();
    await page.locator(".batch-toolbar button").first().click();
    await audit("batch review");
    await page
      .getByRole("searchbox", { name: "Search filenames" })
      .fill("no matches");
    await audit("empty search");
    await page.keyboard.press("Escape");
    await edits.setInputFiles({
      name: "bad.png",
      mimeType: "image/png",
      buffer: Buffer.from([1, 2, 3]),
    });
    await page.locator(".file-problem").waitFor();
    await audit("invalid photo");
    await context.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(
  "artifacts/accessibility.json",
  JSON.stringify({ errors, findings }, null, 2),
);
for (const f of findings.slice(0, 12))
  console.log(JSON.stringify(f).slice(0, 460));
assert.deepEqual(errors, []);
assert.equal(findings.length, 0);
