import { chromium, webkit } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const base = process.env.BASE || "http://localhost:8080";
const root = new URL(base).origin;
const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
const serial = "SRL-TEST-709";
const marker = "private-fixture";
const input = readFileSync("public/samples/cover.jpg");
const camera = execFileSync(
  "exiftool",
  [
    "-o",
    "-",
    "-Model=Test Camera",
    "-Make=Example",
    "-ExifIFD:DateTimeOriginal=2020:09:01 10:00:00",
    "-XMP-exif:DateTimeOriginal=2010:09:01 10:00:00",
    "-SerialNumber=" + serial,
    "-GPSLatitude=30",
    "-GPSLatitudeRef=N",
    "-GPSLongitude=0",
    "-GPSLongitudeRef=E",
    '-XMP-dc:Description=<img src="/unexpected.png" onerror="window.ran=1">',
    "-XMP-dc:Creator=Private Test",
    "-",
  ],
  { input },
);

try {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  const problems = [];
  ctx.on("request", (request) => {
    const u = new URL(request.url());
    if (!u.protocol.startsWith("http")) return;
    if (
      u.origin !== root ||
      u.search ||
      request.method() !== "GET" ||
      request.postDataBuffer() ||
      !/^\/(?:assets\/[\w.-]+\.(?:js|wasm|css|woff2)|samples\/[\w.-]+\.jpg|icon.svg|manifest.webmanifest|apple-touch-icon.png|favicon.ico)?$/.test(
        u.pathname,
      )
    )
      problems.push("unexpected request");
  });
  p.on("console", (message) => {
    if (message.text().includes(marker) || message.text().includes(serial))
      problems.push("private console output");
  });
  p.on("pageerror", () => problems.push("uncaught browser error"));
  await p.clock.install();
  await p.addInitScript(() => {
    window.liveUrls = new Set();
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      window.liveUrls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      window.liveUrls.delete(url);
      return revoke(url);
    };
  });
  const btn = (name) => p.getByRole("button", { name, exact: true });
  async function stores() {
    const records = await p.evaluate(async () => ({
      preferences: Object.entries(localStorage),
      session: Object.entries(sessionStorage),
      databases: (await indexedDB.databases?.()) ?? [],
      caches: await caches.keys(),
      workers: (await navigator.serviceWorker?.getRegistrations())?.length ?? 0,
      name: window.name,
      cookies: document.cookie,
      history: history.state,
      retainedFiles: Array.from(
        document.querySelectorAll("input[type=file]"),
        (input) => input.files.length,
      ),
    }));
    assert(
      !JSON.stringify(records).includes(marker) &&
        !JSON.stringify(records).includes(serial),
    );
    const { preferences, ...browserRecords } = records;
    assert.deepEqual(browserRecords, {
      session: [],
      databases: [],
      caches: [],
      workers: 0,
      name: "",
      cookies: "",
      history: null,
      retainedFiles: [0, 0],
    });
    return preferences;
  }
  await p.goto(base);
  await btn("Choose photos").waitFor();
  assert.deepEqual(
    await stores(),
    [],
    "No preferences need storing on a first visit",
  );
  await btn("1×").click();
  await p.getByLabel("Original photos", { exact: true }).setInputFiles({
    name: marker + ".jpg",
    mimeType: "image/jpeg",
    buffer: camera,
  });
  await p.getByLabel("Edited photos", { exact: true }).setInputFiles({
    name: marker + "_edited.jpg",
    mimeType: "image/jpeg",
    buffer: input,
  });
  await p.locator(".capture").waitFor();
  await btn("View metadata").click();
  const meta = p.getByRole("dialog", { name: "Metadata comparison" });
  const search = p.getByRole("searchbox", { name: "Search metadata" });
  await meta
    .getByText(/unexpected.png/)
    .first()
    .waitFor();
  assert.equal(await meta.locator("img").count(), 0);
  assert.equal(await p.evaluate(() => window.ran), undefined);
  assert(!(await meta.innerHTML()).includes(serial));
  assert(!(await meta.ariaSnapshot()).includes(serial));
  await search.fill(serial);
  await meta.getByText(/No matching fields/).waitFor();
  await btn("Reset filters").click();
  assert.equal(await search.inputValue(), "");
  assert(await search.evaluate((el) => el === document.activeElement));
  assert(!(await meta.innerHTML()).includes(serial));
  await search.fill(serial);
  await btn("Reveal private details").click();
  await meta.getByText(serial, { exact: true }).waitFor();
  await btn("Done").click();
  await btn("View metadata").click();
  assert(!(await meta.innerHTML()).includes(serial));
  assert.equal(await search.inputValue(), "");
  await btn("Done").click();
  const [setting] = await stores();
  assert.equal(setting[0], "reframe");
  assert.deepEqual(Object.keys(JSON.parse(setting[1])).sort(), [
    "format",
    "location",
    "naming",
    "quality",
    "scale",
    "shortcuts",
    "theme",
  ]);
  const event = p.waitForEvent("download", { timeout: 90000 });
  await p.locator(".primary:enabled").click();
  const file = await event;
  assert(file.suggestedFilename().startsWith(marker));
  await btn("View metadata").click();
  await btn("Transferred").click();
  const statuses = () =>
    meta
      .locator("[data-status]")
      .evaluateAll((items) => items.map((el) => el.dataset.status));
  const copied = await statuses();
  assert(
    copied.length > 0 &&
      copied.every((s) => s === "copied" || s === "equivalent"),
  );
  assert(
    (await meta.locator("table").innerText()).includes("2020:09:01 10:00:00"),
  );
  await btn("Review").click();
  assert.deepEqual(await statuses(), ["conflict"]);
  assert(
    (await meta.locator("table").innerText()).includes("2010:09:01 10:00:00"),
  );
  assert(!(await meta.innerHTML()).includes(serial));
  await btn("Done").click();
  assert.deepEqual(await stores(), [setting]);
  await btn("Clear all").click();
  await btn("Dismiss").click();
  await p.clock.fastForward(31000);
  assert.equal(
    await p.evaluate(() => window.liveUrls.size),
    0,
    "release preview and download URLs",
  );
  await p.reload();
  await btn("Choose photos").waitFor();
  assert.equal(await btn("1×").getAttribute("aria-pressed"), "true");
  assert(!(await p.locator("body").innerText()).includes(marker));
  assert.deepEqual(await stores(), [setting]);
  await btn("Settings").click();
  await btn("Reset defaults").click();
  await btn("Done").click();
  assert.deepEqual(await stores(), []);
  const labels = [
    "Remove embedded AI metadata",
    "Credits and descriptions",
    "Camera identifiers",
  ];
  const choices = (page) =>
    Promise.all(
      labels.map((name) => page.getByRole("switch", { name }).isChecked()),
    );
  await btn("Settings").click();
  for (const name of labels) await p.getByRole("switch", { name }).click();
  await btn("Done").click();
  const edit = p.getByLabel("Edited photos", { exact: true });
  const photo = { name: "test.jpg", mimeType: "image/jpeg", buffer: input };
  await edit.setInputFiles(photo);
  await btn("Clear all").click();
  await p.reload();
  await edit.setInputFiles(photo);
  await btn("Settings").click();
  assert.deepEqual(
    await choices(p),
    [true, false, true],
    "same tab after reload",
  );
  assert.equal(await p.evaluate(() => localStorage.length), 0);
  const fresh = await p.context().newPage();
  await fresh.goto(base);
  await fresh.getByRole("button", { name: "Settings", exact: true }).click();
  assert.deepEqual(await choices(fresh), [false, true, false]);
  await fresh.close();
  await btn("Reset defaults").click();
  assert.deepEqual(await choices(p), [false, true, false]);
  await btn("Done").click();
  assert.deepEqual(await stores(), []);
  assert.deepEqual(problems, []);
  console.log(
    "Storage, masked search, screen-reader privacy, escaped metadata, downloads, URL release and preference reset passed",
  );
  await p.addInitScript(() =>
    ["localStorage", "sessionStorage"].forEach((key) =>
      Object.defineProperty(window, key, {
        get() {
          throw new DOMException("Disabled", "SecurityError");
        },
      }),
    ),
  );
  await p.reload();
  await btn("1×").click();
  await p
    .getByLabel("Edited photos", { exact: true })
    .setInputFiles({ name: "test.jpg", mimeType: "image/jpeg", buffer: input });
  const noStorage = p.waitForEvent("download");
  await p.locator(".primary:enabled").click();
  assert.deepEqual(readFileSync(await (await noStorage).path()), input);
  assert.deepEqual(problems, []);
  console.log("Exact 1× copies also work with storage blocked");
} finally {
  await browser.close();
}
