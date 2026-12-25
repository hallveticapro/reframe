import io
import json
import subprocess
import threading
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image
import pytest

import capture
import server

client = TestClient(server.app, base_url=server.origin)
headers = {"Origin": server.origin}


def still(folder, filename, *tags):
    path = folder / filename
    Image.new("RGB", (37, 19), "plum").save(path)
    if tags:
        subprocess.run(
            ["exiftool", "-overwrite_original", *["-" + t for t in tags], path],
            check=True,
            capture_output=True,
        )
    return path.read_bytes()


def read(data):
    return json.loads(
        subprocess.check_output(
            ["exiftool", "-j", "-G1", "-n", "-struct", "-"], input=data
        )
    )[0]


def export(files, **policy):
    response = client.post(
        "/api/restore" if "original" in files else "/api/clean",
        headers=headers,
        files=files,
        data={"policy": json.dumps(policy)},
    )
    assert response.status_code == 200, (
        response.text[:200] if response.status_code != 200 else None
    )
    archive = zipfile.ZipFile(io.BytesIO(response.content))
    (name,) = [n for n in archive.namelist() if n.startswith("image.")]
    report = json.loads(archive.read("report.json"))
    return read(archive.read(name)), report


def test_policy_comparison():
    assert capture.compare("GPS:GPSLatitude", 0, 0.0000008) == "equivalent"
    assert capture.compare("GPS:GPSLongitude", 1, 1.00009) == "failed"
    assert capture.compare("GPS:GPSAltitude", 3.0, 3.08) == "equivalent"
    assert capture.compare("XMP-dc:Creator", "Cafe\u0301", ["Café"]) == "equivalent"
    assert capture.compare("ExifIFD:OffsetTimeOriginal", "-04:00", "-05:00") == "failed"
    assert capture.compare("ExifIFD:SubSecTimeOriginal", "007", 7) == "failed"
    assert capture.compare("ExifIFD:ExposureTime", 1 / 60, 0.0166666667) == "equivalent"


@pytest.mark.parametrize("fmt", ["jpg", "png", "webp"])
def test_restore_aliases_credits_privacy_and_verification(tmp_path, fmt):
    source = still(
        tmp_path,
        "original.jpg",
        "IFD0:Make=Synthetic",
        "ExifIFD:DateTimeOriginal=2026:11:01 01:59:00",
        "ExifIFD:OffsetTimeOriginal=-04:00",
        "ExifIFD:SubSecTimeOriginal=007",
        "XMP-exif:DateTimeOriginal=2011:01:01 12:00:00",
        "ExifIFD:LensModel=Prime",
        "ExifIFD:ISO=250",
        "ExifIFD:ExposureTime=1/200",
        "ExifIFD:FNumber=1.8",
        "ExifIFD:FocalLength=28",
        "ExifIFD:SerialNumber=TESTONLY",
        "XMP-dc:Creator=Café Example",
        "IPTC:Keywords=portrait",
        "IPTC:Keywords=synthetic",
        "IPTC:City=Imaginary",
        "IPTC:By-line=Old name",
        "GPSLatitude=5",
        "GPSLatitudeRef=S",
        "GPSLongitude=2",
        "GPSLongitudeRef=W",
        "GPSAltitude=3",
        "GPSAltitudeRef#=1",
    )
    target = still(tmp_path, "target." + fmt, "GPSAltitude=800", "GPSAltitudeRef#=0")
    after, report = export({"target": target, "original": source})
    assert report["policy"] == capture.VERSION
    assert report["status"] == "verified", report["fields"]
    assert after["IFD0:Make"] == "Synthetic"
    assert after["ExifIFD:SubSecTimeOriginal"] == "007"
    assert after["ExifIFD:OffsetTimeOriginal"] == "-04:00"
    assert after["ExifIFD:DateTimeOriginal"] == "2026:11:01 01:59:00"
    assert after["ExifIFD:ISO"] == 250 and after["ExifIFD:ExposureTime"] == 0.005
    assert (
        after["ExifIFD:ExifImageWidth"] == 37 and after["ExifIFD:ExifImageHeight"] == 19
    )
    assert (
        after["Composite:GPSLatitude"] == -5 and after["Composite:GPSLongitude"] == -2
    )
    assert after["Composite:GPSAltitude"] == -3
    assert "Café Example" in after["XMP-dc:Creator"]
    assert "ExifIFD:SerialNumber" in report["excluded"]
    assert "ExifIFD:SerialNumber" not in after
    assert "XMP-exif:DateTimeOriginal" in report["conflicts"]
    assert "IPTC:By-line" in report["conflicts"]
    assert "XMP-exif:DateTimeOriginal" not in after
    assert "IPTC:By-line" not in after
    assert report["values"]["ExifIFD:LensModel"] == "Prime"
    if fmt == "jpg":
        assert after["IPTC:Keywords"] == ["portrait", "synthetic"]
        assert after["IPTC:City"] == "Imaginary"
    else:
        assert after["XMP-dc:Subject"] == ["portrait", "synthetic"]
        assert after["XMP-photoshop:City"] == "Imaginary"
        assert report["sources"]["XMP-dc:Subject"] == "IPTC:Keywords"


def test_exclude_geo_and_read_back_no_stale_clock_or_serial(tmp_path):
    source = still(
        tmp_path,
        "source.jpg",
        "IFD0:Make=Lab",
        "DateTimeOriginal=2025:02:01 12:00:00",
        "GPSLatitude=0",
        "GPSLatitudeRef=N",
        "GPSLongitude=2",
        "GPSLongitudeRef=E",
        "XMP-iptcCore:Location=Fiction",
        "XMP-dc:Creator=Example",
        "ExifIFD:SerialNumber=Sample",
    )
    old = still(
        tmp_path,
        "target.jpg",
        "ExifIFD:SubSecTimeOriginal=999",
        "OffsetTimeOriginal=-09:00",
        "IPTC:City=Fiction",
        "IPTC:Country-PrimaryLocationCode=XYZ",
        "XMP-photoshop:State=Fiction",
        "XMP-iptcCore:Location=Fiction",
        "GPSLatitude=40",
        "GPSLatitudeRef=N",
        "GPSLongitude=22",
        "GPSLongitudeRef=W",
        "XMP-exif:GPSLatitude=35.0",
        "XMP-exif:GPSLongitude=80.0",
    )
    after, report = export(
        {"original": source, "target": old},
        location=False,
        descriptive=False,
        identifiers=True,
    )
    assert all(not capture.is_location(k) for k in after)
    assert after["ExifIFD:SerialNumber"] == "Sample"
    assert "ExifIFD:OffsetTimeOriginal" not in after
    assert "ExifIFD:SubSecTimeOriginal" not in after
    assert "XMP-dc:Creator" not in after
    assert {"XMP-iptcCore:Location", "XMP-dc:Creator", "GPS:GPSLatitude"}.issubset(
        report["excluded"]
    )
    assert all(not capture.is_location(k) for k in report["values"])
    assert {"IPTC:City", "XMP-photoshop:State", "ExifIFD:OffsetTimeOriginal"}.issubset(
        report["removed"]
    )


def test_clean_identifiers_and_snapshot_inventory(tmp_path):
    source = still(
        tmp_path,
        "raw.jpg",
        "ExifIFD:OwnerName=Synthetic person",
        "XMP-aux:SerialNumber=Test",
        "XMP-exifEX:LensSerialNumber=LensTest",
        "XMP-exifEX:OwnerName=Test",
        "IPTC:Sub-location=Fiction",
        "Artist=Preserved artist",
        "DateTimeOriginal=2020:03:08 01:59:59",
    )
    after, report = export({"target": source})
    assert report["status"] == "verified"
    assert not capture.clean_ids.intersection(after)
    assert "IPTC:Sub-location" not in after
    assert after["IFD0:Artist"] == "Preserved artist"
    r = client.post("/api/inspect", headers=headers, files={"original": source})
    assert r.status_code == 200
    body = r.json()
    assert body["private"] and body["policy"] == 2
    assert body["raw"]["ExifIFD:OwnerName"] == "Synthetic person"
    assert {"unmapped", "binaryBytes", "display"}.issubset(body)
    assert "System:Directory" not in body["raw"]
    assert capture.inventory(
        {"IFD1:ThumbnailImage": "(Binary data 1724 bytes, use -b option to extract)"}
    )["binaryBytes"] == {"IFD1:ThumbnailImage": 1724}


def test_invalid_or_partial_coordinates_do_not_transfer():
    tags = {
        "IFD0:Make": "Synthetic",
        "GPS:GPSLatitude": 0,
        "GPS:GPSLatitudeRef": "N",
        "GPS:GPSLongitude": 1,
    }
    transfer = capture.plan(tags, server.Policy(), "png")
    assert set(transfer.sources) == {"IFD0:Make"}
    assert transfer.report(tags, {}, {})["status"] == "partial"
    tags["GPS:GPSLongitudeRef"] = "E"
    tags["GPS:GPSAltitude"] = 0.1
    transfer = capture.plan(tags, server.Policy(), "png")
    assert capture.coordinates.issubset(transfer.sources)
    assert "GPS:GPSAltitude" in transfer.unsupported
    tags["GPS:GPSLongitude"] = 181
    assert not capture.coordinates.intersection(
        capture.plan(tags, server.Policy(), "png").sources
    )


def test_wrong_parts_and_protected_target(tmp_path):
    photo = still(tmp_path, "camera.jpg", "Make=Test")
    for files in [
        [("original", photo), ("original", photo)],
        [("other", photo), ("original", photo)],
        [("target", photo), ("original", b"")],
    ]:
        r = client.post("/api/restore", headers=headers, files=files)
        assert r.status_code == 422
        assert r.headers["Cache-Control"] == "no-store"
        assert "script-src 'unsafe-inline'" not in r.headers["Content-Security-Policy"]
    protected = still(
        tmp_path,
        "marked.jpg",
        "XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture",
    )
    r = client.post("/api/clean", headers=headers, files={"target": protected})
    assert r.status_code == 422
    assert "disclosure" in r.json()["action"]
    assert (
        client.post(
            "/api/inspect", headers=headers, files={"original": protected}
        ).status_code
        == 200
    )


def test_timeout_keeps_slot_until_worker_stops(monkeypatch, tmp_path):
    started, release, finished = threading.Event(), threading.Event(), threading.Event()

    def slow_job(*args):
        started.set()
        try:
            release.wait(3)
        finally:
            finished.set()

    monkeypatch.setitem(server.limits, "JOB_TIMEOUT_SECONDS", 0.25)
    monkeypatch.setattr(server, "process", slow_job)
    with TestClient(server.app, base_url=server.origin) as connection:

        def post():
            return connection.post(
                "/api/inspect", headers=headers, files={"original": b"synthetic"}
            )

        try:
            response = post()
            assert started.is_set()
            assert response.status_code == 504
            assert post().status_code == 429
            assert connection.get("/api/health").status_code == 200
        finally:
            release.set()
            assert finished.wait(1)


def test_no_temp_files_after_success_and_failure(tmp_path, monkeypatch):
    import tempfile

    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    camera = still(tmp_path, "camera.jpg", "Make=Test")
    for original in [camera, b"bad input"]:
        client.post("/api/inspect", headers=headers, files={"original": original})
        assert not list(Path(tmp_path).glob("reframe-*"))


@pytest.mark.parametrize("fmt", ["jpg", "png", "webp"])
def test_qualified_xmp_only_original(tmp_path, fmt):
    original = still(
        tmp_path,
        "xmp-camera.jpg",
        "XMP-tiff:Make=Lab",
        "XMP-tiff:Model=Studio Two",
        "XMP-exifEX:LensModel=Synthetic Prime",
        "XMP-aux:Lens=Conflicting lens",
        "XMP-exifEX:LensMake=Lab",
        "XMP-exif:ExposureTime=1/200",
        "XMP-exif:FNumber=1.8",
        "XMP-exif:FocalLength=28",
        "XMP-exif:ISO=250",
        "XMP-exif:GPSLatitude=2.5 S",
        "XMP-exif:GPSLongitude=5.75 W",
        "XMP-exifEX:SerialNumber=Private",
        "XMP-dc:Creator=Author",
        "IFD0:Artist=Wrong",
        "XMP-exif:DateTimeOriginal=2024:08:01 08:15:59-05:00",
    )
    target = still(
        tmp_path,
        "target." + fmt,
        "DateTimeOriginal=2020:09:01 08:00:00",
        "OffsetTimeOriginal=-01:00",
        "GPSLatitude=33",
        "GPSLatitudeRef=S",
        "GPSLongitude=8",
        "GPSLongitudeRef=E",
    )
    out, report = export({"original": original, "target": target})
    assert report["status"] == "verified", report["fields"]
    assert out["IFD0:Model"] == "Studio Two"
    assert out["ExifIFD:LensModel"] == "Synthetic Prime"
    assert "IFD0:Artist" not in out
    assert "Author" in out["XMP-dc:Creator"]
    assert set(report["conflicts"]) == {"XMP-aux:Lens", "IFD0:Artist"}
    assert "XMP-exifEX:SerialNumber" in report["excluded"]
    assert out["ExifIFD:ExposureTime"] == 0.005
    assert out["ExifIFD:ISO"] == 250
    assert out["XMP-exif:GPSLongitude"] == -5.75
    assert out["XMP-exif:GPSLatitude"] == -2.5
    assert "GPS:GPSLongitude" not in out
    assert "ExifIFD:DateTimeOriginal" not in out
    assert "ExifIFD:OffsetTimeOriginal" not in out
    assert out["XMP-exif:DateTimeOriginal"] == "2024:08:01 08:15:59-05:00"


def test_maker_values_require_a_named_text_field():
    tags = {
        "Canon:LensModel": "Synthetic lens",
        "Canon:SerialNumber": 1234,
        "Canon:PreviewImage": "binary",
    }
    transfer = capture.plan(tags, server.Policy(), "png")
    assert transfer.sources == {"ExifIFD:LensModel": "Canon:LensModel"}
    tags["Canon:LensModel"] = 1234
    assert capture.plan(tags, server.Policy(), "jpg").unsupported == {"Canon:LensModel"}


@pytest.mark.parametrize("fmt", ["jpg", "png", "webp"])
def test_clean_is_idempotent_and_byte_exact_on_no_match(tmp_path, fmt):
    blank = still(tmp_path, "blank." + fmt)
    marked = still(
        tmp_path,
        "tagged." + fmt,
        "ExifIFD:SerialNumber=test",
        "GPSLatitude=1",
        "GPSLatitudeRef=N",
        "GPSLongitude=1",
        "GPSLongitudeRef=W",
        "XMP-dc:Creator=Example",
    )

    def clean(raw):
        result = client.post("/api/clean", headers=headers, files={"target": raw})
        assert result.status_code == 200
        return zipfile.ZipFile(io.BytesIO(result.content)).read("image." + fmt)

    assert clean(blank) == blank
    once = clean(marked)
    assert once != marked and once == clean(once)
