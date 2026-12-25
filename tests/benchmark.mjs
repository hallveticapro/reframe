import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";

const dir = "artifacts/benchmark";
mkdirSync(dir, { recursive: true });
const original = dir + "/IMG_001.HEIC";
const edit = dir + "/IMG_001_edited.jpg";
execFileSync("python", [
  "-c",
  `from PIL import Image
from random import Random
import pillow_heif
pillow_heif.register_heif_opener()
Image.new("RGB",(4032,3024),"blue").save("${original}")
Image.frombytes("RGB",(1536,1024),Random(14).randbytes(1536*1024*3)).save("${edit}",quality=83)`,
]);
execFileSync("exiftool", [
  "-overwrite_original",
  "-Make=Studio",
  "-Model=Camera 01",
  "-LensModel=Prime",
  "-DateTimeOriginal=2021:09:01 12:00:00",
  "-GPSLatitude=0",
  "-GPSLatitudeRef=N",
  "-GPSLongitude=2",
  "-GPSLongitudeRef=W",
  original,
]);
const bases = (process.env.BASE || "http://localhost:8080").split(",");
const workloads = (process.env.CASES || "3x,paired,1x").split(",");
const results = new Map();
const repeats = Number(process.env.REPEATS || 3);
const waitForTools = Number(process.env.TOOL_DELAY_MS || 0);
assert(Number.isSafeInteger(waitForTools) && waitForTools >= 0);
for (let i = 0; i < repeats; i++) {
  for (const workload of workloads) {
    const scale = workload === "1x" ? 1 : 3;
    for (const base of i % 2 ? bases.toReversed() : bases) {
      const browser = await chromium.launch({
        args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
      });
      try {
        const page = await browser.newPage({
          viewport: { width: 1366, height: 850 },
        });
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        if (waitForTools)
          await page.route("**/*.wasm", async (route) => {
            await new Promise((resolve) => setTimeout(resolve, waitForTools));
            await route.continue();
          });
        await page.addInitScript((scale) => {
          localStorage.setItem("reframe", JSON.stringify({ scale }));
          const monitor = (window.monitor = {
            gaps: [],
            frames: [],
            tasks: [],
            stages: [],
          });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries())
              if (entry.startTime >= monitor.start)
                monitor.tasks.push(Math.round(entry.duration));
          }).observe({ type: "longtask" });
          let last = performance.now();
          let previousFrame = last;
          const tick = () => {
            const now = performance.now();
            if (monitor.start && !monitor.end)
              monitor.frames.push(Math.round(now - previousFrame));
            previousFrame = now;
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
          setInterval(() => {
            const now = performance.now();
            if (monitor.start && !monitor.end)
              monitor.gaps.push(Math.round(now - last));
            last = now;
          }, 20);
          addEventListener(
            "click",
            (e) => {
              if (
                !monitor.armed ||
                !e.target.closest(".primary") ||
                monitor.start
              )
                return;
              monitor.start = performance.now();
              new MutationObserver(() => {
                const stage =
                  document.querySelector(".job [role=status]")?.textContent;
                if (stage && stage !== monitor.stages.at(-1)?.[0])
                  monitor.stages.push([
                    stage,
                    Math.round(performance.now() - monitor.start),
                  ]);
                if (!monitor.end && document.querySelector(".receipt"))
                  monitor.end = performance.now();
              }).observe(document.body, {
                subtree: true,
                childList: true,
                characterData: true,
              });
            },
            true,
          );
        }, scale);
        await page.goto(base);
        await page.locator(".choose").waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForFunction(
          () => performance.getEntriesByName("first-contentful-paint").length,
        );
        const launch = await page.evaluate(() => ({
          firstPaint: Math.round(
            performance.getEntriesByName("first-contentful-paint")[0]
              ?.startTime || 0,
          ),
          resources: performance
            .getEntriesByType("resource")
            .filter((r) => r.name.startsWith("http")).length,
        }));
        if (workload !== "3x")
          await page
            .getByLabel("Original photos", { exact: true })
            .setInputFiles(original);
        await page
          .getByLabel("Edited photos", { exact: true })
          .setInputFiles(edit);
        await page.locator(".primary:enabled").waitFor();
        if (workload === "gps") {
          const [first] = await Promise.all([
            page.waitForEvent("download", { timeout: 120000 }),
            page.locator(".primary").click(),
          ]);
          await page.locator(".receipt").waitFor();
          assert.equal(
            execFileSync("exiftool", [
              "-s3",
              "-n",
              "-GPSLongitude",
              await first.path(),
            ])
              .toString()
              .trim(),
            "-2",
          );
          await page.getByRole("switch", { name: "Include location" }).click();
          await page.locator(".primary:enabled").waitFor();
          await page.locator(".receipt").waitFor({ state: "detached" });
        }
        await page.evaluate(() => (window.monitor.armed = true));
        const download = page.waitForEvent("download", { timeout: 120000 });
        await page.locator(".primary").click();
        const file = readFileSync(await (await download).path());
        await page.locator(".receipt").waitFor();
        const timing = await page.evaluate(() => {
          const { start, end, gaps, frames, tasks, stages } = window.monitor;
          return {
            ms: Math.round(end - start),
            maxGap: Math.max(0, ...gaps),
            frameGap: Math.max(0, ...frames),
            blocking: tasks.reduce((s, t) => s + Math.max(0, t - 50), 0),
            stages,
          };
        });
        if (workload === "gps")
          assert.equal(
            execFileSync("exiftool", ["-s3", "-n", "-GPSLongitude", "-"], {
              input: file,
            }).length,
            0,
          );
        const hash = createHash("sha256").update(file).digest("hex");
        assert.deepEqual(errors, []);
        const key = workload + " " + base;
        if (!results.has(key)) results.set(key, []);
        results.get(key).push({ ...timing, hash });
        console.log(
          JSON.stringify({
            i,
            base,
            workload,
            waitForTools,
            ...launch,
            ...timing,
            hash,
            bytes: file.length,
          }),
        );
      } finally {
        await browser.close();
      }
    }
  }
}
for (const [key, rows] of results) {
  const median = (field) =>
    rows.map((r) => r[field]).sort((a, b) => a - b)[
      Math.floor(rows.length / 2)
    ];
  console.log(
    key,
    "medians",
    median("ms"),
    "ms to result,",
    median("maxGap"),
    "ms peak timer gap,",
    median("frameGap"),
    "ms peak frame gap,",
    median("blocking"),
    "ms blocking",
  );
}
for (const workload of workloads)
  assert.equal(
    new Set(
      bases.flatMap((base) =>
        results.get(workload + " " + base).map((r) => r.hash),
      ),
    ).size,
    1,
    "Inconsistent output for " + workload,
  );
