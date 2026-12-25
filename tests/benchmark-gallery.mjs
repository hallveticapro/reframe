import { chromium } from "playwright";
import assert from "node:assert/strict";
const urls = (process.env.BASE || "http://localhost:8080").split(","),
  n = Number(process.env.COUNT || 280);
assert(Number.isSafeInteger(n) && n >= 2);
for (let i = 0; i < Number(process.env.REPEATS || 3); i++) {
  for (const url of i % 2 ? urls.toReversed() : urls) {
    const browser = await chromium.launch({
      args: ["--enable-unsafe-swiftshader"],
    });
    try {
      const p = await browser.newPage({
        viewport: { width: 1366, height: 850 },
      });
      const cdp = await p.context().newCDPSession(p);
      const issues = [];
      p.on("pageerror", (e) => issues.push(e.message));
      await cdp.send("Performance.enable");
      await p.goto(url, { waitUntil: "networkidle" });
      const take = async () =>
        Object.fromEntries(
          (await cdp.send("Performance.getMetrics")).metrics.map(
            ({ name, value }) => [name, value],
          ),
        );
      const before = await take();
      await p.evaluate(async (n) => {
        const blob = await (await fetch("/samples/cover.jpg")).blob();
        const files = (suffix) => {
          const d = new DataTransfer();
          for (let j = 0; j < n; j++)
            d.items.add(
              new File([blob], "photo" + j + suffix + ".jpg", {
                type: "image/jpeg",
              }),
            );
          return d.files;
        };
        const originals = files(""),
          edits = files("_edited");
        const add = (el, files) => {
          el.files = files;
          el.dispatchEvent(new Event("change", { bubbles: true }));
        };
        const gap = (window.gaps = []);
        const start = (window.start = performance.now());
        let last = start;
        window.timer = setInterval(() => {
          const now = performance.now();
          gap.push(now - last);
          last = now;
        }, 20);
        const inputs = document.querySelectorAll("input[type=file]");
        add(inputs[1], originals);
        add(inputs[0], edits);
      }, n);
      await p.waitForFunction(
        (n) =>
          document.querySelector(".action .primary:enabled") &&
          document.querySelectorAll(".strip .item[aria-label*=Paired]")
            .length === n,
        n,
        { timeout: 60000, polling: 30 },
      );
      const [ms, maxGap] = await p.evaluate(() => {
        clearInterval(window.timer);
        return [
          Math.round(performance.now() - window.start),
          Math.round(Math.max(0, ...window.gaps)),
        ];
      });
      const after = await take();
      const button = p.getByRole("button", { name: "Next photo", exact: true });
      await button.click();
      await p.waitForFunction(
        () =>
          document.querySelector(".file-name strong")?.textContent ===
          "photo1_edited.jpg",
      );

      const result = {
        i,
        url,
        pairs: n,
        ms,
        maxGap,
        tasks: Math.round(1000 * (after.TaskDuration - before.TaskDuration)),
        script: Math.round(
          1000 * (after.ScriptDuration - before.ScriptDuration),
        ),
        layout: Math.round(
          1000 * (after.LayoutDuration - before.LayoutDuration),
        ),
      };
      assert.deepEqual(issues, []);
      console.log(JSON.stringify(result));
    } finally {
      await browser.close();
    }
  }
}
