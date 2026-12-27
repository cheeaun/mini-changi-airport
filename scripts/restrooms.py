"""Estimate room footprints from the saved passenger map. Write JSON to stdout."""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

from shapely import get_parts
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

from indoor import decode

root = Path(__file__).resolve().parents[1]
source = root / "scripts/map"
version = json.loads((source / "current.json").read_text())["version"]
floors = json.loads((root / "data/floors.json").read_text())
outlines = defaultdict(list)
for level, kind, _, shape in decode(source / version):
    if kind in ("other", "service.toilet", "service.baby_care") and shape.area:
        outlines[level.replace("l5d", "l5")].extend(get_parts(shape))

plans = {}
for level, floor in floors.items():
    # Exclude shared halls, narrow wall strips and service shafts.
    rooms = [g for g in outlines[level] if 0.06 <= g.area <= 4.5
             and g.length < 12 and not g.buffer(-0.1).is_empty]
    occupied = unary_union([Polygon(r).buffer(0) for k, r in floor["areas"]
                            if k in ("void", "wall", "belt", "retail", "food",
                                     "security", "row", "water", "lounge", "bridge")])
    groups = defaultdict(list)
    for kind, title, x, z in floor["places"]:
        if kind != "wc" and not re.search("baby care|accessible", title, re.I):
            continue
        point = Point(x, z)
        if not rooms:
            continue
        i = min(range(len(rooms)), key=lambda j: (point.distance(rooms[j]), rooms[j].area))
        if point.distance(rooms[i]) <= 0.18:
            groups[i].append(point)
    plans[level] = []
    for i, pins in groups.items():
        # Offset only the outside walls. Split the result at the original
        # shared boundary so adjacent rooms keep separate entrances.
        room = rooms[i]
        neighbors = [rooms[j] for j in groups if j != i
                     and room.boundary.intersection(rooms[j].boundary).length > 0.1]
        # Keep the separate outline as a fallback if a fixture blocks the extension.
        shells = [unary_union([room, *neighbors]), room] if neighbors else [room]
        for shell in shells:
            available = shell.difference(occupied)
            for margin in (0.055, 0.11, 0.17):
                shape = available.buffer(-margin, join_style="mitre")
                if shell is not room:
                    shape = shape.intersection(room)
                for part in get_parts(shape):
                    if part.area < 0.055 or part.interiors:
                        continue
                    part = part.simplify(0.015)
                    labels = [[p.x, p.y] for p in pins if part.distance(p) < margin + 0.2]
                    if not labels:
                        continue
                    ring = [[round(x, 3), round(z, 3)] for x, z in list(part.exterior.coords)[:-1]]
                    plans[level].append([labels, ring])

json.dump(plans, sys.stdout, separators=(",", ":"))
