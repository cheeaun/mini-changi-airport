"""Find gaps where adjacent units share a wall on the passenger map."""
import json
from itertools import pairwise
from collections import defaultdict
from pathlib import Path

from shapely import get_parts
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

from indoor import category, decode

root = Path(__file__).resolve().parents[1]
source = root / "scripts/map"
version = json.loads((source / "current.json").read_text())["version"]
floors = json.loads((root / "data/floors.json").read_text())
access = json.loads((root / "data/access.json").read_text())
rooms = json.loads((root / "data/restrooms.json").read_text())
units = {"retail", "food", "lounge"}
plans = defaultdict(list)
for level, kind, _, shape in decode(source / version):
    key = "room" if kind in ("other", "service.toilet", "service.baby_care") else category(kind)
    if shape.area and (key in units or key == "room"):
        plans[level.replace("l5d", "l5"), key].extend(get_parts(shape))


def edges(shape, band):
    for part in get_parts(shape):
        for a, b in pairwise(part.exterior.coords):
            edge = LineString([a, b])
            if edge.length >= .1 and edge.intersects(band):
                yield edge


def gaps(a, b, wall, occupied):
    # Allow for the largest room inset (1.7 m) and coordinate rounding.
    limit = .19
    band = wall.buffer(limit, cap_style="flat")
    for left in edges(a, band):
        for right in edges(b, band):
            if left.distance(right) > limit:
                continue
            # Flat ends restrict the strip to the overlap of the two faces.
            patch = left.buffer(limit, cap_style="flat").intersection(band)
            patch = patch.intersection(right.buffer(limit, cap_style="flat"))
            patch = patch.intersection(left.union(right).convex_hull)
            for part in get_parts(patch.difference(occupied)):
                if part.area < .002 or part.interiors:
                    continue
                faces = [part.intersection(edge.buffer(.0001)) for edge in (left, right)]
                if min(face.length for face in faces) < .2:
                    continue
                if faces[0].hausdorff_distance(faces[1]) > limit:
                    continue
                ring = part.simplify(.001).exterior.coords
                yield [[round(x, 5), round(z, 5)] for x, z in list(ring)[:-1]]


result = {}
for level, floor in floors.items():
    glass = [LineString(p).buffer(.015) for p in access.get(level, {}).get("walls", [])]
    shapes = []
    for kind, ring in floor["areas"]:
        if kind in units or kind in {"void", "wall", "row", "baggage", "water", "security", "garden", "belt"}:
            if len(ring) >= 3:
                shapes.append((kind, Polygon(ring).buffer(0)))
    shapes.extend(("room", Polygon(r["p"])) for r in rooms[level] if "p" in r)
    occupied = unary_union(glass + [shape for _, shape in shapes])
    matched = []
    strips = []
    for kind, shape in shapes:
        choices = [p for p in plans[level, kind] if p.intersects(shape)]
        if not choices:
            continue
        plan = max(choices, key=lambda p: p.intersection(shape).area)
        if plan.intersection(shape).area < .5 * shape.area:
            continue
        for other, neighbor in matched:
            if shape.distance(other) > .19 or plan.equals(neighbor):
                continue
            wall = plan.boundary.intersection(neighbor.boundary)
            if wall.length > .12:
                strips.extend([kind, p] for p in gaps(shape, other, wall, occupied))
        # The room generator already joins adjacent rooms.
        if kind in units:
            matched.append((shape, plan))
    if strips:
        result[level] = strips
print(json.dumps(result, separators=(",", ":")))
