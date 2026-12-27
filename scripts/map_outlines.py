"""Build unnamed floor markings from the saved Changi passenger map."""
import json
from pathlib import Path

from shapely import Polygon, get_parts, union_all
from indoor import decode

root = Path(__file__).resolve().parents[1]
maps = root / 'scripts/map'
data = root / 'data'
version = json.loads((maps / 'current.json').read_text())['version']
slabs = json.loads((data / 'slabs.json').read_text())
floors = json.loads((data / 'floors.json').read_text())
areas = {level: [] for level in slabs}
for loc, kind, _, geom in decode(maps / version):
    if kind == 'other' and geom.area:
        areas[loc.replace('l5d', 'l5')].append(geom)


def rings(shape):
    for p in get_parts(shape.simplify(.006)):
        if p.area > .001:
            yield [[[round(x, 4), round(z, 4)] for x, z in list(r.coords)[:-1]]
                   for r in [p.exterior, *p.interiors]]


result = {}
for level, parts in areas.items():
    slab = union_all([Polygon(p, holes).buffer(0) for p, *holes in slabs[level]])
    occupied = union_all([Polygon(p).buffer(0) for kind, p in floors[level]['areas']
                          if kind not in ('base', 'wall')])
    space = slab.difference(occupied)
    # Keep the gaps between rooms. Remove duplicate tile edges.
    rooms = [p.intersection(space) for p in parts]
    outline = union_all(rooms)
    fill = union_all([p.buffer(-.009, join_style='mitre') for p in rooms])
    result[level] = [list(rings(outline)), list(rings(fill))]
    print(level, len(parts), len(result[level][1]))

(data / 'outlines.json').write_text(json.dumps(result, separators=(',', ':')) + '\n')
