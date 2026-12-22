"""Compare immutable passenger map captures and update directory markers offline."""

import argparse
import json
import math
import re
import tempfile
from collections import Counter
from hashlib import sha256
from pathlib import Path

import indoor

ROOT = Path(__file__).resolve().parents[1]
MAP = ROOT / "scripts/map"
LOCK = MAP / "current.json"
INDEX = MAP / "places.jsonl"
FLOORS = ROOT / "data/floors.json"
MANAGED = {"retail", "food", "fun"}


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def check(condition, message):
    if not condition:
        raise ValueError(message)


def capture(version):
    check(re.fullmatch(r"\d+\.\d+\.\d+", version), "Bad release number")
    folder = MAP / version
    raw = (folder / "manifest.json").read_bytes()
    manifest = json.loads(raw)
    check(
        manifest["version"] == version and manifest["zoom"] == 14,
        "Unexpected release or zoom",
    )
    west, south, east, north = manifest["bounds"]
    check(103 < west < east < 105 and 1 < south < north < 2, "Invalid bounds")

    def x(lon):
        return math.floor((lon + 180) / 360 * 2**14)

    def y(lat):
        return math.floor(
            (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 2**13
        )

    expected = {
        f"14-{i}-{j}.pbf"
        for i in range(x(west), x(east) + 1)
        for j in range(y(north), y(south) + 1)
    }
    check(
        expected == set(manifest["tiles"]) == {p.name for p in folder.glob("*.pbf")},
        "Incomplete tile coverage",
    )
    for name, digest in manifest["tiles"].items():
        data = (folder / name).read_bytes()
        check(data and sha256(data).hexdigest() == digest, f"Bad tile {name}")

    features = {}
    points = {}
    excluded = set()

    def record(path, extent, feature, loc, kind, project):
        props = feature["properties"]
        uid = props["uniqueId"]
        check(uid and kind and loc, "Missing map identity or classification")
        title = props.get("title", "").strip()
        if indoor.seasonal(kind, title):
            excluded.add(uid)
            return
        geometry = feature["geometry"]
        # Buffered edges may repeat or split one ID across adjacent tiles.
        meta, parts = features.setdefault(uid, (props, []))
        check(meta == props, f"Conflicting attributes for {uid}")
        parts.append((Path(path).name, extent, geometry))
        if geometry["type"] != "Point" or not title:
            return
        x, z = project(*geometry["coordinates"])
        point = {
            "id": uid,
            "level": loc,
            "kind": kind,
            "title": title,
            "x": round(x, 2),
            "z": round(z, 2),
            "ref": props.get("localRef"),
            "tags": json.loads(props.get("tags") or "[]"),
        }
        check(
            points.setdefault(uid, point) == point, f"Conflicting positions for {uid}"
        )

    model = indoor.generate(folder, record)
    index = []
    for uid, p in sorted(points.items()):
        level = p["level"].replace("l5d", "l5")
        if p["kind"].startswith("shop."):
            category = indoor.category(p["kind"])
            check(category in MANAGED, f"Review new category {p}")
            entry = (category, p["title"], p["x"], p["z"])
            if level not in model:
                p["skip"] = "unmodelled level"
            elif entry not in model[level]["places"]:
                p["skip"] = "outside floor"
            else:
                p["marker"] = category
        index.append(encode(p) + "\n")
    check(
        {p.get("marker") for p in points.values()} >= MANAGED,
        "Missing marker categories",
    )
    print(
        version,
        len(features),
        "non-seasonal features,",
        len(excluded),
        "excluded,",
        len(index),
        "named points",
    )
    return (
        {"version": version, "sha256": sha256(raw).hexdigest()},
        features,
        model,
        "".join(index).encode(),
    )


def merge(current, model):
    check(current.keys() == model.keys(), "Review changed floors")
    result = {}
    for level, floor in current.items():
        # Keep every other record in its existing order. Insert the managed
        # subsequence at its source offsets, even if unrelated POIs differ.
        places = [p for p in floor["places"] if p[0] not in MANAGED]
        for i, p in enumerate(model[level]["places"]):
            if p[0] in MANAGED:
                places.insert(i, list(p))
        result[level] = {**floor, "places": places}
    return result


def changes(before, after):
    for uid in sorted(before.keys() | after.keys()):
        old, new = before.get(uid), after.get(uid)
        if old == new:
            continue

        def label(item):
            if item is None:
                return "-"
            p = item[0]
            return " ".join(
                [
                    p["dimension_where"],
                    p["dimension_what"],
                    p.get("title", ""),
                    p.get("localRef", ""),
                ]
            )

        print(uid, label(old), "->", label(new))
        if old and new:
            a, b = old[0], new[0]
            for field in sorted(a.keys() | b.keys()):
                if a.get(field) != b.get(field):
                    print(" ", field, a.get(field), "->", b.get(field))
            if old[1] != new[1]:
                print("  geometry changed")


def replace(path, data):
    if path.exists() and path.read_bytes() == data:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
    Path(f.name).chmod(0o644)
    Path(f.name).replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["diff", "apply", "verify"])
    parser.add_argument("version", nargs="?")
    parser.add_argument(
        "--full", action="store_true", help="Include geometry and every modelled place"
    )
    args = parser.parse_args()
    current = json.loads(FLOORS.read_bytes())
    lock = json.loads(LOCK.read_bytes())
    check(args.command != "verify" or not args.version, "Verify takes no release")
    version = args.version or lock["version"]
    target, features, model, index = capture(version)
    if version != lock["version"]:
        previous, old, _, _ = capture(lock["version"])
        check(previous == lock, "Previous manifest changed")
        changes(old, features)
    else:
        check(target == lock, "Manifest changed")
    result = json.loads(encode(model)) if args.full else merge(current, model)
    check(result.keys() == current.keys(), "Review changed floors")
    for level, floor in current.items():
        a = Counter(map(tuple, floor["places"]))
        b = Counter(map(tuple, result[level]["places"]))
        for sign, delta in [("-", a - b), ("+", b - a)]:
            for p in sorted(delta.elements()):
                print(sign, level, *p)
        if a == b and floor["places"] != result[level]["places"]:
            print(level, "marker order changed")
        source = Counter(model[level]["places"])
        for sign, delta in [("-", b - source), ("+", source - b)]:
            for p in sorted(delta.elements()):
                print("Deferred", sign, level, *p)
        if any(floor.get(k) != model[level].get(k) for k in ("areas", "bays")):
            print(
                level,
                "geometry will change"
                if args.full
                else "geometry changes left for review",
            )
    for line in index.splitlines():
        p = json.loads(line)
        if "skip" in p:
            print("Skipped", p["level"], p["title"], p["skip"])
    if args.command == "verify":
        check(INDEX.read_bytes() == index, "Stale places index")
        check(current == result, "Stale floors or markers")
    if args.command == "apply":
        replace(FLOORS, encode(result).encode())
        replace(INDEX, index)
        replace(LOCK, (json.dumps(target, indent=2) + "\n").encode())


if __name__ == "__main__":
    main()
