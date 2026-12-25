import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";

const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
const base = process.env.BASE || "http://localhost:8080";
try {
  const p = await browser.newPage({
    viewport: { width: 1240, height: 780 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(8000);
  const errors = [];
  const pickers = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("filechooser", (f) => pickers.push(f));
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const key = (key) => p.keyboard.press(key);
  const focused = async (label) =>
    assert.ok(
      await p
        .locator(":focus")
        .evaluate(
          (el, pattern) =>
            new RegExp(pattern).test(
              el.getAttribute("aria-label") || el.textContent,
            ),
          label,
        ),
      label,
    );
  await p.goto(base);
  await btn("Tools").focus();
  await key("ArrowDown");
  await focused("Finish photos");
  await key("End");
  await focused("Inspect");
  await key("ArrowDown");
  await focused("Finish photos");
  await key("ArrowUp");
  await focused("Inspect");
  await key("Home");
  await key("ArrowDown");
  await focused("Upscale only");
  await key("Escape");
  await focused("Tools");
  await key("ArrowUp");
  await focused("Inspect");
  await key("Escape");
  await btn("Settings").click();
  const shortcuts = p.getByRole("switch", { name: "Single-key shortcuts" });
  assert.equal(await shortcuts.isChecked(), true);
  await shortcuts.click();
  await btn("Done").click();
  await p.reload();
  await btn("Settings").click();
  assert.equal(await shortcuts.isChecked(), false);
  await key("Escape");
  const inputs = p.getByLabel("Edited photos", { exact: true });
  await inputs.setInputFiles([
    "public/samples/cover.jpg",
    "public/samples/lagoon.jpg",
  ]);
  await p.locator(".pair img").first().waitFor();
  const filename = p.locator(".file-name strong");
  await filename.filter({ hasText: "cover.jpg" }).waitFor();
  const zoom = await p.locator(".zoom-tools").innerText();
  for (const char of ["f", "m", "?", "o", "1", "=", "-"]) await key(char);
  assert.equal(await p.locator("dialog[open]").count(), 0);
  assert.equal(pickers.length, 0);
  assert.equal(await p.locator(".zoom-tools").innerText(), zoom);
  await key("ArrowRight");
  await filename.filter({ hasText: "lagoon.jpg" }).waitFor();
  await btn("Clear all").click();
  await btn("Settings").click();
  await shortcuts.click();
  await btn("Done").click();
  await btn("Undo").click();
  await filename.filter({ hasText: "lagoon.jpg" }).waitFor();
  await btn("Settings").click();
  assert.equal(
    await shortcuts.isChecked(),
    true,
    "Undo must preserve input preferences",
  );
  await key("Escape");
  await btn("Photo options").focus();
  await key("ArrowDown");
  await focused("Replace edit");
  await key("f");
  assert.equal(await p.locator("dialog[open]").count(), 0);
  await key("Escape");
  await focused("Photo options");
  await p.evaluate(() =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "m",
        isComposing: true,
        bubbles: true,
      }),
    ),
  );
  assert.equal(await p.locator("dialog[open]").count(), 0);
  await key("m");
  const dialog = p.getByRole("dialog", { name: "Metadata comparison" });
  await dialog.waitFor();
  const search = p.getByRole("searchbox", { name: "Search metadata" });
  await search.pressSequentially("foom");
  assert.equal(await search.inputValue(), "foom");
  await btn("Done").click();
  await key("f");
  await p.locator(".full-view").waitFor();
  await key("Escape");
  await p.locator(".full-view").waitFor({ state: "detached" });
  await p.setViewportSize({ width: 320, height: 568 });
  await btn("Tools").focus();
  await key("ArrowUp");
  await focused("Help and shortcuts");
  await key("Enter");
  await p.getByRole("dialog", { name: "Using Reframe" }).waitFor();
  await key("Escape");
  await focused("Tools");
  assert.deepEqual(errors, []);
  console.log(
    "Menu navigation, shortcut preferences, assistive input, search isolation, full view and dialog focus passed",
  );
} finally {
  await browser.close();
}
