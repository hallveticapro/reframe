import { readFileSync, writeFileSync, statSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
writeFileSync(
  "dist/licenses.txt",
  readFileSync("LICENSE", "utf8") +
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
    /^(?:assets\/[\w.-]+\.(?:js|css|woff2|wasm)|samples\/[\w-]+\.jpg|404\.html|index\.html|[\w-]+\.(?:svg|png|webmanifest|txt)|_headers)$/,
  );
}
const modules = files.filter((name) => name.endsWith(".wasm"));
assert.equal(modules.length, 1);
const hash = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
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
