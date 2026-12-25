import http.client
import io
import os
import time
import urllib.request
import zipfile
from pathlib import Path

from PIL import Image

assert os.environ["MAX_REQUEST_MIB"] == "96"
assert os.environ["JOB_TIMEOUT_SECONDS"] == "3"
assert os.getuid() == 10001
port = 8080
base = f"http://localhost:{port}"
for _ in range(50):
    try:
        with urllib.request.urlopen(base + "/api/health", timeout=1) as response:
            assert response.status == 200
        break
    except OSError:
        time.sleep(0.1)
else:
    raise RuntimeError("health check unavailable")
prefix = b'--test-boundary\r\nContent-Disposition: form-data; name="target"; filename="../../rf-check-private.jpg"\r\nContent-Type: image/png\r\n\r\n'
suffix = b"\r\n--test-boundary--\r\n"
photo = Image.new("RGB", (24, 13), (27, 42, 24))
encoded = io.BytesIO()
photo.save(encoded, "PNG")
good = prefix + encoded.getvalue() + suffix


def submit(data: bytes, declared: int | None = None, origin: str = base):
    conn = http.client.HTTPConnection("localhost", port, timeout=12)
    conn.request(
        "POST",
        "/api/clean",
        body=data,
        headers={
            "Origin": origin,
            "Content-Type": "multipart/form-data; boundary=test-boundary",
            "Content-Length": str(declared or len(data)),
            "Connection": "close",
        },
    )
    return conn


def check(conn: http.client.HTTPConnection, status: int):
    with conn.getresponse() as response:
        contents = response.read()
        assert response.status == status, (response.status, status)
        assert b"rf-check-private" not in contents
        assert response.headers["cache-control"] == "no-store"
        if status == 200:
            with zipfile.ZipFile(io.BytesIO(contents)) as archive:
                with Image.open(io.BytesIO(archive.read("image.png"))) as saved:
                    assert saved.size == photo.size
                    assert saved.tobytes() == photo.tobytes()
    conn.close()


def open_spools() -> int:
    handles = 0
    for directory in Path("/proc").glob("[0-9]*/fd"):
        if directory.parent.name == str(os.getpid()):
            continue
        try:
            for descriptor in directory.iterdir():
                try:
                    target = os.readlink(descriptor)
                    if target.startswith("/tmp/"):
                        handles += 1
                except OSError:
                    pass
        except (PermissionError, FileNotFoundError):
            pass
    return handles


assert not open_spools()
check(submit(good, origin="https://example.invalid"), 403)
check(submit(b"", 97 * 1024 * 1024), 413)
check(submit(prefix + b"invalid" + suffix), 422)
check(submit(good), 200)
print(
    "Origin rejection, 96 MiB limit, invalid content, sanitized filename and pixel checks passed"
)
for scenario in ("disconnect", "deadline"):
    slow = submit(prefix + b"x" * (2 * 1024 * 1024), 3 * 1024 * 1024)
    for _ in range(40):
        if open_spools():
            break
        time.sleep(0.04)
    assert open_spools(), "expected an open upload spool"
    check(submit(b"busy"), 429)
    if scenario == "disconnect":
        slow.close()
    else:
        check(slow, 504)
    for _ in range(25):
        if not open_spools():
            break
        time.sleep(0.1)
    pending = open_spools()
    assert pending == 0, f"{scenario} leaked a temporary upload"
    check(submit(good), 200)
    assert not list(Path("/tmp").glob("reframe-*"))
    assert not Path("/tmp/rf-check-private.jpg").exists()
    assert not open_spools()
print("Abort, saturation, timeout, cleanup and recovery passed")
