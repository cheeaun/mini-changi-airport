"""Grade the land up to the public kerbs. Use the renderer's curved alignments."""

import json
import subprocess
from pathlib import Path

import numpy as np
import shapely as s

root = Path(__file__).resolve().parents[1]
geo = json.loads((root / "data/geography.json").read_text())
roads = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import {streets,roadCurve} from './src/roads.js'
import {heights} from './src/grade.js'
const paths=[]
for (const [p,l,w] of streets) {
  if (p.every(([x,z])=>x>=-17 && x<8 && z< -66.7 && z>=-72.2)) continue
  const curve=roadCurve(p,l), n=Math.ceil(curve.getLength()/.33)
  if(!n)continue
  paths.push([w,l,Array.from({length:n+1},(_,i)=>{
    const {x,y,z}=curve.getPoint(i/n)
    return [x,z,y-heights.L1]
  })])
}
console.log(JSON.stringify(paths))
""",
        ],
        cwd=root,
    )
)

shoulders, cut = [], []
for width, layer, pts in roads:
    if layer < 0:
        cut.append(s.LineString(pts).buffer(width / 2 + 0.07))
        continue
    run = []
    for x, z, h in pts + [(0, 0, 1)]:
        if h < 0.06:
            run.append((x, z))
        else:
            if len(run) > 1:
                shoulders.append(
                    s.LineString(run)
                    .simplify(0.037)
                    .buffer(width / 2 + 0.09, quad_segs=4)
                )
            run = []
# Retain the lower airfield grade and the full width of tunnel ramps.
cut.extend(s.Polygon(p).buffer(0.02) for p in geo["aprons"])
cut.extend(s.LineString(p).buffer(1.59) for p in geo["taxi"])
avoid = s.unary_union(cut)
core = s.unary_union(shoulders).simplify(0.025)
# A filled core keeps narrow medians level. The outer ring falls away into
# the grass. Taper the shoulder down again at the boundary of the apron.
polys = []
for band in [core, core.buffer(1.16, quad_segs=4).difference(core)]:
    for p in s.get_parts(band.difference(avoid)):
        if p.area < 0.002:
            continue
        polys.append([np.array(r.coords)[:-1, :2] for r in [p.exterior, *p.interiors]])
vertices = np.vstack([r for p in polys for r in p])


def distances(geometry):
    tree = s.STRtree(s.get_parts(geometry.boundary))
    return tree.query_nearest(
        s.points(vertices), return_distance=True, all_matches=False
    )[1]


weight = np.clip(np.minimum(1 - distances(core) / 1.16, distances(avoid) / 0.41), 0, 1)
it = iter(np.round(weight, 4).tolist())
result = [
    [[[round(float(x), 4), round(float(z), 4), next(it)] for x, z in r] for r in p]
    for p in polys
]
(root / "data/verges.json").write_text(json.dumps(result, separators=(",", ":")) + "\n")
print(len(result), "verge polygons,", len(vertices), "points")
