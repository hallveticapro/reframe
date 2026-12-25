import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const launch = process.env.WEBKIT ? webkit : chromium;
const base = process.env.BASE || "http://localhost:8080";
const browser = await launch.launch();
try {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [640, 360],
    [667, 375],
    [736, 414],
    [812, 375],
    [844, 390],
    [932, 430],
    [1024, 600],
    [1024, 768],
    [1180, 820],
  ]) {
    const mobile = width <= 820 || height <= 550;
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: "reduce",
      colorScheme: width === 390 ? "light" : "dark",
    });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(10000);
    await page.goto(base);
    const btn = (name) => page.getByRole("button", { name, exact: true });
    await btn("Choose photos").waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const selector of [".choose", ".sample", ".original-drop"]) {
      const target = await page.locator(selector).boundingBox();
      assert(
        target.y >= 0 &&
          target.x >= 0 &&
          target.x + target.width <= width + 1 &&
          target.y + target.height <= height + 1 &&
          target.height >= 44,
        width + "×" + height + " " + selector + " " + JSON.stringify(target),
      );
    }
    const originals = page.getByLabel("Original photos");
    await originals.setInputFiles("public/samples/cover.jpg");
    await page.locator(".capture").waitFor();
    const picker = await btn("Choose matching edit").boundingBox();
    assert(
      picker.y + picker.height <= height + 1,
      width + "×" + height + " original first " + JSON.stringify(picker),
    );
    const header = await page.locator(".section-title").boundingBox();
    assert(
      header.height < 54,
      width + "×" + height + " original header " + JSON.stringify(header),
    );
    await originals.setInputFiles("public/samples/lagoon.jpg");
    await page
      .getByLabel("Edited photos")
      .setInputFiles("public/samples/cover.jpg");
    await page.locator(".photo-link").filter({ hasText: "Paired" }).waitFor();
    await page.locator(".pair img").waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (mobile) {
      const visible = await page.evaluate(() => {
        const button = document
          .querySelector("#dock .primary")
          ?.getBoundingClientRect();
        const picture = document
          .querySelector(".pair img")
          .getBoundingClientRect();
        return {
          action:
            !!button && button.top >= 0 && button.bottom <= innerHeight + 1,
          image:
            picture.bottom <=
            document.getElementById("dock").getBoundingClientRect().top + 1,
          bottom: Math.round(
            document.getElementById("dock").getBoundingClientRect().bottom -
              innerHeight,
          ),
          overflow: document.getElementById("root").scrollWidth - innerWidth,
        };
      });
      assert.deepEqual(
        visible,
        { action: true, image: true, overflow: 0, bottom: 0 },
        `${width}×${height}`,
      );
      const frame = page.locator(".picture");
      const before = await frame.boundingBox();
      await btn("Full view").click();
      await page.locator(".full-view .pair img").first().waitFor();
      const expanded = await frame.boundingBox();
      assert(
        expanded.height > before.height,
        JSON.stringify({ width, before, expanded }),
      );
      assert(
        expanded.height >= height * 0.6,
        JSON.stringify({ width, expanded }),
      );
      await btn("Exit full view").click();
      await page.locator("dialog.full-view").waitFor({ state: "detached" });
    }
    const row = await page.locator(".section-title").evaluate((el) => {
      const b = el.getBoundingClientRect();
      return { width: el.scrollWidth, room: el.clientWidth, height: b.height };
    });
    assert(
      row.width <= row.room + 1 && row.height < 54,
      JSON.stringify([width, row]),
    );
    const menu = page.locator(".menu");
    const verifyMenu = async (label) => {
      await btn(label).click();
      await menu.waitFor();
      const result = await menu.evaluate((el) => {
        const box = el.getBoundingClientRect(),
          dock = document.getElementById("dock").getBoundingClientRect();
        return {
          x: box.x,
          y: box.y,
          gap: innerWidth - box.right,
          space: (dock.height ? dock.top : innerHeight) - box.bottom,
        };
      });
      assert(
        result.x >= 4 && result.y >= 0 && result.gap >= 4 && result.space >= -1,
        JSON.stringify([width, label, result]),
      );
      if (width <= 600 && label === "Tools")
        assert(Math.abs(result.gap - result.x) < 1);
    };
    await verifyMenu("Tools");
    if (width === 320) {
      await menu
        .getByRole("button", { name: "Help and shortcuts", exact: true })
        .click();
      await page.getByRole("dialog", { name: "Using Reframe" }).waitFor();
      await btn("Close").click();
      await verifyMenu("Tools");
    }
    await menu.getByRole("button", { name: /Inspect Read/ }).click();
    await page.getByRole("heading", { name: "Inspect", exact: true }).waitFor();
    await page
      .locator(".original-section")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await verifyMenu("Original options");
    await page.keyboard.press("Escape");
    assert.equal(await menu.count(), 0);
    await page
      .locator(".photo-bar")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await verifyMenu("Photo options");
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      width + "×" + height,
      "Tools, Help, library header and file menus passed",
    );
  }
  if (!process.env.WEBKIT) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const cdp = await page.context().newCDPSession(page);
    await page.goto(base);
    await page
      .getByLabel("Edited photos")
      .setInputFiles("public/samples/alpenglow.jpg");
    await page.locator(".pair img").waitFor();
    const before = await page.locator(".pair").boundingBox();
    const viewport = await page.locator(".viewport").boundingBox();
    const gesture = (type, len) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: len
          ? [-1, 1].map((dir, id) => ({
              id,
              x: viewport.x + viewport.width / 2 + dir * len,
              y: viewport.y + viewport.height / 2,
            }))
          : [],
      });
    await gesture("touchStart", 38);
    for (const width of [45, 55, 65, 75, 95]) await gesture("touchMove", width);
    await gesture("touchEnd");
    await page.waitForFunction(
      (w) => document.querySelector(".pair").offsetWidth > w,
      before.width * 1.4,
      { timeout: 5000 },
    );
    assert.equal(await page.evaluate(() => visualViewport.scale), 1);
    await page.getByRole("button", { name: "Fit photo", exact: true }).click();
    await page.locator(".viewport").dispatchEvent("wheel", {
      ctrlKey: true,
      deltaY: -70,
      bubbles: true,
      cancelable: true,
    });
    await page.waitForFunction(
      (w) => document.querySelector(".pair").offsetWidth > w,
      before.width * 1.4,
      { timeout: 5000 },
    );
    console.log("Two-finger preview pinch and trackpad zoom passed");
  }
} finally {
  await browser.close();
}
