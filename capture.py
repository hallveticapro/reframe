import math
import re
import unicodedata
from dataclasses import dataclass, field


VERSION = 2


def names(group, keys):
    return {group + ":" + k for k in keys.split()}


equipment = (
    names("IFD0", "Make Model")
    | names(
        "ExifIFD",
        "DateTimeOriginal CreateDate OffsetTimeOriginal OffsetTimeDigitized SubSecTimeOriginal SubSecTimeDigitized "
        "LensMake LensModel LensInfo ExposureTime FNumber ISO FocalLength FocalLengthIn35mmFormat "
        "ShutterSpeedValue ApertureValue ExposureMode ExposureProgram ExposureCompensation MeteringMode Flash "
        "WhiteBalance SceneCaptureType SubjectDistance DigitalZoomRatio LightSource Contrast Saturation Sharpness",
    )
    | {"XMP-exif:DateTimeOriginal"}
)
descriptions = (
    names("IFD0", "Artist Copyright ImageDescription")
    | names("XMP-dc", "Creator Rights Title Description Subject")
    | {"XMP-xmp:Rating"}
)
identifiers = names("ExifIFD", "SerialNumber LensSerialNumber OwnerName")
places = names("XMP-photoshop", "City State Country") | names(
    "XMP-iptcCore", "CountryCode Location"
)
coordinates = names("GPS", "GPSLatitude GPSLatitudeRef GPSLongitude GPSLongitudeRef")
gps_pairs = [
    names("GPS", pair)
    for pair in (
        "GPSAltitude GPSAltitudeRef",
        "GPSDateStamp GPSTimeStamp",
        "GPSImgDirection GPSImgDirectionRef",
        "GPSSpeed GPSSpeedRef",
        "GPSTrack GPSTrackRef",
    )
]
gps = coordinates.union(*gps_pairs, names("GPS", "GPSHPositioningError GPSMapDatum"))
iptc = {
    "IPTC:Keywords": "XMP-dc:Subject",
    "IPTC:By-line": "XMP-dc:Creator",
    "IPTC:CopyrightNotice": "XMP-dc:Rights",
    "IPTC:Caption-Abstract": "XMP-dc:Description",
    "IPTC:ObjectName": "XMP-dc:Title",
    "IPTC:City": "XMP-photoshop:City",
    "IPTC:Province-State": "XMP-photoshop:State",
    "IPTC:Country-PrimaryLocationName": "XMP-photoshop:Country",
    "IPTC:Country-PrimaryLocationCode": "XMP-iptcCore:CountryCode",
    "IPTC:Sub-location": "XMP-iptcCore:Location",
}
structured_places = places | {k for k, v in iptc.items() if v in places}
clean_ids = (
    identifiers
    | names("XMP-aux", "SerialNumber LensSerialNumber OwnerName")
    | names("XMP-exifEX", "SerialNumber LensSerialNumber OwnerName")
)
aliases = {
    "IFD0:Make": ("XMP-tiff:Make",),
    "IFD0:Model": ("XMP-tiff:Model",),
    "ExifIFD:LensMake": ("XMP-exifEX:LensMake",),
    "ExifIFD:LensModel": (
        "XMP-exifEX:LensModel",
        "XMP-aux:Lens",
        "Canon:LensModel",
        "Nikon:LensModel",
    ),
    **{
        "ExifIFD:" + k: ("XMP-exif:" + k,)
        for k in (
            "ExposureTime",
            "FNumber",
            "ISO",
            "FocalLength",
            "ExposureProgram",
            "ExposureMode",
            "WhiteBalance",
        )
    },
    **{
        "ExifIFD:" + k: ("XMP-exifEX:" + k, "XMP-aux:" + k)
        for k in ("SerialNumber", "LensSerialNumber", "OwnerName")
    },
}
credits = {
    "IFD0:Artist": ("XMP-dc:Creator", "IPTC:By-line"),
    "IFD0:Copyright": ("XMP-dc:Rights", "IPTC:CopyrightNotice"),
    "IFD0:ImageDescription": ("XMP-dc:Description", "IPTC:Caption-Abstract"),
}
xmp_coordinates = names("XMP-exif", "GPSLatitude GPSLongitude")
alternate_tags = {name for alternatives in aliases.values() for name in alternatives}
all_fields = (
    equipment
    | descriptions
    | identifiers
    | places
    | gps
    | set(iptc)
    | alternate_tags
    | xmp_coordinates
)


def is_location(tag):
    return (
        any(token in tag.lower() for token in ("gps", "latitude", "longitude"))
        or tag in structured_places
        or tag.startswith("XMP-iptcExt:Location")
    )


def normalized(value):
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value)
    if isinstance(value, list):
        return [normalized(v) for v in value]
    return value


def compare(name, source, result):
    if source == result:
        return "copied"
    if result is None:
        return "failed"
    if isinstance(source, (int, float)) and isinstance(result, (int, float)):
        tolerance = {
            "GPS:GPSLatitude": 1e-6,
            "GPS:GPSLongitude": 1e-6,
            "XMP-exif:GPSLatitude": 1e-6,
            "XMP-exif:GPSLongitude": 1e-6,
            "GPS:GPSAltitude": 0.1,
        }.get(name, 1e-9)
        return (
            "equivalent"
            if math.isclose(source, result, rel_tol=0, abs_tol=tolerance)
            else "failed"
        )
    a, b = normalized(source), normalized(result)
    if a == b or [a] == b or a == [b]:
        return "equivalent"
    return "failed"


def coherent_gps(tags):
    lat, lon = tags.get("GPS:GPSLatitude"), tags.get("GPS:GPSLongitude")
    return (
        isinstance(lat, (int, float))
        and 0 <= lat <= 90
        and isinstance(lon, (int, float))
        and 0 <= lon <= 180
        and tags.get("GPS:GPSLatitudeRef") in ("N", "S")
        and tags.get("GPS:GPSLongitudeRef") in ("E", "W")
    )


@dataclass
class Transfer:
    sources: dict[str, str] = field(default_factory=dict)
    excluded: set[str] = field(default_factory=set)
    unsupported: set[str] = field(default_factory=set)
    conflicts: set[str] = field(default_factory=set)

    def report(self, source, before, after):
        fields = {
            name: compare(name, source[key], after.get(name))
            for name, key in self.sources.items()
        }
        return {
            "policy": VERSION,
            "fields": fields,
            "values": {name: after[name] for name in self.sources if name in after},
            "sources": {name: key for name, key in self.sources.items() if key != name},
            "status": "partial"
            if self.unsupported or "failed" in fields.values()
            else "verified",
            "removed": sorted(before.keys() - after.keys()),
            "excluded": sorted(self.excluded),
            "unsupported": sorted(self.unsupported),
            "conflicts": sorted(self.conflicts),
        }


def plan(tags, policy, extension):
    result = Transfer()
    allowed = equipment.copy()
    if policy.descriptive:
        allowed.update(descriptions)
    if policy.identifiers:
        allowed.update(identifiers)
    if policy.location:
        allowed.update(places)
        location = gps.intersection(tags)
        if coherent_gps(tags):
            for pair in gps_pairs:
                if not pair.issubset(location):
                    result.unsupported.update(location & pair)
                    location -= pair
            allowed.update(location)
        else:
            result.unsupported.update(location)
            if xmp_coordinates.intersection(tags):
                lat, lon = (
                    tags.get("XMP-exif:GPSLatitude"),
                    tags.get("XMP-exif:GPSLongitude"),
                )
                if (
                    isinstance(lat, (int, float))
                    and -90 <= lat <= 90
                    and isinstance(lon, (int, float))
                    and -180 <= lon <= 180
                ):
                    allowed.update(xmp_coordinates)
                else:
                    result.unsupported.update(xmp_coordinates.intersection(tags))
    for suffix, clock in (
        ("Original", "DateTimeOriginal"),
        ("Digitized", "CreateDate"),
    ):
        if "ExifIFD:" + clock not in tags:
            allowed -= names("ExifIFD", f"OffsetTime{suffix} SubSecTime{suffix}")
    if "ExifIFD:DateTimeOriginal" in tags and "XMP-exif:DateTimeOriginal" in tags:
        allowed.discard("XMP-exif:DateTimeOriginal")
        if tags["ExifIFD:DateTimeOriginal"] != tags["XMP-exif:DateTimeOriginal"]:
            result.conflicts.add("XMP-exif:DateTimeOriginal")
    for tag, preferred in credits.items():
        if tag not in tags or tag not in allowed:
            continue
        best = next((k for k in preferred if k in tags), None)
        if best and compare(tag, tags[tag], tags[best]) == "failed":
            allowed.discard(tag)
            result.conflicts.add(tag)
    for key in sorted(allowed.intersection(tags)):
        result.sources[key] = key
    for dst, alternates in aliases.items():
        if dst not in allowed:
            continue
        for src in alternates:
            if src not in tags:
                continue
            prior = result.sources.get(dst)
            if prior:
                if compare(dst, tags[prior], tags[src]) == "failed":
                    result.conflicts.add(src)
            elif (
                src == "XMP-exif:ISO"
                and isinstance(tags[src], list)
                and len(tags[src]) == 1
                and isinstance(tags[src][0], int)
            ):
                result.sources[dst] = src
            elif not isinstance(tags[src], (int, float, str)) or (
                src.startswith(("Canon:", "Nikon:")) and not isinstance(tags[src], str)
            ):
                result.unsupported.add(src)
            else:
                result.sources[dst] = src
    for key, xmp in iptc.items():
        if key not in tags or xmp not in allowed:
            continue
        if xmp in tags and compare(key, tags[key], tags[xmp]) == "failed":
            result.conflicts.add(key)
        elif extension == "jpg":
            result.sources[key] = key
        elif xmp not in tags:
            result.sources[xmp] = key
    result.excluded = (
        (all_fields & tags.keys())
        - set(result.sources.values())
        - result.unsupported
        - result.conflicts
    )
    return result


def removal_options(clean, location, transfer):
    options = []
    if (
        clean
        or not location
        or coordinates.issubset(transfer.sources)
        or xmp_coordinates.issubset(transfer.sources)
    ):
        options += ["-GPS:all=", "-XMP-exif:GPS*=", "-XMP-iptcExt:Location*="]
        options += ["-" + name + "=" for name in sorted(structured_places)]
    if clean or not location:
        options += ["-MakerNotes=", "-IFD1:all="]
    if clean:
        options += ["-" + name + "=" for name in sorted(clean_ids)]
    for suffix, clock in (
        ("Original", "DateTimeOriginal"),
        ("Digitized", "CreateDate"),
    ):
        if "ExifIFD:" + clock in transfer.sources:
            for kind in ("OffsetTime", "SubSecTime"):
                if "ExifIFD:" + kind + suffix not in transfer.sources:
                    options.append("-ExifIFD:" + kind + suffix + "=")
    if "ExifIFD:DateTimeOriginal" in transfer.sources:
        options.append("-XMP-exif:DateTimeOriginal=")
    elif "XMP-exif:DateTimeOriginal" in transfer.sources:
        options += [
            "-ExifIFD:DateTimeOriginal=",
            "-ExifIFD:OffsetTimeOriginal=",
            "-ExifIFD:SubSecTimeOriginal=",
        ]
    return options


def inventory(raw):
    binary = {}
    for name, value in raw.items():
        if isinstance(value, str) and (
            match := re.match(r"^\(Binary data (\d+) bytes", value)
        ):
            binary[name] = int(match[1])
    return {"binaryBytes": binary, "unmapped": sorted(raw.keys() - all_fields)}
