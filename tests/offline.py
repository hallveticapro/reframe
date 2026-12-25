import io
import json
import os
import subprocess
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path
from PIL import Image
import pillow_heif

pillow_heif.register_heif_opener()
base = "http://localhost:8080"
for attempt in range(30):
    try:
        with urllib.request.urlopen(base + "/api/health", timeout=2) as r:
            print(json.load(r))
        break
    except OSError:
        time.sleep(0.3)
assert urllib.request.urlopen(base).status == 200
assert os.getuid() == 10001
with tempfile.TemporaryDirectory() as folder:
    donor = Path(folder) / "camera.heif"
    Image.new("RGB", (31, 27), "red").save(donor)
    subprocess.run(
        [
            "exiftool",
            "-overwrite_original",
            "-Make=Fixture",
            "-LensModel=Test",
            "-DateTimeOriginal=2001:02:03 04:05:06",
            donor,
        ],
        check=True,
    )
    buf = io.BytesIO()
    Image.new("RGBA", (63, 39), (0, 5, 12, 93)).save(buf, "PNG")
    parts = []
    for name, data in [("original", donor.read_bytes()), ("target", buf.getvalue())]:
        parts.append(
            f'--rf-test\r\nContent-Disposition: form-data; name="{name}"; filename="photo"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode()
            + data
            + b"\r\n"
        )
    body = b"".join(parts) + b"--rf-test--\r\n"
    req = urllib.request.Request(
        base + "/api/restore",
        data=body,
        headers={
            "Origin": base,
            "Content-Type": "multipart/form-data; boundary=rf-test",
        },
    )
    with urllib.request.urlopen(req) as r:
        z = zipfile.ZipFile(io.BytesIO(r.read()))
        out = z.read("image.png")
        assert json.loads(z.read("report.json"))["status"] == "verified"
        assert (
            Image.open(io.BytesIO(out)).tobytes()
            == Image.open(io.BytesIO(buf.getvalue())).tobytes()
        )
        assert (
            json.loads(subprocess.check_output(["exiftool", "-j", "-"], input=out))[0][
                "Make"
            ]
            == "Fixture"
        )
assert not list(Path("/tmp").glob("reframe-*"))
print("offline HEIF restoration, alpha and cleanup passed")
