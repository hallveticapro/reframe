import { readFileSync, writeFileSync, statSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
writeFileSync(
  "dist/licenses.txt",
  readFileSync("LICENSE", "utf8") +
    "\n" +
    readFileSync("NOTICE.md", "utf8") +
    "\n" +
    readFileSync("THIRD_PARTY_NOTICES.md", "utf8"),
);
const files = readdirSync("dist", { recursive: true }).filter((name) =>
  statSync("dist/" + name).isFile(),
);
for (const name of files) {
  assert.ok(
    statSync("dist/" + name).size <= 25 * 1024 * 1024,
    name + " exceeds the Pages file limit",
  );
  assert.match(
    name,
    /^(?:assets\/[\w.-]+\.(?:js|css|woff2|wasm)|samples\/[\w-]+\.jpg|404\.html|sitemap\.xml|(?:(?:about|faq|privacy|terms)\/)?index\.html|[\w-]+\.(?:svg|png|webmanifest|txt)|_headers)$/,
  );
}
const sitemap = readFileSync("dist/sitemap.xml", "utf8");
for (const path of ["", "about/", "faq/", "privacy/", "terms/"]) {
  const html = readFileSync("dist/" + path + "index.html", "utf8");
  const url = "https://reframe.ahall.dev/" + path;
  assert.ok(html.includes('<link rel="canonical" href="' + url + '"'), path);
  assert.ok(sitemap.includes("<loc>" + url + "</loc>"), path);
  assert.match(
    html,
    /<meta property="og:image" content="https:\/\/reframe\.ahall\.dev\/reframe-social\.png"/,
  );
}
for (const [name, w, h] of [
  ["icon-192", 192, 192],
  ["icon-512", 512, 512],
  ["apple-touch-icon", 180, 180],
  ["reframe-social", 1734, 907],
  ["about-prints", 1122, 1402],
]) {
  const png = readFileSync("dist/" + name + ".png");
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), w);
  assert.equal(png.readUInt32BE(20), h);
}
const modules = files.filter((name) => name.endsWith(".wasm"));
assert.equal(modules.length, 1);
const hash = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
assert.ok(
  readFileSync("PRD.md", "utf8").includes(hash("src/anime.cjs")),
  "Upstream renderer differs from the reviewed source",
);
assert.equal(
  hash("dist/" + modules[0]),
  "a6ae97f184fabc444b0b70d77c3d16475bfb3de16ebfb58ab8b2fbf98a53835e",
);
assert.equal(
  hash("node_modules/exiftool-vendored.pl/bin/exiftool"),
  "9d5cf1edf10d1ad9b8e970a12be32cd599348335e753c61b8de66da82f98c2b4",
);
console.log(
  "Verified Pages assets and ExifTool runtime",
  files.length,
  "files",
);
