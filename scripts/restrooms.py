"""Estimate room footprints from the saved passenger map. Write JSON to stdout."""
import json
import math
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
    # A larger service area can hold several facilities. Use room-sized
    # outlines only, and skip long strips and shared halls.
    def room_like(g):
        if g.geom_type != "Polygon" or g.area < 0.06 or g.buffer(-0.1).is_empty:
            return False
        if g.area <= 4.5 and g.length < 12:
            return False
        if g.area > 8:
            return False
        corners = list(g.minimum_rotated_rectangle.exterior.coords)
        sides = sorted((math.dist(corners[0], corners[1]),
                        math.dist(corners[1], corners[2])))
        return sides[0] > 0 and sides[1] / sides[0] <= 3
    shared = [g for g in outlines[level] if room_like(g)]
    occupied = unary_union([Polygon(r).buffer(0) for k, r in floor["areas"]
                            if k in ("void", "wall", "belt", "retail", "food",
                                     "security", "row", "water", "lounge", "bridge")])
    groups = defaultdict(list)
    leftover = []
    for kind, title, x, z in floor["places"]:
        if kind != "wc" and not re.search("baby care|accessible", title, re.I):
            continue
        point = Point(x, z)
        if rooms:
            i = min(range(len(rooms)), key=lambda j: (point.distance(rooms[j]), rooms[j].area))
            if point.distance(rooms[i]) <= 0.18:
                groups[i].append(point)
                continue
        leftover.append(point)
    extra = defaultdict(list)
    for point in leftover:
        near = [(point.distance(g), g.area, j) for j, g in enumerate(shared)
                if point.distance(g) <= 0.18]
        if near:
            near.sort(key=lambda item: (item[1], item[0]))
            extra[near[0][2]].append(point)
    plans[level] = []
    batches = [(rooms[i], pins, [rooms[j] for j in groups if j != i
                                and rooms[i].boundary.intersection(rooms[j].boundary).length > 0.1])
               for i, pins in groups.items()]
    batches += [(shared[j], pins, []) for j, pins in extra.items()]
    for room, pins, neighbors in batches:
        # Offset only the outside walls. Split the result at the original
        # shared boundary so adjacent rooms keep separate entrances.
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
