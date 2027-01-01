"""Fit escalators and belts to the published plans. Run after excavations.py and bridges.py."""

import json
import math
import subprocess
from pathlib import Path
import numpy as np
import shapely as s
from shapely.ops import nearest_points

root = Path(__file__).resolve().parents[1]
BOARDING_DOOR_WIDTH = 0.36
floors = json.loads((root / "data/floors.json").read_text())
geo = json.loads((root / "data/geography.json").read_text())
bridges = json.loads((root / "data/bridges.json").read_text())
links = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import {stairPairs,levelName} from './src/directory.js'
import {heights} from './src/grade.js'
const height=l=>heights[levelName(l)]
console.log(JSON.stringify([...stairPairs.values()].flat().filter(l=>l.up).map(({p,q})=>
  [p.level,q.level,p.x,p.z,q.x,q.z,height(q.level)-height(p.level)])))
""",
        ],
        cwd=root,
    )
)


def shape(l, kinds):
    return s.unary_union(
        [s.Polygon(p).buffer(0) for k, p in floors[l]["areas"] if k in kinds]
    )


def rings(g):
    return [[round(x, 5), round(y, 5)] for x, y in list(g.coords)[:-1]]


def encode(g):
    return [
        [rings(v.exterior), *[rings(h) for h in v.interiors]]
        for v in s.get_parts(s.set_precision(g, 0.00001))
        if v.area > 0.00001
    ]


# Some outlines contain two thin paths, a surrounding frame and arrowheads.
# Reconstruct paired lanes once in the common frame.
belts = {}


def belt_layout(l):
    result = []
    for k, p in floors[l]["areas"]:
        if k != "belt":
            continue
        g = s.Polygon(p).buffer(0)
        if g.area < 0.09:
            continue
        rect = g.minimum_rotated_rectangle
        if not rect.area:
            continue
        a = np.array(rect.exterior.coords)[:4]
        v = np.roll(a, 1, axis=0) - a
        lengths = np.linalg.norm(v, axis=1)
        d, w = max(lengths), min(lengths)
        if d < 0.86 or w < 0.085 or w > 0.58 or g.area < 0.51 * rect.area:
            continue
        u = v[lengths.argmax()] / d
        result.append((w, d, a.mean(0), u))
    out = []
    while result:
        w, d, c, u = max(result, key=lambda r: r[0])
        group = [
            a
            for a in result
            if abs(a[3] @ u) > 0.96
            and abs((a[2] - c) @ u) < d * 0.38
            and abs((a[2] - c) @ np.array([u[1], -u[0]])) < 0.53
        ]
        result = [a for a in result if all(a is not b for b in group)]
        paired = len(group) > 1 or w > 0.29
        if len(group) > 1 and w < 0.29:
            delta = np.array([u[1], -u[0]])
            c = c + delta * sum((a[2] - c) @ delta for a in group) / len(group)
            d = min(r[1] for r in group)
            u = sum((r[3] if r[3] @ u > 0 else -r[3]) for r in group)
            u = u / np.linalg.norm(u)
        for sign in [-1, 1] if paired else [1]:
            pos = c + np.array([u[1], -u[0]]) * (0.109 * sign if paired else 0)
            out.append(
                [round(float(t), 6) for t in [*pos, *(u * sign), 0.163, d - 0.05]]
            )
    return out


fronts = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            "import {porticos} from './src/frontage.js';console.log(JSON.stringify(porticos))",
        ],
        cwd=root,
    )
)
plate = {}
hard = {}
bounds = {}
voids = {}
for l in floors:
    belts[l] = belt_layout(l)
    bounds[l] = shape(l, {"base"})
    voids[l] = shape(l, {"void"})
    if l in ["jewel.l2", "jewel.l3", "jewel.l4", "jewel.l5"]:
        voids[l] = voids[l].union(s.Point(-4.93, -59.57).buffer(2.91))
    if l == "jewel.l3":
        voids[l] = voids[l].union(s.box(-17, -70, 7, -60.73))
    plate[l] = bounds[l].difference(voids[l])
    if l == "t2.l1":
        # The Hub & Spoke surface and parking marks already exist outdoors.
        plate[l] = plate[l].difference(s.box(2, 38, 9, 50))
    ob = [
        shape(l, {"wall", "food", "retail", "wc", "baggage", "row", "lounge", "water"})
    ]
    ob.extend(
        s.box(x - 0.24, z - 0.24, x + 0.24, z + 0.24)
        for k, t, x, z in floors[l]["places"]
        if k == "lift"
    )
    ob.extend(
        s.LineString(
            [(x - u * d / 2, z - v * d / 2), (x + u * d / 2, z + v * d / 2)]
        ).buffer(0.116)
        for x, z, u, v, w, d in belts[l]
    )
    if l.startswith("jewel."):
        ob.append(
            s.Point(-4.93, -59.57).buffer(
                2.92 if l[-2:] in ("l2", "l3", "l4", "l5") else 1.27
            )
        )
    if l == "jewel.l3":
        ob.append(s.box(-16, -65, 6, -60.72))
    # Reserve the approach from inside each door, including on intermediate
    # storeys where a through escalator cuts a shaft.
    for f in fronts:
        if f["level"] == l:
            c, v = math.cos(f["a"]), math.sin(f["a"])
            for u in f["doors"]:
                x, z = f["x"] + c * u, f["z"] - v * u
                inset = 0.18 if l == "t1.b1" else 0.54
                ob.append(
                    s.LineString([(x, z), (x - inset * v, z - inset * c)]).buffer(0.18)
                )
    if l == "t1.l2":
        # Protect the entire drop-off street and the automatic doors.
        ob.append(s.box(-15, -72.86, 5, -68.8))
    if l == "t2.b1":
        ob.append(s.box(5.4, -18, 6.83, 7.3))
    hard[l] = s.unary_union(ob)
print("Belts", {k: len(v) for k, v in belts.items() if v})

# Place the two combs on solid floor with a clear run-out. Prefer the
# measured direction where the icons are far enough apart to give one.
reserved = {l: [] for l in floors}
banks = [None] * len(links)


def between(l, h):
    plans = list(floors)
    return plans[plans.index(l) + 1 : plans.index(h)]


def fit(i):
    l, h, x, z, u, v, rise = links[i]
    theta = math.atan2(u - x, v - z)
    length = math.hypot(u - x, v - z)
    run = max(0.88, min(2.48, rise * 1.52 + 0.264), min(1.85, length + 0.08))
    mid = np.array([(x + u) / 2, (z + v) / 2])
    low = s.unary_union([hard[l], *reserved[l]])
    middle = between(l, h)
    high = s.unary_union(
        [
            hard[h],
            *reserved[h],
            *[hard[m] for m in middle],
            *[p for m in middle for p in reserved[m]],
        ]
    )
    s.prepare(low)
    s.prepare(high)
    ideal = run
    for level in (l, h):
        s.prepare(bounds[level])
    tight = l.startswith("jewel.") and abs(x + 4.92) < 3.1 and -63 < z < -61
    # At T3 the deep atria cut through the side of two stacked banks.
    # Keep the combs entirely on the concourse in these bays.
    atrium = (
        h == "t1.l2"
        or l.startswith("t3.")
        and ((abs(x + 14) < 1 and -12 < z < -9) or (abs(x + 27) < 1 and 0 < z < 1))
    )
    for r, step, scale, run in [
        (0.7, 0.14, 1, ideal),
        (0.9, 0.105, 0.76, ideal * 0.85),
        (1.38, 0.12, 0.71, ideal * 0.8),
        (2.2, 0.14, 0.69, min(ideal * 0.8, 1.15)),
        (3.6, 0.17, 0.67, 0.91),
    ]:
        if tight:
            mid = np.array([-4.92, -61.83])
            run, scale, step = 0.99, 0.61, 0.09
        coords = np.arange(-int(r / step), int(r / step) + 1) * step
        turns = np.arange(12) * math.pi / 6
        if length > 0.3:
            turns = np.append(turns, theta)
        dx, dz, yaw = np.array(np.meshgrid(coords, coords, turns)).reshape(3, -1)
        direction = np.stack([np.sin(yaw), np.cos(yaw)], axis=1)
        side = np.stack([np.cos(yaw), -np.sin(yaw)], axis=1)
        center = mid + np.stack([dx, dz], axis=1)
        origin = center - direction * run / 2

        def rect(t0, t1, w, idx):
            a = origin[idx] + t0 * direction[idx]
            b = origin[idx] + t1 * direction[idx]
            q = side[idx] * w
            return s.polygons(np.stack([a - q, a + q, b + q, b - q], axis=1))

        score = (
            dx * dx
            + dz * dz
            + min(0.58, length * 0.41) * (1 - np.cos(yaw - theta))
            + 0.055 * np.sin(yaw * 2) ** 2
        )
        idx = np.argsort(score)
        for start in range(0, len(idx), 512):
            selected = idx[start : start + 512]
            for level, a, b in [(l, -0.32, 0.06), (h, run - 0.065, run + 0.32)]:
                selected = selected[
                    s.contains(
                        bounds[level]
                        if tight or (r > 1 and not atrium)
                        else plate[level],
                        rect(a, b, 0.222 * scale, selected),
                    )
                ]
                if not len(selected):
                    break
            if not len(selected):
                continue
            selected = selected[
                ~s.intersects(
                    low,
                    rect(
                        -0.29,
                        run + 0.16,
                        0.27 * scale + 0.024,
                        selected,
                    ),
                )
            ]
            if not len(selected):
                continue
            selected = selected[
                ~s.intersects(
                    high, rect(-0.16, run + 0.29, 0.27 * scale + 0.024, selected)
                )
            ]
            if not len(selected):
                continue
            j = selected[0]
            for level in [l, h, *middle]:
                reserved[level].append(rect(-0.275, run + 0.275, 0.26 * scale, [j])[0])
            banks[i] = [round(float(t), 6) for t in [*origin[j], yaw[j], run, scale]]
            if r > 1.38:
                print("shift", i, l, h, [x, z, u, v], banks[i])
            return
    raise ValueError(links[i])


for i in sorted(range(len(links)), key=lambda i: -links[i][-1]):
    fit(i)
print("Fitted", len(banks))

layout = {}
shafts = {l: [] for l in floors}
for (l, h, x, z, u, v, rise), (a, b, yaw, d, w) in zip(links, banks):

    def rect(t0, t1):
        return s.Polygon(
            [
                (
                    a + math.sin(yaw) * t + math.cos(yaw) * side * w,
                    b + math.cos(yaw) * t - math.sin(yaw) * side * w,
                )
                for t, side in [(t0, -0.267), (t0, 0.267), (t1, 0.267), (t1, -0.267)]
            ]
        )

    well = rect(-0.158, d - 0.08)
    for m in between(l, h):
        if plate[m].intersects(well):
            shafts[m].append(rings(rect(-0.03, d + 0.03).exterior))
        for k in floors:
            if k.split(".")[1] == m.split(".")[1]:
                plate[k] = plate[k].difference(rect(-0.03, d + 0.03))
    plate[l] = plate[l].union(rect(-0.337, 0.08))
    plate[h] = plate[h].union(rect(d - 0.08, d + 0.337))
    for m in floors:
        if m.split(".")[1] == h.split(".")[1]:
            plate[m] = plate[m].difference(well)
    key = ":".join([l, h, *[str(round(c * 100)) for c in [x, z, u, v]]])
    layout[key] = [a, b, yaw, d, w]
assert len(layout) == len(links)

# A comb can be on a tiny island surrounded by a cartographic void.
# Extend these islands to the nearest usable aisle. Reserve the machinery
# on both levels and never bridge a well, lift or tenancy.
extensions = {l: [] for l in floors}
for l in floors:
    keep = [hard[l]]
    for key, (x, z, a, d, w, *_) in layout.items():
        lo, hi, *_ = key.split(":")
        if l not in (lo, hi) and l not in between(lo, hi):
            continue
        axis = s.LineString(
            [
                (x + math.sin(a) * t, z + math.cos(a) * t)
                for t in [-0.158 if l == hi else -0.05, d + 0.05]
            ]
        )
        keep.append(axis.buffer(0.27 * w, cap_style="flat"))
    available = bounds[l].difference(s.unary_union(keep))
    open_area = available.intersection(plate[l])
    aisle = s.unary_union(
        [v for v in s.get_parts(open_area.buffer(-0.065)) if v.area > 0.57]
    )
    for key, (x, z, a, d, w, *_) in layout.items():
        lo, hi, *_ = key.split(":")
        if l not in (lo, hi):
            continue
        t = -0.23 if l == lo else d + 0.23
        p = s.Point(x + math.sin(a) * t, z + math.cos(a) * t)
        if aisle.covers(p):
            continue
        # Search the adjacent aisles in order of increasing walking distance.
        for radius in (0.15, 0.105, 0.073):
            options = available.buffer(-radius)
            part = next((v for v in s.get_parts(options) if v.covers(p)), None)
            if part is None:
                continue
            goal = part.intersection(aisle)
            if goal.is_empty:
                continue
            q = nearest_points(p, goal)[1]
            path = s.LineString([p, q]).buffer(radius, quad_segs=4)
            if path.difference(available).area < 0.00001:
                plate[l] = plate[l].union(path)
                extensions[l].extend(encode(path))
                break
        else:
            print("Verify narrow approach in test:routes", l, key, p, p.distance(aisle))
print("Extensions", sum(map(len, extensions.values())))

# Cut asphalt out of overlapping indoor base polygons, including garage
# aisles. A carriageway may sit above arrivals or below a departure floor.
street_samples = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import {ways} from './src/roads.js'
import {heights} from './src/grade.js'
console.log(JSON.stringify(ways.filter(r=>r.l>=0).map(({path,w})=>
 [w,path.getSpacedPoints(Math.ceil(path.getLength()/.08)).map(({x,y,z})=>
 [x,z,Math.abs(y-heights.L1)<.05?1:Math.abs(y-heights.L2)<.05?2:0])])))
""",
        ],
        cwd=root,
    )
)
streets = {}
for n in (1, 2):
    paths = []
    for width, pts in street_samples:
        line = []
        for x, z, lane in pts + [(0, 0, 0)]:
            if lane == n:
                line.append((x, z))
            else:
                if len(line) > 1:
                    paths.append(
                        s.LineString(line)
                        .simplify(0.01)
                        .buffer(width / 2 - 0.025, quad_segs=4)
                    )
                line = []
    streets[n] = s.unary_union(paths)
    for l in floors:
        if l.endswith(f".l{n}"):
            plate[l] = plate[l].difference(streets[n])
# The T4 passenger map includes the outdoor access roads in the garage.
# Use its exterior footprint here. Do not enclose traffic islands in glass.
drive = s.box(19, 209, 23.43, 222)
garage = next(p for p in map(s.Polygon, geo["parking"]) if p.contains(s.Point(25, 212)))
cut = plate["t4.l1"].difference(drive.difference(garage))
plate["t4.l1"] = s.MultiPolygon([p for p in s.get_parts(cut) if not drive.covers(p)])

# The independently traced T1 and Jewel plans leave a small gap between
# their arrival thresholds. Fill it before trimming shared boundaries.
for kind, title, x, z in floors["t1.l1"]["places"]:
    if title == "Connector to Jewel":
        plate["t1.l1"] = plate["t1.l1"].union(s.box(x - 0.36, -66.06, x + 0.36, -65.73))
# Floor polygons share real seams, including at the two Jewel bridge doors.
# Subtract the wells before triangulation so the same openings also apply
# to shadows, X-ray passes and the underside of each storey.
for l in floors:
    for m in floors:
        if l > m and l.split(".")[1] == m.split(".")[1]:
            plate[l] = plate[l].difference(plate[m])
plate["jewel.l3"] = plate["jewel.l3"].difference(plate["t3.l2"])
# This narrow extension is the bus ramp itself. Replace the flat spur
# with the rising carriageway up to the eastern portal.
plate["t1.b2"] = plate["t1.b2"].difference(s.box(5.6, -77, 7.4, -75.7))
# The Slide's marker on each plan is not the well. Keep its descending
# tube clear of all three slabs, with short L1 and B2 boarding platforms.
well = s.Point(-14.23, -18.66)
for l in ["t3.l1", "t3.b1", "t3.b2"]:
    plate[l] = plate[l].difference(
        well.buffer(1.05 if l == "t3.b2" else 0.79, quad_segs=12)
    )
plate["t3.l1"] = (
    plate["t3.l1"]
    .difference(s.box(-13.75, -18.8, -13.22, -18.08))
    .union(s.box(-13.995, -19.57, -13.545, -18.685))
)
plate["t3.b2"] = plate["t3.b2"].union(s.box(-13.615, -19.57, -13.165, -18.685))
# Only dissolve a divider when both lounge polygons include the same
# mapped security area. Touching lounge outlines alone are insufficient.
shared = {}
for level in ("t1.l2", "t2.l2", "t3.l2"):
    rooms = [
        (i, s.Polygon(p).buffer(0))
        for i, (kind, p) in enumerate(floors[level]["areas"])
        if kind == "gate"
    ]
    for kind, p in floors[level]["areas"]:
        if kind != "security":
            continue
        scan = s.Polygon(p).buffer(0)
        pair = [
            (i, room) for i, room in rooms
            if room.intersection(scan).area > 0.9 * scan.area
        ]
        if len(pair) < 2:
            continue
        assert len(pair) == 2
        (i, a), (j, b) = pair
        if a.intersection(b).area > 0.9 * min(a.area, b.area):
            continue  # Duplicate T2 E20/E21 trace.
        outline = a.union(b)
        assert outline.geom_type == "Polygon" and not outline.interiors
        shared.setdefault(level, []).append(
            dict(rooms=[i, j], outline=rings(outline.exterior), scanners=[p])
        )

# Some paired holdrooms split the screening annex and the bridge room into
# two touching polygons. Merge a pair only when the union is one solid
# polygon with two or three gate labels, and the pair acts as one holdroom.
# The F57-F60 block is two adjacent holdrooms. Its four gate labels must stay
# separate because the F58 and F59 boarding doors open to different rooms.
for level in ("t1.l2", "t2.l2", "t3.l2"):
    areas = floors[level]["areas"]
    rooms = [
        (i, s.Polygon(p).buffer(0))
        for i, (kind, p) in enumerate(areas)
        if kind == "gate"
    ]
    secs = [
        (i, s.Polygon(p).buffer(0))
        for i, (kind, p) in enumerate(areas)
        if kind == "security"
    ]
    places = [
        s.Point(x, z)
        for kind, title, x, z in floors[level]["places"]
        if kind == "gate" and title.startswith("Gate ")
    ]
    roots = [s.Point(item["root"]) for item in bridges.get(level, [])]
    used = {i for item in shared.get(level, []) for i in item["rooms"]}
    for a in range(len(rooms)):
        i, A = rooms[a]
        if i in used:
            continue
        for b in range(a + 1, len(rooms)):
            j, B = rooms[b]
            if j in used or A.distance(B) > 0.03:
                continue
            if A.intersection(B).area > 0.9 * min(A.area, B.area):
                continue
            inside_a = [si for si, S in secs if S.intersection(A).area > 0.9 * S.area]
            inside_b = [si for si, S in secs if S.intersection(B).area > 0.9 * S.area]
            if bool(inside_a) == bool(inside_b):
                if not (len(inside_a) == 1 and len(inside_b) == 1):
                    continue
                bridges_a = sum(A.exterior.distance(p) <= 0.1 for p in roots)
                bridges_b = sum(B.exterior.distance(p) <= 0.1 for p in roots)
                if not (
                    (bridges_a == 0 and bridges_b >= 2)
                    or (bridges_b == 0 and bridges_a >= 2)
                ):
                    continue
            elif len(inside_a or inside_b) != 1:
                continue
            outline = A.union(B).buffer(0)
            if outline.geom_type != "Polygon" or outline.interiors:
                if A.distance(B) > 0.025:
                    continue
                outline = (
                    A.buffer(0.011, join_style=2)
                    .union(B.buffer(0.011, join_style=2))
                    .buffer(-0.011, join_style=2)
                )
            if outline.geom_type != "Polygon" or outline.interiors:
                continue
            labels = [p for p in places if outline.contains(p)]
            if len(labels) < 2 or len(labels) > 3:
                continue
            scans = [
                areas[si][1]
                for si, S in secs
                if S.intersection(outline).area > 0.9 * S.area
            ]
            if not scans:
                continue
            shared.setdefault(level, []).append(
                dict(
                    rooms=[i, j],
                    outline=rings(outline.exterior),
                    scanners=scans,
                )
            )
            used.update((i, j))

# Each holdroom owns its adjacent screening areas. A screening area belongs
# to the holdroom whose boarding doors are farther from it. This keeps a
# screening area next to one boarding door with the next gate instead.
for level in ("t1.l2", "t2.l2", "t3.l2"):
    areas = floors[level]["areas"]
    rooms = [
        (i, s.Polygon(p).buffer(0))
        for i, (kind, p) in enumerate(areas)
        if kind == "gate"
    ]
    zones = [
        (i, s.Polygon(p).buffer(0), p)
        for i, (kind, p) in enumerate(areas)
        if kind == "security"
    ]
    places = [
        (title, s.Point(x, z))
        for kind, title, x, z in floors[level]["places"]
        if kind == "gate" and title.startswith("Gate ")
    ]
    roots = [s.Point(item["root"]) for item in bridges.get(level, [])]

    def clean_union(a, b):
        outline = (
            a.buffer(0.02, join_style=2)
            .union(b.buffer(0.02, join_style=2))
            .buffer(-0.02, join_style=2)
        )
        if outline.geom_type == "Polygon" and outline.interiors and all(
            s.Polygon(h).area < 0.02 for h in outline.interiors
        ):
            outline = s.Polygon(outline.exterior)
        if (
            outline.geom_type != "Polygon"
            or outline.interiors
            or not outline.is_valid
            or not outline.exterior.is_simple
        ):
            return None
        return outline

    entries = shared.get(level, [])
    used = {i for item in entries for i in item["rooms"]}
    units = []
    for item in entries:
        outline = s.Polygon(item["outline"]).buffer(0)
        units.append(
            dict(
                rooms=list(item["rooms"]),
                poly=outline,
                labels=[title for title, p in places if outline.covers(p)],
            )
        )
    for i, outline in rooms:
        if i in used:
            continue
        if any(
            outline.intersection(unit["poly"]).area
            > 0.9 * min(outline.area, unit["poly"].area)
            for unit in units
        ):
            continue
        units.append(
            dict(
                rooms=[i],
                poly=outline,
                labels=[title for title, p in places if outline.covers(p)],
            )
        )
    for unit in units:
        unit["doors"] = [
            p
            for p in roots
            if unit["poly"].contains(p)
            or unit["poly"].exterior.distance(p) <= 0.05
        ]
        unit["connected"] = any(
            unit["poly"].distance(root) <= 0.05 for root in roots
        )
        unit["zones"] = []

    for si, zone, raw in zones:
        candidates = []
        for ui, unit in enumerate(units):
            if unit["poly"].distance(zone) > 0.05:
                continue
            inside = zone.intersection(unit["poly"]).area / zone.area if zone.area else 0
            door_gap = min(
                (zone.distance(p) for p in unit["doors"]),
                default=99,
            )
            label_gap = min(
                (
                    zone.distance(p)
                    for title, p in places
                    if title in unit["labels"]
                ),
                default=99,
            )
            near = max(0, 0.7 - door_gap) if unit["doors"] else 0
            score = (
                0 if inside >= 0.5 else 1,
                round(near, 4),
                round(label_gap, 4),
                -round(inside, 4),
                -round(min(door_gap, 9), 4),
                ui,
            )
            candidates.append((score, ui))
        if not candidates:
            continue
        score, ui = min(candidates)
        units[ui]["zones"].append((score, si, zone, raw))

    for unit in units:
        outline = unit["poly"]
        scanners = []
        for _, si, zone, raw in sorted(unit["zones"], key=lambda item: item[0]):
            if zone.intersection(outline).area >= 0.9 * zone.area:
                scanners.append((si, raw))
                continue
            joined = clean_union(outline, zone)
            if joined is None:
                continue
            outline = joined
            scanners.append((si, raw))
        unit["poly"] = outline
        unit["scanners"] = [raw for _, raw in sorted(scanners)]
    shared[level] = [
        dict(
            rooms=unit["rooms"],
            outline=rings(unit["poly"].exterior),
            scanners=unit["scanners"],
            open=not unit["connected"],
        )
        for unit in units
    ]

# The passenger map occasionally repeats a boarding lounge, or draws
# neighbouring lease lines across each other. Keep one finish per patch.
finishes = {}
for l in floors:
    used = s.Polygon()
    layers = {}
    for i, (kind, p) in enumerate(floors[l]["areas"]):
        if kind not in ("food", "retail", "gate", "security", "immigration", "parking"):
            continue
        polygon = s.Polygon(p).buffer(0)
        if l.endswith((".l1", ".l2")) and kind == "parking":
            polygon = polygon.difference(streets[int(l[-1])])
            layers[i] = encode(polygon.difference(used))
        if polygon.intersection(used).area > 1e-8:
            layers[i] = encode(polygon.difference(used))
        used = used.union(polygon)
    finishes[l] = layers
    for m in floors:
        if l > m and l.split(".")[1] == m.split(".")[1]:
            assert plate[l].intersection(plate[m]).area < 0.00001, (l, m)
assert plate["t3.l2"].intersection(plate["jewel.l3"]).area < 0.00001

# Check the rounded coordinates used in the renderer after all cuts.
footprints = {l: [] for l in floors}
for key, (x, z, a, d, w, *_) in layout.items():
    lo, hi, *_ = key.split(":")

    def point(t):
        return (x + math.sin(a) * t, z + math.cos(a) * t)

    envelope = s.LineString([point(-0.1), point(d + 0.1)]).buffer(
        0.26 * w, cap_style="flat"
    )
    for level, t in [(lo, -0.12), (hi, d + 0.12)]:
        assert plate[level].covers(s.Point(point(t))), key
    for level in [lo, hi, *between(lo, hi)]:
        assert not hard[level].intersects(envelope), key
        assert not any(other.intersects(envelope) for other in footprints[level]), key
        footprints[level].append(envelope)

# Continue all visible L1 openings through the terrain into the basements.
openings = s.unary_union(
    [bounds[l].difference(plate[l]) for l in floors if l.endswith(".l1")]
)
openings = openings.difference(
    s.unary_union([p for l, p in plate.items() if l.endswith(".l1")])
)
openings = openings.difference(s.box(2, 38, 9, 50)).difference(streets[1])
# The space beside the garage is at ground level.
openings = openings.difference(s.box(19, 209, 34, 222))
pits = [
    rings(p.exterior)
    for p in s.get_parts(openings.buffer(0.055).simplify(0.008))
    if p.area > 0.025
]

# Match each apron bridge to the closest point on the outer departures
# facade. Keep the wall tangent so the doorway follows the mapped floor edge.
gates = {}
for (r, a, b), ref in geo["stands"]:
    for i, letters in enumerate(["CD", "EF", "AB", "G"]):
        if not ref or ref[0] not in letters:
            continue
        level = f"t{i + 1}.l2"
        pt = s.Point(r)
        best = None
        for part in s.get_parts(bounds[level]):
            ring = list(part.exterior.coords)
            for a, b in zip(ring, ring[1:]):
                snap = nearest_points(pt, s.LineString([a, b]))[1]
                d = pt.distance(snap)
                if best is None or d < best[0]:
                    dx, dz = b[0] - a[0], b[1] - a[1]
                    length = math.hypot(dx, dz) or 1
                    best = (d, snap, dx / length, dz / length)
        assert best[0] < 2, (ref, best[0])
        snap, tx, tz = best[1], best[2], best[3]
        gates[ref] = [
            round(snap.x, 5),
            round(snap.y, 5),
            round(tx, 5),
            round(tz, 5),
        ]
# Trim floor walls at every mapped bridge door.
gate_walls = {}
for level in ("t1.l2", "t2.l2", "t3.l2"):
    cuts = []
    for item in bridges[level]:
        x, z = item["root"]
        tx, tz = item["tangent"]
        nx, nz = -tz, tx
        half = item.get("doorWidth", BOARDING_DOOR_WIDTH) / 2 + 0.07
        depth = 0.9
        cuts.append(
            s.Polygon(
                [
                    [x - tx * half - nx * depth, z - tz * half - nz * depth],
                    [x + tx * half - nx * depth, z + tz * half - nz * depth],
                    [x + tx * half + nx * depth, z + tz * half + nz * depth],
                    [x - tx * half + nx * depth, z - tz * half + nz * depth],
                ]
            )
        )
    cut = s.unary_union(cuts) if cuts else None
    level_walls = {}
    if cut is not None:
        for index, (kind, p) in enumerate(floors[level]["areas"]):
            if kind != "wall":
                continue
            wall = s.Polygon(p).buffer(0)
            if not wall.intersects(cut):
                continue
            trimmed = wall.difference(cut)
            level_walls[str(index)] = [
                rings(part.exterior)
                for part in s.get_parts(trimmed)
                if part.geom_type == "Polygon" and part.area > 0.0005
            ]
    gate_walls[level] = level_walls

print(len(gates), "gate links")
for l, lanes in belts.items():
    lanes2 = []
    # The T2 link continues across the boundary into Jewel.
    support = plate[l].union(plate["jewel.l3"]) if l == "t2.l3" else plate[l]
    for x, z, u, v, w, d in lanes:
        axis = s.LineString(
            [(x - u * d / 2, z - v * d / 2), (x + u * d / 2, z + v * d / 2)]
        )
        assert axis.difference(support).length < 0.01, (l, x, z)
        poly = axis.buffer((w + 0.032) / 2, cap_style="flat")
        assert not any(g.intersects(poly) for g in lanes2), l
        lanes2.append(poly)


def encode_slab(level, p):
    if level == "t1.l2":
        # The official floor map leaves thin slivers beside the drop-off
        # road. Keep the refuge slab and remove the boundary crumbs.
        p = s.union_all([part for part in s.get_parts(p) if part.area >= 0.5])
    return encode(p)


(root / "data/slabs.json").write_text(
    json.dumps(
        {l: encode_slab(l, p) for l, p in plate.items()},
        separators=(",", ":"),
    )
    + "\n"
)
(root / "data/layout.json").write_text(
    json.dumps(
        dict(
            banks=layout,
            extensions=extensions,
            belts=belts,
            gates=gates,
            gateWalls=gate_walls,
            finishes=finishes,
            shared=shared,
            pits=pits,
            shafts=shafts,
        ),
        separators=(",", ":"),
    )
    + "\n"
)
