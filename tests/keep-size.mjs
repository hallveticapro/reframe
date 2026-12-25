import { chromium, webkit } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import assert from "node:assert/strict";

const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
const base = process.env.BASE || "http://localhost:8080";
fs.mkdirSync("artifacts/keep", { recursive: true });
execFileSync("python", [
  "-c",
  `import pillow_heif
from PIL import Image,ImageCms
pillow_heif.register_heif_opener()
source=Image.open("public/samples/cover.jpg")
exif = Image.Exif()
exif[274]=6
profile=ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
source.save("artifacts/keep/trail.jpg",icc_profile=profile,quality=94,progressive=True,exif=exif)
source.putalpha(Image.linear_gradient("L").resize(source.size))
source.save("artifacts/keep/trail.png",icc_profile=profile)
source.save("artifacts/keep/trail.webp",quality=94,icc_profile=profile)
Image.new("RGB",(140,110),"blue").save("artifacts/keep/trail.heic")
`,
]);
execFileSync("exiftool", [
  "-overwrite_original",
  "-Make=Synthetic",
  "-Model=Lab One",
  "-LensModel=Testing Prime",
  "-DateTimeOriginal=2024:01:22 18:23:47",
  "-SubSecTimeOriginal=123",
  "-OffsetTimeOriginal=-05:00",
  "-Composite:Flash#=16",
  "-GPSLatitude=0",
  "-GPSLatitudeRef=N",
  "-GPSLongitude=0",
  "-GPSLongitudeRef=W",
  "artifacts/keep/trail.heic",
]);
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    colorScheme: "dark",
  });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    window.glCalls = 0;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === "webgl") {
        window.glCalls++;
        return null;
      }
      return original.call(this, kind, ...args);
    };
  });
  page.setDefaultTimeout(15000);
  const posts = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(new URL(r.url()).pathname);
  });
  const input = page.getByLabel("Edited photos", { exact: true });
  const donor = page.getByLabel("Original photos", { exact: true });
  const action = page.locator(".primary");
  const one = page.getByRole("button", { name: "1×", exact: true });
  const download = async () => {
    const event = page.waitForEvent("download", { timeout: 90000 });
    await action.click();
    const result = await event;
    await page.getByText("Ready to save", { exact: true }).first().waitFor();
    return result;
  };
  await page.goto(base);
  assert.equal(
    await page
      .getByRole("button", { name: "3×", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  await one.click();
  assert.equal(await one.getAttribute("aria-pressed"), "true");
  await input.setInputFiles("artifacts/keep/trail.jpg");
  const local = await download();
  assert.deepEqual(
    fs.readFileSync(await local.path()),
    fs.readFileSync("artifacts/keep/trail.jpg"),
  );
  assert.deepEqual(posts, []);
  for (const ext of ["jpg", "png", "webp"]) {
    await page.reload();
    assert.equal(await one.getAttribute("aria-pressed"), "true");
    await donor.setInputFiles("artifacts/keep/trail.heic");
    await page.locator(".capture").getByText("Synthetic Lab One").waitFor();
    await input.setInputFiles("artifacts/keep/trail." + ext);
    await page.locator(".pair img").first().waitFor();
    await page.getByText("Copy metadata & download", { exact: true }).waitFor();
    if (ext === "jpg")
      await page.screenshot({ path: "artifacts/keep/metadata-only.png" });
    const result = await download();
    assert.equal(result.suggestedFilename(), "trail_optimized." + ext);
    const output = await result.path();
    const tags = JSON.parse(execFileSync("exiftool", ["-j", "-n", output]))[0];
    assert.equal(tags.Flash, 16);
    assert.deepEqual(
      [
        tags.Make,
        tags.Model,
        tags.LensModel,
        tags.DateTimeOriginal,
        tags.SubSecTimeOriginal,
        tags.OffsetTimeOriginal,
        tags.ImageWidth,
        tags.ImageHeight,
      ],
      [
        "Synthetic",
        "Lab One",
        "Testing Prime",
        "2024:01:22 18:23:47",
        123,
        "-05:00",
        496,
        372,
      ],
    );
    assert.equal(tags.MIMEType, "image/" + (ext === "jpg" ? "jpeg" : ext));
    if (ext === "jpg") assert.equal(tags.Orientation, 6);
    execFileSync("python", [
      "-c",
      `import sys
from PIL import Image
from pathlib import Path
a,b=[Path(arg) for arg in sys.argv[1:]]
source,output=Image.open(a),Image.open(b)
assert source.size==output.size and source.tobytes()==output.tobytes()
assert source.info["icc_profile"]==output.info["icc_profile"]
if source.format in ["PNG","WEBP"]:
    assert "A" in source.getbands() and source.getchannel("A").getextrema()==(0,255)
if source.format=="JPEG":
    def scan(f):
        raw=f.read_bytes()
        return raw[raw.index(b"\\xff\\xda"):]
    assert scan(a)==scan(b)
`,
      "artifacts/keep/trail." + ext,
      output,
    ]);
    await page
      .getByRole("button", { name: "View metadata", exact: true })
      .click();
    const model = page.locator("tbody tr").filter({ hasText: "Camera model" });
    assert.equal(await model.locator("td").nth(2).textContent(), "Lab One");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    assert.equal(await page.evaluate(() => window.glCalls), 0);
    console.log(
      "1×",
      ext,
      "metadata, dimensions, profile and unchanged pixels passed without WebGL",
    );
  }
  assert.deepEqual(posts, []);
} finally {
  await browser.close();
}
