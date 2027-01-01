import { spatialGrid } from './spatial.js'
import survey from '../data/lamps.json' with { type: 'json' }
import { lightField, lightPavement, setStreetLamps } from './lighting.js'
import {
  faceNormals,
  sheltered,
  canopyGlow,
  pavement,
  lampGrid,
} from './pavement.js'
import { jewelCrossings } from './frontage.js'
import { shopSigns } from './shops.js'
import { parking } from './t3.js'
import { boundary } from './edges.js'
import {
  clipEdges,
  edgeTints,
  finishDecks,
  roadIndex,
  drawEdges,
  recordFaces,
  triangles,
} from './road-edges.js'
import { heights } from './grade.js'
import {
  illuminateTraffic,
  lit,
  vehicle,
  T,
  V,
  Kit,
  white,
  dark,
  blue,
  gold,
} from './kit.js'
import map from '../data/geography.json' with { type: 'json' }

const key = (p) => p.join(',')
// Allow enough straight run for the T1 climb before the level approach
// to the T2 checkpoint. Keep the crest in the LTA southbound corridor.
export const t1Crest = [12.1, -55.41]
// Resolve offsets between the car park outlines and the passenger plan
// at T3 arrivals and T2 south. Move shared nodes together.
const align = new Map([
  ['12.52,-59.61', t1Crest],
  ['-16.92,10.21', [-16.64, 12.98]],
  ['-11.54,10.22', [-11.54, 12.98]],
  ['-10.62,10.24', [-10.62, 12.98]],
  ['11.73,15.11', [11.21, 15.11]],
  ['11.77,39.63', [11.22, 39.63]],
  // Keep the T2 service lane west of the covered path to the MRT.
  ['12.53,38.29', [12.43, 38.29]],
  ['13.35,15.98', [12.85, 15.98]],
  ['13.59,36.07', [13.02, 36.07]],
  ['13.42,36.73', [12.72, 36.73]],
  // Leave a path between the access road and the Hub & Spoke cafe.
  ['10.5,41.9', [10.29, 41.9]],
  ['10.32,43.96', [9.94, 43.96]],
  ['10.32,46.33', [9.93, 46.33]],
  ['10.37,47.9', [9.99, 47.9]],
  // Keep the path clear of the upper floors of the T4 car park.
  ['19.31,211.15', [19.12, 211.15]],
  ['19.56,210.93', [19.39, 210.93]],
  ['19.07,214.96', [18.88, 214.96]],
  ['9.96,13.41', [9.68, 13.41]],
  ['10.17,36.18', [9.69, 36.18]],
])
// A mapped tunnel boundary is the roof edge, not necessarily the crest.
// Continue the T1 up-ramp around the bend along the next way. At T2 the
// south ramp runs between the terminal and garage before joining traffic.
export const streets = map.roads.map(([pts, l, w]) => {
  const line = pts.map((p) => align.get(key(p)) ?? p)
  if (
    !l &&
    key(line[0]) === '10.18,-76.27' &&
    key(pts.at(-1)) === '12.52,-59.61'
  )
    l = -1
  // Leave space for the Connector between the T4 drive and the viaduct.
  if (
    !l &&
    w === 1.12 &&
    line.some((p) =>
      ['16.1,181.84', '16.22,190.5', '16.16,201.4'].includes(key(p)),
    )
  )
    w = 0.78
  if (!l && key(pts[0]) === '13.35,15.98') w = 0.4
  if (!l && key(pts[0]) === '12.49,35.97') w = 0.45
  return [line, l, w]
})
const south = streets.find(([p, l]) => !l && key(p[0]) === '12.16,15.11')[0]
export const t2Drive = streets.find(
  ([p, l]) => l < 0 && key(p.at(-1)) === key(south[0]),
)[0]
const crest = south[0].map((v, i) => +(v + 0.9 * (south[1][i] - v)).toFixed(2))
t2Drive.push(crest)
south[0] = crest

// Horizontal run, rise and length of each parabolic end transition.
// These are model fits. The ride establishes the turns and order of
// daylight and cover, not surveyed elevations.
function busGrade(run, level, ease) {
  const rise = heights.L1 - heights[level] - 0.04
  const slope = rise / (run - ease)
  return { run, rise, ease, slope, depth: heights.L1 / slope + ease / 2 }
}
const t2Grade = busGrade(22, 'B1', 1.6)
export const busGrades = new Map([
  [key(t1Crest), busGrade(17.85, 'B2', 1.5)],
  [key(t2Drive[0]), t2Grade],
  [key(crest), t2Grade],
])
export function dropFromCrest({ run, rise, ease, slope }, distance) {
  const t = Math.max(0, Math.min(run, distance))
  if (t < ease) return (slope * t * t) / (2 * ease)
  if (t > run - ease) return rise - (slope * (run - t) ** 2) / (2 * ease)
  return slope * (t - ease / 2)
}
// Shared by the T3 one-way surface hoods and its basement cut. The
// east portal has only a short straight before the mapped right turn.
export const servicePortals = [
  [-20.82, 31.24],
  [-19.86, 19.16],
]
export const serviceHeadroom = 0.366
export const serviceDepths = [0.78, 0.26]
export const serviceRise = 0.55
export function serviceClimb(d, run) {
  const toe = 0.95,
    crest = 2.35
  const slope = serviceRise / (run - toe / 2 - (2 * crest) / 3)
  if (d < toe) return (slope * d * d) / (2 * toe)
  if (d > run - crest)
    return serviceRise - (slope * (run - d) ** 3) / (3 * crest * crest)
  return slope * (d - toe / 2)
}
const linkLength = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
// Distance along an elevated or tunneled chain to its nearest portal. OSM
// way boundaries are often in the middle of a bridge, not the end of a ramp.
const atGrade = new Set(
  streets.filter(([, l]) => !l).flatMap(([pts]) => pts.map(key)),
)
function portalDistances(layer) {
  const graph = new Map(),
    queue = new Set()
  function node(p) {
    if (!graph.has(key(p)))
      graph.set(key(p), {
        links: [],
        d: Infinity,
        atGrade: atGrade.has(key(p)),
      })
    return graph.get(key(p))
  }
  for (const [pts, l] of streets) {
    if (l !== layer) continue
    for (let i = 1; i < pts.length; i++) {
      const a = node(pts[i - 1]),
        b = node(pts[i]),
        d = linkLength(pts[i - 1], pts[i])
      a.links.push([b, d])
      b.links.push([a, d])
    }
  }
  for (const n of graph.values())
    if (n.atGrade || (layer === 1 && n.links.length === 1)) {
      n.d = 0
      queue.add(n)
    }
  while (queue.size) {
    const a = queue.values().next().value
    queue.delete(a)
    for (const [b, d] of a.links)
      if (a.d + d < b.d) {
        b.d = a.d + d
        queue.add(b)
      }
  }
  return graph
}
const portals = { 1: portalDistances(1), '-1': portalDistances(-1) }
// A short OSM "bridge" can consist of just the span over the road.
// Locate the actual crossings, then carry the required clearance along
// adjoining approach ways. Never change the lower road at a crossing.
const slope = 0.11
const deckHeight = heights.L2 - heights.L1
function approaches() {
  const edges = [],
    links = new Map(),
    queue = new Set(),
    lift = new Map()
  for (const [points, l, w] of streets) {
    if (l < 0) continue
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        length = linkLength(a, b)
      if (!l) edges.push({ a, b, w })
      for (const [p, q] of [
        [a, b],
        [b, a],
      ]) {
        if (!links.has(key(p))) links.set(key(p), [])
        links.get(key(p)).push([key(q), length])
      }
    }
  }
  function raise(id, h) {
    if (h <= (lift.get(id) ?? 0) || portals[-1].has(id)) return
    lift.set(id, h)
    queue.add(id)
  }
  for (const [points, l] of streets)
    if (l === 1)
      for (let i = 1; i < points.length; i++) {
        const p = points[i - 1],
          q = points[i],
          dx = q[0] - p[0],
          dz = q[1] - p[1],
          len = linkLength(p, q)
        for (const { a, b, w } of edges) {
          const x = b[0] - a[0],
            z = b[1] - a[1],
            det = dx * z - dz * x
          if (Math.abs(det) < 1e-6) continue
          const t = ((a[0] - p[0]) * z - (a[1] - p[1]) * x) / det
          const u = ((a[0] - p[0]) * dz - (a[1] - p[1]) * dx) / det
          if (t <= 1e-5 || t >= 0.99999 || u <= 1e-5 || u >= 0.99999) continue
          for (const [node, d] of [
            [p, t * len],
            [q, (1 - t) * len],
          ])
            raise(key(node), deckHeight - slope * Math.max(0, d - w / 2 - 0.6))
        }
      }
  // The two parallel streets sit on the roof of the T1 arrivals hall.
  // Grade the curves outside it, rather than dipping through the ceiling.
  for (const [pts, layer] of streets)
    if (layer === 1)
      for (const p of pts)
        if (p[0] >= -17 && p[0] < 8 && p[1] <= -66.7 && p[1] >= -72.2)
          raise(key(p), deckHeight)
  for (const id of queue) {
    queue.delete(id)
    for (const [other, d] of links.get(id))
      raise(other, lift.get(id) - slope * d)
  }
  return lift
}
const ramps = approaches()
export function altitude(p, l) {
  const id = key(p),
    d = portals[l]?.get(id)?.d ?? 0
  return l < 0 ? profile(l, d) : Math.max(ramps.get(id) ?? 0, profile(l, d))
}
function profile(l, d) {
  return l === 1
    ? Math.min(deckHeight, d * slope)
    : l === -1
      ? -Math.min(1.42, d * 0.19)
      : 0
}
// Clamp path parameters. A distance computed from a rounded length can
// be one ULP past the end of the path.
class RoadPath extends T.CurvePath {
  getPoint(t, target) {
    return super.getPoint(T.MathUtils.clamp(t, 0, 1), target)
  }
}
// A straight segment needs no distance table. The direct distance differs
// from the old sample sum only in the last bits, below the road tolerances.
class RoadLine extends T.LineCurve3 {
  getLength() {
    if (this.length === undefined || this.needsUpdate) {
      this.length = this.v1.distanceTo(this.v2)
      this.needsUpdate = false
    }
    return this.length
  }
  // A line is already uniform in arc length. Do not build a table for
  // each straight segment when CurvePath samples the road.
  getPointAt(t, target) {
    return this.getPoint(t, target)
  }
  getTangentAt(t, target = new T.Vector3()) {
    return target.subVectors(this.v2, this.v1).normalize()
  }
}
// Reuse the sample points while building the distance table for a bend.
class RoadBend extends T.QuadraticBezierCurve3 {
  getLengths(divisions = this.arcLengthDivisions) {
    if (this.cacheArcLengths?.length === divisions + 1 && !this.needsUpdate)
      return this.cacheArcLengths
    const previous = this.getPoint(0),
      current = V()
    const lengths = [0]
    let length = 0
    for (let i = 1; i <= divisions; i++) {
      this.getPoint(i / divisions, current)
      length += current.distanceTo(previous)
      lengths.push(length)
      previous.copy(current)
    }
    this.needsUpdate = false
    this.cacheArcLengths = lengths
    return lengths
  }
}
// Incoming and outgoing tangent points lie on the same elevation profile
// as the straight run. Interpolating only between waypoint heights introduces
// a kink on long bridge ramps where the deck levels off before the bend.
export function roadCurve(pts, layer, base = heights.L1, rounding = 0.43) {
  const path = new RoadPath()
  const corner = pts.map((q, i) =>
    i && i < pts.length - 1
      ? Math.min(
          1.85,
          rounding * linkLength(pts[i - 1], q),
          rounding * linkLength(q, pts[i + 1]),
        )
      : 0,
  )
  let prev
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1],
      q = pts[i],
      length = linkLength(p, q)
    if (!length) continue
    const h0 = base === heights.L1 || layer ? altitude(p, layer) : 0,
      h1 = base === heights.L1 || layer ? altitude(q, layer) : 0
    const sample = (d) => {
      const f = d / length
      let y
      if (layer === 1)
        y = Math.min(deckHeight, h0 + d * slope, h1 + (length - d) * slope)
      else if (layer === -1)
        y = Math.max(-1.42, h0 - d * 0.19, h1 - (length - d) * 0.19)
      else if (h0 > 0 && h1 > 0 && length < 5) y = h0 + (h1 - h0) * f
      else y = Math.max(0, h0 - d * slope, h1 - (length - d) * slope)
      return V(p[0] + (q[0] - p[0]) * f, base + y, p[1] + (q[1] - p[1]) * f)
    }
    const start = corner[i - 1],
      end = length - corner[i]
    const first = sample(start)
    if (prev && first.distanceTo(prev) > 1e-7)
      path.add(new RoadBend(prev, sample(0), first))
    prev = first
    const n = Math.ceil((end - start) / 2)
    for (let j = 1; j <= n; j++) {
      const v = sample(start + ((end - start) * j) / n)
      path.add(new RoadLine(prev, v))
      prev = v
    }
  }
  return path
}

// Index the *curved* decks, including the middle of long OSM ways. Test
// markings and piers against neighbouring surfaces at the same elevation.
const roadGrid = roadIndex()
export const onRoad = roadGrid.onRoad
export const roadSpans = roadGrid.data
// Two service outlines trace the same T1 departure loop without a
// bridge tag. They are not ground streets through the baggage hall.
export const ways = streets
  .filter(
    ([pts, l]) =>
      l || !pts.every(([x, z]) => x >= -17 && x < 8 && z < -66.7 && z >= -72.2),
  )
  .map(([pts, l, w]) => {
    const path = roadCurve(pts, l)
    const count = Math.ceil(path.getLength() / 0.44)
    let a = path.getPoint(0)
    for (let i = 0; i < count; i++) {
      const b = path.getPoint((i + 1) / count)
      roadGrid.add(a, b.x - a.x, b.z - a.z, w / 2, path)
      a = b
    }
    return { path, pts, l, w }
  })
// Restricted service lanes are separate from the public routing graph.
export const cargoWays = map.cargoDrives.map((pts) => ({
  pts,
  l: 0,
  w: 0.83,
  path: roadCurve(pts, 0, 0.088),
}))

// Deal with a mapped boundary in the middle of a bend. The incoming
// and outgoing strips share one cross-section instead of a circular cap.
const joins = new Map()
for (const { pts, path, l, w } of ways) {
  for (const i of [0, 1]) {
    const id = key(i ? pts.at(-1) : pts[0])
    if (!joins.has(id)) joins.set(id, [])
    joins.get(id).push({
      path,
      l,
      w,
      dir: path
        .getTangent(i)
        .setY(0)
        .normalize()
        .multiplyScalar(i ? -1 : 1),
    })
  }
}
const seam = new Map()
for (const [id, pair] of joins) {
  if (pair.length !== 2) continue
  const [a, b] = pair
  if (a.dir.dot(b.dir) > 0.2) continue
  const tangent = a.dir.clone().sub(b.dir).normalize()
  ;(a.path.continuation ??= new Set()).add(b.path)
  ;(b.path.continuation ??= new Set()).add(a.path)
  seam.set(id, { tangent, width: (a.w + b.w) / 2, a: a.path, b: b.path })
}
// Distance to the finite runway segment, including the thresholds.
export function runwayDistance(x, z) {
  let d = Infinity
  for (const [[a, b], [c, e]] of map.runways) {
    const t = T.MathUtils.clamp(
      ((x - a) * (c - a) + (z - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2),
      0,
      1,
    )
    d = Math.min(d, Math.hypot(x - a - t * (c - a), z - b - t * (e - b)))
  }
  return d
}
export function taxiHeight(x, z) {
  const d = runwayDistance(x, z)
  if (d < 9) return 0.103 + 0.105 * T.MathUtils.clamp((9 - d) / 6, 0, 1)
  if (Math.min(Math.abs(z - 105.68), Math.abs(z - 116.32)) > 1) return 0.103
  const f = Math.min(1, Math.max(0, Math.min((x + 25) / 12, (15 - x) / 12)))
  return 0.103 + 1.285 * f * f * (3 - 2 * f)
}
// Follow whole connected carriageways. Isolated OSM fragments have no
// through traffic. Never shrink a vehicle to reset it at a way boundary.
export function loops() {
  const from = new Map()
  const nodes = ways.filter((r) => r.l >= 0 && r.pts.every(([, z]) => z > -170))
  for (const r of nodes) {
    r.start = key(r.pts[0])
    r.end = key(r.pts.at(-1))
    if (!from.has(r.start)) from.set(r.start, [])
    from.get(r.start).push(r)
  }
  const used = new Set(),
    paths = []
  for (const first of nodes.sort(
    (a, b) => b.path.getLength() - a.path.getLength(),
  )) {
    if (used.has(first) || first.w < 1 || first.path.getLength() < 4) continue
    // Keep one predecessor per junction. Build the route only when it closes.
    const reached = new Map([[first.end, first]])
    for (const current of reached.values()) {
      if (current.end === first.start) {
        const list = [current]
        while (list.at(-1) !== first) list.push(reached.get(list.at(-1).start))
        const path = new RoadPath()
        for (const r of list.reverse()) path.add(r.path)
        if (path.getLength() < 16) break
        for (const r of list) used.add(r)
        paths.push(path)
        break
      }
      for (const next of from.get(current.end) || []) {
        if (next.end === current.start || next.w < 0.7 || reached.has(next.end))
          continue
        reached.set(next.end, next)
      }
    }
  }
  return paths
}
// Each route sends one car every 30 seconds. These offsets in seconds
// keep cars apart on shared roads and at junctions. Use the order in loops().
const offsets = [24.3, 9.5, 21.9, 0, 0.1, 7.4, 5.5, 0, 6.8, 3.7, 15.6]
function circuits(k, anim, traffic) {
  for (const [i, path] of loops().entries()) {
    const length = path.getLength()
    const n = Math.max(1, Math.floor(length / 25))
    for (let j = 0; j < n; j++) {
      const car = vehicle(
        [white, blue, 0xd65d4d, dark, gold][(i * 3 + j) % 5],
      ).finish(false)
      illuminateTraffic(car)
      k.group.add(car)
      traffic.push(car)
      car.userData.circuit = true
      car.userData.viewDynamic = true
      car.scale.setScalar(1.24)
      anim.push((t) => {
        const u = ((j + (t + offsets[i]) / 30) / n) % 1
        const a = path.getPoint(u)
        const v = path
          .getPoint((u + 0.24 / length) % 1)
          .sub(path.getPoint((1 + u - 0.24 / length) % 1))
          .normalize()
        car.position.copy(a)
        car.rotation.set(-Math.asin(v.y), Math.atan2(v.x, v.z), 0, 'YXZ')
      })
    }
  }
}
// Shared cross-sections keep the pavement, kerbs and lane markings tangent
// around every bend, including where the road rises over another carriageway.
export function ribbons(palette) {
  // Keep full RGB values for tunnel mouths. They change color after assembly.
  const color = (tint) => {
    if (!palette) return new T.Color(tint)
    const index = palette.indexOf(tint)
    if (index >= 0) return index
    if (palette.length >= 256) throw new Error('Too many pavement colors')
    return palette.push(tint) - 1
  }
  const { tri, quad, data } = triangles(color, !!palette)
  const { quad: markQuad, data: markData } = triangles(color, !!palette)
  function add(
    path,
    w,
    tint,
    {
      clip = false,
      outline,
      sectionAt,
      barrier = false,
      elevate,
      step = 0.35,
      depth = 0.13,
      footing,
      stripe = white,
      lines = true,
      kerbs = true,
      dashes = false,
    } = {},
  ) {
    const length = path.getLength()
    if (!length) return
    const n = Math.max(2, Math.ceil(length / step))
    const linkAt = (p) =>
      seam.get(key([Number(p.x.toFixed(2)), Number(p.z.toFixed(2))]))
    const firstLink = clip && linkAt(path.getPoint(0)),
      endLink = clip && linkAt(path.getPoint(1))
    const taper = Math.min(1.6, length * 0.5)
    const ahead = V(),
      behind = V(),
      radius = w / 2
    let last, left, right, lowerLeft, lowerRight
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        p = path.getPoint(u)
      if (elevate) p.y = elevate(p.x, p.z)
      const tangent = path
        .getPoint(Math.min(1, u + 0.48 / n), ahead)
        .sub(path.getPoint(Math.max(0, u - 0.48 / n), behind))
      if (clip && (i === 0 || i === n)) {
        const link = i === 0 ? firstLink : endLink
        if (link) {
          const sign = tangent.dot(link.tangent) < 0 ? -1 : 1
          tangent.copy(link.tangent).multiplyScalar(sign)
        }
      }
      const fit = sectionAt?.(i, u)
      const side = fit?.side ?? V(tangent.z, 0, -tangent.x).normalize()
      const breadth =
        fit?.width ??
        w +
          (firstLink
            ? (firstLink.width - w) * Math.max(0, 1 - (u * length) / taper)
            : 0) +
          (endLink
            ? (endLink.width - w) * Math.max(0, 1 - ((1 - u) * length) / taper)
            : 0)
      const section = (s, h) =>
        V(
          p.x + (side.x * s * breadth) / w,
          footing !== undefined && h === -depth
            ? Math.min(footing, p.y - depth)
            : p.y + h,
          p.z + (side.z * s * breadth) / w,
        )
      // Adjacent panels share the four corners of each cross-section.
      const a = left,
        d = right,
        b = section(-radius, 0),
        c = section(radius, 0)
      const lowB = depth && section(-radius, -depth),
        lowC = depth && section(radius, -depth)
      if (last) {
        const panel = (draw, a, b, c, d, t) =>
          draw(last(a, b), section(a, b), section(c, d), last(c, d), t)
        quad(a, b, c, d, tint)
        if (depth) {
          quad(a, b, lowB, lowerLeft, 0x82949e)
          quad(d, c, lowC, lowerRight, 0x82949e)
        }
        const clear = (s) => {
          if (!clip) return true
          const q = section(s, 0).lerp(last(s, 0), 0.5)
          return !onRoad(q.x, q.z, path, q.y, -0.005)
        }
        if (outline) outline.insert([a, b, c, d], path, [0, 2], barrier)
        else if (kerbs)
          for (const s of [-1, 1])
            if (clear(s * w * 0.45))
              panel(
                markQuad,
                s * w * 0.438,
                0.012,
                s * w * 0.467,
                0.012,
                stripe,
              )
        if (
          lines &&
          (!dashes || (((i - 0.5) * length) / n) % 1.8 < 0.88) &&
          clear(0)
        )
          panel(markQuad, -0.029, 0.005, 0.029, 0.005, stripe)
      }
      left = b
      right = c
      lowerLeft = lowB
      lowerRight = lowC
      last = section
    }
  }
  function hub(p, y, r, outline, raised) {
    const center = V(p[0], y, p[1])
    const rim = Array.from({ length: 28 }, (_, i) => {
      const a = (-2 * Math.PI * i) / 28
      return V(p[0] + r * Math.cos(a), y, p[1] + r * Math.sin(a))
    })
    const sides = rim.map((_, i) => i)
    for (const i of sides) {
      const a = rim[i],
        b = rim[(i + 1) % rim.length]
      tri(a, b, center, 0x667788)
    }
    outline.insert(rim, center, sides, raised)
  }
  function finish(deferNormals = false, depthUnits = 0) {
    const geo = new T.BufferGeometry()
    const { position, color } = data()
    geo.setAttribute('position', new T.BufferAttribute(position, 3))
    geo.setAttribute('color', new T.BufferAttribute(color, palette ? 1 : 3))
    if (!deferNormals)
      geo.setAttribute(
        'normal',
        new T.BufferAttribute(faceNormals(position), 3),
      )
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.88,
      }),
    )
    if (depthUnits) {
      mesh.material.polygonOffset = true
      mesh.material.polygonOffsetFactor = 0
      mesh.material.polygonOffsetUnits = depthUnits
    }
    // Send each linear RGB value once. Each vertex only needs its index.
    if (palette) {
      const colors = palette.map((tint) => new T.Color(tint))
      mesh.material.customProgramCacheKey = () => 'pavement/' + colors.length
      mesh.material.onBeforeCompile = (shader) => {
        shader.uniforms.pavementColors = { value: colors }
        shader.vertexShader =
          `uniform vec3 pavementColors[${colors.length}];\n` +
          shader.vertexShader.replace(
            '#include <color_vertex>',
            'vColor = vec4(pavementColors[int(color.r)], 1.0);',
          )
      }
    }
    mesh.userData.decalWhite = !!palette && palette[0] === white
    const painted = markData()
    if (painted.position.length) {
      const mg = new T.BufferGeometry()
      mg.setAttribute('position', new T.BufferAttribute(painted.position, 3))
      mg.setAttribute(
        'color',
        new T.BufferAttribute(painted.color, palette ? 1 : 3),
      )
      mg.setAttribute(
        'normal',
        new T.BufferAttribute(faceNormals(painted.position), 3),
      )
      const mm = mesh.material.clone()
      mm.onBeforeCompile = mesh.material.onBeforeCompile
      mm.customProgramCacheKey = mesh.material.customProgramCacheKey
      mm.polygonOffset = true
      mm.polygonOffsetFactor = 0
      mm.polygonOffsetUnits = -128
      const marks = new T.Mesh(mg, mm)
      marks.name = (mesh.name || 'Pavement') + ' markings'
      marks.receiveShadow = true
      mesh.add(marks)
      mesh.userData.marks = marks
    }
    mesh.receiveShadow = true
    return mesh
  }
  return { add, finish, quad, hub }
}
function hubAndSpoke() {
  const lot = new Kit(),
    bays = []
  // Pairs of rows between the four mapped north-south access aisles.
  lot.box(0x8799a4, 5.52, -0.116, 43.65, 6.18, 0.22, 10.27)
  for (const [start, end] of [
    [3.88, 3.94],
    [5.485, 5.55],
    [7.11, 7.15],
  ]) {
    for (let j = 0; j < 30; j++) {
      const z = 39.51 + j * 0.285,
        x = start + ((end - start) * j) / 29
      for (const s of [-1, 1])
        bays.push([x + s * 0.25, z, (s * Math.PI) / 2, 0.285])
    }
  }
  const occupied = parking(lot, bays, [], () => false)
  for (const x of [3.91, 5.52, 7.13]) {
    for (const z of [39.32, 47.98]) {
      lot.cyl(0x536974, x, 0.42, z, 0.035, 0.84)
      lot.box(white, x, 0.85, z, 0.38, 0.052, 0.087)
    }
  }
  const g = lot.finish()
  illuminateTraffic(g)
  g.name = 'Hub & Spoke'
  g.position.y = heights.L1
  return { g, occupied }
}
const outdoorLot = hubAndSpoke()
export const outsideCar = (x, z) =>
  x >= 2.2 && x <= 8.7 && z >= 38 && z <= 50 && outdoorLot.occupied(x, z)
// The short service spur ends at the parking entrance under T3 Departure Drive.
function parkingEntry(k, path) {
  const end = path.getPoint(1),
    t = path.getTangent(1)
  const gate = new Kit()
  const signs = shopSigns(gate, [])
  gate.box(0x20384c, 0, 0.158, 0.16, 0.84, 0.32, 0.05)
  gate.box(0xadbec5, 0, 0.316, -0.08, 0.96, 0.068, 0.54)
  gate.box(blue, 0, 0.313, -0.356, 0.92, 0.144, 0.04)
  signs.sign('P   ENTRANCE', blue, 0, 0.314, -0.378, Math.PI, 0.78)
  signs.finish()
  for (const side of [-1, 1]) {
    gate.box(white, side * 0.436, 0.156, -0.08, 0.054, 0.312, 0.53)
    gate.box(0xffc745, side * 0.42, 0.036, -0.31, 0.055, 0.072, 0.34)
    gate.box(0x46fec0, side * 0.221, 0.258, -0.343, 0.085, 0.023, 0.022)
    gate.paint(white, side * 0.21, 0.004, -0.32, 0.025, 0.18)
  }
  gate.box(0x63747d, 0, 0.034, -0.25, 0.073, 0.068, 0.43)
  gate.box(gold, 0, 0.112, -0.37, 0.054, 0.19, 0.065)
  gate.box(dark, 0, 0.177, -0.406, 0.041, 0.043, 0.009)
  const g = gate.finish()
  g.name = 'T3 parking entrance'
  g.position.copy(end)
  g.rotation.y = Math.atan2(t.x, t.z)
  k.group.add(g)
}
// Public ways that stop at private drives and building access points in
// the OSM extract. Mark the transition instead of ending on bare grass.
const serviceEnds = new Set([
  '5.6,-30.7',
  '8.4,60.94',
  '20.15,210.84',
  '10.46,-74.3',
  '9.66,-44.3',
  '31.16,222.2',
  '6.89,61.74',
  '-15.27,-286.33',
])
function serviceEntry(k, path, u, w) {
  const p = path.getPoint(u),
    axis = path.getTangent(u).multiplyScalar(u ? 1 : -1)
  const entry = new Kit()
  entry.box(0xb1bec0, 0, -0.043, 0.055, w + 0.085, 0.078, 0.21)
  entry.paint(white, 0, 0.011, -0.158, w * 0.84, 0.043)
  for (const side of [-1, 1]) {
    entry.box(0x3d576c, side * w * 0.46, 0.093, 0.015, 0.061, 0.19, 0.069)
    entry.box(gold, side * w * 0.46, 0.178, 0.015, 0.068, 0.045, 0.073)
  }
  for (let i = 0; i < 9; i++)
    entry.box(
      i % 2 ? white : 0xd45648,
      (i - 4) * w * 0.1,
      0.132,
      0,
      w * 0.101,
      0.035,
      0.023,
    )
  addPortal(k, entry, p, p.y, Math.atan2(axis.x, axis.z))
}
// Use the exact width and heading of the exposed surface lane. Multi-way
// junctions also have a circular paved hub for turning movements.
export function streetSection(p, towardStreet) {
  const id = [p.x, p.z].map((v) => +v.toFixed(2)).join()
  const seamAtNode = seam.get(id)
  const street = joins
    .get(id)
    .filter((r) => !r.l)
    .sort((a, b) => b.dir.dot(towardStreet) - a.dir.dot(towardStreet))[0]
  const tangent = (seamAtNode?.tangent ?? street.dir).clone()
  if (tangent.dot(street.dir) < 0) tangent.negate()
  return { width: seamAtNode?.width ?? street.w, tangent }
}

// Keep the opening beyond a junction's turning space. Test the jambs
// at the opening, not at the shared node where another road must meet it.
function entrance(k, path, u, w, outline) {
  const p = path.getPoint(u)
  const length = path.getLength()
  const point = (d) => path.getPoint(u ? 1 - d / length : d / length)
  const axis = point(0.65).sub(p).setY(0).normalize()
  const right = V(axis.z, 0, -axis.x)
  const id = [p.x, p.z].map((v) => +v.toFixed(2)).join()
  const grade = busGrades.get(id)
  const service = servicePortals.findIndex((q) => key(q) === id)
  const depth =
    grade?.depth ??
    Math.min(1.38, length * (path.getPoint(1 - u).y < 0 ? 1 : 0.5))
  const doorDistances =
    service >= 0
      ? [serviceDepths[service]]
      : grade
        ? [depth - 0.51]
        : [0.78, 0.66, 0.9, 0.54, 0.42, 0.32]
  let fit
  for (const scale of [1, 0.88, 0.76, 0.66, 0.6]) {
    for (const shift of [
      0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4, 0.5, -0.5, 0.6, -0.6, 0.7,
      -0.7,
    ]) {
      const width = w * scale,
        offset = w * shift
      for (const d of doorDistances) {
        const clear = [-1, 0, 1].every((s) =>
          [d, d + 0.14, d + 0.28].every((z) => {
            const q = p
              .clone()
              .addScaledVector(axis, z)
              .addScaledVector(right, offset + s * (width / 2 + 0.022))
            return !onRoad(q.x, q.z, path, heights.L1, -0.015)
          }),
        )
        const cost =
          (clear ? 0 : 10) +
          Math.abs(shift) +
          1 -
          scale +
          0.65 * Math.abs(doorDistances[0] - d)
        if (!fit || cost < fit.cost) fit = { width, offset, d, cost }
      }
    }
    if (fit.cost < 0.1) break
  }
  const { width, offset, d } = fit

  const tunnel = new Kit()
  const junction = !seam.has(id)
  const start = junction
    ? { width: w, tangent: axis.clone().negate() }
    : streetSection(p, axis.clone().negate())
  // A shared flat turning pad extends to the rim of a multi-way
  // junction. Begin the descent there so the rim cannot hide a step.
  const pad = junction
    ? Math.min(d - 0.1, Math.max(...joins.get(id).map((r) => r.w)) / 2 + 0.007)
    : 0
  // End the exposed descent inside the portal. Extending the roof and
  // raising its lintel to match a longer ramp clips the T3 guideway.
  const back = Math.min(d + (service === 1 ? 0.32 : 0.51), depth)
  const elevation = (z) =>
    service >= 0
      ? heights.L1 * (1 - Math.max(0, (z - d) / (back - d)))
      : grade
        ? heights.L1 - dropFromCrest(grade, z)
        : heights.L1 * (1 - Math.max(0, z - pad) / (back - pad))
  const side = V(-start.tangent.z, 0, start.tangent.x)
  const road = ribbons()
  const approach = {
    getLength: () => back,
    getPoint(f) {
      const z = f * back
      return p
        .clone()
        .addScaledVector(axis, z)
        .addScaledVector(right, offset * Math.min(1, z / d))
        .setY(elevation(z))
    },
  }
  road.add(approach, width, 0x667788, {
    step: 0.067,
    lines: false,
    outline,
    sectionAt(i, u) {
      const t = Math.min(1, (u * back) / (grade ? 1.65 : d))
      return {
        side: side.clone().lerp(right, t).normalize(),
        width: start.width + (width - start.width) * t,
      }
    },
  })
  const lane = road.finish()
  // Match the turning pad at grade. Shade the pavement only once
  // the descent begins so coincident junction triangles agree.
  const { position, color } = lane.geometry.attributes
  const darkLane = new T.Color(0x132431)
  const asphalt = new T.Color(0x667788)
  for (let i = 0; i < position.count; i += 18) {
    for (let j = i; j < i + 6; j++) {
      const t = T.MathUtils.clamp((heights.L1 - position.getY(j)) / 0.175, 0, 1)
      const c = asphalt.clone().lerp(darkLane, t)
      color.setXYZ(j, c.r, c.g, c.b)
    }
  }
  lane.position.set(-p.x, 0, -p.z)
  lane.name = 'Descending lane'
  const cover = new Kit()
  const roof =
    elevation(d) + (service >= 0 ? serviceHeadroom : grade ? 0.49 : 0.444)
  for (const s of [-1, 1]) {
    const x = s * (width / 2 + 0.012)
    if (grade) {
      // The open descent is flanked by retaining walls up to street
      // level. Keep the top horizontal as the road falls away below it.
      const top = heights.L1 + 0.112
      cover.box(0x9eafb6, x, top / 2 - 0.02, d / 2, 0.06, top + 0.04, d)
      cover.box(white, x, top, d / 2, 0.07, 0.022, d)
    }
    cover.box(
      0x859ca9,
      x,
      roof / 2 - 0.03,
      (d + back) / 2,
      0.077,
      roof + 0.06,
      back - d,
    )
    cover.box(0xc0d1d3, x, roof / 2, d, 0.096, roof, 0.09)
    for (let i = 0; i < 4; i++)
      cover.box(
        i % 2 ? gold : dark,
        x,
        roof - 0.101 - i * 0.066,
        d - 0.05,
        0.084,
        0.066,
        0.018,
      )
    cover.box(
      0xffdc88,
      s * width * 0.29,
      roof - (service >= 0 ? 0.005 : 0.034),
      d + 0.02,
      0.138,
      0.022,
      0.085,
    )
  }
  cover.box(
    0x627d8c,
    0,
    roof + 0.024,
    (d + back) / 2,
    width + 0.15,
    0.074,
    back - d,
  )
  // A recessed unlit continuation beyond the cutaway ramp. The exterior
  // assembly disappears underground, leaving the actual driving lane open.
  const throat = new T.Mesh(
    new T.PlaneGeometry(width + 0.025, roof + 0.04),
    new T.MeshBasicMaterial({ color: 0x0c1722, side: T.DoubleSide }),
  )
  throat.name = 'Tunnel shadow'
  throat.position
    .copy(axis)
    .multiplyScalar(back + 0.012)
    .addScaledVector(right, offset)
    .setY(roof / 2 - 0.02)
  throat.rotation.y = Math.atan2(axis.x, axis.z)
  tunnel.group.add(throat)
  cover.box(white, 0, roof + 0.04, d, width + 0.18, 0.096, 0.129)
  cover.box(0x29445c, 0, roof + 0.034, d - 0.066, width * 0.56, 0.063, 0.01)
  if (service === 1) {
    // This face is outbound only. No entry from the car park lane.
    cover.cyl(
      0xc53332,
      0,
      roof + 0.031,
      d - 0.078,
      0.08,
      0.015,
      0.08,
      0,
      0,
      Math.PI / 2,
    )
    cover.box(white, 0, roof + 0.031, d - 0.088, 0.056, 0.015, 0.006)
  } else
    for (const s of [-1, 1])
      for (const j of [-1, 1])
        cover.line(
          0x57f1c4,
          [width * 0.16 * s, roof + 0.015, d - 0.076],
          [width * 0.16 * s + j * 0.028, roof + 0.049, d - 0.076],
          0.012,
        )
  tunnel.merge(
    cover,
    right.x * offset,
    0,
    right.z * offset,
    Math.atan2(axis.x, axis.z),
  )
  tunnel.group.add(lane)
  tunnel.group.name = 'Tunnel entrance'
  tunnel.group.userData.clear = fit.cost < 10
  tunnel.group.userData.way = ways.findIndex((r) => r.path === path)
  tunnel.group.userData.end = u
  addPortal(k, tunnel, p, 0, 0)
  ;(k.group.userData.portals ??= []).push([p.x, p.z, width])
}

// Replace the surface detail with the open cutaway as a single unit.
// Keep these small assemblies out of the shared permanent street batches.
function addPortal(k, kit, p, height, yaw) {
  const g = kit.finish()
  g.position.set(p.x, height, p.z)
  g.rotation.y = yaw
  g.userData.portal = true
  g.userData.exteriorDetail = true
  k.group.add(g)
}
// Match LTA points to the nearest modelled verge, never to a centreline.
// Where the survey ends, continue at the local approach spacing. Prefer
// the other shoulder when a merge or building occupies the first one.
function streetLighting(k, viaduct, lamps, sheltered, blocked) {
  const posts = spatialGrid(4),
    nearby = spatialGrid(4)
  const reach = 1 + Math.max(...ways.map((way) => way.w)) / 2
  for (const post of survey) posts.around(post, post[0], post[1], reach)
  const candidates = [],
    matches = new Map(),
    placed = []
  for (const { path, l, w } of ways) {
    if (l < 0 || w < 0.77) continue
    const length = path.getLength()
    if (length < 0.3) continue
    const count = Math.max(1, Math.round(length / 3.5))
    const at = (d, sign) => {
      const p = path.getPoint(d / length),
        t = path.getTangent(d / length)
      const side = V(t.z, 0, -t.x).normalize().multiplyScalar(sign)
      const foot = p.clone().addScaledVector(side, w / 2 + 0.06)
      return { foot, side, deck: l === 1 ? viaduct : k }
    }
    for (let i = 0; i < count; i++)
      candidates.push([
        at(((i + 0.5) * length) / count, 1),
        at(((i + 0.5) * length) / count, -1),
      ])
    // Short segments give a stable nearest station on curves and ramps.
    const n = Math.ceil(length / 0.4)
    let a = path.getPoint(0)
    for (let i = 1; i <= n; i++) {
      const b = path.getPoint(i / n),
        dx = b.x - a.x,
        dz = b.z - a.z
      for (const [x, z, id] of posts.at(a.x, a.z)) {
        if (Math.abs(x - a.x) > w / 2 + 1 || Math.abs(z - a.z) > w / 2 + 1)
          continue
        const f = T.MathUtils.clamp(
          ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1),
          0,
          1,
        )
        const edge = at(
          ((i - 1 + f) * length) / n,
          (x - a.x) * dz - (z - a.z) * dx >= 0 ? 1 : -1,
        )
        const error = Math.hypot(edge.foot.x - x, edge.foot.z - z)
        if (error <= 0.45 && error < (matches.get(id)?.error ?? Infinity))
          matches.set(id, { ...edge, error, id })
      }
      a = b
    }
  }
  function add({ foot, side, deck, id }) {
    const { x, y, z } = foot
    if (
      nearby
        .at(x, z)
        .some(
          (p) =>
            Math.abs(p.x - x) < 2.45 &&
            Math.abs(p.y - y) < 0.45 &&
            Math.hypot(p.x - x, p.z - z) < (id ? 1.2 : 2.45),
        )
    )
      return false
    if (
      [0, 0.45, 0.9].some((dy) => onRoad(x, z, undefined, y + dy, 0.025)) ||
      taxiHeight(x, z) > 0.11 ||
      sheltered(x, y, z) ||
      blocked(foot)
    )
      return false
    const lamp = foot
      .clone()
      .addScaledVector(side, -0.36)
      .setY(y + 1.19)
    // The verge beside a surface ribbon is below the driving surface.
    const base = y <= heights.L1 + 0.01 ? 0 : y - 0.1
    deck.cyl(0x76919d, x, (y + 1.14 + base) / 2, z, 0.034, y + 1.14 - base)
    // Seat the raised post on a bracket tied back into the deck edge.
    if (base > 0)
      deck.line(
        0x76919d,
        foot.clone().setY(y - 0.06),
        foot
          .clone()
          .addScaledVector(side, -0.15)
          .setY(y - 0.06),
        0.105,
        0.08,
      )
    deck.line(0x597885, foot.clone().setY(y + 1.13), lamp, 0.04)
    deck.ball(lit(0xfff4d8), lamp.x, lamp.y, lamp.z, 0.116, 0.066, 0.18)
    lamps.get(deck).push([lamp.x, lamp.y, lamp.z, 0xffefcf, 1.36])
    const post = { x, y, z, id }
    nearby.around(post, x, z, 2.45)
    placed.push(post)
    return true
  }
  for (const match of matches.values()) add(match)
  for (const [a, b] of candidates) if (!add(a)) add(b)
  k.group.userData.streetPosts = placed
}

// Lamp maps only affect night lighting. Skip the bake during daytime
// startup and run it when the scene first needs it.
let bakeLampMaps = true
export function setBakeLampMaps(value) {
  bakeLampMaps = value
}
export function bakeDeferredLampMaps(root) {
  root.traverse((mesh) => {
    const lamps = mesh.userData.lampBake
    if (!lamps) return
    mesh.userData.lampBake = null
    bakeLampMap(mesh, lamps)
  })
}

function lampUniforms() {
  const texture = new T.DataTexture(
    new Uint8Array(1),
    1,
    1,
    T.RedFormat,
    T.UnsignedByteType,
  )
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return {
    lampMap: { value: texture },
    lampBounds: { value: new T.Vector4(0, 0, 1, 1) },
    heightRange: [0, 1],
  }
}
function bakeLampMap(mesh, lamps) {
  const lamp = mesh.userData.lampUniforms
  const geometry = mesh.geometry
  const pos = geometry.attributes.position?.array
  const normal = geometry.attributes.normal?.array
  if (!lamp || !pos || !normal || !lamps) return
  const vertices = pos.length / 3
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity,
    minY = Infinity,
    maxY = -Infinity
  for (let i = 0; i < vertices; i++) {
    const x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  if (!Number.isFinite(minX)) return
  const maxSpan = Math.max(maxX - minX, maxZ - minZ, 1e-3)
  // A smaller lamp map is enough on phone screens. Keep the desktop map sharp.
  const resolution =
    typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
      ? 1024
      : 2048
  const cell = Math.max(0.12, maxSpan / resolution)
  const width = Math.max(1, Math.ceil((maxX - minX) / cell))
  const height = Math.max(1, Math.ceil((maxZ - minZ) / cell))
  if (maxY <= minY) maxY = minY + 1
  const data = new Uint8Array(width * height)
  const heightMap = new Uint16Array(width * height)
  const covered = new Uint8Array(width * height)
  const bestY = new Float32Array(width * height).fill(-Infinity)
  const grid = lampGrid(lamps)
  const index = geometry.index
  const triangles = index ? index.count / 3 : vertices / 3
  for (let t = 0; t < triangles; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3,
      i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1,
      i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
    if (normal[i0 * 3 + 1] < 0.15) continue
    const x0 = pos[i0 * 3],
      y0 = pos[i0 * 3 + 1],
      z0 = pos[i0 * 3 + 2],
      x1 = pos[i1 * 3],
      y1 = pos[i1 * 3 + 1],
      z1 = pos[i1 * 3 + 2],
      x2 = pos[i2 * 3],
      y2 = pos[i2 * 3 + 1],
      z2 = pos[i2 * 3 + 2]
    const area2 = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0)
    if (Math.abs(area2) < 1e-8) continue
    const loX = Math.max(
      0,
      Math.floor((Math.min(x0, x1, x2) - minX) / cell - 0.5),
    )
    const hiX = Math.min(
      width - 1,
      Math.ceil((Math.max(x0, x1, x2) - minX) / cell - 0.5),
    )
    const loZ = Math.max(
      0,
      Math.floor((Math.min(z0, z1, z2) - minZ) / cell - 0.5),
    )
    const hiZ = Math.min(
      height - 1,
      Math.ceil((Math.max(z0, z1, z2) - minZ) / cell - 0.5),
    )
    for (let iz = loZ; iz <= hiZ; iz++) {
      const pz = minZ + (iz + 0.5) * cell
      for (let ix = loX; ix <= hiX; ix++) {
        const px = minX + (ix + 0.5) * cell
        const a = ((x1 - px) * (z2 - pz) - (x2 - px) * (z1 - pz)) / area2
        const b = ((x2 - px) * (z0 - pz) - (x0 - px) * (z2 - pz)) / area2
        const c = 1 - a - b
        if (a < -1e-5 || b < -1e-5 || c < -1e-5) continue
        const py = a * y0 + b * y1 + c * y2
        const k = iz * width + ix
        if (py <= bestY[k]) continue
        bestY[k] = py
        let best = 9
        for (const post of grid.at(px, pz)) {
          const dx = px - post[0],
            dz = pz - post[2],
            d2 = dx * dx + dz * dz
          if (d2 < best && Math.abs(post[1] - py - 1.19) < 0.32) best = d2
        }
        const pool = best < 9 ? (1 - best / 9) ** 3 : 0
        const value = Math.max(pool, 0.73 * canopyGlow(px, py, pz))
        const h =
          Math.round(
            Math.max(0, Math.min(1, (py - minY) / (maxY - minY))) * 65534,
          ) + 1
        data[k] = Math.round(Math.max(0, Math.min(1, value)) * 255)
        heightMap[k] = h
        covered[k] = 1
      }
    }
  }
  // Extend covered texels outward so bilinear sampling does not darken road edges.
  for (let pass = 0; pass < 2; pass++) {
    const prev = data.slice()
    const next = covered.slice()
    for (let iz = 0; iz < height; iz++)
      for (let ix = 0; ix < width; ix++) {
        const i = iz * width + ix
        if (covered[i]) continue
        let total = 0,
          n = 0
        for (const [dx, dz] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const nx = ix + dx,
            nz = iz + dz
          if (nx < 0 || nz < 0 || nx >= width || nz >= height) continue
          const j = nz * width + nx
          if (!covered[j]) continue
          total += prev[j]
          n++
        }
        if (!n) continue
        data[i] = Math.round(total / n)
        next[i] = 1
      }
    covered.set(next)
  }
  const texture = new T.DataTexture(
    data,
    width,
    height,
    T.RedFormat,
    T.UnsignedByteType,
  )
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  lamp.lampMap.value.dispose()
  lamp.lampMap.value = texture
  lamp.lampBounds.value.set(minX, minZ, 1 / (width * cell), 1 / (height * cell))
  lamp.heightRange = [minY, maxY]
  lamp.heightMap = heightMap
}
function selectGeometry(geometry, source, indices) {
  for (const [name, attr] of Object.entries(source.attributes)) {
    const values = new attr.array.constructor(indices.length * attr.itemSize)
    let k = 0
    for (const i of indices)
      for (let c = 0; c < attr.itemSize; c++)
        values[k++] = attr.array[i * attr.itemSize + c]
    geometry.setAttribute(name, new T.BufferAttribute(values, attr.itemSize))
  }
  geometry.computeBoundingSphere()
}
function appendGeometry(geometry, source, indices) {
  for (const [name, attr] of Object.entries(source.attributes)) {
    const target = geometry.attributes[name]
    if (!target) continue
    const values = new target.array.constructor(
      target.array.length + indices.length * attr.itemSize,
    )
    values.set(target.array)
    let k = target.array.length
    for (const i of indices)
      for (let c = 0; c < attr.itemSize; c++)
        values[k++] = attr.array[i * attr.itemSize + c]
    geometry.setAttribute(name, new T.BufferAttribute(values, target.itemSize))
  }
  geometry.computeBoundingSphere()
}
function preparePavement(meshes, lamps, result, bakeLamps) {
  meshes.forEach((mesh, i) => {
    const geometry = mesh.geometry
    const computed =
      result?.[i] ?? pavement(geometry.attributes.position.array, lamps[i])
    const { position, edgeColor, normal, canopy, lampPool } = computed
    let source = null
    if (position) {
      // Keep deck colors on this thread. The worker only needs the positions.
      const base = geometry.attributes.color.array
      const color = new Uint8Array(position.length / 3)
      color.set(base)
      color.set(edgeColor, base.length)
      source = new T.BufferGeometry()
      source.setAttribute('position', new T.BufferAttribute(position, 3))
      source.setAttribute('color', new T.BufferAttribute(color, 1))
      source.setAttribute('normal', new T.BufferAttribute(normal, 3))
      source.setAttribute('canopy', new T.BufferAttribute(canopy, 1))
      source.setAttribute('lampPool', new T.BufferAttribute(lampPool, 1))
    } else if (mesh.userData.decalWhite && mesh.userData.marks) {
      source = new T.BufferGeometry()
      source.setAttribute('position', geometry.attributes.position)
      source.setAttribute('color', geometry.attributes.color)
      source.setAttribute('normal', new T.BufferAttribute(normal, 3))
      source.setAttribute('canopy', new T.BufferAttribute(canopy, 1))
      source.setAttribute('lampPool', new T.BufferAttribute(lampPool, 1))
    }
    if (source && mesh.userData.decalWhite && mesh.userData.marks) {
      const color = source.attributes.color
      const road = [],
        decal = []
      for (let i = 0; i < color.array.length; i += 3)
        (color.getX(i) === 0 ? decal : road).push(i, i + 1, i + 2)
      selectGeometry(geometry, source, road)
      if (decal.length)
        appendGeometry(mesh.userData.marks.geometry, source, decal)
    } else if (source) {
      for (const [name, attr] of Object.entries(source.attributes))
        geometry.setAttribute(name, attr)
      geometry.computeBoundingSphere()
    } else {
      geometry.setAttribute('normal', new T.BufferAttribute(normal, 3))
      geometry.setAttribute('canopy', new T.BufferAttribute(canopy, 1))
      geometry.setAttribute('lampPool', new T.BufferAttribute(lampPool, 1))
      geometry.computeBoundingSphere()
    }
    if (mesh.userData.bakeLamp) {
      const sourceLamps = bakeLamps ?? lamps[i]
      if (bakeLampMaps) bakeLampMap(mesh, sourceLamps)
      else mesh.userData.lampBake = sourceLamps
    }
  })
}

export function roads(k, anim, observeEdge, blocked = () => false, prepare) {
  k.group.add(outdoorLot.g.clone())
  const palette = [white, ...edgeTints]
  const surface = ribbons(palette),
    elevated = ribbons(palette),
    outline = prepare ? recordFaces() : boundary()
  const hubs = new Map(),
    piers = new Kit()
  const supports = (k.group.userData.roadPiers = [])
  const forecourt = new Kit()
  const reflective = lit(white, 0xe4dfce)
  const viaduct = new Kit()
  const lamps = new Map([
    [k, []],
    [viaduct, []],
  ])
  const traffic = []
  circuits(k, anim, traffic)
  for (const { path, w } of cargoWays)
    surface.add(path, w, 0x82939e, {
      kerbs: false,
      lines: false,
      depth: 0.085,
    })
  for (const { pts, l, w, path } of ways) {
    const deck = l === 1 ? viaduct : k,
      mesh = l === 1 ? elevated : surface
    const atT1 = pts.every(
      ([x, z]) => x >= -17 && x < 8 && z < -66.7 && z >= -72.2,
    )
    const length = path.getLength()
    if (length < 1e-6) continue
    for (const u of [0, 1]) {
      const id = key(u ? pts.at(-1) : pts[0])
      if (id === '-10.85,-35.12') parkingEntry(k, path)
      else if (serviceEnds.has(id)) serviceEntry(k, path, u, w)
      else continue
      ;(k.group.userData.entries ??= []).push(id)
    }
    const color = l === -1 ? dark : 0x667788
    // White through arrows and contrasting edge blocks on the
    // divided section of Airport Boulevard between T2 and T3.
    if (
      !l &&
      w > 1.4 &&
      pts.every(([x, z]) => x > -4 && x < 0 && z > -27 && z < 11)
    ) {
      for (let d = 1.9; d < length - 1.2; d += 6.2) {
        const p = path.getPoint(d / length),
          t = path.getTangent(d / length)
        const normal = V(t.z, 0, -t.x).normalize()
        for (const side of [-1, 1]) {
          const q = p
            .clone()
            .addScaledVector(normal, 0.39 * side)
            .setY(p.y + 0.02)
          k.stroke(
            white,
            q.clone().addScaledVector(t, -0.33),
            q.clone().addScaledVector(t, 0.32),
            0.044,
          )
          for (const s of [-1, 1])
            k.stroke(
              white,
              q.clone().addScaledVector(t, 0.33),
              q
                .clone()
                .addScaledVector(t, 0.146)
                .addScaledVector(normal, s * 0.106),
              0.04,
            )
        }
      }
      const pieces = Math.ceil(length / 0.244)
      for (let i = 0; i < pieces; i++) {
        const point = (u) => {
          const p = path.getPoint(u),
            t = path.getTangent(u)
          return p.add(V(t.z * 0.828, 0.014, -t.x * 0.828))
        }
        const a = point(i / pieces),
          b = point((i + 1) / pieces)
        if (!onRoad(a.x, a.z, path, a.y, 0.001))
          k.line(i % 2 ? 0x354048 : 0xf7b544, a, b, 0.051, 0.047)
      }
    }
    if (l === -1) {
      for (const u of [0, 1]) {
        if (path.getPoint(u).y >= 0) entrance(k, path, u, w, outline)
      }
    } else
      mesh.add(path, w, color, {
        clip: true,
        outline,
        step: l === 1 ? 0.105 : 0.18,
        depth: l === 0 ? heights.L1 : 0.13,
        barrier: l === 1,
        lines: w > 1.4,
        dashes: true,
      })
    if (atT1 && l === 1 && length > 12) {
      for (let i = 1; i < length - 1; i += 1.2) {
        const p = path.getPoint(i / length)
        deck.box(reflective, p.x, p.y + 0.025, p.z, 0.57, 0.02, 0.035)
      }
    }
    for (const p of [pts[0], pts.at(-1)]) {
      const id = key(p)
      const h = hubs.get(id) || {
        n: 0,
        p,
        y: heights.L1 + altitude(p, l),
        radius: 0,
      }
      h.radius = Math.max(h.radius, w / 2)
      h.n++
      hubs.set(id, h)
    }
    // Slide the footing to a median when a lane occupies the preferred spot.
    for (let i = 0.08; i < length; i += 0.12) {
      const center = path.getPoint(i / length)
      if (atT1 && center.x >= -16.1 && center.x <= 6.3) continue
      if (
        center.y <= 0.575 ||
        supports.some((q) => center.distanceTo(q) < 2.38)
      )
        continue
      const p = center.clone()
      // Keep pier footings out of the covered arrivals lane.
      if (p.x > -11 && p.x < -9.5 && p.z > -20 && p.z < 9) p.x = -9.63
      if (p.x > 17 && p.x < 19 && p.z > 178 && p.z < 207) p.x = 17.11
      const clearFooting = (q) => !onRoad(q.x, q.z, undefined, heights.L1, 0.14)
      if (!clearFooting(p)) {
        const t = path.getTangent(i / length)
        const normal = V(t.z, 0, -t.x).normalize()
        // A cantilever can support a carriageway running directly
        // above another road without a column occupying a lane.
        const q = [0.34, -0.34, 0.66, -0.66, 1, -1]
          .map((u) => center.clone().addScaledVector(normal, u * w * 0.83))
          .find(clearFooting)
        if (!q) continue
        p.copy(q)
      }
      if (supports.some((q) => p.distanceTo(q) < 1.95)) continue
      supports.push(p)
      piers.box(0xc3d1d5, p.x, p.y - 0.155, p.z, 0.43, 0.118, 0.43)
      piers.cyl(0xe5e8df, p.x, (p.y - 0.1) / 2, p.z, 0.21, p.y - 0.1)
      if (center.distanceTo(p) > 0.12)
        piers.line(
          0xd5e2e3,
          p.clone().setY(p.y - 0.14),
          center.setY(p.y - 0.14),
          0.245,
          0.147,
        )
    }
  }
  for (const { n, p, radius, y } of hubs.values())
    if (n > 1 && y > 0 && !seam.has(key(p)))
      (y > 0.35 ? elevated : surface).hub(
        p,
        y,
        radius + 0.007,
        outline,
        y > 0.35,
      )
  let edges
  if (prepare) {
    // Clip the boundaries while we place the lamps.
    const colors = {}
    for (const [index, tint] of palette.entries()) colors[tint] = index
    edges = { faces: outline.data(), white, colors }
    prepare.edges(edges)
  } else {
    drawEdges(
      outline,
      elevated.quad,
      surface.quad,
      onRoad,
      white,
      observeEdge &&
        ((a, b, raised, guard) =>
          observeEdge(V().copy(a), V().copy(b), raised, guard)),
    )
  }
  streetLighting(k, viaduct, lamps, sheltered, blocked)
  for (const [deck, points] of lamps)
    if (points.length) deck.group.add(lightField(points, 'Street lighting'))
  const columns = piers.finish()
  for (const mesh of columns.children) mesh.userData.roadPier = true
  viaduct.group.name = 'Departure viaducts'
  const upper = elevated.finish(true, -8)
  viaduct.group.add(upper, columns)
  const pavement = surface.finish(true, -8)
  const lampMaps = [lampUniforms(), lampUniforms()]
  for (const [mesh, lamp] of [
    [upper, lampMaps[0]],
    [pavement, lampMaps[1]],
  ]) {
    mesh.userData.lampUniforms = lamp
    mesh.userData.bakeLamp = true
    if (mesh.userData.marks) mesh.userData.marks.userData.lampUniforms = lamp
  }
  const meshes = [upper, pavement],
    lights = [lamps.get(viaduct), lamps.get(k)],
    allLamps = [...lamps.get(k), ...lamps.get(viaduct)],
    marks = [
      [upper.userData.marks, lights[0], lampMaps[0]],
      [pavement.userData.marks, lights[1], lampMaps[1]],
    ].filter(([mesh]) => mesh)
  setStreetLamps(allLamps)
  // Give the shader compiler the normal attribute while the worker
  // computes the real pavement. The worker replaces it before first use.
  if (prepare)
    for (const { geometry } of meshes)
      geometry.setAttribute(
        'normal',
        new T.BufferAttribute(
          new Float32Array(geometry.attributes.position.count * 3),
          3,
        ),
      )
  if (prepare) {
    const decks = meshes.map(({ geometry }, i) => ({
      position: geometry.attributes.position.array,
      lamps: lights[i],
    }))
    prepare.decks(decks, (result) =>
      preparePavement(
        meshes,
        lights,
        result ?? finishDecks(clipEdges(edges, onRoad), decks),
        allLamps,
      ),
    )
  } else preparePavement(meshes, lights, undefined, allLamps)
  preparePavement(
    marks.map(([mesh]) => mesh),
    marks.map(([, deckLights]) => deckLights),
  )
  lightPavement(upper, lampMaps[0])
  lightPavement(pavement, lampMaps[1])
  for (const [mesh, , lamp] of marks) lightPavement(mesh, lamp)
  pavement.name = 'Surface pavement'
  k.group.add(pavement, viaduct.finish())
  // At arrivals cut only the portion directly over the doorways. Keep
  // every other overpass and its traffic, including the taxiway approaches.
  const cut = { value: false },
    shaders = new Map()
  for (const model of [viaduct.group, ...traffic])
    model.traverse((m) => {
      if (!m.isMesh) return
      const source = m.material
      if (!shaders.has(source)) {
        const mat = source.clone()
        mat.customProgramCacheKey = () =>
          'viaduct/' + source.customProgramCacheKey()
        mat.onBeforeCompile = (shader) => {
          source.onBeforeCompile(shader)
          shader.uniforms.atArrivals = cut
          shader.vertexShader =
            'varying vec3 roadPosition;\n' +
            shader.vertexShader.replace(
              '#include <project_vertex>',
              `
          #include <project_vertex>
          vec4 deckPoint=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            deckPoint=instanceMatrix*deckPoint;
          #endif
          roadPosition=(modelMatrix*deckPoint).xyz;
          // Surface cars have an individual transform at street level.
          if(modelMatrix[3].y>.15 && modelMatrix[3].y<.4) roadPosition.x=1000.;`,
            )
          shader.fragmentShader =
            'varying vec3 roadPosition;uniform bool atArrivals;\n' +
            shader.fragmentShader.replace(
              '#include <clipping_planes_fragment>',
              `
          #include <clipping_planes_fragment>
          if(atArrivals){
            vec2 p=roadPosition.xz;
            // Keep both T1 ramps legible where they merge into the hall.
            float t1=max(abs(p.x+4.8)-11.8,abs(p.y+70.5)-2.4);
            float d=min(
              min(max(abs(p.x+.1)-2.,abs(p.y+5.4)-14.6),max(abs(p.x+10.5)-1.75,abs(p.y+6.)-15.)),
              max(abs(p.x-18.)-1.6,abs(p.y-193.)-14.));
            d=min(d,t1);
            if(d<0.){
              vec2 q=mod(gl_FragCoord.xy,5.)-2.5;
              if(length(q)>mix(1.05,3.55,smoothstep(-.58,0.,d)))discard;
            }
          }`,
            )
        }
        shaders.set(source, mat)
      }
      m.material = shaders.get(source)
    })

  // The covered walk from baggage claim into Jewel is at street level.
  // Carry the pavement across the refuge between the departure drives.
  forecourt.box(0xd5cfc0, -4.86, -0.093, -70.56, 19.14, 0.171, 3.93)
  forecourt.box(
    lit(0xd5d5cc, 0x9b9583),
    -4.86,
    0.008,
    -70.55,
    18.98,
    0.023,
    0.54,
  )
  for (const z of [-70.82, -70.28])
    forecourt.box(reflective, -4.86, 0.011, z, 18.98, 0.021, 0.032)
  for (const x of jewelCrossings)
    for (const z of [-71.5, -69.66])
      for (let i = -3; i <= 3; i++)
        forecourt.box(reflective, x, 0.033, z + i * 0.172, 0.82, 0.016, 0.09)
  return {
    roadLighting: {
      traffic,
      lamps: [...lamps.get(k), ...lamps.get(viaduct)],
      surfaces: [upper, pavement],
    },
    forecourt: forecourt.finish(),
    cut,
    viaduct: viaduct.group,
  }
}
