"""Read the Changi Airport Connector from the Singapore OSM extract."""
import json
import math
import sys

import osmium

# Start at T2. Reverse the first two ways to go south.
ways = [-859137958, -859137957, 1524811913, 1524811914, 1494901893,
        1494901894, 1494901903, 1494901904, 837587657, 828376054,
        860031548, 860031549]
with open('data/geography.json') as source:
    angle = json.load(source)['bearing']


def position(node):
    x = (node.lon - 103.988) * 11128
    z = (1.355 - node.lat) * 11057.5
    return [round(x * math.cos(angle) + z * math.sin(angle), 2),
            round(z * math.cos(angle) - x * math.sin(angle), 2)]


features = osmium.FileProcessor(sys.argv[1]).with_locations().with_filter(
    osmium.filter.EntityFilter(osmium.osm.WAY))
ids = set(map(abs, ways))
parts = {way.id: [position(n) for n in way.nodes] for way in features if way.id in ids}
route = []
for key in ways:
    points = parts[abs(key)][::1 if key > 0 else -1]
    if route and points[0] != route[-1]:
        raise ValueError(f'Check the connection to way {key}')
    route.extend(points[1:] if route else points)
print(json.dumps(route, separators=(',', ':')))
