"""Cut drive-throughs and mapped bridge doors from the terminal outlines."""

import json
import subprocess
from pathlib import Path
import shapely as s

root = Path(__file__).resolve().parents[1]
BOARDING_DOOR_WIDTH = 0.36
geo = json.loads((root / "data/geography.json").read_text())
terminals = json.loads((root / "data/footprints.json").read_text())["terminals"]
roads = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import {ways,cargoWays} from './src/roads.js'
console.log(JSON.stringify([...ways,...cargoWays].filter(r=>r.l>=0).map(({path,w})=>
  [w,path.getSpacedPoints(Math.ceil(path.getLength()/.08)).map(({x,z})=>[x,z])])))
""",
        ],
        cwd=root,
    )
)
clear = s.unary_union(
    [s.LineString(p).buffer(w / 2 + 0.12, quad_segs=6) for w, p in roads]
)


walk = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            "import {t2Walk} from './src/frontage.js'; console.log(JSON.stringify(t2Walk))",
        ],
        cwd=root,
    )
)
def extend(points):
    first = (points[0][0] - points[1][0], points[0][1] - points[1][1])
    last = (points[-1][0] - points[-2][0], points[-1][1] - points[-2][1])
    def unit(dx, dz):
        length = (dx * dx + dz * dz) ** 0.5 or 1
        return dx / length, dz / length
    a, b = unit(*first), unit(*last)
    return [
        [points[0][0] + a[0] * 0.5, points[0][1] + a[1] * 0.5],
        *points,
        [points[-1][0] + b[0] * 0.5, points[-1][1] + b[1] * 0.5],
    ]


passage = s.LineString(extend(walk)).buffer(0.22, cap_style=2, join_style=2)


def contours(p, cut=None, keep=None):
    building = s.Polygon(p).buffer(0)
    if cut:
        building = building.difference(cut)
    parts = building.difference(clear).simplify(0.028)
    assert parts.difference(building.buffer(0.04)).area < 0.0001
    return [
        [
            [[round(x, 4), round(z, 4)] for x, z in ring.coords[:-1]]
            for ring in [part.exterior, *part.interiors]
        ]
        for part in s.get_parts(parts)
        if part.area > 0.16 and (not keep or keep(part))
    ]


# The T1 outline includes the refuge between its drop-off lanes.
# Keep the other terminals' mapped pieces as they are.
road_reserve = clear.buffer(0.55, join_style=2)


def building_face(part):
    return part.difference(road_reserve).area > 0.02


bridges = json.loads((root / "data/bridges.json").read_text())
doors = []
for index, level in enumerate(("t1.l2", "t2.l2", "t3.l2")):
    cuts = []
    for item in bridges[level]:
        [x, z], [tx, tz] = item["root"], item["tangent"]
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
    doors.append(s.unary_union(cuts))
frontages = {
    "terminals": [
        contours(
            p,
            doors[i] if i < 3 else None,
            building_face if i == 0 else None,
        )
        for i, p in enumerate(terminals)
    ],
    "public": [
        [],
        contours(terminals[1], passage.union(doors[1])),
        [],
        [],
    ],
    "parking": [contours(p) for p in geo["parking"]],
    "buildings": [contours(p) for p in geo["buildings"]],
}
(root / "data/frontages.json").write_text(
    json.dumps(frontages, separators=(",", ":")) + "\n"
)
print(
    "Checked",
    len(roads),
    "surface ways against",
    sum(map(len, frontages.values())),
    "footprints",
)
