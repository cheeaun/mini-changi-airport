import approach from '../data/connector-approach.json' with { type: 'json' }
import route from '../data/connector.json' with { type: 'json' }
import { Kit, T, lit, pi, white } from './kit.js'
import { onT2Walk, t2Walk } from './frontage.js'
import { shopSigns } from './shops.js'
import { heights } from './grade.js'

// The approach follows the available space in the model. The last two
// numbers on a crossing give the distances from the previous point.
export const path = [
  ...approach,
  ...route.filter(([x, z]) => x > 39 && z >= 222),
  // OSM bridge 1451066183 and the start of Coastal Park Connector.
  [42.45, 314.48],
  [42.45, 315.94],
]
const rexZ = 251.5
const longZ = 288.5
const platesZ = 280.6
export const exhibits = [
  {
    title: 'Changi Airport Connector',
    area: 'Hub & Spoke · T2',
    alias: 'connector',
    x: 2.66,
    z: 54,
    span: 12,
    yaw: 0.67,
    pitch: 0.89,
  },
  {
    title: 'Jurassic Mile',
    area: 'Changi Airport Connector · Dinosaurs',
    x: 43.86,
    z: rexZ,
    span: 2.55,
    yaw: 1.88,
    pitch: 0.65,
    keywords: 'T. rex trex tyrannosaurus dinosaurs',
  },
]
export const dinosaurViews = [
  {
    ...exhibits[1],
    title: 'Stegosaurus',
    area: 'Jurassic Mile',
    keywords: 'dinosaur',
    z: platesZ,
    yaw: 1.28,
  },
  {
    ...exhibits[1],
    title: 'Long-necked dinosaurs',
    area: 'Jurassic Mile',
    keywords: 'sauropod',
    z: longZ,
    yaw: 1.43,
  },
]
// The One Stop Transport video goes towards T2. The rider passes these
// statues in reverse order. Only the yellow T. rex is on the road side.
// Each row gives x, z, type, size, colour and rotation. Distances are estimates.
const hubStatues = [
  [11.13, 45.25, 'rex', 0.28, 0xca8044, 2.85], // Cafe sign at 7:25.
  [3.22, 54.1, 'raptor', 0.33, 0x9a9996, 2.62],
  [3.18, 56.2, 'long', 0.5, 0x916578, 2.32],
  [3.13, 58.45, 'raptor', 0.34, 0x548da1, 2.72],
  // The bend and the aircraft flyover at 6:19 to 6:23.
  [-0.56, 93.25, 'rex', 0.72, 0xe5a536, -1.48],
  [0.76, 94.15, 'sail', 0.72, 0x997256, 2.45],
  [0.78, 95.98, 'long', 0.76, 0xb69c7d, 2.32],
]
export const connectorGrade = heights.L1 + 0.012
const base = connectorGrade
export const pathWidth = (z) => (z < 38.69 ? 0.19 : z > 226 ? 0.38 : 0.28)
export function nearConnector(x, z, r) {
  if (z < 9 - r || x < -3 - r || x > 46 + r) return false
  if (onT2Walk(x, z, r + 0.115)) return true
  if (hubStatues.some(([u, v]) => Math.hypot(x - u, z - v) < r + 0.72))
    return true
  return path.some(([a, b], i) => {
    if (!i) return false
    const [u, v] = path[i - 1],
      dx = u - a,
      dz = v - b
    if (z > Math.max(b, v) + r + 0.2 || z < Math.min(b, v) - r - 0.2)
      return false
    const t = Math.max(
      0,
      Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)),
    )
    return (
      Math.hypot(x - a - t * dx, z - b - t * dz) < r + (b < 38.69 ? 0.1 : 0.2)
    )
  })
}

// Use rounded joints and tapered sections for the neck, limbs and tail.
const taper = new T.CylinderGeometry(0.31, 0.5, 1, 9)
const tooth = new T.ConeGeometry(0.5, 1, 7)
function dinosaur(k, x, z, type, yaw, size = 1, paint) {
  const m = new Kit(),
    rex = type === 'rex' || type === 'raptor' || type === 'sail',
    long = type === 'long'
  const skin =
    paint ??
    (type === 'raptor' ? 0x986343 : rex ? 0xbb5136 : long ? 0x459c91 : 0x87a946)
  const shade = rex ? 0x803431 : long ? 0x2a635c : 0x465e37
  function limb(...points) {
    for (const [i, [a, b, c, w]] of points.entries()) {
      m.ball(skin, a, b, c, w)
      if (!i) continue
      const [u, v, f, d] = points[i - 1]
      m.put(
        taper,
        skin,
        (a + u) / 2,
        (b + v) / 2,
        (c + f) / 2,
        d,
        Math.hypot(a - u, b - v, c - f),
        d,
        Math.atan2(f - c, a - u),
        -Math.atan2(Math.hypot(a - u, c - f), b - v),
      )
    }
  }
  const h = rex ? 0.32 : 0.25
  m.ball(skin, 0, h, 0, 0.54, 0.28, 0.245, 0, rex ? 0.25 : 0)
  m.ball(
    rex ? 0xf4b476 : 0xd9cd89,
    0.035,
    h - 0.056,
    0,
    0.4,
    0.188,
    0.214,
    0,
    rex ? 0.25 : 0,
  )
  limb(
    [-0.15, h, 0, 0.2],
    [-0.39, h - 0.042, 0, 0.122],
    [-0.61, h - 0.105, 0.06, 0.067],
    [-0.81, h - 0.115, 0.15, 0.028],
    [-0.9, h - 0.08, 0.18, 0.009],
  )
  for (const s of [-1, 1]) {
    const t = s * 0.087
    for (const a of rex ? [-0.09] : [-0.14, 0.15]) {
      limb(
        [a, h, t, 0.132],
        [a + 0.056, h * 0.6, t, 0.099],
        [a - 0.029, 0.082, t, 0.064],
        [a, 0.031, t, 0.052],
      )
      m.ball(shade, a + 0.026, 0.023, t, 0.127, 0.046, 0.068)
      for (const j of [-1, 0, 1])
        m.ball(0xffe2af, a + 0.081, 0.016, t + j * 0.019, 0.034, 0.019, 0.014)
    }
    if (rex)
      limb(
        [0.17, 0.346, t, 0.048],
        [0.18, 0.267, t, 0.032],
        [0.25, 0.286, t, 0.018],
      )
    for (let i = 0; i < 5; i++)
      m.ball(
        shade,
        -0.16 + i * 0.074,
        h + 0.078 + i * (rex ? 0.015 : 0),
        s * 0.082,
        0.038,
        0.063,
        0.022,
        0,
        -0.34,
      )
  }
  if (type === 'sail') {
    for (let i = -4; i <= 4; i++) {
      const rise = 0.23 - i * i * 0.01
      m.ball(
        i % 2 ? skin : 0xc59058,
        -0.06 + i * 0.048,
        h + 0.07,
        0,
        0.081,
        rise * 2,
        0.054,
      )
    }
  }
  if (rex) {
    limb([0.156, 0.39, 0, 0.193], [0.29, 0.5, 0, 0.156])
    m.ball(skin, 0.39, 0.534, 0, 0.287, 0.15, 0.17)
    m.ball(0x741f29, 0.411, 0.485, 0, 0.218, 0.048, 0.143)
    m.ball(skin, 0.39, 0.419, 0, 0.247, 0.055, 0.136, 0, -0.36)
    m.ball(0xf27a78, 0.406, 0.443, 0, 0.19, 0.026, 0.116, 0, -0.36)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        m.put(
          tooth,
          white,
          0.352 + i * 0.024,
          0.465,
          s * 0.055,
          0.016,
          0.034,
          0.016,
          0,
          pi,
        )
        m.put(
          tooth,
          white,
          0.352 + i * 0.021,
          0.479 - i * 0.008,
          s * 0.048,
          0.014,
          0.023,
          0.014,
        )
      }
      m.ball(shade, 0.365, 0.58, s * 0.069, 0.092, 0.031, 0.038, 0, -0.27)
      m.ball(0x381d18, 0.49, 0.55, s * 0.055, 0.019)
    }
  } else if (long) {
    limb(
      [0.17, 0.29, 0, 0.186],
      [0.31, 0.431, 0, 0.139],
      [0.342, 0.658, 0, 0.098],
      [0.406, 0.864, 0, 0.075],
    )
    m.ball(skin, 0.453, 0.873, 0, 0.167, 0.096, 0.104)
  } else {
    m.ball(skin, 0.295, 0.19, 0, 0.184, 0.111, 0.113)
    if (type === 'horns') {
      m.ball(shade, 0.244, 0.237, 0, 0.076, 0.241, 0.219, 0, 0.32)
      for (const s of [-1, 1])
        m.put(
          tooth,
          white,
          0.34,
          0.263,
          s * 0.04,
          0.035,
          0.145,
          0.035,
          0,
          -1.02,
        )
      m.put(tooth, white, 0.371, 0.229, 0, 0.026, 0.061, 0.026, 0, -0.44)
    } else if (type === 'armour') {
      m.ball(shade, 0, 0.31, 0, 0.49, 0.21, 0.27)
      m.ball(shade, -0.88, 0.17, 0.18, 0.124, 0.095, 0.12)
    } else
      for (let i = -5; i <= 5; i++) {
        const a = i * 0.069
        m.box(
          i % 2 ? 0xd8512b : 0xf39834,
          a,
          0.38 - 1.55 * a * a,
          0,
          0.114,
          0.114,
          0.034,
          0,
          pi / 4 - a,
        )
      }
  }
  for (const s of [-1, 1]) {
    const [a, b, c] = rex
      ? [0.365, 0.553, 0.08]
      : long
        ? [0.443, 0.886, 0.05]
        : [0.3, 0.203, 0.054]
    m.ball(0xffcf48, a, b, s * c, 0.038)
    m.ball(0x152129, a + 0.004, b, s * (c + 0.009), 0.026)
    m.ball(white, a + 0.008, b + 0.006, s * (c + 0.02), 0.009)
  }
  const scale = new T.Matrix4().makeScale(size, size, size)
  for (const parts of m.parts.values())
    for (const [matrix] of parts) matrix.premultiply(scale)
  k.merge(m, x, base, z, yaw)
}

function endpoints(k) {
  const boards = shopSigns(k, [])
  function sign(text, x, z, yaw, width) {
    const green = 0x186051
    k.box(green, x, 0.64, z, width, 0.14, 0.032, yaw)
    for (const a of [yaw, yaw + pi])
      boards.sign(
        text,
        green,
        x + Math.sin(a) * 0.017,
        0.64,
        z + Math.cos(a) * 0.017,
        a,
        width,
      )
  }
  // Keep a clear route past the dismount sign into the L1 concourse.
  const [x, z] = t2Walk[0]
  for (const side of [-1, 1])
    k.box(0x45616e, x + side * 0.17, 0.4, z, 0.026, 0.5, 0.04)
  sign('↑ Terminal 2', x, z, 0, 0.49)
  k.box(0x9b3a2c, x - 0.17, 0.48, z + 0.014, 0.23, 0.11, 0.018)
  boards.sign('Dismount', 0x9b3a2c, x - 0.17, 0.48, z + 0.025, 0, 0.23)
  for (const [i, [a, b]] of t2Walk.entries()) {
    if (!i) continue
    const [u, v] = t2Walk[i - 1]
    const run = Math.hypot(a - u, b - v)
    const at = (d, y) => [u + (d * (a - u)) / run, y, v + (d * (b - v)) / run]
    const pave = (from, to) =>
      k.line(0xd4cbb8, at(from, 0.122), at(to, 0.122), 0.22, 0.244)
    // Leave the asphalt visible between the stripes.
    if (i === 4 || i === 5) {
      const start = i === 4 ? 1.59 : 0.12
      const end = i === 4 ? 2.46 : 0.9
      pave(0, start)
      pave(end, run)
      for (let d = start + 0.045; d < end - 0.01; d += 0.094)
        k.stroke(white, at(d - 0.019, base), at(d + 0.019, base), 0.22)
    } else pave(0, run)
    k.cyl(0xd4cbb8, a, 0.122, b, 0.22, 0.244)
    if (i === 5) continue
    for (const side of [-1, 1]) {
      const before = at(run * 0.48 - 0.055, base + 0.003)
      before[0] += (side * 0.055 * (b - v)) / run
      before[2] -= (side * 0.055 * (a - u)) / run
      k.stroke(0x186051, before, at(run * 0.48, base + 0.003), 0.018)
    }
  }

  // The bridge crosses the canal. The coastal path continues off the map.
  const [u, v] = path.at(-3)
  const [a, b] = path.at(-2)
  const length = Math.hypot(a - u, b - v)
  const dx = (a - u) / length,
    dz = (b - v) / length
  k.box(0x4b98ac, 43.13, 0.012, 314.15, 0.94, 0.024, 3.96)
  for (const side of [-1, 1]) {
    k.box(0xb7b9ae, 43.13 + side * 0.48, 0.066, 314.15, 0.055, 0.132, 3.96)
    const at = (t, h) => [
      u + dx * t - side * dz * 0.178,
      base + h,
      v + dz * t + side * dx * 0.178,
    ]
    for (let j = 0; j <= 10; j++)
      k.line(
        0x506678,
        at((length * j) / 10, 0),
        at((length * j) / 10, 0.15),
        0.014,
      )
    for (const h of [0.065, 0.15])
      k.line(0xd7e1df, at(0, h), at(length, h), 0.017)
  }
  k.cyl(0x45616e, 42.08, 0.32, 314.88, 0.035, 0.64)
  sign('Coastal PC', 42.08, 314.88, 0, 0.58)
  for (const z of [315.1, 315.43, 315.76])
    for (const side of [-1, 1])
      k.line(
        0x15745d,
        [a + side * 0.09, base + 0.006, z - 0.09],
        [a, base + 0.006, z],
        0.035,
        0.006,
      )
  boards.finish()
}

export function connector(k) {
  endpoints(k)
  const red = 0xbf5347,
    yellow = 0xffcf58
  for (const [i, [x, z, start, end]] of path.entries()) {
    const width = pathWidth(z)
    const bridge = i === path.length - 2
    const surface = z > 314.1 ? 0xd8d6c9 : red
    const y = base - 0.013
    if (i) {
      const [u, v] = path[i - 1]
      const length = Math.hypot(x - u, z - v)
      const at = (d, h) => [
        u + ((x - u) * d) / length,
        h,
        v + ((z - v) * d) / length,
      ]
      function pave(a, b) {
        k.line(surface, at(a, y), at(b, y), width, 0.026)
        if (surface === red)
          k.stroke(yellow, at(a, base + 0.003), at(b, base + 0.003), 0.012)
        if (bridge) k.line(0x75838d, at(a, 0.19), at(b, 0.19), width, 0.09)
        else k.line(0xa9ada2, at(a, 0.11), at(b, 0.11), width + 0.008, 0.22)
      }
      if (start === undefined) pave(0, length)
      else {
        pave(0, start)
        pave(end, length)
        // Leave the asphalt exposed between the white crossing stripes.
        const count = Math.round((end - start) / 0.105)
        for (let j = 0; j < count; j++) {
          const d = start + ((j + 0.5) * (end - start)) / count
          k.stroke(white, at(d - 0.018, base), at(d + 0.018, base), width)
        }
      }
    }
    if (i === path.length - 1) {
      k.box(surface, x, y, z, width, 0.026, width)
      k.box(0xa9ada2, x, 0.11, z, width, 0.22, width)
      continue
    }
    k.cyl(surface, x, y, z, width, 0.026)
    k.cyl(0xa9ada2, x, 0.11, z, width + 0.008, 0.22)
  }
  for (const [x, z, type, size, paint, yaw] of hubStatues) {
    const width = size < 0.3 ? 0.36 : 0.64
    k.cyl(0x689d44, x, base / 2, z, width, base, width * 2)
    dinosaur(k, x, z, type, yaw, size, paint)
  }
  // The first display follows the diagonal stretch from T4.
  const bend = path.findIndex(([x, z]) => x > 44 && z > 230)
  const [bx, bz] = path[bend]
  const [px, pz] = path[bend - 1]
  const angle = Math.atan2(bx - px, bz - pz)
  const verge = new Kit()
  const run = Math.hypot(bx - px, bz - pz)
  verge.box(0x639e4b, -0.83, base / 2, -run / 2, 1.26, base, run)
  verge.box(0xb4c5cc, 0.21, base + 0.094, -run / 2, 0.032, 0.188, run)
  for (let j = 0; j < 10; j++) {
    const z = (-run * j) / 10
    verge.box(0x435c63, -0.21, base + 0.16, z, 0.019, 0.32, 0.019)
    for (const h of [0.08, 0.22, 0.314])
      verge.box(0x647b80, -0.21, base + h, z - run / 20, 0.009, 0.008, run / 10)
    verge.ball(0x237951, -1.2, base, z, 0.45, 0.54, 0.79)
  }
  k.merge(verge, bx, 0, bz, angle)
  // The fence and the airport wall run along the straight section.
  for (let z = 230; z < 313; z++) {
    k.box(0xb4c5cc, 44.43, base + 0.094, z + 0.5, 0.032, 0.188, 1)
    k.box(0x639e4b, 43.39, base / 2, z + 0.5, 1.27, base, 1)
    k.tree(
      42.62 + 0.16 * Math.cos(z),
      0,
      z,
      0.35 + 0.13 * Math.sin(z * 4),
      () => 0.48,
    )
    for (let j = 0; j < 4; j++) {
      k.ball(
        j % 2 ? 0x237951 : 0x69b445,
        42.99 + 0.09 * Math.cos(z + j),
        0.29,
        z + j * 0.25,
        0.43,
        0.36 + 0.18 * Math.sin(z + j),
        0.46,
      )
    }
    for (const s of [-1, 1]) {
      const x = 44.22 + s * 0.207
      k.box(0x435c63, x, base + 0.16, z, 0.019, 0.32, 0.019)
      for (const h of [0.08, 0.22, 0.314])
        k.box(0x647b80, x, base + h, z + 0.5, 0.009, 0.008, 1)
    }
    if (z % 3 === 1) {
      k.box(0x314851, 44.43, 0.51, z, 0.024, 0.54, 0.024)
      k.box(lit(0xffecab), 44.38, 0.78, z, 0.122, 0.021, 0.038)
    }
    if (z > 290) continue
    for (let j = 0; j < 2; j++) {
      const x = 44.13 + j * 0.18
      for (const t of [-1, 0, 1])
        k.ball(
          0x146e51,
          x + t * 0.016,
          base + 0.003,
          z + j * 0.43 + Math.abs(t) * 0.01,
          0.016,
          0.005,
          0.067,
          t * 0.57,
        )
    }
  }
  // Use the mean station from the two video tracks. See docs/model.md.
  // Estimate individual offsets within each group on the right of the path.
  const groups = [
    [226.95, 'horns', 0.76],
    [227.84, 'horns', 0.7],
    [228.59, 'horns', 0.38],
    [229.1, 'horns', 0.32],
    [230, 'armour', 0.72],
    [231, 'armour', 0.62],
    [239.05, 'raptor', 0.46],
    [239.8, 'raptor', 0.42],
    [240.55, 'raptor', 0.5],
    [244.25, 'rex', 0.29],
    [245.05, 'rex', 0.32],
    [rexZ, 'rex', 0.92],
    [253.8, 'long', 0.64],
    [254.58, 'long', 0.32],
    [platesZ - 1, 'plates', 0.85],
    [platesZ, 'plates', 0.61],
    [platesZ + 0.85, 'plates', 0.38],
    [287.4, 'long', 0.72],
    [longZ, 'long', 0.66],
    [289.45, 'long', 0.36],
  ]
  for (const [i, [station, kind, size]] of groups.entries()) {
    const turn = station < bz ? angle : 0
    const x = bx + (station - bz) * Math.tan(turn) - 0.67 * Math.cos(turn)
    const z = station + 0.67 * Math.sin(turn)
    for (let j = 0; j < 12; j++) {
      const a = (j * pi) / 6
      k.ball(
        j % 2 ? 0x427951 : 0x7eb548,
        x + 0.34 * Math.cos(a),
        0.266,
        z + 0.38 * Math.sin(a),
        0.185,
        0.174,
        0.25,
      )
    }
    dinosaur(
      k,
      x,
      z,
      kind,
      turn + (z === rexZ || i % 2 ? -1.12 : 1.16),
      size,
      kind === 'raptor' ? 0x5277a0 : undefined,
    )
    if (kind === 'rex' && z !== rexZ) {
      for (let j = 0; j < 3; j++)
        k.ball(
          0xffedc1,
          x + 0.16 + 0.086 * j,
          base + 0.054,
          z + 0.66 + 0.08 * (j % 2),
          0.09,
          0.132,
          0.092,
          0,
          j * 0.31 - 0.32,
        )
    }
  }
}
