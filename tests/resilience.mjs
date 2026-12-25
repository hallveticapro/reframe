import { chromium } from "playwright";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import fs from "node:fs";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage();
page.setDefaultTimeout(15000);
await page.addInitScript(() => {
  Object.defineProperty(window, "OffscreenCanvas", { value: undefined });
});
const errorMessages = [];
page.on("pageerror", (e) => errorMessages.push(e.message));
const base = process.env.BASE || "http://localhost:8080";
const pageRenderers = [];
page.on("request", (r) => {
  if (/\/assets\/render-[\w-]+\.js$/.test(r.url())) pageRenderers.push(r.url());
});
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
await page.evaluate(() => {
  const encode = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (done, ...args) {
    if (this.width === 153)
      window.setTimeout(() => encode.call(this, done, ...args), 600);
    else encode.call(this, done, ...args);
  };
});
await page.waitForLoadState("networkidle");
assert.equal(pageRenderers.length, 1);
await page.context().setOffline(true);
await files.setInputFiles(await file("one.png"));
await action.click();
await page.getByRole("button", { name: "Cancel", exact: true }).click();
await page.getByText("Cancelled", { exact: true }).first().waitFor();
await page.context().setOffline(false);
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
for (const failure of ["loss", "memory"]) {
  await page.reload();
  await files.setInputFiles(await file("retry.png"));
  await page.locator(".pair img").waitFor();
  await page.evaluate((type) => {
    if (type === "memory") {
      const original = WebGLRenderingContext.prototype.getError;
      WebGLRenderingContext.prototype.getError = function () {
        WebGLRenderingContext.prototype.getError = original;
        return this.OUT_OF_MEMORY;
      };
    } else {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
        HTMLCanvasElement.prototype.toBlob = original;
        original.call(
          this,
          (blob) => {
            this.getContext("webgl")
              .getExtension("WEBGL_lose_context")
              .loseContext();
            callback(blob);
          },
          ...args,
        );
      };
    }
  }, failure);
  await action.click();
  await page
    .getByRole("alert")
    .filter({ hasText: /graphics (connection was lost|processor ran out)/ })
    .waitFor();
  assert.equal(await page.locator(".over").count(), 0);
  const download = page.waitForEvent("download");
  await action.click();
  assert.equal((await download).suggestedFilename(), "retry_optimized.png");
}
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
assert.equal(await page.locator(".photo-link").count(), 0);
await page.getByRole("button", { name: "Original options" }).click();
await page
  .getByRole("button", { name: "Remove original", exact: true })
  .click();
await action.click();
const zip = page.waitForEvent("download");
await page.getByText("Download ZIP").click();
const names = Object.keys(
  unzipSync(fs.readFileSync(await (await zip).path())),
).sort();
assert.deepEqual(names, ["one_optimized-2.png", "one_optimized.png"]);
await page.getByRole("button", { name: "Clear all", exact: true }).click();
await page
  .locator("input[type=file]")
  .last()
  .setInputFiles(await file("original.png"));
assert(await action.isDisabled());
await page.getByRole("button", { name: "Original options" }).click();
await page
  .getByRole("button", { name: "Remove original", exact: true })
  .click();
await files.setInputFiles(await file("edited.png"));
await page
  .locator("input[type=file]")
  .last()
  .setInputFiles(await file("original.png"));
const failed = [];
await page.route("**/*.wasm", async (route) => {
  failed.push(route.request().url());
  await route.abort();
});
await action.click();
await page.getByText("Save without original data").waitFor();
const saveLocal = page.waitForEvent("download");
await page.getByText("Save without original data").click();
assert.equal((await saveLocal).suggestedFilename(), "edited_optimized.png");
await page.evaluate(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    if (kind === "webgl") throw Error("Retry tried to render twice");
    return get.call(this, kind, ...args);
  };
});
await page
  .getByRole("button", { name: "Retry restoration", exact: true })
  .click();
await page
  .getByRole("button", { name: "Retry restoration", exact: true })
  .waitFor();
assert.equal(failed.length, 2);
await page.unroute("**/*.wasm");
await page.reload({ waitUntil: "networkidle" });
const posts = [];
page.on("request", (r) => {
  if (r.method() === "POST") posts.push(r.url());
});
await page.evaluate(() => {
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (data, ...rest) {
    if (data.original) {
      window.heldOriginal = true;
      window.releaseOriginal = () => post.call(this, data, ...rest);
    } else post.call(this, data, ...rest);
  };
});
await page
  .getByLabel("Original photos", { exact: true })
  .setInputFiles(await file("stale.png"));
await page.waitForFunction(() => window.heldOriginal);
await page.getByRole("button", { name: "Original options" }).click();
await page
  .getByRole("button", { name: "Remove original", exact: true })
  .click();
await page.evaluate(() => window.releaseOriginal());
await files.setInputFiles(await file("stale.png"));
await page.locator(".pair img").waitFor();
assert.equal(await page.locator(".photo-link").count(), 0);
const next = page.waitForEvent("download");
await action.click();
assert.equal((await next).suggestedFilename(), "stale_optimized.png");
await page.getByRole("button", { name: "Clear all", exact: true }).click();
await page.context().setOffline(true);
for (let i = 0; i < 2; i++) {
  await files.setInputFiles(await file("offline" + i + ".png"));
  const download = page.waitForEvent("download");
  await action.click();
  assert.equal(
    (await download).suggestedFilename(),
    "offline" + i + "_optimized.png",
  );
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
}
assert.deepEqual(posts, []);
await page.context().setOffline(false);
const blockWorker = await page.addInitScript(() => {
  window.Worker = new Proxy(Worker, {
    construct(target, args) {
      if (!window.allowProcessing)
        throw new DOMException("Unavailable", "SecurityError");
      return new target(...args);
    },
  });
});
await page.reload();
await page.getByRole("button", { name: "Choose photos" }).waitFor();
await files.setInputFiles(await file("blocked.png"));
await page
  .getByText(/browser blocked local processing/)
  .first()
  .waitFor();
await page.evaluate(() => (window.allowProcessing = true));
await page.getByRole("button", { name: "Clear all", exact: true }).click();
await files.setInputFiles(await file("recovered.png"));
await page.locator(".pair img").waitFor();
await page.evaluate(() => {
  const upload = WebGLRenderingContext.prototype.texImage2D;
  window.renderTargets = [];
  WebGLRenderingContext.prototype.texImage2D = function (...args) {
    if (args.length === 9) {
      const [target, , format, w, h, , output, type, data] = args;
      const get = (key) => this.getTexParameter(target, key);
      window.renderTargets.push(
        target === this.TEXTURE_2D &&
          format === this.RGBA &&
          output === format &&
          type === this.UNSIGNED_BYTE &&
          w === 153 &&
          h === 99 &&
          data === null &&
          get(this.TEXTURE_MIN_FILTER) === this.LINEAR &&
          get(this.TEXTURE_MAG_FILTER) === this.LINEAR &&
          get(this.TEXTURE_WRAP_S) === this.CLAMP_TO_EDGE &&
          get(this.TEXTURE_WRAP_T) === this.CLAMP_TO_EDGE,
      );
    }
    return upload.apply(this, args);
  };
  const post = Worker.prototype.postMessage;
  const decode = HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode = async function () {
    await decode.call(this);
    if (this.naturalWidth === 153) window.fallbackDecoded = true;
  };
  Worker.prototype.postMessage = function (data, ...args) {
    if (data.preview === false) {
      const receive = this.onmessage;
      this.onmessage = (event) => {
        const scan = event.data.result;
        if (scan?.decoded) {
          if (window.useFallback) delete scan.decoded;
          else scan.decoded.width++;
        }
        receive.call(this, event);
      };
    }
    post.call(this, data, ...args);
  };
});
const verified = [];
page.on("download", (d) => verified.push(d.suggestedFilename()));
await action.click();
await page
  .getByText(/Output verification failed/)
  .first()
  .waitFor();
assert.deepEqual(verified, []);
await page.evaluate(() => (window.useFallback = true));
const recovered = page.waitForEvent("download");
await action.click();
assert.equal((await recovered).suggestedFilename(), "recovered_optimized.png");
assert(await page.evaluate(() => window.fallbackDecoded));
assert.deepEqual(
  await page.evaluate(() => window.renderTargets),
  Array(8).fill(true),
  "four native render targets per attempt",
);
await blockWorker.dispose();
await page.reload();
await files.setInputFiles(await file("large.png"));
await page.locator(".pair img").waitFor();
await page.evaluate(() => {
  const gl = WebGLRenderingContext.prototype;
  const width = Object.getOwnPropertyDescriptor(gl, "drawingBufferWidth").get;
  Object.defineProperty(gl, "drawingBufferWidth", {
    get() {
      return this.canvas.width === 153 ? 100 : width.call(this);
    },
  });
  window.draws = 0;
  const draw = gl.drawArrays;
  gl.drawArrays = function (...args) {
    window.draws++;
    draw.call(this, ...args);
  };
});
const previousSaves = verified.length;
await action.click();
await page
  .getByRole("alert")
  .filter({ hasText: "limited the canvas" })
  .waitFor();
assert.equal(await page.getByRole("alert").count(), 1);
assert.equal(await page.evaluate(() => window.draws), 0);
assert.equal(verified.length, previousSaves);
assert.equal(
  await page
    .getByRole("button", { name: "3×", exact: true })
    .getAttribute("aria-pressed"),
  "true",
);
assert.equal(await page.locator(".over").count(), 0);
assert.equal(await action.innerText(), "Use 2×");
await action.click();
const resizedDownload = page.waitForEvent("download");
await action.click();
const smaller = fs.readFileSync(await (await resizedDownload).path());
assert.deepEqual(
  [smaller.readUInt32BE(16), smaller.readUInt32BE(20)],
  [102, 66],
);
assert.equal(await page.evaluate(() => window.draws), 7);
assert.equal(verified.length, previousSaves + 1);
assert.deepEqual(errorMessages, []);
console.log(
  "Cancellation, GPU and memory failure, stale reads, ZIP, offline exports, blocked worker recovery, dimension rejection, fallback decoding and canvas limit recovery passed",
);
await browser.close();
