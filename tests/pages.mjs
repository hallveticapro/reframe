import { chromium, webkit } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const base = new URL(process.env.BASE || "http://localhost:8080");
const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
const coffee = "https://buymeacoffee.com/hallveticapro";
const github = "https://github.com/hallveticapro/reframe";
const pages = {
  "/": "Finish photos",
  "/about/": "About Reframe",
  "/faq/": "Frequently asked questions",
  "/privacy/": "Privacy policy",
  "/terms/": "Terms of service",
};
const failures = [];
const requests = [];
const dir = "artifacts/site";
mkdirSync(dir, { recursive: true });

async function accessible(page, path, width) {
  if (process.env.WEBKIT) return;
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  for (const v of violations)
    failures.push([
      path,
      width,
      v.id,
      v.nodes.map((n) => [n.target, n.failureSummary]),
    ]);
}

async function navigation(page) {
  const footer = page.getByRole("contentinfo");
  const urls = await footer
    .getByRole("link")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  assert.deepEqual(urls, [...Object.keys(pages).slice(1), github, coffee]);
  assert.equal(
    await footer
      .locator("a[rel~=noopener][rel~=noreferrer][href^=https][target=_blank]")
      .count(),
    2,
  );
  const donate = footer.getByRole("link", { name: /^Donate/ });
  assert.equal(await donate.getAttribute("href"), coffee);
  const links = await footer.getByRole("navigation").boundingBox();
  const button = await donate.boundingBox();
  const credit = await footer.getByText(/^©/).boundingBox();
  assert.ok(
    links.y + links.height <= button.y && button.y + button.height < credit.y,
    "Donate has its own row between navigation and copyright",
  );
  assert.ok(
    Math.abs(button.x + button.width / 2 - credit.x - credit.width / 2) < 1,
  );
}

async function aboutDialog(page, width) {
  const info = page.getByRole("button", { name: "About Reframe", exact: true });
  const rect = await info.boundingBox();
  assert.ok(
    rect &&
      rect.width >= 44 &&
      rect.height >= 44 &&
      rect.x >= 0 &&
      rect.x + rect.width <= width,
  );
  assert.ok((await page.getByRole("banner").boundingBox()).height <= 77);
  await info.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "About Reframe" });
  await dialog.waitFor();
  assert.ok(
    await dialog
      .getByRole("button", { name: "Close" })
      .evaluate((el) => el.matches(":focus")),
  );
  const links = dialog.getByRole("link");
  assert.deepEqual(
    await links.evaluateAll((els) => els.map((a) => a.getAttribute("href"))),
    [
      coffee,
      github,
      "https://www.threads.net/@hallveticapro",
      "https://www.instagram.com/hallveticapro",
      "https://www.tiktok.com/@hallveticapro",
    ],
  );
  assert.equal(
    await dialog
      .locator("a[target=_blank][rel~=noopener][rel~=noreferrer]")
      .count(),
    5,
  );
  await page.keyboard.press("Tab");
  assert.ok(
    await dialog
      .getByRole("link", { name: /^Buy Me a Coffee/ })
      .evaluate((el) => el.matches(":focus")),
  );
  await accessible(page, "About dialog", width);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await links.last().scrollIntoViewIfNeeded();
  assert.ok(
    await dialog
      .locator(".dialog-body")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.ok(await info.evaluate((el) => el.matches(":focus")));
}

try {
  for (const [width, colorScheme] of [
    [1366, "light"],
    [320, "dark"],
    [390, "light"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: width > 600 ? 900 : 740 },
      isMobile: width < 600,
      hasTouch: width < 600,
      colorScheme,
      reducedMotion: "reduce",
    });
    context.on("request", (request) => {
      if (!request.url().startsWith("http")) return;
      const url = new URL(request.url());
      requests.push(url.pathname);
      if (
        request.method() !== "GET" ||
        url.origin !== base.origin ||
        url.search
      )
        failures.push(["unexpected request", request.method(), url.origin]);
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => failures.push(["error", e.message]));
    const titles = new Set();
    for (const [path, heading] of Object.entries(pages)) {
      const response = await page.goto(new URL(path, base).href);
      assert.equal(response.status(), 200);
      assert.ok(
        response
          .headers()
          ["content-security-policy"]?.includes("connect-src 'self'"),
      );
      await page
        .getByRole("heading", { level: 1, name: heading, exact: true })
        .waitFor();
      assert.equal(await page.locator("h1").count(), 1);
      await page.waitForSelector(
        "[data-theme=" + (colorScheme === "dark" ? "Dark" : "Light") + "]",
      );
      const title = await page.title();
      titles.add(title);
      const canonical = "https://reframe.ahall.dev" + path;
      const meta = (name) =>
        page
          .locator('meta[name="' + name + '"],meta[property="' + name + '"]')
          .getAttribute("content");
      assert.equal(
        await page.locator("link[rel=canonical]").getAttribute("href"),
        canonical,
      );
      assert.equal(await meta("og:url"), canonical);
      assert.equal(await meta("og:title"), title);
      assert.equal(await meta("twitter:title"), title);
      assert.equal(await meta("og:description"), await meta("description"));
      assert.equal(
        await meta("og:image"),
        "https://reframe.ahall.dev/reframe-social.png",
      );
      assert.equal(await meta("twitter:image"), await meta("og:image"));
      assert.equal(await meta("twitter:card"), "summary_large_image");
      assert.ok((await meta("og:image:alt")).includes("Reframe"));
      await navigation(page);
      if (path === "/") await aboutDialog(page, width);
      if (path !== "/") {
        assert.equal(
          await page
            .locator('footer a[aria-current="page"]')
            .getAttribute("href"),
          path,
        );
        await page.keyboard.press("Tab");
        assert.match(
          await page.locator(":focus").innerText(),
          /Skip to content/,
        );
        await page.keyboard.press("Enter");
        await page.waitForURL("**/#content");
      }
      if (path === "/about/") {
        const illustration = page.locator("figure img");
        await illustration.evaluate((el) => el.decode());
        assert.equal(
          await illustration.evaluate((el) => el.naturalWidth),
          1122,
        );
      }
      if (path === "/faq/") {
        const disclosure = page.locator("details").nth(1);
        await disclosure.locator("summary").focus();
        await page.keyboard.press("Enter");
        assert.ok(await disclosure.locator("p").first().isVisible());
        await page.keyboard.press("Space");
        assert.ok(!(await disclosure.locator("p").first().isVisible()));
      }
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.scrollTo(0, 0));
      const name = path.slice(1, -1) || "workspace";
      if (!process.env.WEBKIT)
        await page.screenshot({
          path: dir + "/" + name + "-" + width + ".png",
          fullPage: true,
        });
      if (path !== "/" && width !== 390) await accessible(page, path, width);
      for (const scale of [100, 200]) {
        const overflow = await page.evaluate((scale) => {
          document.documentElement.style.fontSize = scale + "%";
          return document.documentElement.scrollWidth - innerWidth;
        }, scale);
        if (overflow > 1)
          failures.push(["Overflow", path, width, scale, overflow]);
      }
    }
    assert.equal(titles.size, 5);
    if (width === 1366) {
      await page.goto(base.href);
      await page.getByRole("button", { name: "Use dark theme" }).click();
      await page.getByRole("button", { name: "Try a sample" }).click();
      await page.locator(".has-photo").waitFor();
      const workspace = page.locator(".has-photo .file-name");
      await workspace.getByText(/JPEG ·/).waitFor();
      const selected = await workspace.innerText();
      await page.getByRole("button", { name: "About Reframe" }).click();
      await page.getByRole("button", { name: "Close", exact: true }).click();
      assert.equal(await workspace.innerText(), selected);
      const [info] = await Promise.all([
        context.waitForEvent("page"),
        page
          .getByRole("contentinfo")
          .getByRole("link", { name: /Privacy/ })
          .click(),
      ]);
      await info.waitForSelector("[data-theme=Dark]");
      assert.equal(new URL(info.url()).pathname, "/privacy/");
      assert.equal(await info.evaluate(() => window.opener === null), true);
      await info.close();
      assert.equal(await workspace.innerText(), selected);
    }
    await context.close();
  }
  assert.ok(
    !requests.some(
      (path) => path.endsWith(".wasm") || path.includes("reframe-social.png"),
    ),
  );
  const interrupted = await browser.newPage({
    viewport: { width: 320, height: 568 },
    colorScheme: "dark",
  });
  await interrupted.route("**/assets/index-*.js", (route) => route.abort());
  await interrupted.goto(base.href);
  await interrupted
    .getByRole("status")
    .filter({ hasText: "Opening Reframe…" })
    .waitFor({ timeout: 5000 });
  await interrupted.unrouteAll();
  await interrupted.getByRole("link", { name: "Reload Reframe" }).click();
  await interrupted
    .getByRole("button", { name: "Choose photos" })
    .first()
    .waitFor();
  assert.equal(await interrupted.locator(".launch").count(), 0);
  await interrupted.close();
  const plain = await browser.newPage({ javaScriptEnabled: false });
  for (const path of Object.keys(pages)) {
    await plain.goto(new URL(path, base).href);
    assert.ok(await plain.locator("h1").isVisible());
    if (path === "/") {
      assert.ok(!(await plain.locator(".launch").isVisible()));
      assert.match(
        await plain.locator("body").innerText(),
        /Enable JavaScript/,
      );
    }
    if (path === "/faq/")
      assert.ok(await plain.locator("details[open] p").first().isVisible());
  }
  assert.deepEqual(failures, []);
  console.log(
    browser.browserType().name(),
    "All five pages, support and social links, private navigation, real site metadata, themes, text zoom and no-JS fallback passed.",
  );
} finally {
  await browser.close();
}
