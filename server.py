import asyncio
import hashlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import time
import threading
import zipfile
from pathlib import Path
from urllib.parse import urlparse

import capture
import jwt
import pillow_heif
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel, ConfigDict
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartParser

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
processing = threading.Lock()
formats = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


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


async def upload(req: Request, size: int):
    received = 0
    async for chunk in req.stream():
        received += len(chunk)
        if received > size:
            raise HTTPException(413, "Upload too large")
        yield chunk
    if received != size:
        raise HTTPException(422, "The upload ended early. Select the photo again.")


async def receive_photos(req: Request, expected: set[str]):
    size = int(req.headers.get("content-length", "-1"))
    if not 0 < size <= limits["MAX_REQUEST_MIB"] * 1048576:
        raise HTTPException(413, "Check upload size")
    parser = MultiPartParser(
        req.headers,
        upload(req, size),
        max_files=len(expected),
        max_fields=1,
        max_part_size=2048,
    )
    form = await parser.parse()
    try:
        if set(form) - {"policy"} != expected or len(form.multi_items()) != len(form):
            raise HTTPException(422, "Select one file for each photo slot.")
        policy = Policy.model_validate_json(form.get("policy", "{}"))
        files = {}
        for name in expected:
            photo = form[name]
            if not isinstance(photo, UploadFile) or not photo.size:
                raise HTTPException(422, "Choose a nonempty image file.")
            if photo.size > limits[f"MAX_{name.upper()}_MIB"] * 1048576:
                raise HTTPException(413, "Photo too large")
            files[name] = await photo.read()
        return files, policy
    finally:
        await form.close()


def process_exclusive(files, policy, route, deadline):
    if not processing.acquire(blocking=False):
        raise HTTPException(429, "Another photo is processing. Retry shortly.")
    try:
        return process(files, policy, route, deadline)
    finally:
        processing.release()


routes = {
    "/api/inspect": {"original"},
    "/api/restore": {"original", "target"},
    "/api/clean": {"target"},
}


@app.middleware("http")
async def guard(req: Request, call):
    response = await authorized_request(req, call)
    response.headers.update(
        {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
            "Cross-Origin-Resource-Policy": "same-origin",
            "Content-Security-Policy": "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
        }
    )
    return response


async def authorized_request(req: Request, call):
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
    if req.method != "POST":
        return await call(req)
    if (
        req.headers.get("origin") != origin
        or req.headers.get("sec-fetch-site", "same-origin") != "same-origin"
    ):
        return fail(403, "Open Reframe directly")
    expected = routes.get(req.url.path)
    if expected is None:
        return fail(404, "Unknown operation")
    if busy.locked() or processing.locked():
        return fail(429, "Another photo is processing. Retry shortly.")
    async with busy:
        try:
            timeout = limits["JOB_TIMEOUT_SECONDS"]
            deadline = time.monotonic() + timeout
            async with asyncio.timeout(timeout):
                files, policy = await receive_photos(req, expected)
                return await asyncio.to_thread(
                    process_exclusive, files, policy, req.url.path, deadline
                )
        except (TimeoutError, subprocess.TimeoutExpired):
            return fail(504, "Timed out. Try a smaller photo.")
        except HTTPException as error:
            return fail(error.status_code, error.detail)
        except Image.DecompressionBombError:
            return fail(413, "Too many pixels")
        except Exception:
            return fail(
                422, "Cannot verify file or metadata. Choose a valid still image."
            )


def payload(path, fmt):
    data = path.read_bytes()
    raw = memoryview(data)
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
                digest.update(raw[i - 1 :])
                return digest.digest()
            n = int.from_bytes(data[i + 1 : i + 3], "big")
            if n < 2:
                raise ValueError()
            if marker == 235 and data[i + 3 : i + 5] == b"JP":
                raise HTTPException(422, "Preserve this JUMBF file intact.")
            if marker < 224 or marker > 239:
                if marker != 254:
                    digest.update(raw[i : i + n + 1])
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
            digest.update(raw[i + 8 : i + 8 + n])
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
        digest = hashlib.sha256()
        band_height = max(1, 1048576 // im.width)
        for y in range(0, im.height, band_height):
            strip = im.crop((0, y, im.width, min(im.height, y + band_height)))
            digest.update(strip.convert("RGBA").tobytes())
        return (
            im.format,
            im.size,
            im.getexif().get(274, 1),
            digest.digest(),
            im.info.get("icc_profile"),
            payload(path, im.format),
        )


def process(files, p, route, deadline):
    with tempfile.TemporaryDirectory(prefix="reframe-") as folder:
        write_warning = False

        def tool(*args):
            nonlocal write_warning
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError()
            with (
                tempfile.TemporaryFile() as out,
                tempfile.TemporaryFile() as diagnostics,
            ):
                subprocess.run(
                    ["/usr/bin/exiftool", "-config", "", *args],
                    timeout=remaining,
                    stdout=out,
                    stderr=diagnostics,
                    check=True,
                )
                if args[0] == "-overwrite_original" and diagnostics.tell():
                    write_warning = True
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
        tags = {}
        if not clean:
            donor = save("original")
            image(donor, True)
            if route == "/api/inspect":
                raw = read(donor, "-n", "-u")
                return JSONResponse(
                    {
                        "raw": raw,
                        "display": read(donor, "-u"),
                        "private": True,
                        "policy": capture.VERSION,
                        **capture.inventory(raw),
                    }
                )
            tags = read(donor, "-n")
        target = save("target")
        facts = image(target)
        ext = formats[facts[0]]
        target = target.rename(target.with_suffix("." + ext))
        before = read(target, "-n")
        if any(
            x in files["target"] for x in (b"caBX", b"C2PA", b"c2pa", b"jumb", b"JUMBF")
        ) or any(
            token in key.lower()
            for key in before
            for token in ("digitalsourcetype", "aiinfo", "generative", "c2pa", "jumbf")
        ):
            raise HTTPException(
                422, "Possible signed content or disclosure. Preserve the original."
            )
        transfer = capture.Transfer() if clean else capture.plan(tags, p, ext)
        opts = capture.removal_options(clean, p.location, transfer)
        if not clean:
            if not transfer.sources:
                raise HTTPException(
                    422,
                    "No eligible capture fields. Choose another original or save without its data.",
                )
            opts += [
                "-TagsFromFile",
                donor,
                *[
                    "-" + dst if dst == src else "-" + dst + "<" + src
                    for dst, src in transfer.sources.items()
                ],
                f"-ExifIFD:ExifImageWidth={facts[1][0]}",
                f"-ExifIFD:ExifImageHeight={facts[1][1]}",
            ]
        tool("-overwrite_original", "-n", *opts, target)
        after = read(target, "-n")
        if image(target) != facts:
            raise HTTPException(
                422, "Pixel, orientation or profile verification failed"
            )
        if (clean or not p.location) and any(capture.is_location(k) for k in after):
            raise HTTPException(422, "Location remains. Export a fresh PNG instead.")
        if clean and capture.clean_ids.intersection(after):
            raise HTTPException(
                422, "Device identifiers remain. Export a fresh PNG instead."
            )
        if (
            not clean
            and (
                after.get("ExifIFD:ExifImageWidth"),
                after.get("ExifIFD:ExifImageHeight"),
            )
            != facts[1]
        ):
            raise HTTPException(422, "The saved EXIF dimensions could not be verified.")
        report = transfer.report(tags, before, after)
        if write_warning:
            report.update(status="partial", writeWarning=True)
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w") as z:
            z.write(target, "image." + ext)
            z.writestr("report.json", json.dumps(report))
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
        policy=capture.VERSION,
    )


app.mount("/", StaticFiles(directory="dist", html=True, check_dir=False))
