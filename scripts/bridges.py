"""Extract gate bridge footprints from the saved passenger-map tiles.

The map has two infra.aerobridge features per bridge: a polygon footprint and
a point inside the outer end. This script projects the polygons into model
coordinates and finds the edge on the terminal floor wall.

Requires mapbox-vector-tile and shapely. No network access is used.
"""
import glob
import json
import math
import os
import sys

import mapbox_vector_tile as tile
import numpy as np
from shapely import transform
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import nearest_points
from shapely.ops import unary_union

BOARDING_DOOR_WIDTH = 0.36

BEARING = math.atan2(0.014035 * 111280, 0.033286 * 110575)
LEVELS = ("t1.l2", "t2.l2", "t3.l2")


def decode(folder, base):
    objects = {level: {} for level in LEVELS}
    for path in sorted(glob.glob(os.path.join(folder, "*.pbf"))):
        z, i, j = map(int, os.path.basename(path)[:-4].split("-"))
        with open(path, "rb") as file:
            layer = tile.decode(file.read())["geojson"]

        def convert(x, y):
            lon = (i + x / layer["extent"]) * 360 / 2**z - 180
            lat = math.degrees(
                math.atan(
                    math.sinh(math.pi * (1 - 2 * (j + 1 - y / layer["extent"]) / 2**z))
                )
            )
            u = (lon - 103.988) * 11128
            v = (1.355 - lat) * 11057.5
            return (
                u * math.cos(BEARING) + v * math.sin(BEARING),
                -u * math.sin(BEARING) + v * math.cos(BEARING),
            )

        def project(points):
            return np.array([convert(x, y) for x, y in points]).reshape(-1, 2)

        for feature in layer["features"]:
            props = feature["properties"]
            level = props.get("dimension_where", "").split("terminals.")[-1]
            kind = props.get("dimension_what", "").replace("what.", "")
            if level not in objects or kind != "infra.aerobridge":
                continue
            geometry = transform(shape(feature["geometry"]), project)
            objects[level].setdefault(props["mapObjectId"], []).append(geometry)
    result = {}
    for level, entries in objects.items():
        bases_raw = [points for kind, points in base[level]["areas"] if kind == "base"]
        bases = [Polygon(points).buffer(0) for points in bases_raw]
        base_area = unary_union(bases)
        boundary = base_area.boundary
        raw_boundary = unary_union(
            [LineString(points + [points[0]]) for points in bases_raw]
        )
        wall_segments = [
            (a[0], a[1], b[0], b[1])
            for points in bases_raw
            for a, b in zip(points, points[1:] + points[:1])
        ]
        def wall_point(x, z):
            best = (99.0, x, z)
            for ax, az, bx, bz in wall_segments:
                ex, ez = bx - ax, bz - az
                length = ex * ex + ez * ez or 1
                t = max(0.0, min(1.0, ((x - ax) * ex + (z - az) * ez) / length))
                qx, qz = ax + ex * t, az + ez * t
                d = math.hypot(x - qx, z - qz)
                if d < best[0]:
                    best = (d, qx, qz)
            return best
        bridges = []
        for parts in entries.values():
            polygons = [part for part in parts if part.geom_type == "Polygon"]
            if not polygons:
                continue
            geometry = unary_union(polygons).buffer(0)
            if geometry.geom_type == "MultiPolygon":
                geometry = max(geometry.geoms, key=lambda part: part.area)
            ring = geometry.exterior
            samples = np.array([
                ring.interpolate(index / 80, normalized=True).coords[0]
                for index in range(80)
            ])
            values, vectors = np.linalg.eigh(np.cov((samples - samples.mean(0)).T))
            ax, az = vectors[:, np.argmax(values)]
            centre = np.array(geometry.centroid.coords[0])
            line = LineString([tuple(centre - np.array([ax, az]) * 10), tuple(centre + np.array([ax, az]) * 10)])
            points = []

            def collect(part):
                if part.is_empty:
                    return
                if part.geom_type == "Point":
                    points.append(part.coords[0])
                elif hasattr(part, "geoms"):
                    for child in part.geoms:
                        collect(child)

            collect(line.intersection(ring))
            if len(points) < 2:
                along = samples @ np.array([ax, az])
                points = [samples[np.argmin(along)], samples[np.argmax(along)]]
            along = [x * ax + z * az for x, z in points]
            first = np.array(points[int(np.argmin(along))])
            last = np.array(points[int(np.argmax(along))])
            if Point(first).distance(boundary) <= Point(last).distance(boundary):
                root, tip = first, last
            else:
                root, tip = last, first
            ax, az = tip - root
            length = math.hypot(ax, az)
            ax, az = ax / length, az / length
            section = root + (tip - root) * 0.18
            px, pz = -az, ax
            cut = LineString([
                (section[0] - px * 3, section[1] - pz * 3),
                (section[0] + px * 3, section[1] + pz * 3),
            ])
            width = cut.intersection(geometry).length
            if width < 0.18:
                raise ValueError("Bridge has no lane width")
            crossings = []

            def collect_cross(part):
                if part.is_empty:
                    return
                if part.geom_type == "Point":
                    crossings.append(part)
                elif hasattr(part, "geoms"):
                    for child in part.geoms:
                        collect_cross(child)

            collect_cross(LineString([tuple(root), tuple(tip)]).intersection(boundary))
            if crossings:
                door = min(crossings, key=lambda part: part.distance(Point(root)))
            elif Point(root).distance(boundary) < 0.12:
                door = nearest_points(Point(root), boundary)[0]
            else:
                door = Point(root)
            if door.distance(raw_boundary) > 0.08:
                door = raw_boundary.interpolate(raw_boundary.project(door))
            best_edge = None
            pieces = base_area.geoms if base_area.geom_type == "MultiPolygon" else [base_area]
            for piece in pieces:
                ring_points = list(piece.exterior.coords)
                for start, end in zip(ring_points, ring_points[1:]):
                    segment = LineString([start, end])
                    closest = nearest_points(door, segment)[1]
                    d = door.distance(closest)
                    if best_edge is None or d < best_edge[0]:
                        ex, ez = end[0] - start[0], end[1] - start[1]
                        length_e = math.hypot(ex, ez) or 1
                        best_edge = (d, ex / length_e, ez / length_e)
            _, ux, uz = best_edge
            dx, dz = tip[0] - door.x, tip[1] - door.y
            length_d = math.hypot(dx, dz) or 1
            dx, dz = dx / length_d, dz / length_d
            if uz * dx - ux * dz < 0:
                ux, uz = -ux, -uz
            cross = abs(ux * dz - uz * dx)
            if cross < 0.35:
                raise ValueError("Bridge wall tangent is too close to its axis")
            width_tangent = width / cross
            tx, tz = ux, uz
            exterior = geometry.difference(base_area).buffer(0)
            if exterior.is_empty:
                exterior = geometry
            elif exterior.geom_type == "MultiPolygon":
                exterior = max(exterior.geoms, key=lambda part: part.area)
            hub = tip
            for part in parts:
                if part.geom_type == "Point":
                    hub = part
                    break
            outline = [
                [round(x, 3), round(z, 3)]
                for x, z in exterior.simplify(0.015).exterior.coords[:-1]
            ]
            # The B5 and B6 doors sit at the corners of holdroom bays. Move
            # them into the bay mouths so the lanes do not cross room glass.
            shift = {
                ("t1.l2", 16.35, -73.982): -0.05,
                ("t2.l2", 16.031, -58.751): -0.6,
                ("t2.l2", 16.051, -66.373): -0.45,
                ("t2.l2", 16.011, -51.121): -0.15,
                ("t2.l2", 16.16, -43.508): -0.46,
                ("t2.l2", 42.206, -36.19): -0.14,
                ("t2.l2", 16.131, -35.878): -0.48,
                ("t2.l2", 16.206, 17.527): -0.07,
                ("t2.l2", 16.172, 40.41): -0.1,
                ("t3.l2", -26.175, -62.111): -0.06,
                ("t3.l2", -26.208, -54.433): -0.13,
                ("t3.l2", -36.992, -25.486): 0.19,
                ("t3.l2", -37.14, 14.552): 0.12,
                ("t3.l2", -26.252, -45.469): -0.87,
                ("t3.l2", -26.584, -31.96): 0.54,
            }.get((level, round(door.x, 3), round(door.y, 3)))
            if shift:
                door = Point(door.x + tx * shift, door.y + tz * shift)
            # Keep the standard door opening on a straight holdroom wall.
            # Join short collinear wall pieces into one wall run before the
            # jamb check. Move the door by at most 2 m (0.2 units).
            frame = BOARDING_DOOR_WIDTH / 2 + 0.05
            budget = 0.2
            for kind, points in floors[level]["areas"]:
                if kind != "gate":
                    continue
                n = len(points)
                parallel = []
                directions = []
                for index, (start, end) in enumerate(
                    zip(points, points[1:] + points[:1])
                ):
                    ax, az = start
                    bx, bz = end
                    ex, ez = bx - ax, bz - az
                    el = math.hypot(ex, ez)
                    parallel.append(
                        el > 0.02
                        and abs((ex / el) * tx + (ez / el) * tz) >= 0.995
                        and LineString([(ax, az), (bx, bz)]).distance(door) <= 0.15
                    )
                    directions.append((ex / el, ez / el) if el > 0 else (0, 0))
                seen = set()
                for index in range(n):
                    if not parallel[index] or index in seen:
                        continue
                    chain = [index]
                    seen.add(index)
                    cursor = (index + 1) % n
                    while (
                        cursor != index
                        and parallel[cursor]
                        and cursor not in seen
                    ):
                        px, pz = directions[chain[-1]]
                        qx, qz = directions[cursor]
                        if px * qx + pz * qz <= 0.995:
                            break
                        chain.append(cursor)
                        seen.add(cursor)
                        cursor = (cursor + 1) % n
                    first = chain[0]
                    last = chain[-1]
                    ax, az = points[first]
                    bx, bz = points[(last + 1) % n]
                    ex, ez = bx - ax, bz - az
                    el = math.hypot(ex, ez)
                    if el < 0.02:
                        continue
                    ux, uz = ex / el, ez / el
                    line = LineString([(ax, az), (bx, bz)])
                    if line.distance(door) > 0.06:
                        continue
                    along = (door.x - ax) * ux + (door.y - az) * uz
                    if along < frame:
                        move = min(budget, frame - along, max(0, el - along - 0.002))
                        door = Point(door.x + ux * move, door.y + uz * move)
                        budget -= move
                    elif el - along < frame:
                        move = min(budget, frame - (el - along), max(0, along - 0.002))
                        door = Point(door.x - ux * move, door.y - uz * move)
                        budget -= move
            # Keep the door bay clear of the next holdroom checkpoint strip.
            for kind, points in floors[level]["areas"]:
                if kind != "security" or budget <= 0:
                    continue
                zone = Polygon(points).buffer(0)
                if zone.distance(door) > frame + 0.25:
                    continue
                lateral = [
                    (x - door.x) * tx + (z - door.y) * tz
                    for x, z in list(zone.exterior.coords)[:-1]
                ]
                lo, hi = min(lateral), max(lateral)
                if lo >= frame or hi <= -frame:
                    continue
                if hi <= 0:
                    move = min(budget, hi + frame + 0.02)
                    door = Point(door.x + tx * move, door.y + tz * move)
                    budget -= move
                elif lo >= 0:
                    move = min(budget, frame - lo + 0.02)
                    door = Point(door.x - tx * move, door.y - tz * move)
                    budget -= move
            # Keep a clean jamb between the standard opening and side walls.
            # Move the door to the nearest clear point on the terminal wall.
            # If the wall is still too short, shrink the glass opening.
            target = BOARDING_DOOR_WIDTH / 2 + 0.05
            def measure_clearance(px, pz, atx, atz):
                nx, nz = -atz, atx
                clearance = 99.0
                for kind, points in floors[level]["areas"]:
                    if kind != "gate":
                        continue
                    for start, end in zip(points, points[1:] + points[:1]):
                        ax, az = start
                        bx, bz = end
                        ex, ez = bx - ax, bz - az
                        el = math.hypot(ex, ez)
                        if el < 0.02:
                            continue
                        ux, uz = ex / el, ez / el
                        if abs(ux * atx + uz * atz) >= 0.9:
                            continue
                        a_d = (ax - px) * nx + (az - pz) * nz
                        b_d = (bx - px) * nx + (bz - pz) * nz
                        if max(a_d, b_d) < -0.02 or min(a_d, b_d) > 0.45:
                            continue
                        if abs(b_d - a_d) < 1e-9:
                            t0, t1 = 0.0, 1.0
                        else:
                            ta = (-0.02 - a_d) / (b_d - a_d)
                            tb = (0.45 - a_d) / (b_d - a_d)
                            t0, t1 = max(0.0, min(ta, tb)), min(1.0, max(ta, tb))
                        if t0 > t1:
                            continue
                        a_l = (ax - px) * atx + (az - pz) * atz
                        b_l = (bx - px) * atx + (bz - pz) * atz
                        l0 = a_l + (b_l - a_l) * t0
                        l1 = a_l + (b_l - a_l) * t1
                        best = 0.0 if l0 * l1 <= 0 else min(abs(l0), abs(l1))
                        clearance = min(clearance, best)
                return clearance
            clearance = measure_clearance(door.x, door.y, tx, tz)
            if clearance < target:
                limits = [0.2]
                if clearance < 0.14:
                    limits.append(0.65)
                for limit in limits:
                    best = None
                    for kind, points in floors[level]["areas"]:
                        if kind != "gate":
                            continue
                        for start, end in zip(points, points[1:] + points[:1]):
                            ax, az = start
                            bx, bz = end
                            ex, ez = bx - ax, bz - az
                            el = math.hypot(ex, ez)
                            if el < BOARDING_DOOR_WIDTH + 0.1:
                                continue
                            line = LineString([(ax, az), (bx, bz)])
                            if (
                                line.distance(door) > 0.2
                                or wall_point(ax, az)[0] > 0.015
                                or wall_point(bx, bz)[0] > 0.015
                            ):
                                continue
                            ux, uz = ex / el, ez / el
                            if ux * tx + uz * tz < 0:
                                ux, uz = -ux, -uz
                            for step in range(int(el / 0.02) + 1):
                                qx = ax + ex * step * 0.02 / el
                                qz = az + ez * step * 0.02 / el
                                moved = math.hypot(qx - door.x, qz - door.y)
                                if moved > limit or (
                                    best is not None and moved >= best[0]
                                ):
                                    continue
                                gap = measure_clearance(qx, qz, ux, uz)
                                if gap >= target and (
                                    best is None
                                    or (
                                        gap > best[5] + 1e-6
                                        if abs(moved - best[0]) < 1e-6
                                        else moved < best[0]
                                    )
                                ):
                                    best = (moved, qx, qz, ux, uz, gap)
                    if best is not None:
                        door = Point(best[1], best[2])
                        tx, tz = best[3], best[4]
                        clearance = best[5]
                        break
            distance, qx, qz = wall_point(door.x, door.y)
            if distance <= 0.03:
                door = Point(qx, qz)
                clearance = measure_clearance(door.x, door.y, tx, tz)
            door_width = BOARDING_DOOR_WIDTH
            if clearance < target:
                door_width = max(
                    0.24,
                    math.floor((clearance - 0.05) * 2 / 0.02) * 0.02,
                )
                door_width = min(door_width, BOARDING_DOOR_WIDTH)
            bridges.append({
                "poly": outline,
                "root": [round(door.x, 3), round(door.y, 3)],
                "tangent": [round(tx, 4), round(tz, 4)],
                "width": round(width_tangent, 3),
                "doorWidth": round(door_width, 3),
                "tip": [round(tip[0], 3), round(tip[1], 3)],
                "hub": [round(hub.x, 3), round(hub.y, 3)],
            })
        bridges.sort(key=lambda item: (item["root"][1], item["root"][0]))
        result[level] = bridges
    return result


if __name__ == "__main__":
    version = json.load(open("scripts/map/current.json"))["version"]
    folder = os.path.join("scripts/map", version)
    floors = json.load(open("data/floors.json"))
    bridges = decode(folder, floors)
    for level, items in bridges.items():
        print(level, len(items))
    if len(sys.argv) > 1 and sys.argv[1] == "--check":
        saved = json.load(open("data/bridges.json"))
        if saved != bridges:
            raise SystemExit("data/bridges.json differs from the saved tiles")
    else:
        with open("data/bridges.json", "w") as file:
            json.dump(bridges, file, separators=(",", ":"))
