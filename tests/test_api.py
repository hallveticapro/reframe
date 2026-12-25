import io
import json
import subprocess
import zipfile

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from server import app, origin

client = TestClient(app, base_url=origin)


def fixture(tmp_path, fmt, color):
    file = tmp_path / ("test." + fmt)
    Image.new("RGB", (31, 27), color).save(file)
    return file


@pytest.mark.parametrize("fmt", ["png", "webp", "jpg"])
@pytest.mark.parametrize("location", [True, False])
def test_pair(tmp_path, fmt, location):
    donor = fixture(tmp_path, "heif", "blue")
    subprocess.run(
        [
            "exiftool",
            "-Make=Fixture",
            "-Model=Camera",
            "-LensModel=Prime",
            "-DateTimeOriginal=2020:03:08 01:59:59",
            "-OffsetTimeOriginal=-05:00",
            "-SubSecTimeOriginal=078",
            "-GPSLatitude=0",
            "-GPSLatitudeRef=S",
            "-GPSLongitude=5",
            "-GPSLongitudeRef=W",
            "-GPSAltitude=3",
            "-GPSAltitudeRef#=1",
            donor,
        ],
        check=True,
    )
    target = fixture(tmp_path, fmt, "red")
    files = {
        "target": ("../../evil", target.read_bytes()),
        "original": donor.read_bytes(),
    }
    r = client.post(
        "/api/restore",
        headers={"Origin": origin},
        files=files,
        data={"policy": json.dumps(dict(location=location))},
    )
    assert r.status_code == 200, r.text[:200]
    z = zipfile.ZipFile(io.BytesIO(r.content))
    data = z.read("image." + fmt)
    tags = json.loads(
        subprocess.check_output(["exiftool", "-j", "-n", "-"], input=data)
    )[0]
    assert (
        tags["Make"] == "Fixture"
        and tags["OffsetTimeOriginal"] == "-05:00"
        and tags["SubSecTimeOriginal"] == "078"
    )
    assert ("GPSLongitude" in tags) == location
    if location:
        assert tags["GPSLongitude"] == -5
    assert Image.open(io.BytesIO(data)).tobytes() == Image.open(target).tobytes()
    r = client.post("/api/clean", headers={"Origin": origin}, files={"target": data})
    assert r.status_code == 200, r.text[:200]
    assert b"GPSLongitude" not in subprocess.check_output(
        ["exiftool", "-j", "-"],
        input=zipfile.ZipFile(io.BytesIO(r.content)).read("image." + fmt),
    )


def test_security():
    assert client.post("/api/restore").status_code == 403
    assert (
        client.post(
            "/api/inspect", headers={"Origin": origin}, files={"original": b"<html>"}
        ).status_code
        == 422
    )
