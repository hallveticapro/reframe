import asyncio
import hashlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import time
import zipfile
from pathlib import Path
from urllib.parse import urlparse

import jwt
import pillow_heif
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel, ConfigDict

pillow_heif.register_heif_opener()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
origin = os.getenv("ALLOWED_ORIGINS", "http://localhost:8080")
aud = os.getenv("ACCESS_AUD")
issuer = "https://ahalllabs.cloudflareaccess.com"
keys = jwt.PyJWKClient(issuer + "/cdn-cgi/access/certs", timeout=6)
limits = {
    k: int(os.getenv(k, v))
    for k, v in dict(
        MAX_ORIGINAL_MIB=64,
        MAX_TARGET_MIB=192,
        MAX_REQUEST_MIB=260,
        MAX_OUTPUT_PIXELS=60000000,
        JOB_TIMEOUT_SECONDS=120,
    ).items()
}
Image.MAX_IMAGE_PIXELS = limits["MAX_OUTPUT_PIXELS"]
busy = asyncio.Lock()
formats = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
groups = {
    "IFD0": "Make Model Artist Copyright ImageDescription",
    "ExifIFD": "DateTimeOriginal CreateDate OffsetTimeOriginal OffsetTimeDigitized SubSecTimeOriginal SubSecTimeDigitized LensMake LensModel LensInfo ExposureTime FNumber ISO FocalLength FocalLengthIn35mmFormat ShutterSpeedValue ApertureValue ExposureMode ExposureProgram ExposureCompensation MeteringMode Flash WhiteBalance SceneCaptureType SubjectDistance DigitalZoomRatio LightSource Contrast Saturation Sharpness",
    "XMP-dc": "Creator Rights Title Description Subject",
    "XMP-xmp": "Rating",
    "XMP-exif": "DateTimeOriginal",
    "IPTC": "Keywords By-line CopyrightNotice Caption-Abstract ObjectName",
}
gps = "GPSLatitude GPSLongitude GPSLatitudeRef GPSLongitudeRef GPSAltitude GPSAltitudeRef GPSDateStamp GPSTimeStamp GPSImgDirection GPSImgDirectionRef GPSSpeed GPSSpeedRef GPSTrack GPSTrackRef GPSHPositioningError GPSMapDatum"
private = "SerialNumber LensSerialNumber OwnerName"


class Policy(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    location: bool = True
    identifiers: bool = False
    descriptive: bool = True
    clean: bool = False


def fail(status, msg):
    return JSONResponse(
        {
            "code": status,
            "stage": "metadata",
            "action": msg,
            "retryable": status >= 429,
        },
        status,
    )


@app.middleware("http")
async def guard(req: Request, call):
    health = req.url.path == "/api/health"
    if req.headers.get("host") != urlparse(origin).netloc and not (
        health and req.url.hostname in ("127.0.0.1", "localhost", "testserver")
    ):
        return fail(403, "Unknown host")
    if not health and (aud or origin.startswith("https://reframe.ahall.dev")):
        if not aud:
            return fail(503, "Access configuration required")
        token = req.headers.get("cf-access-jwt-assertion", "")
        try:
            key = await asyncio.to_thread(keys.get_signing_key_from_jwt, token)
            jwt.decode(
                token,
                key.key,
                algorithms=["RS256"],
                issuer=issuer,
                audience=aud,
                options={"require": ["exp"]},
            )
        except Exception:
            return fail(403, "Sign in through Cloudflare Access")
    if req.method == "POST":
        if (
            req.headers.get("origin") != origin
            or req.headers.get("sec-fetch-site", "same-origin") != "same-origin"
        ):
            return fail(403, "Open Reframe directly")
        if busy.locked():
            return fail(429, "Another photo is processing. Retry shortly.")
        async with busy:
            try:
                async with asyncio.timeout(limits["JOB_TIMEOUT_SECONDS"]):
                    size = int(req.headers.get("content-length", "-1"))
                    if not 0 < size <= limits["MAX_REQUEST_MIB"] * 1048576:
                        return fail(413, "Check upload size")
                    data = bytearray()
                    async for chunk in req.stream():
                        if len(data) + len(chunk) > size:
                            return fail(413, "Upload too large")
                        data.extend(chunk)
                    req._body = bytes(data)
                    del data
                    async with req.form(
                        max_files=2, max_fields=1, max_part_size=2048
                    ) as form:
                        args = {}
                        for name in ("original", "target"):
                            if name in form:
                                f = form[name]
                                if f.size > limits[f"MAX_{name.upper()}_MIB"] * 1048576:
                                    return fail(413, "Photo too large")
                                args[name] = await f.read()
                        policy = Policy.model_validate_json(form.get("policy", "{}"))
                        if req.url.path not in (
                            "/api/inspect",
                            "/api/restore",
                            "/api/clean",
                        ):
                            return fail(404, "Unknown operation")
                        response = await asyncio.to_thread(
                            process, args, policy, req.url.path
                        )
            except (TimeoutError, subprocess.TimeoutExpired):
                return fail(504, "Timed out. Try a smaller photo.")
            except HTTPException as e:
                return fail(e.status_code, e.detail)
            except Exception:
                return fail(
                    422, "Cannot verify file or metadata. Choose a valid still image."
                )
    else:
        response = await call(req)
    response.headers.update(
        {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
        }
    )
    return response


def payload(path, fmt):
    data = path.read_bytes()
    digest = hashlib.sha256()
    if fmt == "JPEG":
        i = 2
        while i < len(data):
            if data[i] != 255:
                raise ValueError()
            while data[i] == 255:
                i += 1
            marker = data[i]
            if marker == 218:
                digest.update(data[i - 1 :])
                return digest.digest()
            n = int.from_bytes(data[i + 1 : i + 3], "big")
            if n < 2:
                raise ValueError()
            if marker == 235 and data[i + 3 : i + 5] == b"JP":
                raise HTTPException(422, "Preserve this JUMBF file intact.")
            if marker < 224 or marker > 239:
                if marker != 254:
                    digest.update(data[i : i + n + 1])
            i += n + 1
        raise ValueError()
    png = fmt == "PNG"
    i = 8 if png else 12
    while i < len(data):
        name = data[i + 4 : i + 8] if png else data[i : i + 4]
        n = (
            int.from_bytes(data[i : i + 4], "big")
            if png
            else int.from_bytes(data[i + 4 : i + 8], "little")
        )
        if name in (b"IDAT", b"PLTE", b"tRNS", b"VP8 ", b"VP8L", b"ALPH"):
            digest.update(data[i + 8 : i + 8 + n])
        i += n + (12 if png else 8 + n % 2)
    if i != len(data):
        raise ValueError()
    return digest.digest()


def image(path, donor=False):
    with Image.open(path) as im:
        if im.format not in (set(formats) | ({"HEIF", "TIFF"} if donor else set())):
            raise HTTPException(415, "Unsupported photo format")
        if im.width * im.height > limits["MAX_OUTPUT_PIXELS"]:
            raise HTTPException(413, "Too many pixels")
        if not donor and getattr(im, "n_frames", 1) != 1:
            raise HTTPException(415, "Choose one still image")
        if donor:
            return im.format
        im.load()
        return (
            im.format,
            im.size,
            im.getexif().get(274, 1),
            hashlib.sha256(im.convert("RGBA").tobytes()).digest(),
            im.info.get("icc_profile"),
            payload(path, im.format),
        )


def process(files, p, route):
    deadline = time.monotonic() + limits["JOB_TIMEOUT_SECONDS"] - 1
    with tempfile.TemporaryDirectory(prefix="reframe-") as folder:

        def tool(*args):
            with tempfile.TemporaryFile() as out:
                subprocess.run(
                    ["/usr/bin/exiftool", "-config", "", *args],
                    timeout=max(0.1, deadline - time.monotonic()),
                    stdout=out,
                    stderr=subprocess.DEVNULL,
                    check=True,
                )
                out.seek(0)
                b = out.read(2097153)
                if len(b) > 2097152:
                    raise HTTPException(413, "Metadata exceeds 2 MiB")
                return b

        def read(path, *extra):
            d = json.loads(
                tool(
                    "-j",
                    "-G1",
                    "-a",
                    "-s",
                    "-struct",
                    "-api",
                    "LargeFileSupport=1",
                    *extra,
                    path,
                )
            )[0]
            return {
                k: v
                for k, v in d.items()
                if ":" in k and not k.startswith(("System:", "ExifTool:"))
            }

        def save(name):
            path = Path(folder) / name
            path.write_bytes(files[name])
            return path

        clean = route == "/api/clean"
        if not clean:
            donor = save("original")
            image(donor, True)
            tags = read(donor, "-n")
            if route == "/api/inspect":
                return JSONResponse(
                    {"raw": tags, "display": read(donor), "private": True, "policy": 1}
                )
        target = save("target")
        facts = image(target)
        ext = formats[facts[0]]
        target = target.rename(target.with_suffix("." + ext))
        before = read(target, "-n")
        if any(
            x in files["target"] for x in (b"caBX", b"C2PA", b"c2pa", b"jumb", b"JUMBF")
        ):
            raise HTTPException(422, "Possible signed content. Preserve the original.")
        opts = []
        if clean or not p.location:
            opts += [
                "-GPS:all=",
                "-XMP-exif:GPS*=",
                "-XMP-iptcExt:Location*=",
                "-XMP-photoshop:City=",
                "-XMP-photoshop:State=",
                "-XMP-photoshop:Country=",
                "-IPTC:City=",
                "-IPTC:Province-State=",
                "-IPTC:Country-PrimaryLocationName=",
                "-XMP-iptcCore:Location=",
                "-MakerNotes=",
                "-IFD1:all=",
            ]
        fields = []
        if clean:
            opts += [
                "-EXIF:SerialNumber=",
                "-EXIF:LensSerialNumber=",
                "-EXIF:OwnerName=",
            ]
        else:
            selected = groups.copy()
            if not p.descriptive:
                selected = {"IFD0": "Make Model", "ExifIFD": groups["ExifIFD"]}
            if p.identifiers:
                selected["ExifIFD"] += " " + private
            if p.location and all("GPS:" + k in tags for k in gps.split()[:4]):
                selected["GPS"] = gps
            if ext != "jpg":
                selected.pop("IPTC", None)
            fields = [
                g + ":" + k
                for g, names in selected.items()
                for k in names.split()
                if g + ":" + k in tags
            ]
            if (
                "ExifIFD:DateTimeOriginal" in fields
                and "XMP-exif:DateTimeOriginal" in fields
            ):
                fields.remove("XMP-exif:DateTimeOriginal")
            if "GPS" in selected:
                for a, b in [
                    ("GPSAltitude", "GPSAltitudeRef"),
                    ("GPSSpeed", "GPSSpeedRef"),
                    ("GPSImgDirection", "GPSImgDirectionRef"),
                    ("GPSTrack", "GPSTrackRef"),
                    ("GPSDateStamp", "GPSTimeStamp"),
                ]:
                    pair = {"GPS:" + a, "GPS:" + b}
                    if not pair.issubset(fields):
                        fields = [k for k in fields if k not in pair]
            if not fields:
                raise HTTPException(
                    422,
                    "No eligible capture fields. Save without original data or choose another original.",
                )
            opts += [
                "-TagsFromFile",
                donor,
                *["-" + f for f in fields],
                f"-ExifIFD:ExifImageWidth={facts[1][0]}",
                f"-ExifIFD:ExifImageHeight={facts[1][1]}",
            ]
        tool("-overwrite_original", "-n", *opts, target)
        after = read(target, "-n")
        if image(target) != facts:
            raise HTTPException(
                422, "Pixel, orientation or profile verification failed"
            )
        if (clean or not p.location) and any("gps" in k.lower() for k in after):
            raise HTTPException(422, "Location remains. Export a fresh PNG instead.")
        report = {f: "copied" if tags[f] == after.get(f) else "failed" for f in fields}
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w") as z:
            z.write(target, "image." + ext)
            z.writestr(
                "report.json",
                json.dumps(
                    {
                        "fields": report,
                        "status": "partial"
                        if "failed" in report.values()
                        else "verified",
                        "removed": [k for k in before if k not in after],
                    }
                ),
            )
        return Response(archive.getvalue(), media_type="application/zip")


@app.get("/api/health")
def health():
    ok = bool(shutil.which("exiftool") and os.access(tempfile.gettempdir(), os.W_OK))
    return JSONResponse(
        {"ready": ok, "version": os.getenv("REVISION", "local")}, 200 if ok else 503
    )


@app.get("/api/capabilities")
def capabilities():
    return dict(
        limits=limits,
        formats=list(formats),
        donors=["HEIC", "HEIF", "TIFF", *formats],
        policy=1,
    )


app.mount("/", StaticFiles(directory="dist", html=True, check_dir=False))
