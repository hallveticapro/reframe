import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const base = new URL(process.env.BASE || "https://reframe.ahall.dev/");
assert.equal(base.protocol, "https:");
assert.equal(base.href, base.origin + "/");
const root = process.env.DIST || "dist";
const sha = (data) => createHash("sha256").update(data).digest("hex");
const get = (url) =>
  fetch(url, {
    redirect: "manual",
    credentials: "omit",
    signal: AbortSignal.timeout(60000),
  });
const files = readdirSync(root, { recursive: true })
  .filter((name) => name !== "_headers" && statSync(join(root, name)).isFile())
  .sort();
assert(files.includes("index.html") && files.includes("404.html"));
const redirect = await get("http://" + base.host + "/");
assert(
  [301, 302, 307, 308].includes(redirect.status),
  "Expected an HTTPS redirect",
);
assert.equal(redirect.headers.get("location"), base.href);
await redirect.body?.cancel();

async function verify(name) {
  const missing = name === "404.html";
  const route = missing
    ? "reframe-smoke-missing"
    : name.replace(/(^|\/)index\.html$/, "$1");
  const response = await get(new URL(route, base));
  assert.equal(response.status, missing ? 404 : 200, name + " HTTP status");
  const headers = response.headers;
  assert.equal(headers.get("x-content-type-options"), "nosniff", name);
  const policy = headers.get("content-security-policy") ?? "";
  for (const rule of [
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "worker-src 'self'",
  ])
    assert(
      policy.split(";").some((s) => s.trim() === rule),
      name + " missing " + rule,
    );
  if (name.endsWith(".wasm"))
    assert.match(headers.get("content-type") ?? "", /^application\/wasm\b/);
  if (name.startsWith("assets/"))
    assert.match(headers.get("cache-control") ?? "", /\bimmutable\b/, name);
  const actual = sha(Buffer.from(await response.arrayBuffer()));
  assert.equal(
    actual,
    sha(readFileSync(join(root, name))),
    name + " differs from the local build",
  );
  return actual + "  " + name + "\n";
}
const manifest = [];
for (let i = 0; i < files.length; i += 4) {
  manifest.push(...(await Promise.all(files.slice(i, i + 4).map(verify))));
}
console.log(
  base.host,
  files.length,
  "responses matched, including security headers, cache policy and 404. HTTP redirected to HTTPS.",
);
console.log("Public file manifest SHA-256", sha(manifest.join("")));
