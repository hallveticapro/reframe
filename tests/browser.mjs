import { execFileSync } from "node:child_process";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await (process.env.WEBKIT ? webkit : chromium).launch(
  process.env.WEBKIT
    ? {}
    : { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] },
);
const base = process.env.BASE || "http://localhost:8080";
const page = await browser.newPage({
  viewport: { width: 1366, height: 850 },
});
await page.addInitScript({
  content:
    "{const module = {};\n" +
    fs.readFileSync("src/anime.cjs", "utf8") +
    "\nwindow.referenceRenderer = module.exports;}",
});
const requests = [];
const fallbackScripts = [];
const errors = [];
page.on("request", (r) => {
  if (r.method() === "POST") requests.push(r.url());
  if (/\/assets\/render-[\w-]+\.js$/.test(r.url()))
    fallbackScripts.push(r.url());
});
page.on("pageerror", (error) => errors.push(error.message));
await page.addInitScript(() => {
  window.passes = [];
  window.observedPasses = new Set();
  window.Worker = class extends Worker {
    constructor(...args) {
      super(...args);
      this.addEventListener("message", ({ data }) => {
        if (data.progress?.passes) window.passes.push(data.progress.passes);
      });
    }
  };
  new MutationObserver(() => {
    const bar = document.querySelector(".job [role=progressbar]");
    const text = bar?.getAttribute("aria-valuetext");
    if (text?.includes("of 7 passes"))
      window.observedPasses.add(bar.getAttribute("aria-valuenow"));
  }).observe(document, { attributes: true, subtree: true, childList: true });
});
page.setDefaultTimeout(18000);
await page.goto(base);
await page.waitForSelector("h1");
fs.mkdirSync("artifacts", { recursive: true });
await page.screenshot({ path: "artifacts/desktop.png" });
await page.setViewportSize({ width: 375, height: 812 });
await page.screenshot({ path: "artifacts/mobile.png" });
assert(await page.evaluate(() => document.documentElement.scrollWidth <= 375));
const file = async (w, h, pattern = "gradient") => ({
  name: "test.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    await page.evaluate(
      ([w, h, pattern]) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const x = c.getContext("2d"),
          g = x.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, "#f602");
        g.addColorStop(1, "blue");
        x.fillStyle = g;
        x.fillRect(0, 0, w, h);
        if (pattern === "strands") {
          x.fillStyle = "#f1d6ae";
          x.fillRect(0, 0, w, h);
          for (let i = -40; i < w + 40; i++) {
            x.strokeStyle = i % 3 ? "#3d2519bb" : "#a86d47";
            x.lineWidth = 0.25 + (((i % 5) + 5) % 5) * 0.2;
            x.beginPath();
            x.moveTo(i, 0);
            x.bezierCurveTo(
              i - 54,
              58,
              i + 63,
              h - 70,
              i + 20 * Math.sin(i),
              h,
            );
            x.stroke();
          }
        } else if (pattern === "checker") {
          x.fillStyle = "black";
          x.fillRect(0, 0, w, h);
          x.fillStyle = "white";
          for (let y = 0; y < h; y += 3)
            for (let i = y % 6; i < w; i += 6) x.fillRect(i, y, 3, 3);
        } else {
          x.fillStyle = "white";
          for (let i = 0; i < w; i += 5) x.fillRect(i, 0, 1, h / 2);
        }
        return c.toDataURL().split(",")[1];
      },
      [w, h, pattern],
    ),
    "base64",
  ),
});
const rotated = execFileSync("exiftool", [
  "-Orientation#=6",
  "-o",
  "-",
  "public/samples/blue-hour.jpg",
]);
for (const [scale, w, h, fixture] of [
  [3, ...(process.env.SMALL ? [43, 51] : [1536, 1024])],
  [1, 43, 51],
  [1.5, 43, 51],
  [2, 1, 1],
  [2.5, 139, 3],
  [3, 17, 257],
  [3, 231, 257, await file(231, 257, "strands")],
  [2.5, 341, 211, await file(341, 211, "checker")],
  [4, 43, 51],
  [10, 43, 51],
  [
    3,
    240,
    320,
    { name: "portrait.png", mimeType: "image/png", buffer: rotated },
  ],
]) {
  await page.evaluate(
    (scale) => (localStorage.reframe = JSON.stringify({ scale })),
    scale,
  );
  await page.reload();
  if (scale === 1) {
    await page.getByRole("button", { name: "Tools", exact: true }).click();
    await page.getByRole("button", { name: /Upscale only/ }).click();
  }
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles(fixture ?? (await file(w, h)));
  const start = Date.now();
  await page.locator(".primary:enabled").click();
  await page.waitForFunction(
    () =>
      document.body.innerText.includes("Ready to save") ||
      document.querySelector(".warning[role=alert]"),
    null,
    { timeout: 90000 },
  );
  assert.match(await page.innerText("body"), /Ready to save/);
  const { passes, observed } = await page.evaluate(() => ({
    passes: window.passes,
    observed: Array.from(window.observedPasses, Number),
  }));
  if (w === 1536 && (!process.env.WEBKIT || passes.length)) {
    assert.deepEqual(fallbackScripts, []);
    assert.deepEqual(
      passes,
      Array.from({ length: 7 }, (_, i) => ({ done: i + 1, total: 7 })),
    );
    assert(observed.some((step) => step > 0 && step < 1));
    assert.deepEqual(
      observed,
      [...observed].sort((a, b) => a - b),
    );
  } else assert.deepEqual(passes, []);
  console.log(w, h, scale, Date.now() - start, "ms to ready");
  await page.waitForSelector(".over");
  const metrics = await page.evaluate(async (scale) => {
    const input = new Image();
    input.src = document.querySelector(".pair img").src;
    await input.decode();
    const c = document.createElement("canvas"),
      gl = c.getContext("webgl"),
      s = window.referenceRenderer.Scaler(gl);
    s.inputImage(input);
    s.resize(scale, {});
    const ref = new Image();
    ref.src = c.toDataURL();
    await ref.decode();
    const out = document.querySelector(".over");
    await out.decode();
    const a = document.createElement("canvas");
    a.width = ref.width;
    a.height = ref.height;
    const ctx = a.getContext("2d", { willReadFrequently: true });
    function pixels(im) {
      ctx.clearRect(0, 0, a.width, a.height);
      ctx.drawImage(im, 0, 0);
      return ctx.getImageData(0, 0, a.width, a.height).data;
    }
    const x = pixels(ref),
      y = pixels(out);
    let diff = 0,
      max = 0;
    for (let i = 0; i < x.length; i++) {
      if (x[i] !== y[i]) diff++;
      max = Math.max(max, Math.abs(x[i] - y[i]));
    }
    return [out.naturalWidth, out.naturalHeight, diff, max, s.bold, s.blur];
  }, scale);
  console.log(metrics);
  assert.deepEqual(metrics, [
    Math.round(w * scale),
    Math.round(h * scale),
    0,
    0,
    6,
    2,
  ]);
}
assert.equal(requests.length, 0);
await page.reload();
await page
  .locator("input[type=file]")
  .first()
  .setInputFiles([await file(20, 25), await file(30, 25)]);
await page.waitForFunction(
  () =>
    document.querySelectorAll(".item").length === 2 &&
    [...document.querySelectorAll(".item")].every((b) =>
      b.innerText.includes("Ready"),
    ),
);
await page.locator(".primary").click();
await page.getByText("Download ZIP").waitFor();
assert.deepEqual(errors, []);
assert.equal(requests.length, 0);
await browser.close();
