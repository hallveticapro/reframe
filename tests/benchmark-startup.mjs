import { chromium } from "playwright";
import assert from "node:assert/strict";

const bases = (process.env.BASE || "http://localhost:8080").split(",");
const repeats = Number(process.env.REPEATS || 3);
const results = new Map(bases.map((base) => [base, []]));
for (let i = 0; i < repeats; i++) {
  for (const base of i % 2 ? bases.toReversed() : bases) {
    const browser = await chromium.launch({
      args: ["--enable-unsafe-swiftshader"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        colorScheme: "dark",
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 80,
        downloadThroughput: 4e6 / 8,
        uploadThroughput: 1e6 / 8,
      });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 3 });
      await page.addInitScript(() => {
        window.metrics = { layoutShift: 0, largestPaint: 0, chooser: 0 };
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries())
            if (!entry.hadRecentInput)
              window.metrics.layoutShift += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries())
            window.metrics.largestPaint = Math.round(entry.startTime);
        }).observe({ type: "largest-contentful-paint", buffered: true });
        const observer = new MutationObserver(() => {
          if (!document.querySelector("button.choose:enabled")) return;
          window.metrics.chooser = Math.round(performance.now());
          observer.disconnect();
        });
        observer.observe(document, { childList: true, subtree: true });
      });
      await page.goto(base);
      await page.locator("button.choose:enabled").waitFor();
      await page.evaluate(() =>
        Promise.all([
          document.fonts.ready,
          ...Array.from(document.images, (img) => img.decode()),
        ]).then(() => true),
      );
      await page.waitForLoadState("networkidle");
      const metrics = await page.evaluate(() => {
        const assets = performance
          .getEntriesByType("resource")
          .filter((a) => a.name.startsWith("http"));
        return {
          ...window.metrics,
          layoutShift: +window.metrics.layoutShift.toFixed(4),
          firstPaint: Math.round(
            performance.getEntriesByName("first-contentful-paint")[0].startTime,
          ),
          assetBytes: assets.reduce((n, r) => n + r.encodedBodySize, 0),
          requests: assets.length,
        };
      });
      assert.deepEqual(errors, []);
      assert(
        metrics.chooser > 0 &&
          metrics.firstPaint > 0 &&
          metrics.largestPaint > 0,
      );
      console.log(JSON.stringify({ i, base, ...metrics }));
      results.get(base).push(metrics);
    } finally {
      await browser.close();
    }
  }
}
for (const [base, rows] of results)
  console.log(
    base,
    "medians",
    Object.fromEntries(
      Object.keys(rows[0]).map((k) => [
        k,
        rows.map((r) => r[k]).sort((a, b) => a - b)[
          Math.floor(rows.length / 2)
        ],
      ]),
    ),
  );
