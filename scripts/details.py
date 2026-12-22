"""Generate roof bays and verge planting inside the mapped geometry."""
import json
import math
from pathlib import Path
from random import Random
from shapely import LineString, Point, Polygon, box, get_parts, unary_union, prepare
from shapely.affinity import rotate, scale

root = Path(__file__).resolve().parents[1]
g = json.loads((root / 'data/geography.json').read_text())
piers = [Polygon(p).buffer(0) for p in g['terminals']]
piers[0] = Polygon(json.loads((root / 'data/excavations.json').read_text())['t1']).buffer(0)
halls = [box(-20, -87, 11, -75).union(box(-25,-88,-22,-85)),
         box(1,-29,17.5,7), box(-28.5,-26,-10,14), box(19,176,35,206)]
parking = [Polygon(p).buffer(0) for p in g['parking']]
service = [Polygon(p).buffer(0) for p in g['buildings']]

def bays(area, depth, margin, angle=0):
    """Fit parallel rectangles to inset roof cross sections.
    Try the skewed pier orientations before filling the axis-aligned sections."""
    output = []
    shape = rotate(area.buffer(-margin,join_style=2), angle, origin=(0,0))
    if shape.is_empty:
        return output
    x0, z0, x1, z1 = shape.bounds
    for j in range(math.ceil((z1-z0)/depth)):
        z = z0+depth*(j+.5)
        for line in get_parts(shape.intersection(LineString([(x0-1,z),(x1+1,z)]))):
            if line.length<.8:
                continue
            l, _, r, _ = line.bounds
            if angle and r-l>6:
                continue
            y = depth*.465
            for _ in range(60):
                if r-l<.79:
                    break
                rect = box(l,z-y,r,z+y)
                if shape.covers(rect):
                    if angle and (r-l<1.45 or shape.boundary.distance(Point(l,z-y))>.6):
                        break
                    n = math.ceil((r-l)/3.8)
                    for i in range(n):
                        u = l+(i+.5)*(r-l)/n
                        c = rotate(Point(u,z),-angle,origin=(0,0))
                        output.append([round(v,3) for v in [c.x,c.y,(r-l)/n-.08,2*y,math.radians(angle)]])
                    break
                l += .085
                r -= .085
    return output

solar = []
for i, (footprint, hall) in enumerate(zip(piers,halls)):
    shape = footprint.difference(hall)
    strips = []
    # Divide the roof at the elbows of the T1, T2 and T3 fingers.
    for end, bearing in [
        [(box(-40,-132,-16,-111),30),(box(8,-132,35,-111),-30)],
        [(box(25,-60,56,-23),-30),(box(25,9,56,44),30)],
        [(box(-40,68,-13,85),-45)], []
    ][i]:
        strips += bays(shape.intersection(end),2.36,.21,bearing)
        shape = shape.difference(end)
    solar.append(strips+bays(shape,2.37,.21))
garages = [b for p in parking for b in bays(p,1.81,.17)]
vents = [b for p in service for b in bays(p,2.92,.36)]

# Set back from carriageways (including flyovers), buildings and train tracks.
rng = Random(1921)
roads = unary_union([LineString(p).buffer(w*.5+.24) for p,l,w in g['roads']])
exclude = unary_union(piers+parking+service+[roads]+[LineString(p).buffer(2.25) for p in g["taxi"]]+
    [LineString(p).buffer(.52) for p in g['rails']+g['links']]+
    [scale(Point(-4.6,-60.6).buffer(1),10.4,8.1),box(-19.5,-43,-13.5,-32),
     Point(-4.5,-48.5).buffer(3.5),box(-17,-74,8,-66)])
verge = roads.buffer(2.2).difference(exclude.buffer(.28))
verge = verge.intersection(box(-21,-68,14,130).union(box(1,141,22,224)))
prepare(verge)
trees = []
for i in range(19000):
    x,z = rng.uniform(-21,22),rng.uniform(-68,224)
    if verge.contains(Point(x,z)) and not any((u-x)**2+(v-z)**2<.46 for u,v,_ in trees):
        trees.append([round(x,2),round(z,2),round(rng.uniform(.31,.73),2)])
result = dict(solar=solar,garages=garages,vents=vents,trees=trees)
(root/'data/details.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
print('Roof bays',list(map(len,solar)),'garage bays',len(garages),'service modules',len(vents),'trees',len(trees))
