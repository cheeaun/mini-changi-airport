"""Simplify the public Changi map's rendered GeoJSON vector tiles for the model.

Pass a local folder of visible z-x-y.pbf tiles, in XYZ order. Requires
mapbox-vector-tile and shapely. No network access or credentials used.
"""
import mapbox_vector_tile as m
import glob, math, json, os, re, sys
from shapely.geometry import shape, box, Point
from shapely.ops import unary_union
from shapely import transform
import numpy as np
from shapely import get_parts
from collections import defaultdict

def seasonal(kind, title):
    return kind.startswith('campaign') or bool(re.search(
        r'\b(pop[\s‐‑–-]*up|seasonal|temporary store|photo spots?)\b', title, re.I))


def decode(folder, record=None):
    geometries=defaultdict(list)
    meta={}
    bearing=math.atan2(.014035*111280,.033286*110575)
    for path in sorted(glob.glob(os.path.join(folder,'*.pbf'))):
        z,i,j=map(int,os.path.basename(path)[:-4].split('-'))
        with open(path,'rb') as tile:
            layer=m.decode(tile.read())['geojson']
        def cv(x,y):
            lon=(i+x/layer['extent'])*360/(2**z)-180
            lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(j+1-y/layer['extent'])/(2**z)))))
            u=(lon-103.988)*11128
            v=(1.355-lat)*11057.5
            return u*math.cos(bearing)+v*math.sin(bearing), -u*math.sin(bearing)+v*math.cos(bearing)
        def project(points):
            return np.array([cv(x,y) for x,y in points]).reshape(-1,2)
        for f in layer['features']:
            p=f['properties']
            loc=p.get('dimension_where','').split('terminals.')[-1]
            kind=p.get('dimension_what','').replace('what.','')
            if record:
                record(path, layer['extent'], f, loc, kind, cv)
            if loc not in floors or seasonal(kind, p.get('title','')):continue
            if kind.startswith('road') and not (
                loc.startswith('t3.b') and kind=='road.marking_line'
            ):continue
            a=shape(f['geometry'])
            key=(p.get('uniqueId'),a.geom_type.replace('Multi',''))
            if not a.is_valid:a=a.buffer(0)
            geometries[key].append(transform(a,project))
            meta[key]=(loc,kind,p.get('title','').strip())
    for k,v in geometries.items():
        yield *meta[k],unary_union(v)

levels=['b2 b1 l1 l2 l3','b1 l1 l2 l3 l3m','b3 b2 b1 l1 l2 l3 l4',
        'b1 l1 l1m l2 l2m','b2 b1 l1 l2 l3 l4 l5d']
floors=[f'{t}.{l}' for t,seq in zip(['t1','t2','t3','t4','jewel'],levels) for l in seq.split()]
def coords(poly):
    return [[round(x,2),round(z,2)] for x,z in list(poly.simplify(.042).exterior.coords)[:-1]]

def category(k):
    if k.startswith('shop.'):return k.split('.')[1].split('_')[0]
    return {'infra.escalator':'stairs','infra.lift':'lift','infra.hole':'void','infra.travelator':'belt',
        'infra.water':'water','infra.garden':'garden','infra.aerobridge':'bridge','infra.carpark':'parking',
        'service.checkin':'row','service.baggage_claim':'baggage','airplane_gate':'gate',
        'transport.skytrain':'train','service.immigration':'immigration','service.airline_lounge':'lounge',
        'service.toilet':'wc','security':'security','wall':'wall','floor':'base'}.get(k,'poi')

def bays(items,envelope):
    # Parking rows are drawn as adjacent five-metre dividers. Pair only
    # parallel lines about one vehicle width apart, on the same floor.
    lines=[]
    for k,_,g in items:
        if k!='road.marking_line':continue
        for part in get_parts(g):
            if part.geom_type!='LineString' or not .43<part.length<.57:continue
            (x,z),(u,v)=part.coords[0],part.coords[-1]
            if math.hypot(u-x,v-z)<.42:continue
            lines.append(((x+u)/2,(z+v)/2,math.atan2(u-x,v-z)))
    result=[]
    for x,z,a in sorted(lines):
        c,s=math.cos(a),math.sin(a)
        for u,v,b in lines:
            if abs(u-x)>.35 or abs(v-z)>.35 or abs(math.sin(a-b))>.17:continue
            if not .205<(u-x)*c-(v-z)*s<.306 or abs((u-x)*s+(v-z)*c)>.064:continue
            cx,cz=(x+u)/2,(z+v)/2
            if envelope.contains(Point(cx,cz)) and not any(math.hypot(cx-x0,cz-z0)<.18 for x0,z0,_ in result):
                result.append([round(cx,2),round(cz,2),round(a%math.pi,2)])
            break
    return result

def generate(folder, record=None):
    by_level={level:[] for level in floors}
    for loc,k,n,g in decode(folder, record):
        by_level[loc].append((k,n,g))
    out={}
    for loc,items in by_level.items():
        envelope=unary_union([p for k,n,p in items if k=='floor' and p.area]).intersection(box(-50,-140,55,225))
        if envelope.is_empty:raise ValueError(loc)
        areas=[]
        places=[]
        seen=set()
        for k,name,g in items:
            c=category(k)
            if c=='poi' and not k.startswith(('service.','transport.','infra.entrance','infra.exit')):continue
            if k=='floor':g=envelope
            if g.area and c not in ('base','poi','train'):
                g=g.intersection(envelope)
            for p in get_parts(g):
                if p.geom_type=='Polygon' and c not in ('poi','train') and p.area>.012:
                    pts=coords(p)
                    if len(pts)<3:continue
                    key=(c,str(pts))
                    if key not in seen:
                        areas.append([c,pts])
                        seen.add(key)
                elif p.geom_type=='Point' and name and c not in ('base','wall','bridge','void','belt','water','garden','parking') and envelope.distance(p)<.85:
                    if c=='gate' and 'Arrivals' not in name:name='Gate '+name
                    key=(c,name,round(p.x,2),round(p.y,2))
                    if key not in seen:
                        places.append(key)
                        seen.add(key)
        data={'areas':areas,'places':places}
        parking=bays(items,envelope)
        if parking:
            data['bays']=parking
        out[loc.replace('l5d','l5')]=data
    return out


if __name__ == '__main__':
    out=generate(sys.argv[1])
    for level,data in out.items():
        print(level,len(data['areas']),len(data['places']),len(data.get('bays',[])))
    with open('data/floors.json','w') as f:json.dump(out,f,separators=(',',':'),ensure_ascii=False)
