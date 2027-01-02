import { spatialGrid } from './spatial.js'
import { shopSigns } from './shops.js'
import { cyclists } from './cyclists.js'
import { connector, nearConnector } from './connector.js'
import { vehicleLights } from './vehicle-light.js'
import { runwayLights, thresholdInset } from './runway-lights.js'
import {
  castContrast,
  Illuminated,
  lightField,
  facadeGlow,
  facetLighting,
  glossMaterials,
  glassMaterials,
  solar,
} from './lighting.js'
import frontages from '../data/frontages.json' with { type: 'json' }
import bridgeData from '../data/bridges.json' with { type: 'json' }
import { heights as grade } from './grade.js'
import { rainVortex, vortexRim } from './vortex.js'
import { kerbs } from './kerbs.js'
import { gateTraffic } from './flights.js'
import { fleetBatch } from './fleet-batch.js'
import { faceNormals } from './pavement.js'
import {
  skytrain,
  trainOpening,
  onGuideway,
  roofRail,
  floorRail,
} from './skytrain.js'
import {
  stand,
  standPose,
  bridge,
  bridgeLights,
  bridgeFrame,
  bridgeGlass,
  bridgeClad,
  bridgeCladShare,
  bridgeShell,
  bridgeTones,
  markings,
} from './apron.js'
import { plaza, plant, streetTrees, nearTaxiway } from './landscape.js'
import {
  runwayDistance,
  roads,
  roadCurve,
  ribbons,
  taxiHeight,
  onRoad,
} from './roads.js'
import { terrain } from './terrain.js'
import {
  roof,
  departureCanopy,
  batik,
  panes,
  jewelWall,
  jewelLink,
} from './architecture.js'
import footprints from '../data/footprints.json' with { type: 'json' }
import {
  T,
  Kit,
  jet,
  lit,
  pi,
  sin,
  cos,
  V,
  mergeInstances,
  white,
  glass,
  dark,
  blue,
  gold,
  random,
  pick,
  skyReflection,
} from './kit.js'
import layout from '../data/layout.json' with { type: 'json' }
import map from '../data/geography.json' with { type: 'json' }

// Coordinates in the runway-aligned frame, in tens of metres.
export const bearing = map.bearing
export const places = [
  ['T1', -4.5, 4, -80],
  ['T2', 11, 4, -11],
  ['T3', -20, 4, -6],
  ['T4', 28, 4, 191],
  ['Jewel', -4.6, 7, -60.6],
  ['Crowne Plaza', -16.5, 6, -37.5],
]
function contains(points, x, z) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    let [u, v] = points[i],
      [a, b] = points[j]
    if (v > z != b > z && x < ((a - u) * (z - v)) / (b - v) + u)
      inside = !inside
  }
  return inside
}
export function landmark(floor) {
  for (let i of [4, 5, 0, 1, 2, 3]) {
    let [, x, h, z] = places[i],
      p = floor(h)
    if (
      i === 4
        ? ((p.x - x) / 10.6) ** 2 + ((p.z - z) / 8) ** 2 < 1
        : i === 5
          ? Math.abs(p.x - x) < 2.8 && Math.abs(p.z - z) < 5.7
          : contains(footprints.terminals[i], p.x, p.z)
    )
      return i
  }
  return -1
}
// Include the pavement outside each hall when choosing a local floor list.
export function floorContext(point) {
  const inside = landmark(() => point)
  if (inside >= 0) return inside
  const { x, z } = point
  if (z > -30 && z < 12 && x > -3 && x < 4) return 1
  if (z > -30 && z < 12 && x > -13 && x < -8) return 2
  if (z > 172 && z < 211 && x > 15 && x < 35) return 3
  for (const [dx, dz] of [
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ]) {
    const near = landmark(() => ({ x: x + dx, z: z + dz }))
    if (near >= 0) return near
  }
  return -1
}
function polygon(k, points, c, y, h) {
  const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)))
  const g = new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false })
  g.rotateX(-pi / 2)
  k.put(g, c, 0, y, 0, 1, 1, 1)
}
function mapDoor(k, root, tangent, width) {
  const [tx, tz] = tangent,
    nx = tz,
    nz = -tx,
    w = Math.max(0.32, width),
    jamb = at(root, grade.L2 + 0.212).add(V(nx * 0.035, 0, nz * 0.035)),
    yaw = Math.atan2(nx, nz)
  k.box(0x386380, jamb.x, jamb.y, jamb.z, w, 0.425, 0.127, yaw)
  k.box(
    lit(0x9ac8cd, 0xdfd7c2),
    jamb.x,
    jamb.y,
    jamb.z,
    Math.max(0.2, w - 0.08),
    0.37,
    0.14,
    yaw,
  )
  k.box(white, jamb.x, jamb.y + 0.214, jamb.z, w + 0.06, 0.052, 0.166, yaw)
  k.box(0x34546e, jamb.x, jamb.y, jamb.z, 0.018, 0.376, 0.154, yaw)
  k.box(0xf1ce7f, jamb.x, grade.L2 + 0.011, jamb.z, w, 0.02, 0.26, yaw)
}
function quadPrism(quad, y0, y1) {
  const cx = quad.reduce((sum, q) => sum + q[0], 0) / 4,
    cz = quad.reduce((sum, q) => sum + q[1], 0) / 4,
    cy = (y0 + y1) / 2
  const bottom = quad.map(([x, z]) => [x, y0, z]),
    top = quad.map(([x, z]) => [x, y1, z]),
    faces = [
      bottom,
      top,
      [bottom[0], bottom[1], top[1], top[0]],
      [bottom[1], bottom[2], top[2], top[1]],
      [bottom[2], bottom[3], top[3], top[2]],
      [bottom[3], bottom[0], top[0], top[3]],
    ],
    positions = []
  for (let face of faces) {
    const [a, b, c, d] = face,
      nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
      fx = (a[0] + b[0] + c[0] + d[0]) / 4 - cx,
      fy = (a[1] + b[1] + c[1] + d[1]) / 4 - cy,
      fz = (a[2] + b[2] + c[2] + d[2]) / 4 - cz
    if (nx * fx + ny * fy + nz * fz < 0) face = [a, d, c, b]
    for (const index of [0, 1, 2, 0, 2, 3])
      positions.push(
        ...(index === 0 || index === 2 ? face[index] : face[index]),
      )
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}
function mergeGeometry(list) {
  const positions = []
  for (const geometry of list)
    positions.push(...geometry.attributes.position.array)
  if (!positions.length) return null
  const merged = new T.BufferGeometry()
  merged.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  merged.computeVertexNormals()
  return merged
}
function eachSegment(points, fn) {
  for (let i = 1; i < points.length; i++) fn(points[i - 1], points[i], i)
}
const gateLane = 0.56,
  gateRoof = 0.65
// Roofs, facades and the L2 floor use the same Changi map floor plates.
export const terminalFootprints = footprints.terminals
export function nearestTerminal(x, z) {
  let best = Infinity,
    index = 0
  for (const [i, points] of terminalFootprints.entries())
    for (let j = 0; j < points.length; j++) {
      const [a, b] = points[j],
        [u, v] = points[(j + 1) % points.length]
      const t = T.MathUtils.clamp(
        ((x - a) * (u - a) + (z - b) * (v - b)) /
          ((u - a) ** 2 + (v - b) ** 2 || 1),
        0,
        1,
      )
      const d = (x - a - t * (u - a)) ** 2 + (z - b - t * (v - b)) ** 2
      if (d < best) {
        index = i
        best = d
      }
    }
  return index
}
// Nearest wall point and tangent. Use the wall side, not the bridge axis.
function nearestWall(points, [x, z]) {
  let best = Infinity,
    qx = 0,
    qz = 0,
    ux = 1,
    uz = 0
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i],
      [bx, bz] = points[(i + 1) % points.length],
      ex = bx - ax,
      ez = bz - az,
      len = Math.hypot(ex, ez) || 1,
      t = T.MathUtils.clamp(((x - ax) * ex + (z - az) * ez) / len ** 2, 0, 1),
      px = ax + t * ex,
      pz = az + t * ez,
      d = (x - px) ** 2 + (z - pz) ** 2
    if (d < best) {
      best = d
      qx = px
      qz = pz
      ux = ex / len
      uz = ez / len
    }
  }
  return { qx, qz, ux, uz, distance: Math.sqrt(best) }
}
// Match each gate prefix to the terminal floor that supplies its threshold.
export function gateHall(ref) {
  const c = ref[0]
  return c === 'G'
    ? 3
    : c === 'A' || c === 'B'
      ? 2
      : c === 'C' || c === 'D'
        ? 0
        : 1
}
// The doorway follows the mapped L2 floor edge, not the simplified roof edge.
export function gatePortal(ref, threshold, outward) {
  const [, , ux, uz] = layout.gates[ref]
  let nx = uz,
    nz = -ux
  if (nx * outward.x + nz * outward.z < 0) {
    nx = -nx
    nz = -nz
  }
  return {
    nx,
    nz,
    yaw: Math.atan2(nx, nz),
    wall: { qx: threshold[0], qz: threshold[1], ux, uz, distance: 0 },
  }
}
// Some gate thresholds sit beyond the simplified exterior over mapped floor.
// Extend the bridge throat to the facade at bridge height. The shell compresses
// this throat in floor cutaways, so the L2 doorway stays on the floor edge.
export function gateThroat(points, threshold) {
  if (contains(points, threshold[0], threshold[1])) return null
  const wall = nearestWall(points, threshold)
  if (wall.distance < 0.02) return null
  const [gx, gz] = threshold,
    dx = gx - wall.qx,
    dz = gz - wall.qz,
    distance = Math.hypot(dx, dz),
    nx = dx / distance,
    nz = dz / distance,
    start = -0.15,
    end = distance + 0.16,
    mid = (start + end) / 2
  let ux = threshold[2],
    uz = threshold[3]
  if (ux * nz - uz * nx < 0) {
    ux = -ux
    uz = -uz
  }
  return {
    x: wall.qx + nx * mid,
    z: wall.qz + nz * mid,
    ux,
    uz,
    nx,
    nz,
    w: gateRoof,
    body: gateLane,
    d: end - start,
  }
}

// Runway strips are a few millimetres above the taxiway ribbons where they
// cross. Remove the hidden taxiway surface inside each runway rectangle so
// the two layers cannot fight. Keep taxiway markings as separate decals.
function clipTaxiways(geometry) {
  const pos = geometry.attributes.position.array
  const colorAttr = geometry.attributes.color
  const colorSize = colorAttr.itemSize
  const indexedColor = colorSize === 1
  const sampleColor = (t) =>
    indexedColor
      ? [colorAttr.getX(t * 3)]
      : [colorAttr.getX(t * 3), colorAttr.getY(t * 3), colorAttr.getZ(t * 3)]
  const outPos = []
  const outCol = []
  const halfWidth = 3
  const clip = (poly, value) => {
    const out = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length]
      const va = value(a),
        vb = value(b)
      if (va >= 0) out.push(a)
      if (va >= 0 !== vb >= 0) {
        const t = va / (va - vb)
        out.push(a.map((v, k) => v + (b[k] - v) * t))
      }
    }
    return out
  }
  const planes = map.runways.map(([[x, n], [u, s]]) => {
    const dx = u - x,
      dz = s - n,
      len = Math.hypot(dx, dz) || 1,
      tx = dx / len,
      tz = dz / len,
      cx = (x + u) / 2,
      cz = (n + s) / 2
    const project = (p) => [p[0] - cx, p[2] - cz]
    return {
      bbox: [
        Math.min(x, u) - halfWidth,
        Math.max(x, u) + halfWidth,
        Math.min(n, s) - halfWidth,
        Math.max(n, s) + halfWidth,
      ],
      pieces(poly) {
        if (!poly.length) return poly
        const dotT = (p) => {
          const [px, pz] = project(p)
          return px * tx + pz * tz
        }
        const dotN = (p) => {
          const [px, pz] = project(p)
          return px * -tz + pz * tx
        }
        const halfLength = len / 2
        const result = []
        const add = (q) => {
          if (q.length >= 3) result.push(q)
        }
        add(clip(poly, (p) => -halfWidth - dotN(p)))
        add(clip(poly, (p) => dotN(p) - halfWidth))
        const band = clip(
          clip(poly, (p) => dotN(p) + halfWidth),
          (p) => halfWidth - dotN(p),
        )
        add(clip(band, (p) => -halfLength - dotT(p)))
        add(clip(band, (p) => dotT(p) - halfLength))
        return result
      },
    }
  })
  const pushTriangle = (a, b, c, color) => {
    for (const p of [a, b, c]) {
      outPos.push(p[0], p[1], p[2])
      outCol.push(...color)
    }
  }
  for (let t = 0; t < pos.length / 9; t++) {
    const tri = [
      [pos[t * 9], pos[t * 9 + 1], pos[t * 9 + 2]],
      [pos[t * 9 + 3], pos[t * 9 + 4], pos[t * 9 + 5]],
      [pos[t * 9 + 6], pos[t * 9 + 7], pos[t * 9 + 8]],
    ]
    const xs = tri.map((p) => p[0]),
      zs = tri.map((p) => p[2])
    let polys = [tri]
    for (const plane of planes) {
      if (
        Math.max(...xs) < plane.bbox[0] ||
        Math.min(...xs) > plane.bbox[1] ||
        Math.max(...zs) < plane.bbox[2] ||
        Math.min(...zs) > plane.bbox[3]
      )
        continue
      const next = []
      for (const poly of polys) next.push(...plane.pieces(poly))
      polys = next
      if (!polys.length) break
    }
    const color = sampleColor(t)
    for (const poly of polys)
      for (let i = 1; i < poly.length - 1; i++)
        pushTriangle(poly[0], poly[i], poly[i + 1], color)
  }
  const position = new Float32Array(outPos)
  geometry.setAttribute('position', new T.BufferAttribute(position, 3))
  geometry.setAttribute(
    'color',
    new T.BufferAttribute(new colorAttr.array.constructor(outCol), colorSize),
  )
  geometry.setAttribute(
    'normal',
    new T.BufferAttribute(faceNormals(position), 3),
  )
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
}

const at = ([x, z], y) => V(x, y, z)
const paint = 0xf6c355
function airfield(k, anim, fixtures) {
  for (let p of map.aprons) polygon(k, p, 0xc1ccd0, 0, 0.101)
  const taxi = ribbons([]),
    lights = []
  for (const p of map.taxi) {
    const path = roadCurve(p, 0, 0.103)
    const length = path.getLength()
    for (let d = 1; d < length; d += 3) {
      const { x, z } = path.getPointAt(d / length)
      if (runwayDistance(x, z) > 3.3)
        lights.push([x, taxiHeight(x, z) + 0.032, z, 0x44ff91, 0.64])
      // Blue edge lights on turns, with sparser markers on straights.
      // Leave intersections and the two raised crossings clear.
      const a = path.getTangentAt((d - 1) / length),
        b = path.getTangentAt(Math.min(1, (d + 1) / length))
      if (a.dot(b) > 0.999 && (d - 1) % 6 !== 0) continue
      const tangent = path.getTangentAt(d / length)
      for (const sign of [-1, 1]) {
        const u = x + sign * 1.54 * tangent.z,
          v = z - sign * 1.54 * tangent.x
        if (
          runwayDistance(u, v) < 3.6 ||
          taxiHeight(x, z) > 0.22 ||
          nearTaxiway(u, v, 1.35)
        )
          continue
        lights.push([u, taxiHeight(u, v) + 0.034, v, 0x397fff, 0.74])
      }
    }
    taxi.add(path, 3.16, 0x99a9af, {
      step: 0.63,
      depth: 0.165,
      elevate: taxiHeight,
      kerbs: false,
      stripe: paint,
    })
  }
  const taxiway = taxi.finish(false, -8)
  clipTaxiways(taxiway.geometry)
  taxiway.name = 'Taxiway pavement'
  k.group.add(taxiway)
  for (const [z, slope] of [
    [105.68, 0.007],
    [116.32, 0.0014],
  ]) {
    const at = (x, side, h) =>
      V(x, taxiHeight(x, z) + h, z + (x + 5) * slope + side * 1.56)
    for (const side of [-1, 1]) {
      for (let x = -24; x < 14; x += 0.5) {
        const a = at(x, side, 0),
          b = at(x + 0.5, side, 0)
        if (a.y < 0.15) continue
        k.line(
          0xb0c3c9,
          at(x, side, -0.13),
          at(x + 0.5, side, -0.13),
          0.18,
          0.31,
        )
        k.line(
          white,
          at(x, side, 0.053),
          at(x + 0.5, side, 0.053),
          0.176,
          0.066,
        )
        if (Number.isInteger(x))
          k.ball(lit(0x248cd6), a.x, a.y + 0.13, a.z, 0.083)
      }
    }
    for (const x of [
      -20, -16.8, -13.6, -10.4, -7.3, -4.9, -2.5, -0.55, 2.5, 5.5, 8.5, 11.5,
    ]) {
      const mid = z + (x + 5) * slope
      if (
        Array.from({ length: 17 }, (_, i) =>
          onRoad(x, mid + (i - 8) * 0.19, undefined, undefined, 0.18),
        ).some(Boolean)
      )
        continue
      ;(k.group.userData.taxiPiers ??= []).push({ x, z: mid })
      const y = taxiHeight(x, z) - 0.16
      k.box(0x9baeb7, x, y / 2, mid, 0.36, y, 2.96)
      k.box(0xdce3dd, x, y - 0.08, mid, 0.66, 0.22, 3.14)
    }
  }
  const strips = [],
    runways = new Kit()
  for (const runway of map.runways) {
    const [[x, n], [u, s]] = runway
    strips.push(...runwayLights(runway))
    const inset = thresholdInset(x < 0)
    let mid = (s + n) / 2,
      angle = Math.atan2(u - x, s - n)
    let strip = new Kit()
    strip.box(0x576977, 0, 0.16, 0, 6, 0.1, s - n)
    for (let j = -1; j <= 1; j += 2) {
      strip.paint(white, j * 2.83, 0.213, 0, 0.11, s - n)
      const threshold = (j * (s - n)) / 2 + (j < 0 ? inset : 0)
      for (let i = 0; i < 12; i++)
        strip.paint(white, (i - 5.5) * 0.434, 0.213, threshold - j * 4, 0.25, 6)
      for (let r = 0; r < 6; r++)
        for (let d of [-1, 1])
          strip.paint(
            white,
            d * 1.52,
            0.213,
            threshold - j * (16 + r * 9),
            r === 2 ? 0.76 : 0.38,
            4.2,
          )
    }
    markings(strip, s - n, x < 0, inset)
    for (let z = n + inset + 16; z < s - 15; z += 6)
      strip.paint(white, 0, 0.213, z - mid, 0.16, 3.4)
    runways.merge(strip, (x + u) / 2, 0, mid, angle)
  }
  k.group.add(
    lightField(lights, 'Airfield lighting'),
    lightField(strips, 'Runway lighting', true),
  )
  const traffic = (fixtures?.runwayTraffic ?? gateTraffic)(k, anim)
  const landing =
    fixtures && vehicleLights([...traffic.planes, ...traffic.taxiing], [], true)
  landing?.attach(taxiway)
  const slabs = runways.finish()
  for (const m of slabs.children) {
    m.name = 'Runway pavement'
    landing?.attach(m)
  }
  k.group.add(...slabs.children)
  if (landing) anim.push(landing.update)
  return traffic
}
// Paired edges of the Changi passenger plan at each mitre. The roof is
// arched across the span, but the plan turns sharply, unlike the Skytrain.
// Keep both sides of each join, including the narrower T3 approach.
const linkSections = [
  [
    [
      [8.92, -54.3],
      [7.76, -54.13],
    ],
    [
      [3.07, -46.53],
      [2.23, -46.82],
    ],
    [
      [3.02, -35.5],
      [2.25, -34.72],
    ],
    [
      [3.62, -35.48],
      [3.02, -34.72],
    ],
    [
      [3.66, -35.48],
      [3.04, -34.99],
    ],
    [
      [4.86, -35.44],
      [4.99, -34.98],
    ],
    [
      [5.64, -35.44],
      [5.64, -34.98],
    ],
  ],
  [
    [
      [-19.38, -52.98],
      [-20.15, -53.43],
    ],
    [
      [-19.4, -42.93],
      [-20.23, -42.93],
    ],
    [
      [-19.26, -42.6],
      [-20.23, -42.6],
    ],
    [
      [-19.27, -41.86],
      [-20.24, -41.88],
    ],
    [
      [-19.27, -41.84],
      [-19.92, -41.87],
    ],
    [
      [-19.38, -30.91],
      [-19.94, -30.91],
    ],
    [
      [-19.38, -30.88],
      [-19.86, -30.88],
    ],
    [
      [-19.39, -30.24],
      [-19.85, -30.24],
    ],
  ],
]
const linkDoors = linkSections.map(([[a, b]], i) =>
  jewelLink([
    i ? [-14.81, -56.42] : [5.04, -56.42],
    a.map((x, j) => (x + b[j]) / 2),
  ]),
)
function transport(k, anim, trains, crowns, prepareRoads) {
  const lots = [...map.buildings, ...map.parking].map((poly) => {
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    for (const [x, z] of poly) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
    return { poly, bounds: { minX, maxX, minZ, maxZ } }
  })
  const trees = spatialGrid(4)
  for (const tree of crowns)
    trees.around(tree, tree.x, tree.z, tree.radius + 0.06)
  const blocked = (p) => {
    const { x, z } = p
    return (
      Math.hypot(x + 4.5, z + 48.5) < 3.41 ||
      landmark(() => p) >= 0 ||
      nearTaxiway(x, z, 2) ||
      trainOpening(x, z, 0.46) ||
      onGuideway(x, z) ||
      lots.some(
        ({ poly, bounds }) =>
          x >= bounds.minX &&
          x <= bounds.maxX &&
          z >= bounds.minZ &&
          z <= bounds.maxZ &&
          contains(poly, x, z),
      ) ||
      trees
        .at(x, z)
        .some(
          (q) =>
            Math.abs(x - q.x) < q.radius + 0.06 &&
            Math.hypot(x - q.x, z - q.z) < q.radius + 0.06,
        )
    )
  }
  const roadScene = roads(k, anim, undefined, blocked, prepareRoads)
  const walks = new Kit()
  for (const [index, pairs] of linkSections.entries()) {
    const { inside, center, axis } = linkDoors[index]
    const stations = [
      [0.408, -0.408].map((w) =>
        inside.clone().add(V(axis.z * w, 0, -axis.x * w)),
      ),
      ...pairs.map((pair) => pair.map(([x, z]) => V(x, 0, z))),
    ]
    // Interpolate each straight span independently so even a short
    // inside edge meets its neighbour exactly at the corner.
    const spans = []
    let length = 0
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1],
        b = stations[i]
      const mid = ([u, v]) => u.clone().lerp(v, 0.5)
      const run = mid(a).distanceTo(mid(b))
      spans.push({ a, b, start: length, run })
      length += run
    }
    function edges(d) {
      const { a, b, start, run } = spans.findLast((s) => s.start <= d)
      return a.map((p, i) => p.clone().lerp(b[i], (d - start) / run))
    }
    const pos = [],
      glow = [],
      colors = []
    const profile = Array.from({ length: 9 }, (_, i) => [
      (1 - cos((i * pi) / 8)) / 2,
      2.68 + 0.327 * sin((i * pi) / 8),
    ])
    profile.push([1, 2.28], [1, 2.12], [0, 2.12], [0, 2.28])
    function section(d) {
      const [a, b] = edges(d)
      return profile.map(([f, y]) => a.clone().lerp(b, f).setY(y))
    }
    function rib(d, w, color) {
      const edge = section(d)
      for (let i = 0; i < 9; i++) walks.line(color, edge[i], edge[i + 1], w)
      walks.line(color, edge[0], edge.at(-1), w)
    }
    const tints = profile.map(
      (_, i) =>
        new T.Color(
          i >= 9 && i <= 11
            ? 0x527083
            : i === 8 || i === 12
              ? 0x619db8
              : i < 2 || i > 5
                ? 0x88becf
                : 0xbed7dc,
        ),
    )
    let prev = section(0)
    for (const { start, run } of spans) {
      const count = Math.ceil(run / 0.16)
      for (let j = 1; j <= count; j++) {
        const next = section(start + (run * j) / count)
        for (let i = 0; i < profile.length; i++) {
          const n = (i + 1) % profile.length
          const tint = tints[i]
          for (const p of [
            prev[i],
            next[i],
            next[n],
            prev[i],
            next[n],
            prev[n],
          ]) {
            pos.push(...p)
            colors.push(tint.r, tint.g, tint.b)
            // The enclosed links have a bright window band below a dark arch.
            if (i === 8 || i === 12) glow.push(0.78, 0.73, 0.57)
            else glow.push(0, 0, 0)
          }
        }
        prev = next
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const tube = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
    )
    facetLighting(tube, glow)
    tube.name = index ? 'T3 Link' : 'T2 Link'
    tube.material.onBeforeCompile = castContrast
    tube.castShadow = tube.receiveShadow = true
    walks.group.add(tube)
    const seal = inside.distanceTo(center)
    rib(seal + 0.08, 0.094, white)
    rib(seal + 0.18, 0.037, 0x446b80)
    for (let j = 1; j < length; j += 0.8) rib(j, 0.037, 0x8daab2)
    let last = 0
    for (let d = 3; d < length - 0.6; d += 0.4) {
      if (last && d - last < 4.2) continue
      const [a, b] = edges(d),
        p = a.clone().lerp(b, 0.5)
      if (onRoad(p.x, p.z, undefined, undefined, 0.26)) continue
      last = d
      walks.cyl(white, p.x, 0.91, p.z, 0.24, 1.82)
      for (const side of [a, b])
        walks.line(
          white,
          V(p.x, 1.69, p.z),
          p.clone().lerp(side, 0.7).setY(2.14),
          0.15,
        )
    }
  }
  const rail = new Kit(),
    supports = new Kit(),
    shortSupports = new Kit()
  // Portal roofs can reach above the normal vehicle envelope.
  const covers = k.group.children
    .filter((g) => g.name === 'Tunnel entrance')
    .flatMap((g) =>
      g.children
        .filter((m) => m.isInstancedMesh)
        .map((m) => {
          m.updateWorldMatrix(true, false)
          return new T.Box3().setFromObject(m).expandByScalar(0.16)
        }),
    )
  trains.push(
    skytrain(
      rail,
      supports,
      shortSupports,
      k.group.userData.roadPiers,
      covers,
      (p) => landmark(() => p) >= 0,
    ),
  )
  const network = rail.finish(),
    piers = supports.finish(),
    cutPiers = shortSupports.finish()
  network.name = 'Skytrain'
  network.userData.farDetail = true
  piers.name = 'Skytrain roof supports'
  cutPiers.name = 'Skytrain floor supports'
  piers.position.y = cutPiers.position.y = roofRail
  cutPiers.visible = false
  network.add(piers, cutPiers)
  return { network, piers, cutPiers, walks: walks.finish(), ...roadScene }
}
// Intersections of mapped guideways with the terminal exteriors.
// The same arch clears glazing, floor beams and mullions.
const entries = [
  [
    [-21.93, -74.12, 0.32],
    [-19.8, -73.45, 0.32],
    [13.62, -76.34, 0.32],
  ],
  [
    [12.99, -31.69, 0.32],
    [11.95, -31.7, 0.51],
    [12.86, 15.98, 0.32],
  ],
  [
    [-22.64, -33.91, 0.32],
    [-20.56, -33.92, 0.32],
    [-21.45, -35.09, 0.32],
    [-22.56, 64.49, 0.32],
    [-22.62, 23.87, 0.32],
    [-21.41, 64.48, 0.32],
    [-21.06, 23.86, 0.72],
  ],
  [],
]
function terminalPortals(group, i) {
  const spans = entries[i]
  if (!spans.length) return
  const condition = spans
    .map(
      ([x, z, w]) =>
        `(abs(localPt.x-(${x}))<${w} && abs(localPt.z-(${z}))<.69)`,
    )
    .join('||')
  const cache = new Map()
  group.traverse((mesh) => {
    // Only the instanced structure uses the Skytrain opening shader.
    if (!mesh.isInstancedMesh) return
    const src = mesh.material
    if (!cache.has(src)) {
      const m = src.clone()
      m.customProgramCacheKey = () => 'railPortal' + i
      m.onBeforeCompile = (s) => {
        s.vertexShader =
          'varying vec3 localPt;\n' +
          s.vertexShader.replace(
            '#include <project_vertex>',
            '#include <project_vertex>\n localPt=(instanceMatrix * vec4(transformed,1.)).xyz;',
          )
        s.fragmentShader =
          'varying vec3 localPt;\n' +
          s.fragmentShader.replace(
            '#include <clipping_planes_fragment>',
            `#include <clipping_planes_fragment>
          if(localPt.y>1.991&&localPt.y<2.54&&(${condition}))discard;`,
          )
      }
      cache.set(src, m)
    }
    mesh.material = cache.get(src)
  })
  const k = new Kit()
  for (const [x, z, w] of spans) {
    for (const side of [-1, 1])
      k.box(0xe1e8e8, x + side * w, 2.27, z, 0.067, 0.58, 0.199)
    k.box(white, x, 2.57, z, w * 2 + 0.092, 0.077, 0.233)
    k.box(0x264966, x, 2.012, z, w * 2, 0.053, 0.231)
  }
  group.add(k.finish())
}
function t2Entrances(k) {
  const labels = shopSigns(k, [])
  const ink = 0x203b4a
  const frame = (x, z, width, depth, title) => {
    for (const side of [-1, 1]) {
      const u = x + side * (width / 2 - 0.031)
      k.box(0xece7d8, u, 0.49, z, 0.062, 0.56, 0.117)
      k.box(ink, u, 0.283, z, 0.065, 0.112, 0.12)
    }
    k.box(0xece7d8, x, 0.795, z + 0.1 - depth / 2, width + 0.05, 0.08, depth)
    k.box(ink, x, 0.689, z + 0.058, width - 0.1, 0.135, 0.032)
    labels.sign(title, ink, x, 0.689, z + 0.076, 0, width - 0.13)
    k.box(lit(0xffefbd), x, 0.75, z - 0.09, width - 0.18, 0.014, 0.035)
  }
  frame(13.43, 15.96, 0.76, 0.74, '↑ T2 Arrivals')
  frame(9.25, 11.1, 0.64, 0.36, 'Arrivals')
  // Leave the centre of the sliding doors open.
  for (const side of [-1, 1]) {
    const x = 9.25 + side * 0.204
    k.box(0x769fac, x, 0.429, 11.03, 0.126, 0.373, 0.02)
    k.box(white, x, 0.432, 11.045, 0.126, 0.018, 0.01)
  }
  k.box(0xccbfa8, 9.25, 0.12, 10.62, 0.61, 0.24, 0.8)
  k.box(0xccbfa8, 13.505, 0.12, 14.57, 0.89, 0.24, 3.05)
  k.box(0xccbfa8, 12.94, 0.12, 13.34, 0.3, 0.24, 0.58)
  for (const z of [13.4, 14.4, 15.4])
    k.box(lit(0xffefbd), 13.6, 0.79, z, 0.33, 0.024, 0.064)
  labels.finish()
}

function terminals(base, shells, anim, fleet, stands, fixtures, crowns) {
  for (const [i, p] of terminalFootprints.entries()) {
    const k = new Kit()
    const skin = new Kit()
    const doorLanes =
      i < 3
        ? (bridgeData[['t1.l2', 't2.l2', 't3.l2'][i]] || []).map((item) => {
            const [tx, tz] = item.tangent
            return {
              x: item.root[0],
              z: item.root[1],
              tx,
              tz,
              nx: -tz,
              nz: tx,
              half: 0.36 / 2 + 0.12,
            }
          })
        : []
    const doorClear = (x, z) =>
      !doorLanes.some((door) => {
        const dx = x - door.x,
          dz = z - door.z
        return (
          Math.abs(dx * door.tx + dz * door.tz) < door.half &&
          Math.abs(dx * door.nx + dz * door.nz) < 0.9
        )
      })
    // The upper roof spans drives and loading bays. Only extrude the
    // storeys below the lintel over the solid pieces beside the road.
    if (i === 1) {
      for (const [face] of frontages.public[1]) {
        polygon(skin, face, glass, 0.06, 0.74)
        polygon(k, face, 0xd9e5df, 0.18, 0.08)
      }
      for (const [face] of frontages.terminals[1]) {
        polygon(skin, face, glass, 0.8, 1.6)
        polygon(k, face, white, 1.14, 0.15)
      }
      t2Entrances(k)
    } else
      for (const [face] of frontages.terminals[i]) {
        polygon(skin, face, glass, 0.06, 2.34)
        polygon(k, face, 0xd9e5df, 0.18, 0.08)
        polygon(k, face, white, 1.14, 0.15)
      }
    panes(k, skin)
    polygon(k, p, 0xe6edf1, 2.4, 0.32)
    eachSegment([...p, p[0]], (a, b) => {
      k.line(white, at(a, 2.72), at(b, 2.72), 0.24, 0.17)
      let len = at(a, 0).distanceTo(at(b, 0))
      for (let n = 0; n < len; n += 1.64) {
        let q = at(a, 1.3).lerp(at(b, 1.3), n / len)
        if (
          !onRoad(q.x, q.z, undefined, undefined, 0.105) &&
          !nearConnector(q.x, q.z, 0.14) &&
          doorClear(q.x, q.z)
        )
          k.box(0xbcd3de, q.x, q.y, q.z, 0.18, 2.58, 0.18)
      }
    })
    // Connect mapped bridge doors to the simplified terminal wall with a
    // bridge-height throat. The shell compresses in floor cutaways.
    if (i < 3)
      for (const list of Object.values(bridgeData))
        for (const item of list) {
          if (nearestTerminal(item.root[0], item.root[1]) !== i) continue
          if (contains(p, item.root[0], item.root[1])) continue
          const wall = nearestWall(p, item.root)
          if (wall.distance < 0.02) continue
          const dx = item.root[0] - wall.qx,
            dz = item.root[1] - wall.qz,
            distance = Math.hypot(dx, dz),
            nx = dx / distance,
            nz = dz / distance,
            start = -0.15,
            end = distance + 0.12,
            mid = (start + end) / 2,
            x = wall.qx + nx * mid,
            z = wall.qz + nz * mid
          let ux = item.tangent[0],
            uz = item.tangent[1]
          if (ux * nz - uz * nx < 0) {
            ux = -ux
            uz = -uz
          }
          const ax = item.tip[0] - item.root[0],
            az = item.tip[1] - item.root[1],
            length = Math.hypot(ax, az) || 1,
            cross = Math.max(
              0.35,
              Math.abs(ux * (az / length) - uz * (ax / length)),
            ),
            lane = Math.max(0.22, item.width),
            perp = lane * cross,
            height = Math.max(0.36, perp * 1.07)
          k.shear(
            bridgeGlass,
            V(x, 0.9 + height / 2, z),
            ux,
            uz,
            lane,
            height,
            nx,
            nz,
            end - start,
          )
          k.shear(
            white,
            V(x, 0.9 + height + 0.065, z),
            ux,
            uz,
            lane + 0.06 / cross,
            0.13,
            nx,
            nz,
            end - start,
          )
        }
    // Cover T4 gate thresholds that extend beyond the simplified footprint.
    // The shell compresses in floor cutaways, so the bridge throat stays clear.
    const covered = []
    for (const entry of map.stands) {
      const [[root], ref] = entry
      if (i !== 3 || !/^[A-Z]/.test(ref)) continue
      if (nearestTerminal(root[0], root[1]) !== i) continue
      const threshold = layout.gates[ref]
      if (!threshold) continue
      if (
        covered.some(
          ([x, z]) => Math.hypot(x - threshold[0], z - threshold[1]) < 0.05,
        )
      )
        continue
      covered.push(threshold)
      const throat = gateThroat(p, threshold)
      if (!throat) continue
      k.shear(
        bridgeGlass,
        V(throat.x, 1.2, throat.z),
        throat.ux,
        throat.uz,
        throat.body,
        0.6,
        throat.nx,
        throat.nz,
        throat.d,
      )
      k.shear(
        white,
        V(throat.x, 1.565, throat.z),
        throat.ux,
        throat.uz,
        throat.w,
        0.13,
        throat.nx,
        throat.nz,
        throat.d,
      )
    }
    // The roof modules sit over the main check-in halls. Piers follow the whole footprint.
    let [, x, , z] = places[i],
      [width, depth] = [
        [31, 12],
        [13, 36],
        [17, 31],
        [14, 30],
      ][i]
    if (!i) z = -81
    const top = new Kit()
    roof(top, i, x, z, width, depth)
    shells[i] = k.finish()
    terminalPortals(shells[i], i)
    const lid = top.finish()
    lid.name = 'Roof'
    // Roof equipment is visible at the overview even when small.
    lid.userData.noCull = true
    shells[i].add(lid)
  }
  // These buildings and car parks cover parts of the passenger floors.
  // Use interior points so changes to the polygon order do not move them.
  const annexes = new Map()
  const lots = [...map.buildings, ...map.parking]
  for (const [index, points] of [
    [
      1,
      [
        [12, 46],
        [11, 63],
        [8, 20],
        [7.25, -42],
      ],
    ],
    [2, [[-16, 25]]],
    [
      3,
      [
        [26.5, 170.2],
        [22, 211],
        [7, 181],
      ],
    ],
  ]) {
    const kit = new Kit()
    for (const [x, z] of points) {
      const lot = lots.find((p) => contains(p, x, z))
      if (lot) annexes.set(lot, kit)
    }
    kit.group.name = 'T' + (index + 1) + ' annex'
    shells[index].add(kit.group)
  }
  for (const [id, p] of map.buildings.entries()) {
    const k = annexes.get(p) ?? base
    if (contains(p, -16.7, -48.55)) continue
    for (const [face] of frontages.buildings[id])
      polygon(k, face, 0x90aabb, 0, 1.64)
    polygon(k, p, 0xe5ecec, 1.64, 0.34)
    if (p[0][1] < -170) {
      // Airfreight loading bays on the long apron-facing walls.
      eachSegment([...p, p[0]], (a, b) => {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (len < 6) return
        const yaw = Math.atan2(a[1] - b[1], b[0] - a[0])
        const hangar = a[0] > 0 && a[1] < -240
        const n = Math.max(1, Math.floor(len / (hangar ? 5.4 : 1.25)))
        for (let j = 0; j < n; j++) {
          const f = (j + 0.5) / n,
            x = a[0] + f * (b[0] - a[0]),
            z = a[1] + f * (b[1] - a[1])
          k.box(0x436580, x, 0.66, z, (len / n) * 0.78, 1.32, 0.09, yaw)
          k.box(0xc2d3db, x, 0.49, z, (len / n) * 0.64, 0.97, 0.105, yaw)
          k.box(
            j % 4 === 0 ? gold : white,
            x,
            1.4,
            z,
            (len / n) * 0.96,
            0.124,
            0.34,
            yaw,
          )
        }
      })
    }
  }
  for (const [id, p] of map.parking.entries()) {
    const k = annexes.get(p) ?? base
    for (const [face] of frontages.parking[id]) polygon(k, face, glass, 0, 1.52)
    for (const [face] of frontages.parking[id])
      eachSegment([...face, face[0]], (a, b) => {
        for (const h of [0.46, 0.92])
          k.line(0xc9d7db, at(a, h), at(b, h), 0.085, 0.075)
      })
    polygon(k, p, 0xb9c4c6, 1.52, 0.2)
    eachSegment([...p, p[0]], (a, b) => {
      k.line(0x5686a6, at(a, 1.785), at(b, 1.785), 0.057, 0.14)
      k.line(white, at(a, 1.861), at(b, 1.861), 0.069, 0.019)
      for (const h of [1.38]) k.line(0xc9d7db, at(a, h), at(b, h), 0.085, 0.075)
    })
  }
  // Keep the roof equipment with the building below it.
  plant(base, crowns, (x, z) => {
    for (const [p, kit] of annexes) if (contains(p, x, z)) return kit
    return base
  })
  for (const kit of new Set(annexes.values())) kit.finish()
  const k = base
  // Jet bridges stay attached to departures when cutting the roof away.
  const connectors = map.terminals.map(() => new Kit()),
    doorShells = map.terminals.map(() => ({ glass: [], roof: [] }))
  const mapSets = [
    bridgeData['t1.l2'],
    bridgeData['t2.l2'],
    bridgeData['t3.l2'],
  ]
  for (let hall = 0; hall < 3; hall++) {
    const list = mapSets[hall],
      link = connectors[hall]
    if (!list?.length) continue
    const doors = []
    for (const item of list) {
      if (
        !doors.some(
          ([x, z]) => Math.hypot(x - item.root[0], z - item.root[1]) < 0.05,
        )
      ) {
        doors.push(item.root)
        mapDoor(link, item.root, item.tangent, item.width)
      }
      const [hx, hz] = item.tip,
        ax = item.tip[0] - item.root[0],
        az = item.tip[1] - item.root[1],
        length = Math.hypot(ax, az) || 1,
        dx = ax / length,
        dz = az / length
      let tx = item.tangent[0],
        tz = item.tangent[1]
      if (tx * dz - tz * dx < 0) {
        tx = -tx
        tz = -tz
      }
      const cross = Math.max(0.35, Math.abs(tx * dz - tz * dx)),
        lane = Math.max(0.22, item.width),
        perp = lane * cross,
        height = Math.max(0.36, perp * 1.07),
        r = Math.max(0.22, perp * 0.58),
        bodyY = 0.9 + height / 2,
        roofY = 0.9 + height + 0.065,
        top = 0.9 + height,
        roofWidth = lane + 0.06 / cross,
        px = dz,
        pz = -dx,
        neck = Math.min(0.36, length * 0.22),
        jointX = item.root[0] + ax * (neck / length),
        jointZ = item.root[1] + az * (neck / length),
        nearGlass = lane / 2,
        farGlass = perp / 2,
        nearRoof = roofWidth / 2,
        farRoof = (perp + 0.06) / 2
      doorShells[hall].glass.push(
        quadPrism(
          [
            [item.root[0] + tx * nearGlass, item.root[1] + tz * nearGlass],
            [jointX + px * farGlass, jointZ + pz * farGlass],
            [jointX - px * farGlass, jointZ - pz * farGlass],
            [item.root[0] - tx * nearGlass, item.root[1] - tz * nearGlass],
          ],
          bodyY - height / 2,
          bodyY + height / 2,
        ),
      )
      doorShells[hall].roof.push(
        quadPrism(
          [
            [item.root[0] + tx * nearRoof, item.root[1] + tz * nearRoof],
            [jointX + px * farRoof, jointZ + pz * farRoof],
            [jointX - px * farRoof, jointZ - pz * farRoof],
            [item.root[0] - tx * nearRoof, item.root[1] - tz * nearRoof],
          ],
          roofY - 0.065,
          roofY + 0.065,
        ),
      )
      // The aircraft end of the mapped tunnel is opaque. The terminal end
      // keeps the translucent shell.
      const shellLength = length - neck,
        clad = Math.min(
          shellLength * 0.55,
          Math.max(0.2, shellLength * bridgeCladShare),
        ),
        split = length - clad,
        splitX = item.root[0] + ax * (split / length),
        splitZ = item.root[1] + az * (split / length)
      link.deck(
        bridgeGlass,
        V(jointX, bodyY, jointZ),
        V(splitX, bodyY, splitZ),
        px,
        pz,
        perp,
        height,
      )
      link.deck(
        bridgeClad,
        V(splitX, bodyY, splitZ),
        V(hx, bodyY, hz),
        px,
        pz,
        perp,
        height,
      )
      link.deck(
        bridgeTones.under,
        V(jointX, bodyY - height / 2 - 0.014, jointZ),
        V(hx, bodyY - height / 2 - 0.014, hz),
        px,
        pz,
        perp + 0.02,
        0.028,
      )
      bridgeLights(
        link,
        V(jointX, bodyY, jointZ),
        V(hx, bodyY, hz),
        perp,
        height,
      )
      link.deck(
        white,
        V(jointX, roofY, jointZ),
        V(hx, roofY, hz),
        px,
        pz,
        perp + 0.06,
        0.13,
      )
      link.cyl(
        lit(0x365772, bridgeTones.rotundaEmission, bridgeTones.rotundaGlow),
        hx,
        0.9 + height * 0.62,
        hz,
        r,
        height * 0.6,
      )
      link.cyl(white, hx, top + height * 0.083, hz, r + 0.036, height * 0.36)
      link.cyl(0xacbfc4, hx, top + height * 0.3, hz, r * 0.55, height * 0.13)
      link.cyl(
        white,
        hx,
        (top + 0.06) / 2,
        hz,
        Math.max(0.14, r * 0.95),
        top + 0.06,
      )
      if (length - neck > 0.3) {
        const ribs = Math.max(1, Math.ceil((length - neck) / 0.49)),
          trim = perp + 0.048,
          sky = Math.min(
            (perp + 0.06) * 0.85,
            Math.min(0.45, Math.max(0.24, perp * 0.65)),
          ),
          depth = Math.min(0.57, (length - neck) * 0.3)
        for (let j = 0; j < ribs; j++) {
          const t = neck + ((j + 0.5) / ribs) * (length - neck),
            p = V(
              item.root[0] + ax * (t / length),
              bodyY,
              item.root[1] + az * (t / length),
            )
          bridgeFrame(link, p, px, pz, trim, height, dx, dz)
          if (j % 4 === 2 && t > depth / 2 && t < length - depth / 2)
            link.shear(
              0xa6b9c1,
              V(p.x, roofY + 0.097, p.z),
              px,
              pz,
              sky,
              0.112,
              dx,
              dz,
              depth,
            )
        }
      }
    }
  }
  for (let hall = 0; hall < 3; hall++) {
    const link = connectors[hall],
      shells = doorShells[hall]
    const glassMesh = mergeGeometry(shells.glass)
    if (glassMesh) link.matrix(glassMesh, bridgeGlass, new T.Matrix4())
    const roofMesh = mergeGeometry(shells.roof)
    if (roofMesh) link.matrix(roofMesh, white, new T.Matrix4())
  }
  const ink = new Kit()
  // L/R positions occupy the same pavement as their parent stand. The
  // rigid walkways must clear *all* nose positions even when unassigned.
  const families = new Map()
  for (const [[, a], id] of map.stands) {
    const base = id.replace(/[LR]$/, '')
    if (!families.has(base)) families.set(base, [])
    families.get(base).push(at(a, 0.108))
  }
  const bridgeMap = new Map(),
    rawBaseTips = new Map()
  for (const entry of map.stands) {
    const [[, a], ref] = entry
    if (!/^[A-Z]/.test(ref)) continue
    const hall = gateHall(ref)
    if (hall > 2) continue
    const base = ref.replace(/[LR]$/, '')
    if (rawBaseTips.has(base)) continue
    const { start, direction, size } = standPose(entry)
    const raw = start
      .clone()
      .addScaledVector(direction, size * 2.1)
      .addScaledVector(V(-direction.z, 0, direction.x), 0.62 + size * 1.53)
    const family = families.get(base)
    if (family.length > 1) {
      const setback = Math.max(
        ...family.map((p) => raw.clone().sub(p).dot(direction)),
      )
      raw.addScaledVector(direction, -setback)
    }
    rawBaseTips.set(base, { hall, x: raw.x, z: raw.z })
  }
  const cutoff = 4.5
  for (let hall = 0; hall < 3; hall++) {
    const list = mapSets[hall],
      bases = [...rawBaseTips]
        .filter(([, point]) => point.hall === hall)
        .map(([base]) => base),
      choices = bases.map((base) => {
        const point = rawBaseTips.get(base)
        return {
          base,
          options: list
            .map((item, i) => ({
              i,
              d: Math.hypot(item.tip[0] - point.x, item.tip[1] - point.z),
            }))
            .sort((a, b) => a.d - b.d),
        }
      }),
      assigned = new Map(bases.map((base, i) => [base, choices[i].options[0]]))
    for (let guard = 0; guard < 200; guard++) {
      const used = new Set(
          [...assigned.values()].filter(Boolean).map((option) => option.i),
        ),
        byBridge = new Map()
      for (const [base, option] of assigned) {
        if (!option) continue
        if (!byBridge.has(option.i)) byBridge.set(option.i, [])
        byBridge.get(option.i).push(base)
      }
      const duplicate = [...byBridge].find(([, group]) => group.length > 1)
      if (!duplicate) break
      const [index, group] = duplicate
      let mover = null,
        destination = null
      for (const base of group) {
        const option = choices
          .find((choice) => choice.base === base)
          .options.find(
            (candidate) => !used.has(candidate.i) && candidate.d <= cutoff,
          )
        if (option && (!destination || option.d < destination.d)) {
          mover = base
          destination = option
        }
      }
      if (mover) assigned.set(mover, destination)
      else {
        group.sort(
          (a, b) =>
            choices
              .find((choice) => choice.base === a)
              .options.find((option) => option.i === index).d -
            choices
              .find((choice) => choice.base === b)
              .options.find((option) => option.i === index).d,
        )
        for (const base of group.slice(1)) assigned.set(base, null)
      }
    }
    for (const [base, option] of assigned)
      bridgeMap.set(base, option ? list[option.i] : null)
  }
  const parked = [],
    reservations = [],
    entrances = []
  for (const entry of map.stands) {
    let [[root], ref] = entry
    const { start, end, size, direction, center } = standPose(entry)
    ink.stroke(paint, start, end, 0.097)
    const family = families.get(ref.replace(/[LR]$/, ''))
    let tip,
      door,
      side,
      link,
      mapped = false,
      oldTip = null,
      mapItem = null
    if (/^[A-Z]/.test(ref)) {
      // The rotunda sits clear of the nose. Its sliding walkway
      // approaches the forward port door from the side of the aircraft.
      side = V(-direction.z, 0, direction.x)
      door = center
        .clone()
        .addScaledVector(direction, -2.72 * size)
        .addScaledVector(side, size * 0.868)
      door.y = center.y + size * 1.27
      tip = start
        .clone()
        .addScaledVector(direction, size * 2.1)
        .addScaledVector(side, 0.62 + size * 1.53)
      if (family.length > 1) {
        const setback = Math.max(
          ...family.map((p) => tip.clone().sub(p).dot(direction)),
        )
        tip.addScaledVector(direction, -setback)
      }
      tip.y = 1.17
      const hall = gateHall(ref)
      link = connectors[hall]
      const mapSet = mapSets[hall],
        baseRef = ref.replace(/[LR]$/, '')
      if (mapSet?.length) {
        mapItem = bridgeMap.get(baseRef) || null
        mapped = Boolean(mapItem)
      }
      // Terminate on the passenger plan, whose edge can be over ten
      // metres away from the simplified apron stand anchor.
      const threshold = layout.gates[ref]
      if (threshold) {
        root = [threshold[0], threshold[1]]
        // When a diagonal lead-in faces its own hall, keep the fixed
        // section ahead of the nose. Let the articulated arm span the rest.
        if (at(root, 0).sub(start).dot(direction) > 0)
          tip.addScaledVector(direction, -size * 2.1)
      }
      if (mapped) {
        oldTip = tip.clone()
        const gap = Math.hypot(
          mapItem.tip[0] - oldTip.x,
          mapItem.tip[1] - oldTip.z,
        )
        if (gap > 0.04) {
          const ex = mapItem.tip[0] - mapItem.root[0],
            ez = mapItem.tip[1] - mapItem.root[1],
            el = Math.hypot(ex, ez) || 1,
            cross = Math.max(
              0.35,
              Math.abs(
                mapItem.tangent[0] * (ez / el) - mapItem.tangent[1] * (ex / el),
              ),
            ),
            lane = Math.max(0.22, mapItem.width * cross),
            height = Math.max(0.36, lane * 1.07),
            from = V(mapItem.tip[0], 0.9 + height / 2, mapItem.tip[1]),
            to = V(oldTip.x, 0.9 + height / 2, oldTip.z),
            roofY = 0.9 + height + 0.065
          link.line(bridgeClad, from, to, lane, height)
          link.line(
            bridgeTones.under,
            V(from.x, from.y - height / 2 - 0.014, from.z),
            V(to.x, to.y - height / 2 - 0.014, to.z),
            lane + 0.02,
            0.028,
          )
          link.line(
            white,
            V(from.x, roofY, from.z),
            V(to.x, roofY, to.z),
            lane + 0.06,
            0.13,
          )
        }
      } else if (threshold) {
        const delta = tip.clone().sub(at(root, tip.y)).normalize()
        const portal = gatePortal(ref, root, delta)
        const shared = entrances.some(
          ([x, z]) => Math.hypot(x - root[0], z - root[1]) < 0.05,
        )
        if (!shared) {
          entrances.push(root)
          const jamb = at(root, grade.L2 + 0.212).add(
            V(portal.nx * 0.035, 0, portal.nz * 0.035),
          )
          const yaw = portal.yaw
          link.box(0x386380, jamb.x, jamb.y, jamb.z, 0.59, 0.425, 0.127, yaw)
          link.box(
            lit(0x9ac8cd, 0xdfd7c2),
            jamb.x,
            jamb.y,
            jamb.z,
            0.51,
            0.37,
            0.14,
            yaw,
          )
          link.box(
            white,
            jamb.x,
            jamb.y + 0.214,
            jamb.z,
            0.65,
            0.052,
            0.166,
            yaw,
          )
          link.box(0x34546e, jamb.x, jamb.y, jamb.z, 0.018, 0.376, 0.154, yaw)
          link.box(
            0xf1ce7f,
            jamb.x,
            grade.L2 + 0.011,
            jamb.z,
            0.578,
            0.02,
            0.26,
            yaw,
          )
        }
        let ux = portal.wall.ux,
          uz = portal.wall.uz
        if (ux * delta.z - uz * delta.x < 0) {
          ux = -ux
          uz = -uz
        }
        bridgeShell(link, at(root, 1.2), tip, gateLane, 0.6, [ux, uz])
        link.deck(
          white,
          at(root, 1.565),
          tip.clone().add(V(0, 0.365, 0)),
          ux,
          uz,
          gateRoof,
          0.13,
        )
        bridge(link, root, tip, gateLane, ux, uz)
      } else if (!mapped) {
        bridgeShell(link, at(root, 1.2), tip, 0.56, 0.6)
        link.line(
          white,
          at(root, 1.565),
          tip.clone().add(V(0, 0.365, 0)),
          0.65,
          0.13,
        )
        bridge(link, root, tip)
        link.cyl(
          white,
          tip.x,
          0.78,
          tip.z,
          Math.max(0.14, 0.56 * 0.58 * 0.95),
          1.56,
        )
      }
    } else if (random() < 0.8) continue
    const vacant =
      random() < 0.24 ||
      parked.some(([v, r]) => v.distanceTo(center) < (size + r) * 6.9)
    if (/^[A-Z]/.test(ref))
      stand(
        k,
        ink,
        start,
        direction,
        size,
        !vacant && family.length === 1,
        Number.parseInt(ref.slice(1), 10),
      )
    let arm
    if (/^[A-Z]/.test(ref)) {
      // Keep the cab end inside the door bellows to avoid a coplanar cap.
      const slider = new Kit(),
        elbow = door.clone().addScaledVector(side, 0.61),
        cabEnd = door.clone().addScaledVector(side, 0.02)
      slider.line(bridgeClad, tip, elbow, 0.34, 0.32)
      slider.line(
        white,
        tip.clone().add(V(0, 0.18, 0)),
        elbow.clone().add(V(0, 0.18, 0)),
        0.39,
        0.074,
      )
      slider.line(
        lit(0xdce7ed, bridgeTones.cabEmission, bridgeTones.cabGlow),
        elbow,
        cabEnd,
        size * 0.68,
        size * 0.69,
      )
      slider.line(
        dark,
        door.clone().addScaledVector(side, 0.093),
        door,
        size * 0.73,
        size * 0.72,
      )
      slider.cyl(0x455a76, elbow.x, elbow.y / 2, elbow.z, 0.112, elbow.y)
      arm = slider.finish(false)
      arm.name = 'Boarding bridge ' + ref
      arm.userData.viewDynamic = true
      arm.position.copy(tip)
      for (const child of arm.children) child.position.sub(tip)
      link.group.add(arm)
    }
    if (arm) {
      arm.visible = !!fixtures && !vacant
      stands.set(ref, {
        center,
        size,
        yaw: Math.atan2(-direction.x, -direction.z),
        arm,
      })
    }
    // Stand 404 shares a tight lead-in with D47. Keep it clear in demo mode.
    if (vacant || ref === '404') continue
    const color = pick([dark, dark, blue, 0xeb4a49, gold, 0x25a694])
    const plane = fixtures
      ? fixtures.turnaround(
          k,
          anim,
          arm,
          center,
          end,
          direction,
          size,
          color,
          reservations,
          ref,
        )
      : jet(color, false, true)
    plane.userData.viewDynamic = true
    if (!fixtures) {
      plane.visible = false
      k.group.add(plane)
    }
    plane.name = ref
    fleet.push(plane)
    parked.push([center, size])
  }
  ink.group.name = 'Stand paint'
  ink.group.userData.exteriorDetail = true
  base.group.add(ink.finish(false))
  return connectors.map((k) => k.finish())
}
export function airport(fixtures, prepareRoads, prepareShaders) {
  let k = new Kit(),
    anim = [],
    trains = []
  const traffic = airfield(k, anim, fixtures)
  const crowns = streetTrees()
  const {
    network,
    piers,
    cutPiers,
    walks,
    forecourt,
    roadLighting,
    cut: roadCut,
    viaduct,
  } = transport(k, anim, trains, crowns, prepareRoads)
  const shells = []
  traffic.fleet = []
  traffic.stands = new Map()
  const connectors = terminals(
    k,
    shells,
    anim,
    traffic.fleet,
    traffic.stands,
    fixtures,
    crowns,
  )
  // Compile the first materials while we build Jewel and the control tower.
  prepareShaders?.(k.group, network, walks, ...connectors, ...shells)
  for (const p of traffic.fleet) traffic.trackShadow(p)
  function detail(fn, x, z, sx, sy, sz, ox, oz) {
    const kit = new Kit()
    fn(kit, kit.box.bind(kit), kit.cyl.bind(kit))
    let g = kit.finish()
    g.scale.set(sx, sy, sz)
    g.position.set(x - ox * sx, 0, z - oz * sz)
    return g
  }
  shells[5] = detail(batik, -16.29, -37.5, 1, 1, 1, 0, 0)
  shells[4] = detail(
    (k, box, cyl) => {
      // Jewel's toroidal glass canopy and triangular gridshell.
      jewelWall(k, linkDoors)
      for (let i = 0; i < 112; i++) {
        const a = (i * pi) / 56
        if (i < 7 || i > 105) {
          box(
            white,
            15.81 * sin(a),
            2.5,
            -14 + 14.83 * cos(a),
            0.97,
            0.105,
            1.93,
            a,
          )
          cyl(white, 16.55 * sin(a), 1.26, -14 + 15.64 * cos(a), 0.137, 2.51)
        }
      }
      // From the open lip to the eave, radii grow monotonically. Work in
      // world metres / 10 before undoing the facade's non-uniform scale.
      const { x, z, radius, height, segments } = vortexRim
      const rows = [
        [radius, radius, grade.L1 + height],
        [2.72, 2.64, 5.04],
        [3.22, 3.02, 5.17],
        [3.69, 3.38, 5.29],
        [4.16, 3.75, 5.39],
        [4.64, 4.12, 5.48],
        [5.12, 4.49, 5.55],
        [5.6, 4.87, 5.6],
        [6.08, 5.24, 5.63],
        [6.57, 5.6, 5.64],
        [7.06, 5.96, 5.62],
        [7.55, 6.31, 5.56],
        [8.04, 6.64, 5.45],
        [8.53, 6.96, 5.3],
        [9.01, 7.23, 5.08],
        [9.46, 7.46, 4.79],
        [9.84, 7.64, 4.44],
        [10.13, 7.77, 4.04],
        [10.3, 7.82, 3.65],
        [10.35, 7.84, 5.72 * 0.57],
      ]
      const rings = rows.map(([rx, rz, y], j) => {
        const n = segments * (j < 2 ? 1 : j < 10 ? 2 : 4)
        const shift = (10.35 - rx) / (10.35 - radius)
        return Array.from({ length: n }, (_, i) => {
          const a = (2 * pi * (i + (j % 2) * 0.5)) / n
          return V(
            ((x + 4.6) * shift + rx * cos(a)) / 0.69,
            y / 0.57,
            -14 + ((z + 60.6) * shift + rz * sin(a)) / 0.56,
          )
        })
      })
      const verts = [],
        colors = [],
        paneTints = [0x8bbccd, 0x96c6d5, 0x7eb2c7, 0xa1cedb].map(
          (tint) => new T.Color(tint),
        )
      const glow = []
      // Local coordinates of the oculus centre. Measure the radial distance
      // in world units after the non-uniform shell scale.
      const ox = (x + 4.6) / 0.69,
        oz = (z + 60.6) / 0.56 - 14
      // The clear glass shows one coherent interior light. The glow is
      // strongest at the oculus and the inner rings. It fades toward the
      // outer rings and follows 24 interior bays and soft floor bands.
      function shellGlow(v) {
        const dx = (v.x - ox) * 0.69,
          dz = (v.z - oz) * 0.56,
          rho = Math.hypot(dx, dz),
          angle = Math.atan2(dz, dx)
        const inner = Math.max(0, 1 - (rho - radius) / 5.5),
          core = Math.pow(inner, 1.7),
          bay = 0.72 + 0.28 * Math.cos(angle * 24 + 0.4),
          bands = 0.82 + 0.18 * Math.cos((rho - radius) * 3.1),
          halo = Math.exp(-Math.pow((rho - radius - 0.37) / 0.55, 2)),
          warm = Math.exp(-Math.pow((rho - 4.6) / 1.5, 2)) * (1 - core * 0.6),
          eave = Math.max(0, 1 - (v.y * 0.57 - 3.26) / 1.3)
        const cool = core * bay * bands
        glow.push(
          0.58 * cool + 0.22 * warm * bay + 0.62 * halo + 0.06 * eave,
          0.86 * cool + 0.16 * warm * bay + 0.8 * halo + 0.1 * eave,
          1.16 * cool + 0.1 * warm * bay + 1 * halo + 0.24 * eave,
        )
      }
      function triangle(a, b, c, color) {
        for (const v of [a, b, c]) {
          verts.push(...v)
          colors.push(color.r, color.g, color.b)
          shellGlow(v)
        }
      }
      // Double the number of panes as the perimeter grows. At transitions
      // three triangles share each old bay, so there are no T-junctions.
      for (let j = 1; j < rings.length; j++) {
        const inner = rings[j - 1],
          outer = rings[j],
          ratio = outer.length / inner.length
        for (let i = 0; i < inner.length; i++) {
          const a = inner[i],
            b = inner[(i + 1) % inner.length]
          const first = i * ratio + ratio - 1
          const c = outer[first],
            d = outer[(first + 1) % outer.length]
          const tint = paneTints[(i * 3 + j) % paneTints.length]
          const rib = (p, q) => k.line(lit(0xe6f3f6, 0x9cc8e6), p, q, 0.028)
          rib(c, d)
          rib(a, c)
          if (ratio === 2) {
            const e = outer[(first + 2) % outer.length]
            triangle(a, c, d, tint)
            triangle(a, d, b, tint)
            triangle(b, d, e, tint)
            rib(a, d)
            rib(b, d)
            rib(d, e)
          } else if (j % 2) {
            triangle(a, c, b, tint)
            triangle(b, c, d, tint)
            rib(b, c)
          } else {
            triangle(a, c, d, tint)
            triangle(a, d, b, tint)
            rib(a, d)
          }
        }
      }
      // 24 white fins sweep from the base over the roof toward the crown.
      const fin = lit(0xf3f8f8, 0xb4dcf5)
      for (let f = 0; f < 24; f++) {
        const a = (2 * pi * f) / 24
        const path = []
        for (let s = 0; s <= 4; s++) {
          const t = s / 4,
            r = 0.3 * (1 - t) ** 2
          path.push(V((15 + r) * cos(a), 5.72 * t, -14 + (14 + r) * sin(a)))
        }
        for (let j = rings.length - 2; j >= 2; j--) {
          const [rx, rz, y] = rows[j]
          const shift = (10.35 - rx) / (10.35 - radius)
          path.push(
            V(
              ((x + 4.6) * shift + rx * cos(a)) / 0.69,
              y / 0.57 + 0.04,
              -14 + ((z + 60.6) * shift + rz * sin(a)) / 0.56,
            ),
          )
        }
        for (let i = 1; i < path.length; i++)
          k.line(fin, path[i - 1], path[i], 0.13, 0.15)
      }
      let geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
      geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      geo.computeVertexNormals()
      let shell = new T.Mesh(
        geo,
        new Illuminated({
          emissive: 0x0b1b2b,
          envMap: skyReflection(),
          metalness: 0.4,
          side: T.DoubleSide,
          vertexColors: true,
          roughness: 0.13,
          transparent: true,
          opacity: 0.66,
          depthWrite: false,
          forceSinglePass: true,
        }),
      )
      facetLighting(shell, glow)
      shell.name = 'Jewel gridshell'
      shell.renderOrder = 5
      glassMaterials.add(shell.material)
      k.group.add(shell)
    },
    -4.6,
    -60.6,
    0.69,
    0.57,
    0.56,
    0,
    -14,
  )
  const domeEmission = 0xffca72
  const tower = detail(
    (k, box, cyl) => {
      plaza(k)
      // Control tower
      let tx = -10,
        tz = 13
      for (let [y, w, h, c] of [
        [1, 6, 2, white],
        [10, 2.8, 20, lit(0xffecc8, 0x566870)],
        [18, 3.6, 2, lit(white, 0x678490)],
        [19.4, 5.4, 1, lit(0xe7b877, 0x628b98)],
        [20.4, 6, 1.5, dark],
        [21.15, 6.84, 0.19, lit(glass, 0x27d4ef)],
        [21.3, 6.8, 0.46, lit(white, 0x437078)],
        [22, 3.3, 1.2, white],
        [25, 0.23, 6, white],
      ])
        cyl(c, tx, y, tz, w, h)
      k.ball(lit(0xffdb9e, domeEmission), tx, 23.5, tz, 3.2)
      k.ball(lit(0xff5656), tx, 28, tz, 0.68)
      // Red perimeter lamps above the dark control room, and cool mullions.
      for (let i = 0; i < 24; i++) {
        const a = (i * pi) / 12
        k.ball(
          lit(0xe7463b, 0xff1310),
          tx + 1.74 * sin(a),
          22.54,
          tz + 1.74 * cos(a),
          0.14,
        )
        box(
          lit(white, 0x587989),
          tx + 3 * sin(a),
          20.48,
          tz + 3 * cos(a),
          0.073,
          1.18,
          0.073,
          a,
        )
      }
      for (let i = 0; i < 12; i++) {
        let a = (i * pi) / 6
        if (i % 3 === 0)
          for (let j = 0; j < 11; j++)
            box(
              lit(0xbde3ee, 0x64e1ff),
              tx + 1.54 * sin(a),
              2.5 + j * 1.5,
              tz + 1.54 * cos(a),
              0.15,
              1.1,
              0.035,
              a,
            )
        box(
          lit(white, 0x75858b),
          tx + 1.42 * sin(a),
          10,
          tz + 1.42 * cos(a),
          0.19,
          16,
          0.22,
          a,
        )
      }
    },
    -4.5,
    -48.5,
    0.49,
    0.49,
    0.49,
    -10,
    13,
  )
  // Draw after the slab has stamped stencil bit 1. At each pixel either
  // the solid tower or its dot pass is eligible, never both.
  tower.name = 'Control tower'
  tower.renderOrder = 12
  for (const part of [...tower.children]) {
    const dots = part.clone()
    dots.castShadow = false
    for (const mesh of [part, dots]) {
      const source = mesh.material,
        mat = (mesh.material = source.clone())
      // Material.clone() does not copy shader hooks.
      mat.onBeforeCompile = source.onBeforeCompile
      mat.customProgramCacheKey = () => source.customProgramCacheKey()
      if (source.ambientShade) mat.ambientShade = true
      mat.stencilWrite = true
      mat.stencilWriteMask = 0
      mat.stencilRef = mat.stencilFuncMask = 2
      mat.stencilFunc =
        mesh === dots ? T.EqualStencilFunc : T.NotEqualStencilFunc
    }
    // The radome is floodlit from below. Keep the lower face warm white
    // and roll off towards the top, preserving the daylight paint.
    if (part.material.emissive.getHex() === domeEmission) {
      delete part.material.customProgramCacheKey
      part.material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying float domeHeight;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\ndomeHeight=position.y;',
          )
        shader.fragmentShader =
          'varying float domeHeight;\n' +
          shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
          totalEmissiveRadiance*=mix(vec3(1.2,1.55,3.8),vec3(.28,.22,.17),smoothstep(-.27,.53,domeHeight));`,
          )
      }
    }
    dots.material.customProgramCacheKey = () => 'towerDots'
    dots.material.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
      #include <clipping_planes_fragment>
      if(length(mod(gl_FragCoord.xy,5.)-2.5)>1.14)discard;`,
      )
    }
    tower.add(dots)
  }
  const group = new T.Group()
  const showKerbs = kerbs(group, anim)
  const headlights = vehicleLights(
    [
      ...roadLighting.traffic,
      ...group.getObjectsByProperty('name', 'Pickup taxi'),
    ],
    roadLighting.lamps,
  )
  for (const mesh of [
    ...roadLighting.surfaces,
    ...group.getObjectsByProperty('name', 'Covered pickup pavement'),
  ])
    headlights.attach(mesh)
  // Update after the circuits and the sheltered cabs have moved.
  anim.push(headlights.update)
  // Keep the surface path visible above the T4 basement tunnel.
  const trail = new Kit()
  connector(trail)
  trail.group.name = 'Changi Airport Connector'
  trail.group.userData.exteriorDetail = true
  group.add(trail.finish())
  cyclists(group, anim)
  const ground = k.finish()
  mergeInstances(ground, { directOnly: true, groupByName: true })
  const land = terrain(ground),
    canopy = departureCanopy()
  const falls = rainVortex({ group }, anim, [], 'jewel.l1', true)
  falls.position.y = grade.L1
  forecourt.position.y = grade.L2
  group.add(land.group, canopy, forecourt)
  const base = new Kit()
  base.cyl(glass, -4.6, 0.5, -60.6, 20.3, 1, 15.3)
  for (let y of [0.43, 0.9]) base.cyl(white, -4.6, y, -60.6, 20.4, 0.08, 15.45)
  const jewelBase = base.finish()
  group.add(jewelBase)
  jewelBase.visible = false
  group.add(ground, network, walks, tower, ...shells, ...connectors)
  // The cutaway compresses the facades. A full-size copy casts the building
  // shadow. The copy writes no colour or depth in the scene.
  const shadowOnly = new T.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const shadowCasters = new T.Group()
  shadowCasters.name = 'Building shadow'
  // The cut compresses the shell transforms, so the copies keep their own
  // full-size matrices. Instance buffers and animated instances stay shared.
  function shareTree(source, copy) {
    if (copy.matrixAutoUpdate) {
      copy.updateMatrix()
      copy.matrixAutoUpdate = false
    }
    if (source.isInstancedMesh && copy.isInstancedMesh) {
      copy.instanceMatrix = source.instanceMatrix
      if (source.instanceColor) copy.instanceColor = source.instanceColor
    }
    for (let i = 0; i < source.children.length; i++)
      shareTree(source.children[i], copy.children[i])
  }
  for (const shell of [...shells, jewelBase]) {
    const proxy = shell.clone(true)
    shareTree(shell, proxy)
    proxy.traverse((o) => {
      if (o.isPoints) {
        o.visible = false
        return
      }
      if (!o.isMesh) return
      o.material = shadowOnly
      o.castShadow = true
      o.receiveShadow = false
      o.layers.set(3)
    })
    shadowCasters.add(proxy)
  }
  shadowCasters.visible = false
  shadowCasters.matrixAutoUpdate = false
  group.add(shadowCasters)
  const shadowLift = 0.16
  let shadowCut = null
  // Flatten the full-size copies onto a plane just below the open plan. The
  // plate casts the building's ground shadow. It can not shade the plan above.
  // Ground shadows are exact. Raised receivers use an estimate.
  const plate = new T.Matrix4(),
    parentInverse = new T.Matrix4()
  function aimShadow() {
    if (shadowCut === null) return
    const { x, y, z } = solar.direction
    const h = shadowCut
    const kx = x / Math.max(0.01, y)
    const kz = z / Math.max(0.01, y)
    plate.set(1, -kx, 0, kx * h, 0, 0, 0, h, 0, -kz, 1, kz * h, 0, 0, 0, 1)
    // Keep the world-space projection correct under any parent transform.
    const parent = shadowCasters.parent
    if (parent) {
      parent.updateWorldMatrix(true, false)
      parentInverse.copy(parent.matrixWorld).invert()
      shadowCasters.matrix
        .multiplyMatrices(parentInverse, plate)
        .multiply(parent.matrixWorld)
    } else shadowCasters.matrix.copy(plate)
    shadowCasters.matrixWorldNeedsUpdate = true
  }
  for (const shell of [...shells, jewelBase])
    shell.traverse((o) => {
      if (o.isMesh) o.userData.shadow ??= o.castShadow
    })
  // World-space samples stay outside the compressed walls of a cutaway.
  const halos = frontages.terminals.map((faces) =>
    facadeGlow(faces.map(([face]) => face)),
  )
  halos.push(
    facadeGlow([
      Array.from({ length: 168 }, (_, i) => [
        -4.6 + 10.35 * sin((i * pi) / 84),
        -60.6 + 7.84 * cos((i * pi) / 84),
      ]),
    ]),
  )
  // The hotel podium steps back from the T3 drive.
  halos.push(
    facadeGlow([
      [
        [-18.73, -42.86],
        [-16.59, -42.86],
        [-16.59, -40.63],
        [-15.51, -40.63],
        [-15.51, -38.57],
        [-14.36, -38.57],
        [-14.36, -32.14],
        [-18.73, -32.14],
      ],
    ]),
  )
  const crownGlow = lightField(
    [
      [-4.5, 23.5 * 0.49, -48.5, 0xffc364, 4.6],
      ...Array.from({ length: 16 }, (_, i) => [
        -4.5 + 1.68 * sin((i * pi) / 8),
        21.15 * 0.49,
        -48.5 + 1.68 * cos((i * pi) / 8),
        0x36dafa,
        1.58,
      ]),
    ],
    'Control tower glow',
    false,
    true,
  )
  group.add(...halos, crownGlow)
  // Keep the shallow facade cap out of sightlines into a basement
  // opening. Bit zero is set only on the projected terrain cuts.
  for (const o of [...shells, jewelBase, network])
    if (o) o.userData.viewDynamic = true
  const recessed = new Map()
  for (const shell of [...shells.slice(0, 4), jewelBase])
    shell.traverse((o) => {
      if (!o.isMesh) return
      const source = o.material
      if (!recessed.has(source)) {
        const m = source.clone()
        m.onBeforeCompile = source.onBeforeCompile
        m.customProgramCacheKey = () => source.customProgramCacheKey()
        m.stencilWrite = true
        m.stencilRef = 1
        m.stencilFunc = T.NotEqualStencilFunc
        m.stencilFuncMask = 1
        m.stencilWriteMask = 0
        recessed.set(source, m)
        if (glossMaterials.has(source)) glossMaterials.add(m)
      }
      o.material = recessed.get(source)
    })
  let showRail = true,
    showTower = true
  const heights = shells.map((o) => o.scale.y)
  const fleetBatches = fixtures ? null : fleetBatch(traffic.fleet, group)
  return {
    group,
    shells,
    connectors,
    traffic,
    ground,
    land,
    forecourt,
    canopy,
    get trackHeight() {
      return roofRail + network.position.y + group.position.y
    },
    railCutaway(hide) {
      tower.visible = showTower
      network.visible = showRail && !hide
    },
    slice(decks, label, yCut) {
      land.slice(label)
      showKerbs(decks)
      const below = yCut < 0
      halos.forEach((halo, i) => (halo.visible = !below && !decks[i]))
      crownGlow.visible = !below && !decks.length
      canopy.visible = !decks[0]
      forecourt.visible = !decks.length || yCut >= grade.L2
      falls.visible = !decks[4]
      roadCut.value = !below && !forecourt.visible
      viaduct.traverse((m) => {
        if (m.isMesh) m.castShadow = !below && !roadCut.value
      })
      const cut = decks.length > 0
      // Cast the full building shadow from the untouched copies. A basement
      // cut receives no shadow from the building above.
      const fullShadow = label === 'Roof'
      shadowCasters.visible = !fullShadow && !below
      shadowCut = shadowCasters.visible ? yCut - shadowLift : null
      aimShadow()
      for (const shell of [...shells, jewelBase])
        shell.traverse((o) => {
          if (o.isMesh) o.castShadow = fullShadow && o.userData.shadow
        })
      // Compress the supporting facades below each open plan. Keep traffic in place.
      for (const [i, o] of shells.entries()) {
        const deck = decks[i]
        // A mezzanine may cover only a small portion of the main hall.
        // Keep the walls, but never flatten the roof over the lower plan.
        if (i < 4) o.getObjectByName('Roof').visible = !deck
        o.visible = !(below && (deck || (i === 5 && decks[2])))
        if (connectors[i]) connectors[i].visible = o.visible
        if (!o.visible) continue
        if (i === 5) {
          o.getObjectByName('Hotel rooms').visible = !deck
          const ratio = deck ? (grade.L2 - 0.12) / 2.83 : 1
          o.scale.y = ratio
          o.getObjectByName('Jewel Wing').scale.y = 1 / ratio
          continue
        }
        o.scale.y =
          heights[i] *
          (deck ? (grade.L1 - 0.1) / [3.8, 3.8, 3.8, 3.8, 7.4, 5.9][i] : 1)
      }
      const y = decks[4] ? decks[4].group.position.y : undefined
      jewelBase.visible = !!y && !below
      shells[4].visible = !y
      jewelBase.scale.y = grade.L1 - 0.1
      network.position.y = cut ? floorRail - roofRail : 0
      piers.visible = !cut
      cutPiers.visible = cut

      network.visible = showRail = !cut || yCut >= grade.L2
      walks.visible = !cut
      tower.visible = showTower = !below
    },
    shadowLift,
    updateShadow: aimShadow,
    syncFleet() {
      fleetBatches?.sync()
    },
    update(t, m, rider, seconds = t) {
      anim.forEach((f) => f(t, m))
      trains.forEach((f) => f(seconds, m, rider))
    },
  }
}
