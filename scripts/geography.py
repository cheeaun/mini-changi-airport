"""Build the local Changi map. Run with Python, osmium and shapely.
Input: Singapore.osm.pbf from https://download.bbbike.org/osm/bbbike/Singapore/
Coordinates are 10 metres per unit, rotated into the 02L axis.
"""
import json
import math
import sys
import osmium
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points, unary_union
from shapely import get_parts

angle = math.atan2(.014035 * 111280, .033286 * 110575)
s, c = math.sin(angle), math.cos(angle)


def xy(p):
    x = (p[0] - 103.988) * 11128
    z = (1.355 - p[1]) * 11057.5
    return round(x*c + z*s, 2), round(-x*s + z*c, 2)


def extract(filename):
    features = osmium.FileProcessor(filename).with_locations().with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY)
    ).with_filter(osmium.filter.KeyFilter('aeroway', 'highway', 'building', 'railway'))
    for way in features:
        if not way.nodes:
            continue
        p = way.nodes[0].location
        if p.valid() and 1.32 < p.lat < 1.39 and 103.96 < p.lon < 104.019:
            pts = [xy((n.lon, n.lat)) for n in way.nodes if n.location.valid()]
            if len(pts) > 1:
                yield dict(way.tags), pts


def coords(g, tol=.16):
    return [[round(x, 2), round(z, 2)] for x, z in g.simplify(tol).coords]


def shapes(g, tol=.2):
    return [coords(part.exterior, tol)[:-1] for part in get_parts(g)
            if part.geom_type == 'Polygon' and part.area > 1]


# Crop at the two outer strips, north cargo apron and southern T4 roads.
edge = Polygon([(-93,-300),(-63,-301),(-43,-295),(-13,-294),(6,-286),
                (17,-258),(23,-246),(39,-241),(47,-223),(53,-172),
                (66,-158),(70,-143),(80,-137),(92,-122),(93,282),
                (72,292),(52,292),(49,240),(32,228),(5,226),(-22,213),
                (-26,180),(-18,152),(-27,128),(-50,123),(-59,142),
                (-75,131),(-93,111)]).buffer(-5).buffer(5)
extent = edge.buffer(-1.8)
data = list(extract(sys.argv[1]))
terminals = [next(Polygon(p).buffer(0) for t,p in data
                  if t.get('name') == f'Changi Airport Terminal {i}' and 'building' in t)
             for i in range(1,5)]
halls = unary_union(terminals)
out = dict(bearing=angle, edge=shapes(edge)[0], terminals=[max(shapes(g,.26),key=len) for g in terminals],
           buildings=[], parking=[], taxi=[], roads=[], links=[], rails=[], stands=[], bridges=[], runways=[])
aprons = []
occupied = [halls]
rail = []
passing = {}
out['cargoDrives']=[]
roads=[]
for t,p in data:
    x,z = p[0]
    name = t.get('name','')
    kind = t.get('aeroway')
    ref = t.get('ref','')
    line = LineString(p)
    if not extent.intersects(line):
        continue
    if kind == 'runway' and ref in ['02C/20C','02L/20R']:
        out['runways'].append(sorted([p[0],p[-1]], key=lambda q:q[1]))
    if kind == 'taxiway':
        for segment in get_parts(line.intersection(extent)):
            if segment.length > .35 and abs(segment.centroid.x)<82.6:
                out['taxi'].append(coords(segment))
                occupied.append(segment.buffer(2.5))
    if kind == 'apron' and len(p)>3:
        aprons.append(Polygon(p).buffer(0))
    if kind == 'jet_bridge':
        out['bridges'].append(coords(line))
    if kind == 'parking_position' and line.length>5 and extent.contains(line):
        aprons.append(line.buffer(3.65))
        start,end = sorted([Point(p[0]),Point(p[-1])],key=halls.distance)
        if start.distance(halls)<5 and ref[:1].isalpha():
            q = nearest_points(halls,start)[0]
            out['stands'].append([[[round(v.x,2),round(v.y,2)] for v in (q,start,end)],ref])
        elif line.length>8 and ref.isdigit():
            out['stands'].append([[p[0],p[0],p[-1]],ref])
    if 'building' in t and len(p)>3 and extent.contains(line):
        poly = Polygon(p).buffer(0)
        if (poly.area>5 and not name.startswith(('Changi Airport Terminal','Jewel','Changi Control Tower'))
            and t['building']!='hotel' and poly.intersection(halls).area<1 and not (-16<x<6 and -70<z<-52)
            and t['building'] not in ['roof','bridge']):
            parking = 'Car Park' in name or t['building']=='parking'
            out['parking' if parking else 'buildings'].extend(shapes(poly,.35))
            occupied.append(poly.buffer(.5))
    if t.get('railway')=='monorail':
        section=coords(line,.035)
        if t.get('oneway')=='yes':
            passing[(p[0],p[-1])]=section
        elif t.get('oneway')=='alternating' or not t.get('name'):
            rail.append(section)
    if 'highway' not in t:
        continue
    if t['highway']=='footway' and t.get('bridge') and -60<z<-50 and line.length>15:
        out['links'].append(coords(line))
    if t['highway'] not in ['motorway','trunk','primary','secondary','tertiary','motorway_link',
        'trunk_link','primary_link','secondary_link','tertiary_link','unclassified','service','residential']:
        continue
    if 'construction' in t or (not name and abs(x)>27):
        continue
    if z<-170 and x<18 and t['highway']=='service' and t.get('access') in ('no','private'):
        if line.length>1 and not t.get('tunnel'):
            for part in get_parts(line.intersection(extent)):
                if part.length>.3:
                    out['cargoDrives'].append(coords(part,.075))
        continue
    # Do not send cars or public shuttles down restricted apron service lanes.
    if t['highway']=='service' and (t.get('access') in ('no','private') or
                                     t.get('motor_vehicle')=='no'):
        continue
    if 'service' in t and t['service']!='parking_aisle':
        continue
    if abs(x)>49 or not (-80<z<233 or z<-170):
        continue
    if t['highway']=='service' and not name and x>25 and z<105:
        continue
    level = -1 if t.get('tunnel') else 1 if t.get('bridge') else 0
    # The taxiway decks over Airport Boulevard provide the cover here.
    if level==-1 and -13<x<3 and 100<z<121:
        level=0
    optional = 'service' in t or (not name and line.length<2)
    width=1.62 if name=='Airport Boulevard' else .74 if t['highway']=='service' else 1.12
    # OSM 651135609 ends at the car park entrance (node 5227343920).
    # The short final turn has no onward public way.
    if tuple(line.coords[-1])==(-10.85,-35.12):
        optional=False
        width=.82
    roads.append((line,level,width,optional))

# Preserve shared nodes through simplification. Short links can be the only
# way to get between adjacent branches of a fork, especially on T3 drives.
from collections import Counter
# Retain connector chains but prune unconnected car park aisles and spurs.
while True:
    counts=Counter(p for line,_,_,_ in roads for p in line.coords)
    keep=[r for r in roads if not r[3] or min(counts[r[0].coords[i]] for i in (0,-1))>1]
    if len(keep)==len(roads):
        break
    roads=keep
roads=[(line,h,w) for line,h,w,_ in roads]
use=Counter(p for line,_,_ in roads for p in line.coords)
for line,level,width in roads:
    for seg in get_parts(line.intersection(extent)):
        if seg.length<=.12:
            continue
        path=list(seg.coords)
        indices=[0]+[i for i in range(1,len(path)-1) if use[path[i]]>1]+[len(path)-1]
        pts=[]
        for start,end in zip(indices,indices[1:]):
            part=coords(LineString(path[start:end+1]),.09)
            pts.extend(part[1:] if pts else part)
        out['roads'].append([pts,level,width])
        occupied.append(seg.buffer(1.42))

# Directed OSM sections. Public and transit platforms on the two T1
# shuttles are distinct. B–E and A–F have passing loops: the centre is
# one-way on each track, both approaches alternate.
def chain(*starts):
    track=[]
    for start in starts:
        part=max((p for p in rail if p[0]==list(start)),key=lambda p: LineString(p).length)
        assert not track or track[-1]==part[0],(track[-1],part[0])
        track.extend(part[1:] if track else part)
    return track

def paired(left,right):
    a,b=tuple(left[-1]),tuple(right[0])
    east,west=passing[a,b],passing[b,a]
    return [left+east[1:]+right[1:],left+west[-2::-1]+right[1:]]

out['rails']=[
    # C to B transit, B to C public
    chain((-21.91,-77.78),(-21.93,-74.12),(-22.64,-33.91)),
    chain((-20.16,-30.51),(-20.22,-33.92),(-19.8,-73.44)),
    # E to D transit, D to E public
    chain((13.13,-26.31),(13.05,-29.65),(13.02,-31.7),(13.62,-76.24)),
    chain((6.52,-73.11),(9.69,-73.13),(12.63,-69.99),(12.61,-60.37)),
    # A to A South S1 and S2
    chain((-22.64,20.56),(-22.62,23.87),(-22.56,64.48)),
    chain((-21.4,20.55),(-21.4,23.86),(-21.41,64.47)),
    *paired(chain((-21.45,-30.51),(-21.45,-35.09)),chain((5.55,-60.92))),
    *paired(chain((-20.66,20.55),(-20.71,23.86)),
            chain((7.11,37.73))+chain((12.92,12.36))[::-1][1:])
]
pavement=unary_union(aprons).buffer(1.6).buffer(-1.5).intersection(extent)
out['aprons']=shapes(pavement,.38)
# Plant the residual strips between approach roads, away from the airside pavement.
garden=Polygon([(-9,-45),(4,-45),(4,8),(14,20),(18,116),(10,153),
                (17,212),(-15,207),(-13,140),(-19,105),(-19,23),(-9,8)])
garden=garden.difference(unary_union(occupied+[pavement,Point(-4.5,-48).buffer(5)]))
import random
random.seed(1355)
out['trees']=[]
for i in range(3200):
    point=Point(random.uniform(-20,19),random.uniform(-45,211))
    if garden.contains(point):
        out['trees'].append([round(point.x,1),round(point.y,1)])
with open('data/geography.json','w') as f:
    json.dump(out,f,separators=(',',':'))
print({key:len(v) for key,v in out.items() if isinstance(v,list)})
