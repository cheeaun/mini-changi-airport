import { heights } from './grade.js'
import {
  Kit,
  vehicle,
  T,
  V,
  pi,
  sin,
  cos,
  dark,
  white,
  blue,
  gold,
} from './kit.js'

// Changi draws parking bays with pairs of five-metre line markings. Keep
// placement deterministic and leave the space around the public lifts open.
export function parking(k, bays, points, blocked) {
  const cars = [],
    spaces = []
  const colors = [white, 0x9eb8c5, blue, 0xcd5655, 0x407b89, 0xe3e1d9]
  for (const [x, z, a, width = 0.236] of bays) {
    const c = cos(a),
      s = sin(a)
    if (
      blocked(x, z) ||
      // The map sometimes supplies both line pairs for the same space.
      spaces.some(
        (p) =>
          Math.abs(p.x - x) < 0.59 &&
          Math.abs(p.z - z) < 0.59 &&
          [
            [c, s],
            [p.c, p.s],
          ].every(([u, v]) => {
            const diff = Math.abs(u * (x - p.x) - v * (z - p.z)),
              depth = Math.abs(v * (x - p.x) + u * (z - p.z))
            const dot = Math.abs(c * p.c + s * p.s),
              cross = Math.abs(c * p.s - s * p.c)
            return (
              diff < 0.112 * (1 + dot) + 0.247 * cross &&
              depth < 0.247 * (1 + dot) + 0.112 * cross
            )
          }),
      ) ||
      [-1, 1].some((i) =>
        [-1, 1].some((j) =>
          blocked(
            x + i * c * 0.105 + j * s * 0.235,
            z - i * s * 0.105 + j * c * 0.235,
          ),
        ),
      ) ||
      points.some((p) => Math.hypot(x - p.x, z - p.z) < 0.87)
    )
      continue
    spaces.push({ x, z, c, s })
    k.box(0x98a9b5, x, 0.01, z, 0.244, 0.014, 0.528, a)
    for (const side of [-1, 1]) {
      const d = (side * width) / 2
      k.box(white, x + d * c, 0.028, z - d * s, 0.011, 0.01, 0.524, a)
    }
    // An integer hash avoids repeating colours along evenly spaced rows.
    const id =
      (Math.imul(Math.round(x * 1000), 73856093) ^
        Math.imul(Math.round(z * 1000), 19349663)) >>>
      0
    if (id % 9 < 4) continue
    const color = colors[(id >>> 9) % colors.length]
    k.merge(
      vehicle(color, (id >>> 5) % 3 === 0, true),
      x,
      0.024,
      z,
      a + (id % 2 ? pi : 0),
    )
    cars.push({ x, z, c, s })
  }
  return (x, z) =>
    cars.some(
      (p) =>
        Math.abs(p.x - x) < 0.28 &&
        Math.abs(p.z - z) < 0.28 &&
        Math.abs((x - p.x) * p.c - (z - p.z) * p.s) < 0.108 &&
        Math.abs((x - p.x) * p.s + (z - p.z) * p.c) < 0.225,
    )
}

// Both the tube mesh and the rider use the same descending helix.
export function slidePoint(t) {
  const a = 5 * pi * t
  return V(
    -14.23 + 0.46 * cos(a),
    heights.L1 + 0.12 + (heights.B3 - heights.L1) * t,
    -18.66 + 0.417 * sin(a),
  )
}
// The shorter B2 slide starts outside the main helix. Its exit shares the
// padded landing, with clearance between the two tubes.
export function shortSlide(t) {
  return V(
    -14.23 + 0.84 * cos(pi * t),
    heights.B2 + 0.12 + (heights.B3 - heights.B2) * t,
    -18.66 + 0.8 * sin(pi * t),
  )
}
export function playArea(k, level, resources) {
  if (level === 't3.b3') {
    const slide = new Kit()
    for (const point of [slidePoint, shortSlide]) {
      const path = new T.CatmullRomCurve3(
        Array.from({ length: 121 }, (_, i) => point(i / 120)),
      )
      const tube = new T.TubeGeometry(path, 144, 0.134, 12)
      const material = new T.MeshStandardMaterial({
        color: 0xdfebf1,
        metalness: 0.18,
        roughness: 0.31,
        side: T.DoubleSide,
      })
      const mesh = new T.Mesh(tube, material)
      mesh.position.y = -heights.B3
      mesh.name = point === slidePoint ? 'Slide tube' : 'B2 slide tube'
      mesh.castShadow = true
      slide.group.add(mesh)
      resources.push(tube, material)
      if (point === slidePoint) {
        slide.cyl(0x6295ab, -14.23, 1.2, -18.66, 0.134, 2.44)
        for (let i = 0; i < 6; i++) {
          // Keep the first spoke below the L1 landing slab.
          const p = slidePoint(i === 0 ? 0.07 : i / 5)
          slide.line(
            0x6693a3,
            [-14.23, p.y - heights.B3 - 0.11, -18.66],
            [p.x, p.y - heights.B3 - 0.11, p.z],
            0.057,
          )
        }
      }
      const bands = point === slidePoint ? 20 : 7
      for (let i = 0; i <= bands; i++) {
        // Offset the band passing the shorter B2 launch platform.
        const u = point === slidePoint && i === 16 ? 0.82 : i / bands,
          p = point(u)
        const ring = new T.TorusGeometry(0.138, 0.018, 5, 16)
        ring.lookAt(path.getTangent(u))
        slide.put(
          ring,
          i % 2 ? 0x23828b : gold,
          p.x,
          p.y - heights.B3,
          p.z,
          1,
          1,
          1,
        )
        resources.push(ring)
      }
    }
    slide.group.name = 'Through slides'
    k.group.add(slide.finish())
    k.box(0x46c3bf, -14.87, 0.015, -18.92, 0.78, 0.03, 0.75)
    // CLIMB@T3's wall faces into the padded footprint south of the slide.
    k.box(0x65c4cc, -15.25, 0.038, -17.11, 1.36, 0.064, 0.71)
    const wallHeight = 0.8 // Eight-metre high wall at ten metres per unit.
    for (let j = 0; j < 5; j++) {
      const x = -15.78 + j * 0.261
      k.box(
        j % 2 ? 0xf4c489 : 0xe0e8e6,
        x,
        wallHeight / 2,
        -16.83,
        0.258,
        wallHeight,
        0.13,
        0,
        0,
        ((j % 3) - 1) * 0.1,
      )
      for (let n = 0; n < 10; n++) {
        const y = 0.11 + ((wallHeight - 0.17) * n) / 9
        k.ball(
          [0xec5943, blue, gold, 0x22a198][(j + n) % 4],
          x + 0.076 * sin(n * 2 + j),
          y,
          -16.936 + ((j % 3) - 1) * 0.1 * (y - wallHeight / 2),
          0.069,
          0.053,
          0.065,
        )
      }
    }
    return slide.group
  } else if (level === 't3.l1' || level === 't3.b2') {
    const { x, z } = level === 't3.l1' ? slidePoint(0) : shortSlide(0)
    k.box(0x16b5af, x, 0.018, z - 0.407, 0.446, 0.033, 0.79)
    for (const side of [-1, 1]) {
      k.box(0x1e8c96, x + side * 0.208, 0.094, z - 0.398, 0.034, 0.16, 0.74)
      k.box(gold, x + side * 0.208, 0.18, z - 0.398, 0.04, 0.03, 0.74)
    }
    // Flared entry collar around the tube. Leave the centre open.
    for (const [radius, thickness, colour, offset] of [
      [0.16, 0.03, 0x159898, 0],
      [0.146, 0.016, gold, -0.04],
    ]) {
      const rim = new T.TorusGeometry(radius, thickness, 8, 32)
      k.put(rim, colour, x, 0.144, z + offset, 1, 1, 1)
      resources.push(rim)
    }
  }
}
