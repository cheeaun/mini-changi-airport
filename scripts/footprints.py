"""Save terminal roof and facade outlines from the Changi passenger map.

The L2 base polygons in floors.json come from the official map floor layer.
The largest base polygon is the terminal floor plate, so the roof and facade
outline uses the same boundary as the level below.
"""
import json

floors = json.load(open("data/floors.json"))
levels = ["t1.l2", "t2.l2", "t3.l2", "t4.l2"]


def area(points):
    return abs(
        sum(
            a[0] * b[1] - b[0] * a[1]
            for a, b in zip(points, points[1:] + points[:1])
        )
        / 2
    )


terminals = []
for level in levels:
    bases = [
        points for kind, points in floors[level]["areas"] if kind == "base"
    ]
    if not bases:
        raise SystemExit("Missing base floor on " + level)
    main = max(bases, key=area)
    terminals.append([[round(x, 3), round(z, 3)] for x, z in main])
    print(level, len(main), "outline points")

with open("data/footprints.json", "w") as file:
    json.dump({"terminals": terminals}, file, separators=(",", ":"))
    file.write("\n")
