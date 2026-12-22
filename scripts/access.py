"""Fit model access zones to the passenger plans and directory snapshot.

Run after layout.py. Optional arguments are saved public Changi shop and
dining directory HTML pages. With no arguments this works entirely offline.
"""

import html
import json
from pathlib import Path
import re
import sys
from collections import defaultdict

import shapely as s

root = Path(__file__).resolve().parents[1]
floors = json.loads((root / "data/floors.json").read_text())
slabs = json.loads((root / "data/slabs.json").read_text())
finishes = json.loads((root / "data/layout.json").read_text())["finishes"]
source = root / "scripts" / "shop-areas.json"


def norm(name):
    return re.sub("[^a-z0-9]", "", name.lower())


def refresh(pages):
    by_name = defaultdict(set)
    for page in pages:
        text = html.unescape(Path(page).read_text())
        start = text.index("[", text.rindex('"data":', 0, text.index('"shopName":')))
        entries = json.JSONDecoder().raw_decode(text, start)[0]
        for store in entries:
            for loc in store["location"] or []:
                level = f"{loc['terminal']}.{loc['level']}".lower()
                by_name[level, norm(store["title"])].add(loc["area"])
    result = {}
    for level, floor in floors.items():
        if not level.startswith("t"):
            continue
        names = {}
        for kind, name, x, z in floor["places"]:
            if kind not in ("food", "retail"):
                continue
            tags = by_name[level, norm(name)]
            if tags:
                names[name] = sorted(tags)
        if names:
            result[level] = names
    source.write_text(
        json.dumps(result, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
    )


if len(sys.argv) > 1:
    refresh(sys.argv[1:])
directory = json.loads(source.read_text())

# Model estimates in local plan coordinates. Follow baggage reclaim on L1,
# the departure readers and separated Skytrain approaches on L2, and the
# public galleries above. Extents outside each slab just close the polygons.
restricted = {
    "t1.b1": s.box(11.62, -90, 20, -73),
    "t1.l1": s.box(-40, -100, 30, -70.85)
    .difference(s.box(-6.98, -74.7, -2.34, -68))
    .difference(s.box(3.1, -74.45, 9, -68)),
    "t1.l2": s.Polygon(
        [
            (-40, -140),
            (40, -140),
            (40, -65),
            (10, -65),
            (10, -79.62),
            (4.96, -79.62),
            (4.96, -80.03),
            (-1.25, -80.063),
            (-1.25, -80.755),
            (-8.8, -80.755),
            (-8.8, -80.104),
            (-21.18, -80.17),
            (-21.18, -65),
            (-40, -65),
        ]
    ),
    "t1.l3": s.Polygon(
        [
            (-40, -100),
            (25, -100),
            (25, -70),
            (7, -70),
            (7, -83.34),
            (-19, -83.4),
            (-19, -70),
            (-40, -70),
        ]
    ),
    "t2.l1": s.Polygon(
        [
            (4.92, -15.91),
            (8, -15.91),
            (8, -19.6),
            (13.36, -19.6),
            (13.36, -23),
            (18, -23),
            (18, 12.15),
            (10.1, 12.15),
            (10.1, 8.45),
            (9.4, 8.45),
            (9.4, 5.57),
            (5.95, 5.57),
            (5.95, 4.8),
            (4.92, 4.8),
        ]
    ),
    "t2.l2": s.Polygon(
        [
            (12.6, -85),
            (65, -85),
            (65, 80),
            (9, 80),
            (9, 49),
            (11.4, 49),
            (11.4, 14),
            (10.75, 14),
            (10.75, 7),
            (10.25, 7),
            (10.25, 2),
            (10.42, 2),
            (10.42, -0.5),
            (10.25, -0.5),
            (10.25, -9.8),
            (10.42, -9.8),
            (10.42, -12.7),
            (10.25, -12.7),
            (10.25, -16.64),
            (11.02, -16.64),
            (11.02, -17.65),
            (10.25, -17.65),
            (10.25, -25.87),
            (11.91, -25.87),
            (11.91, -27.47),
            (12.6, -27.47),
        ]
    ),
    "t2.l3": s.box(11, -80, 25, 60),
    "t3.l1": s.Polygon(
        [
            (-38, -80),
            (-22.1, -80),
            (-22.1, -25.65),
            (-18.66, -25.65),
            (-18.66, -20),
            (-17.49, -20),
            (-17.49, 10.09),
            (-19.12, 10.09),
            (-19.12, 16),
            (-21, 16),
            (-21, 45),
            (-38, 45),
        ]
    ),
    "t3.l2": s.Polygon(
        [
            (-45, -82),
            (-21.12, -82),
            (-21.12, -32.52),
            (-22.2, -32.52),
            (-22.2, -29.3),
            (-22.08, -29.3),
            (-22.08, -25.82),
            (-23.98, -25.82),
            (-23.98, 14),
            (-19.95, 14),
            (-19.95, 90),
            (-45, 90),
        ]
    ),
    "t3.l3": s.box(-45, -60, -26.12, 40),
    "t4.l1": s.Polygon(
        [
            (18, 150),
            (37, 150),
            (37, 204),
            (23.6, 204),
            (23.6, 186.73),
            (22.5, 186.73),
            (22.5, 173),
            (18, 173),
        ]
    ),
    "t4.l1m": s.Polygon(
        [(18, 130), (48, 130), (48, 230), (32, 230), (32, 204), (18, 204)]
    ),
    "t4.l2": s.Polygon(
        [
            (17, 130),
            (45, 130),
            (45, 230),
            (32, 230),
            (32, 208),
            (27.74, 208),
            (27.74, 181),
            (26.6, 181),
            (26.6, 174),
            (17, 174),
        ]
    ),
    "t4.l2m": s.box(25, 145, 45, 192),
}
# Model exits from reclaim to the public meeting halls. The customs
# markers are inside reclaim, not necessarily on the exit threshold.
exits = {
    "t1.l1": [(-9.85, -70.85), (0, -70.85)],
    "t2.l1": [(4.92, -9), (4.92, -1.9)],
    "t3.l1": [(-17.49, -12.4), (-17.49, 3.64)],
    "t4.l1": [(23.6, 191), (23.6, 202.6)],
}
# Stop at the two outer passport readers in each bank. Leaving the
# entire immigration polygon open lets people walk around the last lane.
readers = {
    "t1.l2": [s.box(-8.583, -81, -1.575, -80.5)],
    "t2.l2": [s.box(10.2, -12.561, 10.6, -9.939), s.box(10.2, -0.346, 10.6, 1.832)],
    "t3.l2": [s.box(-24.2, -7.437, -23.8, -3.413)],
    "t4.l2": [s.box(27.5, 196.761, 28, 203.389)],
}
out = {}
for level, zone in restricted.items():
    areas = [(k, s.Polygon(p).buffer(0)) for k, p in floors[level]["areas"]]
    floor = s.union_all([s.Polygon(p, h) for p, *h in slabs[level]])
    points = [
        (name, s.Point(x, z))
        for kind, name, x, z in floors[level]["places"]
        if kind in ("food", "retail")
    ]
    for name, pt in points:
        tags = directory.get(level, {}).get(name, [])
        if len(tags) == 1:
            assert zone.contains(pt) == (tags == ["transit"]), (level, name, pt, tags)
    # Snap to the backs of adjacent tenancies. A multi-branch brand is
    # resolved by location only. Do not infer one side for the entire brand.
    for kind, poly in areas:
        if kind not in (
            "retail",
            "food",
            "row",
            "baggage",
            "wc",
            "lounge",
        ) or not zone.boundary.intersects(poly):
            continue
        pt = next(
            (pt for name, pt in points if poly.contains(pt)),
            poly.representative_point(),
        )
        shape = poly.buffer(0.006, join_style="mitre")
        zone = zone.union(shape) if zone.contains(pt) else zone.difference(shape)
    openings = [
        p.intersection(s.union_all(readers[level]))
        for k, p in areas
        if k == "immigration" and level.endswith(".l2")
    ]
    # The station divider ends at each platform edge. Keep the gap
    # through the guideway itself clear for the shared B–E train.
    if level == "t2.l2":
        # The station deck extends past the indoor slab at the tracks.
        floor = floor.union(s.box(12.4, -29.25, 12.64, -26.2))
        openings.append(s.box(11.89, -27.5, 12.40, -26.11))
    if level == "t3.l2":
        openings.append(s.box(-21.69, -32.55, -21.21, -32.49))
    openings.extend(s.Point(x, z).buffer(0.37) for x, z in exits.get(level, []))
    zone = zone.simplify(0.004)
    line = zone.boundary.intersection(floor).difference(s.union_all(openings))

    def coords(p):
        return [[round(x, 5), round(y, 5)] for x, y in p.coords]

    # Some neighbouring units overlap in the source plan. Trim each affected
    # footprint to its own face of the glass before building walls and shelves.
    units = {}
    for i, (kind, poly) in enumerate(areas):
        if kind not in ("retail", "food") or not line.intersects(poly):
            continue
        pt = next(
            (pt for _, pt in points if poly.contains(pt)), poly.representative_point()
        )
        clipped = (
            poly.intersection(zone) if zone.contains(pt) else poly.difference(zone)
        )
        clipped = clipped.difference(
            line.buffer(0.012, join_style="mitre", cap_style="square")
        )
        piece = next(g for g in s.get_parts(clipped) if g.contains(pt))
        assert piece.area > 0.9 * poly.area and not piece.interiors, (
            level,
            i,
            piece.area,
            poly.area,
        )
        units[i] = {"ring": coords(piece.simplify(0.002).exterior)[:-1]}
        finish = finishes[level].get(str(i))
        if finish:
            units[i]["finish"] = [
                [coords(g.exterior)[:-1], *[coords(h)[:-1] for h in g.interiors]]
                for p, *holes in finish
                for g in s.get_parts(s.Polygon(p, holes).intersection(piece))
                if g.area > 0.00001
            ]
    walls = [coords(g) for g in s.get_parts(s.line_merge(line)) if g.length > 0.001]
    print(f"{level}: {len(walls)} partition runs")
    out[level] = dict(
        zones=[
            [coords(p.exterior), *[coords(h) for h in p.interiors]]
            for p in s.get_parts(zone)
        ],
        exits=exits.get(level, []),
        walls=walls,
        units=units,
    )
(root / "data/access.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
