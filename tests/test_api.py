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


@pytest.mark.parametrize("orientation", range(1, 9))
def test_restore_preserves_orientation_profile_and_scan(tmp_path, orientation):
    from PIL import ImageCms

    target = tmp_path / "target.jpg"
    exif = Image.Exif()
    exif[274] = orientation
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    Image.new("RGB", (43, 13), "green").save(
        target, exif=exif, icc_profile=profile, progressive=True
    )
    donor = tmp_path / "donor.jpg"
    exif[274] = 1
    exif[271] = "Different"
    Image.new("RGB", (5, 6), "blue").save(donor, exif=exif)
    files = {"target": target.read_bytes(), "original": donor.read_bytes()}
    response = client.post("/api/restore", headers={"Origin": origin}, files=files)
    assert response.status_code == 200
    data = zipfile.ZipFile(io.BytesIO(response.content)).read("image.jpg")
    result = Image.open(io.BytesIO(data))
    assert result.getexif()[274] == orientation
    assert result.info["icc_profile"] == profile
    assert result.getexif()[271] == "Different"
    assert (
        data[data.index(b"\xff\xda") :]
        == files["target"][files["target"].index(b"\xff\xda") :]
    )
    assert files == {"target": target.read_bytes(), "original": donor.read_bytes()}


def test_limits_and_policy(monkeypatch):
    from server import limits

    monkeypatch.setitem(limits, "MAX_ORIGINAL_MIB", 0)
    assert (
        client.post(
            "/api/inspect", headers={"Origin": origin}, files={"original": b"x"}
        ).status_code
        == 413
    )
    assert (
        client.post(
            "/api/clean",
            headers={"Origin": origin},
            files={"target": b"x"},
            data={"policy": '{"unexpected":true}'},
        ).status_code
        == 422
    )
