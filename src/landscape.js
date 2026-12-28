import { spatialGrid } from './spatial.js'
import { drives } from './basement.js'
import { nearKerb } from './frontage.js'
import { nearConnector } from './connector.js'
import { onRoad } from './roads.js'
import { Kit, white, glass, pi, cos, sin } from './kit.js'
import map from '../data/geography.json' with { type: 'json' }
import data from '../data/details.json' with { type: 'json' }

export function palm(k, x, y, z, s) {
  k.line(0x976841, [x, y, z], [x + 0.11 * s, y + 1.47 * s, z], s * 0.13)
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4
    k.ball(
      [0x277958, 0x45a355, 0x77b944][i % 3],
      x + (0.11 + 0.38 * sin(a)) * s,
      y + (1.58 + 0.05 * i) * s,
      z + 0.38 * cos(a) * s,
      0.34 * s,
      0.16 * s,
      1.02 * s,
      a,
      0,
      0.15 - 0.06 * i,
    )
  }
}
function cooling(k, x, y, z, s) {
  k.box(0x92a8af, x, y + 0.11, z, 0.74 * s, 0.22, 1.32 * s)
  k.box(white, x, y + 0.24, z, 0.77 * s, 0.07, 1.36 * s)
  for (let side of [-1, 1]) {
    k.cyl(0x4e6474, x, y + 0.284, z + side * 0.32 * s, 0.52 * s, 0.035)
    k.cyl(0xacc2c7, x, y + 0.31, z + side * 0.32 * s, 0.17 * s, 0.04)
  }
}
export function solar(k, i) {
  for (const [j, [x, z, w, d, a]] of data.solar[i].entries()) {
    const bay = new Kit()
    if (j % 9 === 3) {
      for (let u = -w / 2 + 0.46; u < w / 2 - 0.32; u += 0.94)
        cooling(bay, u, 0, 0, 0.93)
      bay.box(0x92aab4, 0, 0.06, 0.84, w, 0.12, 0.08)
    } else {
      bay.box(0xb6c9cb, 0, 0.036, 0, w, 0.07, d)
      bay.box(
        j % 7 === 0 ? 0x65abc7 : j % 3 === 0 ? 0x385373 : 0x455e7c,
        0,
        0.078,
        0,
        w - 0.075,
        0.048,
        d - 0.08,
      )
      let n = Math.ceil(w / 0.39)
      for (let b = 1; b < n; b++)
        bay.box(0x899fad, (b / n - 0.5) * w, 0.11, 0, 0.017, 0.015, d)
      for (let b = -2; b <= 2; b++)
        bay.box(
          b === 0 ? 0xdde9e7 : 0x829ab1,
          0,
          0.112,
          (d * b) / 6,
          w,
          0.016,
          b === 0 ? 0.058 : 0.018,
        )
    }
    k.merge(bay, x, 2.72, z, a)
  }
}
// The painted taxiway is narrower than the swept wings. Include the
// canopy radius when placing vegetation along either side of the route.
const taxiSegments = map.taxi.flatMap((points) =>
  points.slice(1).map(([u, v], i) => {
    const [a, b] = points[i],
      dx = u - a,
      dz = v - b
    return { a, b, dx, dz, length2: dx * dx + dz * dz || 1 }
  }),
)
const taxiGrid = spatialGrid(10)
const clearance = 6
for (const segment of taxiSegments) {
  const { a, b, dx, dz } = segment
  taxiGrid.add(
    segment,
    Math.min(a, a + dx) - clearance,
    Math.min(b, b + dz) - clearance,
    Math.max(a, a + dx) + clearance,
    Math.max(b, b + dz) + clearance,
  )
}
export function nearTaxiway(x, z, radius) {
  const nearby = radius <= clearance ? taxiGrid.at(x, z) : taxiSegments
  return nearby.some(({ a, b, dx, dz, length2 }) => {
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / length2))
    return (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < radius ** 2
  })
}
const approaches = drives
  .filter((d) => d.ramp)
  .flatMap((d) =>
    d.trace.filter((p) => p.y > -0.52).map((p) => ({ p, r: d.width / 2 })),
  )
export function clearForTree(x, z, s) {
  return !(
    nearTaxiway(x, z, 3.3 + s) ||
    nearConnector(x, z, s) ||
    nearKerb(x, z, s) ||
    onRoad(x, z, undefined, undefined, s) ||
    approaches.some(
      ({ p, r }) => (x - p.x) ** 2 + (z - p.z) ** 2 < (r + s) ** 2,
    )
  )
}

// Reserve the mapped walls before fitting crowns. Use point-to-segment
// distances so a long facade cannot fall between vertex samples.
const walls = [...map.terminals, ...map.buildings, ...map.parking].flatMap(
  (p) =>
    p.map(([x, z], i) => {
      const [u, v] = p.at(i - 1)
      const dx = u - x,
        dz = v - z
      return {
        x,
        z,
        dx,
        dz,
        length2: dx * dx + dz * dz || 1,
        left: Math.min(x, u),
        right: Math.max(x, u),
        top: Math.min(z, v),
        bottom: Math.max(z, v),
      }
    }),
)
// Both tree sources share one clearance budget. Keep mapped trunks in
// place and shrink the crowns to fit close rows. Cull duplicate locations.
export function streetTrees() {
  const accepted = []
  const wallGrid = spatialGrid(5)
  const trees = spatialGrid(5)
  const reach = Math.max(1, ...data.trees.map((p) => p[2] * 1.32))
  for (const wall of walls)
    wallGrid.add(
      wall,
      wall.left - reach,
      wall.top - reach,
      wall.right + reach,
      wall.bottom + reach,
    )
  function add(x, z, scale, kind) {
    // Palm fronds extend .11 + .38 + .51 from the trunk. The second
    // cluster on a broadleaf is offset by .18, .21 times its scale.
    const extent = kind === 'palm' ? 1 : 0.825
    let radius = scale * extent
    for (const wall of wallGrid.at(x, z)) {
      if (
        x + radius < wall.left ||
        x - radius > wall.right ||
        z + radius < wall.top ||
        z - radius > wall.bottom
      )
        continue
      const u = x - wall.x,
        v = z - wall.z
      const f = Math.max(
        0,
        Math.min(1, (u * wall.dx + v * wall.dz) / wall.length2),
      )
      radius = Math.min(
        radius,
        Math.hypot(u - f * wall.dx, v - f * wall.dz) - 0.01,
      )
    }
    for (const tree of trees.at(x, z)) {
      const dx = tree.x - x,
        dz = tree.z - z
      if (Math.abs(dx) < radius + tree.radius)
        radius = Math.min(radius, Math.hypot(dx, dz) - tree.radius - 0.01)
    }
    if (radius < 0.18 || !clearForTree(x, z, radius)) return
    const tree = { x, z, radius, scale: radius / extent, kind }
    accepted.push(tree)
    trees.around(tree, x, z, reach + radius + 0.01)
  }
  for (const [i, [x, z, s]] of data.trees.entries())
    if (i % 5 === 0) add(x, z, s * 1.32, 'palm')
    else add(x, z, s, i % 2 ? 'light' : 'dark')
  for (const [i, [x, z]] of map.trees.entries())
    add(x, z, 0.44 + (0.54 * ((i * 137) % 251)) / 250, 'single')
  return accepted
}
export function drawTree(k, { x, z, scale: s, kind }) {
  if (kind === 'palm') return palm(k, x, 0.035, z, s)
  k.tree(x, kind === 'single' ? 0.06 : 0.04, z, s)
  if (kind !== 'single')
    k.ball(
      kind === 'light' ? 0x24935b : 0x62b749,
      x + 0.18 * s,
      0.74 * s,
      z + 0.21 * s,
      s,
      s * 0.9,
      s,
    )
}
export function plant(k, crowns, roofAt) {
  for (const tree of crowns) drawTree(k, tree)
  for (const [i, [x, z, w, d]] of data.vents.entries()) {
    const k = roofAt(x, z)
    if (i % 4 === 1) {
      cooling(k, x, 1.98, z, 0.86)
      if (w > 2.6)
        for (let s of [-1, 1]) cooling(k, x + s * 0.87, 1.98, z, 0.74)
    } else {
      for (let s of [-1, 1]) {
        k.box(0xb9c8cf, x + s * w * 0.24, 2.01, z, w * 0.34, 0.073, d * 0.93)
        k.box(
          i % 3 ? 0x81b1c5 : white,
          x + s * w * 0.24,
          2.08,
          z,
          w * 0.25,
          0.103,
          d * 0.78,
        )
        k.box(white, x + s * w * 0.24, 2.14, z, w * 0.27, 0.03, 0.07)
      }
    }
  }
  for (const [i, [x, z, w, d]] of data.garages.entries()) {
    // Roof parapets follow the real outlines. The garage row samples
    // are used solely to find room for small mechanical plant.
    if (i % 3 === 0 && w > 2.7) {
      const k = roofAt(x, z)
      k.box(0xdde6e4, x, 1.84, z, 2.64, 0.24, 0.82)
      for (let j = -1; j <= 1; j++) cooling(k, x + 0.82 * j, 1.96, z, 0.5)
    }
  }
}
export function plaza(k) {
  const x = -10,
    z = 13
  for (let [h, d, c] of [
    [0.11, 13.24, 0x5fa94f],
    [0.24, 11.98, 0xf7dfb8],
    [0.34, 10.87, white],
    [0.42, 9.83, 0xc6d3d3],
    [0.53, 8.83, white],
    [0.64, 7.71, 0x8cabb4],
  ])
    k.cyl(c, x, h / 2, z, d, h)
  for (let i = 0; i < 40; i++) {
    const a = (i * pi) / 20,
      c = cos(a),
      s = sin(a)
    k.box(white, x + 3.45 * s, 0.77, z + 3.45 * c, 0.19, 0.36, 0.16, a)
    if (
      i % 2 === 0 &&
      Math.abs(s) > 0.12 &&
      !onRoad(-4.5 + 2.84 * s, -48.5 + 2.84 * c, undefined, undefined, 0.38)
    ) {
      k.box(0x378855, x + 5.78 * s, 0.48, z + 5.78 * c, 1.32, 0.55, 0.54, a)
      if (i % 4 === 0) palm(k, x + 5.79 * s, 0.49, z + 5.79 * c, 1.22)
    }
    k.box(
      i % 2 ? 0x32617e : 0x496f89,
      x + 2.95 * s,
      20.39,
      z + 2.95 * c,
      0.46,
      1.28,
      0.09,
      a,
    )
    k.box(white, x + 3.19 * s, 21.73, z + 3.19 * c, 0.048, 0.49, 0.07, a)
    const b = a + pi / 20
    k.line(
      white,
      [x + 3.19 * s, 21.98, z + 3.19 * c],
      [x + 3.19 * sin(b), 21.98, z + 3.19 * cos(b)],
      0.065,
    )
  }
  for (let j = 0; j < 6; j++)
    k.cyl(0xcd9856, x, 18.19 + j * 0.22, z, 3.8 + j * 0.31, 0.086)
  for (let s of [-1, 1])
    for (let j = -3; j <= 3; j++) {
      if (
        onRoad(-4.5 + 3.35 * s, -48.5 + 0.642 * j, undefined, undefined, 0.43)
      )
        continue
      k.box(0x83bf50, x + 6.84 * s, 0.18, z + 1.31 * j, 1.35, 0.32, 1.09)
      k.ball(0x31a061, x + 6.84 * s, 0.53, z + 1.31 * j, 1.04, 0.87, 0.89)
    }
}
export function skyGarden(k) {
  k.box(0x8fbf65, -23.54, 2.78, -86.78, 2.73, 0.12, 2.32)
  for (let i = 0; i < 15; i++) {
    const a = 2.4 * i,
      r = 0.57 + 0.41 * sin(i)
    const x = -23.54 + cos(a) * r * 1.23,
      z = -86.78 + sin(a) * r
    k.cyl(0xdba570, x, 2.88, z, 0.41, 0.16)
    k.ball(
      i % 2 ? 0x4e9756 : 0x80b84e,
      x,
      3.05,
      z,
      0.27,
      0.51 + 0.32 * cos(i),
      0.27,
    )
    k.ball(0xfa7656, x, 3.32 + 0.16 * cos(i), z, 0.095)
  }
}
