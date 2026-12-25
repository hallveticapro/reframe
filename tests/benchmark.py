import argparse
import importlib.util
import json
import resource
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from PIL import Image


root = Path(__file__).resolve().parents[1]


def probe(module, fixture):
    sys.path.insert(0, str(root))
    spec = importlib.util.spec_from_file_location("server", module)
    server = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(server)
    start = time.perf_counter()
    result = server.image(Path(fixture))
    elapsed = time.perf_counter() - start
    assert result[:2] == ("PNG", (4608, 3072))
    print(
        json.dumps(
            {
                "ms": round(elapsed * 1000),
                "max_mib": round(
                    resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1
                ),
                "rgba": result[3].hex(),
            }
        )
    )


def benchmark(compare, runs):
    with tempfile.TemporaryDirectory() as tmp:
        fixture = Path(tmp) / "fixture.png"
        with Image.open(root / "public/samples/cover.jpg") as image:
            image.convert("RGBA").resize((4608, 3072)).save(fixture, compress_level=2)
        files = {"current": root / "server.py"}
        if compare:
            baseline = Path(tmp) / "prior.py"
            revision = subprocess.check_output(
                [
                    "git",
                    "rev-parse",
                    "--verify",
                    "--end-of-options",
                    compare + "^{commit}",
                ],
                cwd=root,
                text=True,
            ).strip()
            baseline.write_bytes(
                subprocess.check_output(
                    ["git", "show", revision + ":server.py"], cwd=root
                )
            )
            files[revision[:7]] = baseline
        results = {name: [] for name in files}
        for i in range(runs):
            for name, path in list(files.items())[:: (-1 if i % 2 else 1)]:
                data = subprocess.check_output(
                    [sys.executable, __file__, "--probe", path, fixture], cwd=root
                )
                results[name].append(json.loads(data))
        assert len({row["rgba"] for items in results.values() for row in items}) == 1
        for name, items in results.items():
            print(
                name,
                "median of",
                runs,
                "fresh processes",
                {
                    metric: statistics.median(row[metric] for row in items)
                    for metric in ("ms", "max_mib")
                },
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--probe", nargs=2)
    parser.add_argument("--compare")
    parser.add_argument("--runs", type=int, default=3)
    args = parser.parse_args()
    if args.probe:
        probe(*args.probe)
    else:
        benchmark(args.compare, args.runs)
