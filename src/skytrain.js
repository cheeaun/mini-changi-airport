import { spatialGrid } from './spatial.js'
import { nearConnector } from './connector.js'
import { heights } from './grade.js'
import { onDrive } from './basement.js'
import { shopSigns } from './shops.js'
import { T, illuminateHall, lit, V, train, dark, Kit, white } from './kit.js'
import { roadCurve, onRoad } from './roads.js'
import map from '../data/geography.json' with { type: 'json' }

// Rails 6/7 and 8/9 share their station approaches. Each pair has two
// opposing shuttles, meeting only on the one-way passing section.
// Register the outdoor traces with the indoor map. The public B–C
// track stays west of the T3 footbridge. At E the B–E track needs a
// full car width between it and the public D–E service. Both branches
// share the adjustment, including the straight station approach.
export const tracks = map.rails.map((points, id) =>
  roadCurve(
    points.map(([x, z]) => {
      if (id === 1 && z >= -56.79) return [z < -54 ? -20.38 : -20.56, z]
      if ((id === 6 || id === 7) && x > 0 && z >= -31.7) return [12.16, z]
      return [x, z]
    }),
    0,
    0,
  ),
)
export const roofRail = 2.1
export const floorRail = heights.L2 - 0.086
// Platform tops stay flush with L2. A separate box geometry lets their
// material use a small depth offset against the L2 slab.
const deckCube = new T.BoxGeometry()
const platformCube = new T.BoxGeometry()
// Include the platform and buffer stop, as well as the guideway. The
// passing loops have a common approach at both ends.
const stations = tracks.flatMap((path, i) =>
  i === 7 || i === 9
    ? []
    : [0, 1].map((end) => {
        const start = path.getPoint(end)
        const far = path.getPoint(
          end + ((end ? -1 : 1) * 4.1) / path.getLength(),
        )
        return [
          Math.min(start.x, far.x) - 0.78,
          Math.max(start.x, far.x) + 0.78,
          Math.min(start.z, far.z) - 0.78,
          Math.max(start.z, far.z) + 0.78,
        ]
      }),
)
export function atStation(x, z) {
  return stations.some(([l, r, t, b]) => x >= l && x <= r && z >= t && z <= b)
}

const cars = [2, 2, 2, 2, 2, 2, 3, 3, 2, 2]
const scale = 0.207
const pitch = 3.55 * scale
const clamp = (x) => Math.min(1, Math.max(0, x))
export function travelFraction(x) {
  // Sixteen percent of the trip each for acceleration and braking.
  const a = 0.16,
    t = clamp(x)
  if (t < a) return (t * t) / (2 * a * (1 - a))
  if (t > 1 - a) return 1 - (1 - t) ** 2 / (2 * a * (1 - a))
  return (t - a / 2) / (1 - a)
}
const duration = (id) => tracks[id >= 6 ? id - (id % 2) : id].getLength() / 0.82
function midpoint(id, f) {
  const margin = 0.54 + (cars[id] * pitch) / 2
  return margin + f * (tracks[id].getLength() - 2 * margin)
}
// Keep the platforms on L2 as the B–E guideway rises over the shops.
export function railRise(id, z) {
  if (id !== 6 && id !== 7) return 0
  const u = clamp((-z - 36) / 19)
  return 0.56 * u * u * (3 - 2 * u)
}
// Crossings of the B-E tracks through the Jewel envelope in Roof view.
export const jewelRailDoors = (() => {
  const doors = []
  for (const id of [6, 7]) {
    const path = tracks[id],
      n = Math.ceil(path.getLength() / 0.02)
    let prev = null
    for (let i = 0; i <= n; i++) {
      const p = path.getPoint(i / n)
      const q = Math.hypot((p.x + 4.6) / 10.35, (p.z + 60.6) / 7.84) - 1
      if (prev && prev.q * q < 0) {
        const t = prev.q / (prev.q - q),
          x = prev.p.x + (p.x - prev.p.x) * t,
          z = prev.p.z + (p.z - prev.p.z) * t,
          a = Math.atan2((z + 60.6) / 7.84, (x + 4.6) / 10.35)
        if (
          !doors.some(
            (d) =>
              Math.abs(Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a))) < 0.02,
          )
        )
          doors.push({ a, y: roofRail + railRise(id, z) })
      }
      prev = { p, q }
    }
  }
  return doors
})()

export function passengerTrain(p, q) {
  const shared = p.title.includes('public') ? 1 : 0
  let id =
    p.index === q.index
      ? 4
      : p.index + q.index === 1
        ? 2 + shared
        : p.index + q.index === 2
          ? shared
          : p.z > 0
            ? 8
            : 6
  const reverse =
    tracks[id].getPoint(0).distanceTo(V(q.x, 0, q.z)) <
    tracks[id].getPoint(0).distanceTo(V(p.x, 0, p.z))
  if (id >= 6 && reverse) id++
  // Model separate passenger compartments on the shared B–E service.
  // Car order follows the track geometry, even on the return journey.
  const offset = id === 6 || id === 7 ? (shared ? -pitch : pitch) : 0
  return {
    rail: id,
    reverse,
    path: tracks[id],
    seconds: duration(id),
    point: (f) =>
      tracks[id].getPoint((midpoint(id, f) + offset) / tracks[id].getLength()),
  }
}
// Platform faces run from each buffer stop to the last car's door.
// The B–E and A–F passing loops share one approach at each end.
function platform(path, id, last) {
  const start = path.getPoint(last ? 1 : 0)
  const dir = path
    .getPoint(last ? 1 - 0.8 / path.getLength() : 0.8 / path.getLength())
    .sub(start)
    .normalize()
  const yaw = Math.atan2(dir.x, dir.z)
  const side = [
    [-1, 1],
    [1, -1],
    [1, -1], // T1 D opens west, away from the parallel travelators.
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
    null,
    [1, 1],
  ][id][Number(last)]
  const island = (id === 1 || id === 6) && !last
  const small =
    island || (id === 2 && !last) || (id === 6 && last) || (id === 5 && !last)
  const width = island ? 0.26 : small ? 0.31 : 0.56
  const length = cars[id] * pitch + 0.89
  return { start, dir, yaw, side, length, width, small }
}
const docks = tracks.flatMap((path, id) =>
  id === 7 || id === 9
    ? []
    : [false, true].map((last) => platform(path, id, last)),
)
// Only interrupt the rail at the passenger deck. The station's
// visibility bounds also contain tracks and air beside the platforms.
export function platformAt(x, z) {
  return docks.some(({ start, dir, side, width, length }) => {
    const u = x - start.x,
      v = z - start.z
    const t = u * dir.x + v * dir.z,
      d = side * (u * dir.z - v * dir.x)
    return (
      t >= -0.55 &&
      (t <= 0
        ? d > -0.49 && d < 0.75
        : t <= length && d > 0.16 && d < 0.19 + width)
    )
  })
}
// The L2 floor perimeter sometimes crosses a track beyond the end of
// the platform. Clip only the car envelope and allowance for the coping.
// Keep glass below the raised spans where the train has climbed clear.
const railCells = new Map()
const cell = (x, z) => Math.floor(x) + 512 * Math.floor(z)
for (const [id, path] of tracks.entries()) {
  const n = Math.ceil(path.getLength() / 0.12)
  for (let j = 0; j <= n; j++) {
    const p = path.getPoint(j / n)
    if (railRise(id, p.z) > 0.31) continue
    for (const x of [p.x - 0.3, p.x + 0.3])
      for (const z of [p.z - 0.3, p.z + 0.3]) {
        const key = cell(x, z)
        if (!railCells.has(key)) railCells.set(key, new Set())
        railCells.get(key).add(p)
      }
  }
}
export function trainOpening(x, z, r = 0.232) {
  const points = railCells.get(cell(x, z))
  if (points)
    for (const p of points)
      if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true
  return false
}
const jewelTracks = tracks
  .slice(6, 8)
  .flatMap((p) => p.curves.map((c) => [c.getPoint(0), c.getPoint(1)]))
export function onGuideway(x, z, radius = 0) {
  if (z < -62 || z > -56) return false
  return jewelTracks.some(([a, b]) => {
    const u = b.x - a.x,
      v = b.z - a.z
    const t = clamp(((x - a.x) * u + (z - a.z) * v) / (u * u + v * v))
    return Math.hypot(x - a.x - u * t, z - a.z - v * t) < 0.224 + radius
  })
}
// The lower beam extends 0.1495 below the track. Leave a small gap.
export function gardenHeadroom(x, y, z, radius) {
  return onGuideway(x, z, radius)
    ? floorRail + railRise(6, z) - 0.16 - y
    : Infinity
}
function station(k, labels, path, id, last) {
  const ends = [
    ['C', 'B'],
    ['B', 'C'],
    ['E', 'D'],
    ['D', 'E'],
    ['A', 'A South'],
    ['A', 'A South'],
    ['B', 'E'],
    null,
    ['A', 'F'],
  ][id]
  const terminals = {
    A: 'T3',
    'A South': 'T3',
    B: 'T3',
    C: 'T1',
    D: 'T1',
    E: 'T2',
    F: 'T2',
  }
  const name = ends[Number(last)],
    dest = ends[Number(!last)]
  const { start, dir, yaw, side, length, width, small } = platform(
    path,
    id,
    last,
  )
  const dock = new Kit()
  // Join the two sides to a passenger concourse behind the buffers.
  // Keep the buffer concourse flush with the platform while leaving
  // the portal roof below station F clear of its underside.
  dock.box(0x8da8b7, 0, 0, -0.27, 0.978, 0.112, 0.55)
  dock.put(deckCube, 0xf3efe3, 0, 0.07, -0.27, 0.98, 0.032, 0.55)
  dock.put(deckCube, 0xf3efe3, side * 0.43, 0.069, -0.24, 0.63, 0.034, 0.51)
  dock.box(
    0x65829a,
    side * (0.174 + width / 2),
    -0.061,
    length / 2,
    width,
    0.233,
    length,
  )
  dock.put(
    platformCube,
    0xf2eddf,
    side * (0.174 + width / 2),
    0.069,
    length / 2,
    width,
    0.034,
    length,
  )
  dock.paint(0xfabb39, side * 0.242, 0.091, length / 2, 0.054, length)
  dock.box(0x293f55, 0, 0.136, 0.084, 0.32, 0.162, 0.097)
  for (const s of [-1, 1])
    dock.box(0xff634b, 0.091 * s, 0.153, 0.14, 0.067, 0.034, 0.021)
  const center = 0.54 + (cars[id] * pitch) / 2
  for (let i = 0; i < cars[id]; i++) {
    const z = 0.54 + (i + 0.5) * pitch
    for (const s of [-1, 1]) {
      dock.box(
        0x7eb6c7,
        0.185 * side,
        0.206,
        z + s * 0.236,
        0.026,
        0.237,
        0.223,
      )
      dock.box(white, 0.185 * side, 0.209, z + s * 0.349, 0.043, 0.275, 0.029)
      dock.box(
        0x254960,
        side * 0.186,
        0.239,
        z + s * 0.236,
        0.035,
        0.025,
        0.227,
      )
      dock.box(
        lit(0xffedb7),
        side * 0.17,
        0.325,
        z + s * 0.232,
        0.012,
        0.014,
        0.194,
      )
      dock.stroke(
        0x168e83,
        [side * 0.39, 0.09, z + s * 0.156],
        [side * 0.31, 0.09, z + s * 0.101],
        0.022,
      )
    }
    dock.box(dark, side * 0.183, 0.356, z, 0.062, 0.045, pitch)
    if (!small) {
      dock.cyl(0x213550, 0.519 * side, 0.128, z + 0.203, 0.081, 0.086)
      dock.cyl(
        i % 2 ? 0xb64546 : 0x207c8b,
        0.519 * side,
        0.194,
        z + 0.203,
        0.112,
        0.094,
      )
      dock.ball(0xd79c73, 0.519 * side, 0.27, z + 0.203, 0.089)
      dock.ball(0x453645, 0.519 * side, 0.295, z + 0.203, 0.1, 0.06, 0.1)
      dock.box(0xb56f48, side * 0.52, 0.149, z + 0.093, 0.078, 0.119, 0.062)
    }
  }
  const pos = V(side * 0.184, 0.443, center)
    .applyAxisAngle(V(0, 1, 0), yaw)
    .add(start)
  dock.box(dark, side * 0.184, 0.443, center, 0.058, 0.144, 1.1)
  dock.box(0xffc140, side * 0.184, 0.529, center, 0.064, 0.026, 1.1)
  for (const s of [-1, 1]) {
    const a = yaw + (s * Math.PI) / 2
    labels.sign(
      name + '  ›  ' + terminals[dest] + ' ' + dest,
      dark,
      pos.x + Math.sin(a) * 0.032,
      roofRail + pos.y,
      pos.z + Math.cos(a) * 0.032,
      a,
      1.04,
    )
  }
  k.merge(dock, start.x, roofRail, start.z, yaw)
}

// One footing for each location, with shaft lengths fitted to the
// two vertical scales. Keep caps off neighbouring tracks at flyovers.
const lowerRails = tracks
  .slice(0, 4)
  .flatMap((path) => path.getSpacedPoints(Math.ceil(path.getLength() / 0.15)))
function obstacles(points = []) {
  const grid = spatialGrid(1)
  function add(p) {
    grid.around(p, p.x, p.z, 0.4)
  }
  for (const p of points) add(p)
  function near(x, z, radius) {
    return grid.at(x, z).some((q) => Math.hypot(x - q.x, z - q.z) < radius)
  }
  return { add, near }
}
const lowerTrack = obstacles(lowerRails)
function supports(piers, cutPiers, roadPiers, covers) {
  const placed = obstacles(),
    arms = obstacles(),
    pillars = obstacles(roadPiers)
  const crowded = ({ x, z }, radius) =>
    placed.near(x, z, radius + 0.134) || arms.near(x, z, radius + 0.12)
  const overCover = ({ x, z }, bottom) =>
    covers.some(
      ({ min, max }) =>
        max.y >= bottom && x >= min.x && x <= max.x && z >= min.z && z <= max.z,
    )
  const clear = ({ x, z }) =>
    !overCover({ x, z }, 0) &&
    !nearConnector(x, z, 0.12) &&
    !onRoad(x, z, undefined, undefined, 0.17) &&
    !onDrive('B1', x, z, undefined, false, 0.16) &&
    !onDrive('B2', x, z, undefined, false, 0.16) &&
    !pillars.near(x, z, 0.38) &&
    !crowded({ x, z }, 0.18)
  return (p, next) => {
    const station = !next
    if (crowded(p, 0.13)) return false
    const rise = p.y - roofRail
    if (overCover(p, floorRail + rise - 0.13)) return false
    if (rise > 0 && lowerTrack.near(p.x, p.z, 0.36)) return false
    let foot = p
    if (!clear(p)) {
      if (station) return false
      // Move across the road, keeping the bearing on the track. Do not
      // sweep the arm through a lower train, viaduct or the T3 link.
      const normal = V(next.z - p.z, 0, p.x - next.x).normalize()
      const blocked = new Set()
      foot = null
      for (let i = 1; i <= 20 && !foot; i++)
        for (const side of [-1, 1]) {
          if (blocked.has(side)) continue
          const q = p.clone().addScaledVector(normal, i * side * 0.1)
          if (
            crowded(q, 0.13) ||
            (q.x > -20.4 && q.x < -13.5 && q.z < -30.2 && q.z > -57.6) ||
            (q.x > 2 && q.x < 9.2 && q.z < -34.5 && q.z > -57.6) ||
            overCover(q, floorRail + rise - 0.13) ||
            onRoad(q.x, q.z, undefined, 0.63, 0.2) ||
            (rise > 0 && lowerTrack.near(q.x, q.z, 0.36))
          ) {
            blocked.add(side)
            continue
          }
          if (clear(q)) {
            foot = q
            break
          }
        }
      if (!foot) return false
    }
    const { x, z } = foot
    placed.add(foot)
    if (foot !== p) {
      const n = Math.ceil(p.distanceTo(foot) / 0.1)
      for (let i = 0; i <= n; i++) arms.add(p.clone().lerp(foot, i / n))
    }
    for (const [kit, base] of [
      [piers, roofRail],
      [cutPiers, floorRail],
    ]) {
      const h = rise + base - (station ? 0.056 : 0.08)
      kit.cyl(0xdfe3dc, x, h / 2 - base, z, 0.174, h)
      if (!station) kit.cyl(0xacc2cd, x, rise - 0.086, z, 0.268, 0.06)
      if (foot !== p)
        kit.line(
          0xd5e2e3,
          V(x, rise - 0.078, z),
          V(p.x, rise - 0.078, p.z),
          0.21,
          0.064,
        )
    }
    return true
  }
}
export function skytrain(
  k,
  piers,
  cutPiers,
  roadPiers = [],
  covers = [],
  indoors = () => false,
) {
  const hall = new Kit()
  const support = supports(piers, cutPiers, roadPiers, covers)
  for (const { start, dir } of docks)
    support(start.clone().addScaledVector(dir, -0.23).setY(roofRail))
  const labels = shopSigns(k, [])
  tracks.forEach((path, id) => {
    if (id === 7 || id === 9) return
    for (const last of [true, false]) station(hall, labels, path, id, last)
  })
  labels.finish()
  const rendered = new Set()
  const services = tracks.map((path, id) => {
    let lastPier
    for (const curve of path.curves) {
      const key = [curve.getPoint(0), curve.getPoint(1)]
        .flatMap((v) => v.toArray())
        .join(',')
      if (rendered.has(key)) continue
      rendered.add(key)
      const count = Math.ceil(curve.getLength() / 0.31)
      const at = (t) => {
        const p = curve.getPoint(t)
        return p.setY(roofRail + railRise(id, p.z))
      }
      for (let i = 0; i < count; i++) {
        const a = at(i / count),
          b = at((i + 1) / count)
        const beams = atStation(a.x, a.z) || indoors(a) ? hall : k
        beams.line(0xadaaa4, a, b, 0.292, 0.099)
        if ((id === 6 || id === 7) && a.x > -15.3 && a.x < 5.6) {
          beams.line(
            0x98a6a6,
            a.clone().setY(a.y - 0.09),
            b.clone().setY(b.y - 0.09),
            0.382,
            0.119,
          )
          const outward = id === 6 ? -1 : 1
          for (const [dy, h, tint] of [
            [0.044, 0.155, 0x97acaf],
            [0.134, 0.021, white],
          ]) {
            const edge = V(0, dy, 0.182 * outward)
            beams.line(tint, a.clone().add(edge), b.clone().add(edge), 0.025, h)
          }
        }
        // The tyres run on concrete between the side guides.
        const normal = V(b.z - a.z, 0, a.x - b.x).normalize()
        for (const side of [-1, 1]) {
          const offset = (x, y) =>
            normal
              .clone()
              .multiplyScalar(side * x)
              .setY(y)
          const guide = offset(0.138, 0.067)
          beams.line(
            0x536067,
            a.clone().add(guide),
            b.clone().add(guide),
            0.016,
            0.036,
          )
          const tyre = offset(0.096, 0.052)
          beams.stroke(
            0x797978,
            a.clone().add(tyre),
            b.clone().add(tyre),
            0.047,
          )
          if (id === 6 || id === 7) {
            const line = offset(0.035, 0.052)
            beams.stroke(
              0xedbd58,
              a.clone().add(line),
              b.clone().add(line),
              0.004,
            )
          }
        }
        if ((!lastPier || a.distanceTo(lastPier) > 2.36) && support(a, b))
          lastPier = a
      }
    }
    return train(k, cars[id], scale)
  })
  const sheltered = hall.finish()
  sheltered.name = 'Indoor Skytrain'
  illuminateHall(sheltered)
  // Platform tops share the L2 floor height. Offset their depth so they do
  // not fight the selected slab.
  const deckLayers = new Map([
    [deckCube, -64],
    [platformCube, -96],
  ])
  sheltered.traverse((o) => {
    if (!o.isMesh || !deckLayers.has(o.geometry)) return
    const source = o.material
    const material = source.clone()
    material.polygonOffset = true
    material.polygonOffsetFactor = 0
    material.polygonOffsetUnits = deckLayers.get(o.geometry)
    material.onBeforeCompile = source.onBeforeCompile
    o.material = material
  })
  k.group.add(sheltered)
  const offsets = [0, 42, 21, 75, 5, 62, 36, 36, 12, 12]
  return (t, minutes, ride) => {
    for (let i = 0; i < services.length; i++) {
      const loop = i >= 6
      const base = loop ? i - (i % 2) : i
      const leg = duration(base) + 15
      const rider =
        ride?.rail === i ||
        (loop && (ride?.rail === base || ride?.rail === base + 1))
      if (rider) {
        const forward = ride.reverse ? 1 - ride.progress : ride.progress
        offsets[i] =
          (ride.reverse && !loop ? leg : 0) + 7.5 + forward * duration(base) - t
      }
      const elapsed = (((t + offsets[i]) % (2 * leg)) + 2 * leg) % (2 * leg)
      const reverse = rider
        ? loop
          ? i % 2 === 1
          : ride.reverse
        : elapsed >= leg !== (loop && i % 2 === 1)
      const id = loop ? base + Number(reverse) : i
      let f = travelFraction(((elapsed % leg) - 7.5) / duration(id))
      if (rider) f = ride.reverse ? 1 - ride.progress : ride.progress
      if (reverse) f = 1 - f
      const path = tracks[id],
        center = midpoint(id, f)
      services[i].forEach((car, j) => {
        car.visible = rider || minutes < 120 || minutes >= 300
        const u = (center + (j - (cars[i] - 1) / 2) * pitch) / path.getLength()
        const dir = path.getPoint(u + 0.002).sub(path.getPoint(u - 0.002))
        car.position.copy(path.getPoint(u))
        car.position.y = roofRail + railRise(id, car.position.z)
        car.rotation.order = 'YXZ'
        car.rotation.x = -Math.atan2(
          railRise(id, car.position.z + dir.z) - railRise(id, car.position.z),
          dir.length(),
        )
        car.rotation.y = Math.atan2(dir.x, dir.z)
      })
    }
  }
}
