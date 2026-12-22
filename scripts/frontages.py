"""Cut drive-throughs in ground storeys using the rendered road curves."""

import json
import subprocess
from pathlib import Path
import shapely as s

root = Path(__file__).resolve().parents[1]
geo = json.loads((root / "data/geography.json").read_text())
terminals = geo["terminals"]
terminals[0] = json.loads((root / "data/excavations.json").read_text())["t1"]
# The T3 source outline includes the roof projecting over the kerb.
terminals[2] = [
    [-12.32 if x > -11 and -21 <= z <= 10 else x, z] for x, z in terminals[2]
]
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


def contours(p):
    building = s.Polygon(p).buffer(0)
    parts = building.difference(clear).simplify(0.028)
    assert parts.difference(building.buffer(0.04)).area < 0.0001
    return [
        [
            [[round(x, 4), round(z, 4)] for x, z in ring.coords[:-1]]
            for ring in [part.exterior, *part.interiors]
        ]
        for part in s.get_parts(parts)
        if part.area > 0.16
    ]


frontages = {
    kind: [contours(p) for p in geo[kind]]
    for kind in ("terminals", "parking", "buildings")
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
