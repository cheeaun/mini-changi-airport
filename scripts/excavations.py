"""Rebuild the below-grade openings and T1 departure roof from the two local maps."""

import json, subprocess
from pathlib import Path
from shapely import LineString, Polygon, box, get_parts, unary_union

root = Path(__file__).resolve().parents[1]
floors = json.loads((root / "data/floors.json").read_text())
geo = json.loads((root / "data/geography.json").read_text())

# Cut the same curved corridors that the renderer sweeps. Stop short of
# the surface node so the stencil keeps the adjoining street intact.
drives = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import {drives} from './src/basement.js'
console.log(JSON.stringify(drives.map(({level,width,trace,ramp})=>
    [level,width,trace.slice(0,ramp?-2:undefined).map(p=>[p.x,p.z])])))
""",
        ],
        cwd=root,
    )
)


def ring(shape):
    return [[round(x, 3), round(y, 3)] for x, y in list(shape.exterior.coords)[:-1]]


# The north entrance of Jewel meets T1 arrivals at L1. Above it the departure
# crescent and its canopy occupy the southern edge of the mapped footprint.
t1 = Polygon(geo["terminals"][0]).buffer(0).difference(box(-17.15, -73.25, 8.7, -63))
result = {"t1": ring(max(get_parts(t1), key=lambda p: p.area))}
for n in range(1, 4):
    plans = [
        Polygon(p).buffer(0)
        for level, data in floors.items()
        if level.endswith(f".b{n}")
        for kind, p in data["areas"]
        if kind == "base"
    ]
    if n == 1:
        # T1/Jewel pickup roadway between the two B1 passenger islands.
        plans.append(box(-12.12, -66.36, 3.24, -62.9))
    # Leave a little space beside the plans for the retaining walls.
    cut = unary_union(plans).buffer(0.55 + n * 0.4).simplify(0.095)
    paths = [
        LineString(points).buffer(w / 2 + 0.17, cap_style="flat")
        for l, w, points in drives
        if l == f"B{n}"
    ]
    if paths:
        cut = unary_union([cut, *paths]).simplify(0.028)
    result[f"B{n}"] = [ring(p) for p in get_parts(cut)]
(root / "data/excavations.json").write_text(json.dumps(result, separators=(",", ":")) + "\n")
