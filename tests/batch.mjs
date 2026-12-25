import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { readFileSync } from "node:fs";

const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
const base = process.env.BASE || "http://localhost:8080";
const photo = (name, subject = "cover") => ({
  name: name + ".jpg",
  mimeType: "image/jpeg",
  buffer: readFileSync("public/samples/" + subject + ".jpg"),
});
const edits = Array.from({ length: 6 }, (_, i) =>
  photo("Test " + (i + 1), i % 2 ? "lagoon" : "cover"),
);
edits.push(photo("Café " + "b".repeat(130)));
const invalid = {
  name: "Broken.jpg",
  mimeType: "image/jpeg",
  buffer: Buffer.from([0, 1, 2, 3]),
};
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("searchbox");
  const items = dialog.locator(".list-choice");
  const assertWidth = async () =>
    assert(
      await dialog.evaluate((el) =>
        [
          el,
          ...el.querySelectorAll(".dialog-body,.library-row,.list-choice"),
        ].every((b) => b.scrollWidth <= b.clientWidth + 1),
      ),
    );
  const view = async () => {
    await page.locator(".batch-toolbar button").first().click();
    await dialog.waitFor();
  };
  await page.goto(base);
  await btn("1×").click();
  await page
    .getByLabel("Edited photos", { exact: true })
    .setInputFiles([...edits, invalid]);
  await btn("Process 7 photos").waitFor();
  await view();
  await assertWidth();
  await btn("Issues").click();
  assert.equal(await items.count(), 1);
  assert.match(await items.innerText(), /Broken.jpg/);
  await btn("All").click();
  await search.fill("cafe\u0301");
  assert.equal(await items.count(), 1);
  await search.fill("nothing matches");
  await btn("Show all photos").click();
  assert.equal(await items.count(), 8);
  await btn("Done").click();
  await btn("Process 7 photos").click();
  await btn("Download ZIP").waitFor();
  await view();
  await assertWidth();
  await search.fill("test 4");
  const event = page.waitForEvent("download");
  await btn("Save Test 4_optimized.jpg").click();
  const saved = await event;
  assert.deepEqual(readFileSync(await saved.path()), edits[3].buffer);
  assert.equal(await items.count(), 1);
  assert.match(await items.innerText(), /Save requested/);
  await btn("Done").click();
  await page
    .getByLabel("Original photos", { exact: true })
    .setInputFiles([
      photo("Test 1"),
      ...Array.from({ length: 7 }, (_, i) =>
        photo("Original " + i, "blue-hour"),
      ),
    ]);
  await page.locator(".photo-link").filter({ hasText: "Paired" }).waitFor();
  await view();
  await btn("Unpaired").click();
  assert.equal(await items.count(), 7);
  await search.fill("Test 5");
  await items.click();
  assert.equal(
    await page.locator(".file-name strong").textContent(),
    "Test 5.jpg",
  );
  await page.locator(".library-heading").click();
  await assertWidth();
  await btn("Available").click();
  assert.equal(await items.count(), 7);
  await search.fill("Original 6");
  await items.click();
  await page.locator(".photo-link").getByText("Original 6.jpg").waitFor();
  await view();
  await search.fill("original 6");
  assert.equal(await items.count(), 1);
  assert.match(await items.innerText(), /Test 5.jpg/);
  assert.deepEqual(errors, []);
  console.log(
    "Search, filters, long names, direct byte-preserving saves and manual source selection passed",
  );
} finally {
  await browser.close();
}
