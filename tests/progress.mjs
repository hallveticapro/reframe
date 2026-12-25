import { chromium, webkit } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import assert from "node:assert/strict";

const base = process.env.BASE || "http://localhost:8080";
const browser = await (process.env.WEBKIT ? webkit : chromium).launch(
  process.env.WEBKIT ? {} : { args: ["--enable-unsafe-swiftshader"] },
);
const original = {
  name: "IMG_0001.jpg",
  mimeType: "image/jpeg",
  buffer: execFileSync("exiftool", [
    "-Make=Test",
    "-Model=Camera 01",
    "-DateTimeOriginal=2024:01:01 04:05:06",
    "-o",
    "-",
    "public/samples/blue-hour.jpg",
  ]),
};
const edit = "public/samples/cover.jpg";
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(25000);
  const downloads = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    window.renders = 0;
    window.observed = [];
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.scale && ++window.renders === window.pauseAt) {
        window.resumeRender = () => send.call(this, message, ...args);
      } else send.call(this, message, ...args);
    };
    const load = window.fetch;
    window.requestsForTools = 0;
    window.fetch = async (...args) => {
      if (String(args[0]).endsWith(".wasm")) window.requestsForTools++;
      const response = await load(...args);
      if (!response.url.endsWith(".wasm") || !window.holdEngine)
        return response;
      const bytes = new Uint8Array(await response.arrayBuffer());
      return new Response(
        new ReadableStream({
          start(stream) {
            window.toolStreamStarted = true;
            const cut = Math.floor(bytes.length / 2);
            const timer = setTimeout(
              () => stream.enqueue(bytes.slice(0, cut)),
              200,
            );
            args[1].signal.addEventListener(
              "abort",
              () => {
                window.toolStreamAborted = true;
                clearTimeout(timer);
                stream.error(args[1].signal.reason);
              },
              { once: true },
            );
          },
        }),
        { headers: response.headers },
      );
    };
    new MutationObserver(() => {
      if (
        document.querySelector(
          '[aria-label="Metadata tools download"][aria-valuenow="0"] [data-state="active"]',
        )
      )
        window.waitingForBytes = true;
      const state = document.querySelector(".job [role=status]")?.textContent;
      if (state && window.observed.at(-1) !== state)
        window.observed.push(state);
    }).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const edits = page.getByLabel("Edited photos", { exact: true });
  const sources = page.getByLabel("Original photos", { exact: true });
  const action = page.locator(".action .primary:enabled");
  const bar = page.getByRole("progressbar");
  const cancel = button("Cancel");
  const inView = async (loc) =>
    assert(
      await loc.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return (
          b.height > 0 &&
          b.top >= 0 &&
          b.bottom <= innerHeight + 1 &&
          b.left >= 0 &&
          b.right <= innerWidth + 1
        );
      }),
    );
  const docked = async () => {
    const metrics = await page
      .locator("#dock")
      .evaluate((el) => [
        window.scrollY,
        document.documentElement.scrollHeight - innerHeight,
        Math.round(el.getBoundingClientRect().bottom - innerHeight),
      ]);
    assert.deepEqual(
      metrics,
      [0, 0, 0],
      "The mobile toolbar stays on the viewport edge",
    );
  };
  const download = async (loc) => {
    const pending = page.waitForEvent("download", { timeout: 90000 });
    await loc.click();
    return readFileSync(await (await pending).path());
  };
  await page.goto(base);
  const title = await page.title();
  const canLeave = () =>
    page.evaluate(() =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
  assert(await canLeave());
  await button("1×").click();
  await sources.setInputFiles(original);
  await edits.setInputFiles(edit);
  await button("View metadata").click();
  await page.locator("dialog tbody").first().waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  await docked();
  await page.evaluate(() => (window.holdEngine = true));
  await action.click();
  await page
    .getByRole("progressbar", { name: "Metadata tools download" })
    .waitFor();
  await page.waitForFunction(() => {
    const el = document.querySelector('[role="progressbar"]');
    return (
      el &&
      Number(el.ariaValueNow) > 0 &&
      Math.abs(Number(el.ariaValueNow) * 2 - Number(el.ariaValueMax)) <= 1
    );
  });
  await page.waitForFunction(
    () => document.querySelector(".job time")?.textContent === "0:01",
  );
  assert(await page.evaluate(() => window.waitingForBytes));
  assert.equal(await bar.locator('[data-state="active"]').count(), 0);
  await docked();
  await inView(bar);
  await inView(cancel);
  assert.equal(
    await cancel.evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(
    await bar
      .locator("i")
      .evaluate((el) =>
        Math.round(
          (el.getBoundingClientRect().width /
            el.parentElement.getBoundingClientRect().width) *
            100,
        ),
      ),
    50,
  );
  assert(!(await page.title()).includes(original.name));
  assert(!(await canLeave()));
  await cancel.click();
  await page.getByText("Cancelled", { exact: true }).first().waitFor();
  assert.equal(await bar.count(), 0);
  assert.deepEqual(downloads, []);
  assert.equal(await page.title(), title);
  assert(await canLeave());
  assert.equal(
    await action.evaluate((el) => el === document.activeElement),
    true,
  );
  await page.evaluate(() => {
    window.holdEngine = false;
    window.observed = [];
  });
  const result = await download(action);
  await docked();
  assert.equal(
    JSON.parse(execFileSync("exiftool", ["-j", "-"], { input: result }))[0]
      .Model,
    "Camera 01",
  );
  const stages = await page.evaluate(() => window.observed);
  assert.deepEqual(stages, [
    "Loading tools",
    "Reading metadata",
    "Copying metadata",
    "Verifying export",
  ]);
  assert.equal(await page.evaluate(() => window.renders), 0);
  assert.equal(await bar.count(), 0);
  console.log(
    "Measured tool download, elapsed time, cancellation, 1× metadata steps, retry and verified output passed",
  );
  if (!process.env.WEBKIT) {
    await page.reload();
    await page.setViewportSize({ width: 1366, height: 768 });
    await button("2×").click();
    await edits.setInputFiles([edit, "public/samples/lagoon.jpg"]);
    await page.evaluate(() => (window.pauseAt = 2));
    await action.click();
    await page.waitForFunction(() => !!window.resumeRender);
    await page
      .locator(".job")
      .getByText("Photo 2 of 2", { exact: true })
      .waitFor();
    await inView(cancel);
    await inView(bar);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.locator("#dock .job").waitFor();
    await inView(cancel);
    await inView(bar);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator("aside .job").waitFor();
    await inView(cancel);
    await inView(bar);
    assert.equal(await bar.getAttribute("aria-valuenow"), "0");
    assert.equal(await bar.getAttribute("aria-valuemax"), "3");
    assert.equal(await page.locator('.strip [aria-busy="true"]').count(), 1);
    assert.match(
      await page
        .locator('.strip [aria-busy="true"]')
        .getAttribute("aria-label"),
      /lagoon.jpg/,
    );
    await page.keyboard.press("Escape");
    await page.getByText(/Batch cancelled/).waitFor();
    await page.evaluate(() => window.resumeRender());
    await page
      .locator(".strip .item")
      .first()
      .getByText("Ready to save")
      .waitFor();
    assert.equal(downloads.length, 1);
    assert.equal(
      await page.locator(".strip .item").last().getByText("Cancelled").count(),
      1,
    );
    await action.click();
    const zip = unzipSync(await download(button("Download ZIP")));
    assert.deepEqual(Object.keys(zip).sort(), [
      "cover_optimized.png",
      "lagoon_optimized.png",
    ]);
    assert.equal(await page.evaluate(() => window.renders), 3);
    assert.equal(await page.evaluate(() => window.requestsForTools), 0);
    assert.equal(downloads.length, 2);
    assert.equal(await bar.count(), 0);
    assert.equal(await page.title(), title);
    console.log(
      "Active batch row, keyboard cancellation, ignored late render, completed-file retention and retry-only ZIP passed",
    );
    await page.reload();
    await sources.setInputFiles(original);
    await edits.setInputFiles(edit);
    await action.waitFor();
    assert.equal(await page.evaluate(() => window.requestsForTools), 0);
    await page.evaluate(() => {
      window.pauseAt = 1;
      window.holdEngine = true;
    });
    await action.click();
    await page.waitForFunction(
      () => window.resumeRender && window.toolStreamStarted,
    );
    assert.match(await bar.getAttribute("aria-valuetext"), /Rendering photo/);
    await cancel.click();
    await page.waitForFunction(() => window.toolStreamAborted);
    await page.getByText("Cancelled", { exact: true }).first().waitFor();
    assert.equal(downloads.length, 2);
    await page.evaluate(() => {
      window.holdEngine = false;
      window.resumeRender();
    });
    const retried = await download(action);
    assert.equal(await page.evaluate(() => window.requestsForTools), 2);
    assert.equal(downloads.length, 3);
    assert.equal(
      JSON.parse(execFileSync("exiftool", ["-j", "-"], { input: retried }))[0]
        .Model,
      "Camera 01",
    );
    console.log(
      "Parallel tool loading, joint cancellation, late response isolation and paired retry passed",
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
