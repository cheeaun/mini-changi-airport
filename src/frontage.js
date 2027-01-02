const { sin, cos, PI: pi } = Math

// Frontage lengths follow the passenger map's first and last door.
// Local +X points along the kerb, +Z out from the hall.
export const jewelCrossings = [-9.55, -3.19, 1.15]
// Interior lift bays beside the T2 and T3 links follow the bridge axes.
export const linkLiftTurns = [
  { x: 4.2, z: -56.13, angle: -0.5890508211930039 },
  { x: -14.75, z: -57.1, angle: 0.5755590101191137 },
]
export function linkLiftAngle(x, z) {
  const turn = linkLiftTurns.find((p) => Math.hypot(x - p.x, z - p.z) < 0.6)
  return turn ? turn.angle : null
}
const fronts = [
  ['t1.l2', -4.87, -72.53, 0, 19.34, [-8.45, -4.82, 0, 4.8, 8.43]],
  ['t1.b1', -4.65, -65.98, 0, 14.9, [-4.43, -3.65, -2.02, 1.34, 3.05, 3.83]],
  ['t1.b1', -4.65, -63.23, pi, 11.46, [4.93, 3.25, 1.56, -1.05, -2.74, -4.36]],
  [
    't2.l2',
    1.665,
    -5.36,
    -pi / 2,
    26.86,
    [-10.52, -7.57, -4.48, -1.15, 1.11, 4.46, 7.44, 10.53],
  ],
  [
    't2.l1',
    1.665,
    -5.36,
    -pi / 2,
    26.86,
    [-10.52, -7.57, -4.48, -1.1, 1.08, 4.45, 7.46, 10.49],
  ],
  [
    't3.l2',
    -12.25,
    -6.03,
    pi / 2,
    28.51,
    [-12.68, -9.65, -6.69, -2.17, 0.86, 5.44, 8.41, 12.91],
  ],
  ['t3.l1', -12.42, -5.37, pi / 2, 21.36, [-7.86, 7.88]],
  ['t3.b1', -12.04, -5.37, pi / 2, 19.5, [-7.52, -3.64, -0.02, 4.42, 8.41]],
  [
    't4.l2',
    19.14,
    192.46,
    -pi / 2,
    26.6,
    [-11.5, -7.06, -2.52, 1.96, 6.46, 10.9],
  ],
  [
    't4.l1',
    19.18,
    196.8,
    -pi / 2,
    19.24,
    [-8.37, -0.97, 2.12, 3.34, 5.55, 7.09],
  ],
  ['t4.l1', 24, 207.8, 0, 9.39, [-3.08, -0.08, 3.15]],
]
function front([level, x, z, a, w, doors]) {
  const basement = level.includes('.b'),
    t1 = level.startsWith('t1'),
    t3 = level.startsWith('t3')
  const curb = t1
    ? basement
      ? 0.12
      : 0.49
    : t3
      ? basement
        ? 0.32
        : level === 't3.l1'
          ? 1.51
          : 1.57
      : level === 't4.l1' && a === 0
        ? 0.2
        : level === 't4.l2'
          ? 0.87
          : level === 't4.l1'
            ? 1.04
            : level === 't2.l1'
              ? 1.29
              : 0.58
  const width = t1 && basement ? 1.25 : 1.12
  return {
    x,
    z,
    a,
    w,
    doors,
    inset: level === 't4.l1' && !a ? 0.64 : 0.32,
    curb,
    width,
    level,
    basement,
    t1,
    t3,
  }
}
function coords(p, x, z) {
  const u = x - p.x,
    v = z - p.z
  return [u * cos(p.a) - v * sin(p.a), u * sin(p.a) + v * cos(p.a)]
}
export const porticos = fronts.map(front)
export function alongKerb(x, z) {
  if (x < -16.09 && x > -16.2 && z > 9.5 && z < 11.16) return true
  return porticos.some((p) => {
    if (!p.level.endsWith('.l2')) return false
    const [u, v] = coords(p, x, z)
    return (
      Math.abs(u) < p.w / 2 && v >= -0.1 && v <= p.curb + (p.t1 ? 3.15 : 0.25)
    )
  })
}
// The outdoor cycle path ends at the dismount sign. The public walk
// continues through the covered approach and across the coach drives.
// The bends and crossings are estimates. Keep the route outside reclaim.
export const t2Walk = [
  [13.29, 18.84],
  [13.4, 15.85],
  [13.6, 15.42],
  [13.6, 13.34],
  [10.95, 13.34],
  [10.95, 12.31],
  [9.25, 12.31],
  [9.25, 10.56],
]
export function onT2Walk(x, z, margin) {
  if (x < 9 - margin || x > 14 + margin || z < 10 - margin || z > 19 + margin)
    return false
  return t2Walk.some(([a, b], i) => {
    if (!i) return false
    const [u, v] = t2Walk[i - 1]
    const dx = u - a,
      dz = v - b
    const t = Math.max(
      0,
      Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)),
    )
    return Math.hypot(x - a - t * dx, z - b - t * dz) < margin
  })
}

export function sidewalk(level) {
  const list = porticos.filter((f) => f.level === level)
  const walk = (x, z, edge = false) =>
    (level === 't2.l1' && onT2Walk(x, z, edge ? 0.18 : 0.1)) ||
    list.some((p) => {
      const [u, v] = coords(p, x, z)
      return (
        Math.abs(u) < p.w / 2 &&
        v > -p.inset &&
        v < (edge ? p.curb + 0.14 : p.curb - 0.03)
      )
    })
  walk.door = (x, z) =>
    list.some((p) => {
      const [u, v] = coords(p, x, z)
      return (
        v > -0.32 &&
        v < p.curb - 0.025 &&
        p.doors.some((d) => Math.abs(d - u) < 0.23)
      )
    })
  walk.blocked = (x, z) =>
    list.some((p) => {
      const [u, v] = coords(p, x, z)
      return (
        Math.abs(u) < p.w / 2 &&
        Math.abs(v) < 0.048 &&
        p.doors.every((d) => Math.abs(d - u) > 0.232)
      )
    })
  return walk
}

// Keep planting clear of the complete kerb, including covered drives
// which have no public road centreline in the outdoor map.
export function nearKerb(x, z, radius = 0) {
  if (x > 2.23 && x < 8.7 && z > 38 && z < 50) return true
  return porticos.some((p) => {
    if (p.basement) return false
    const [u, v] = coords(p, x, z)
    return (
      Math.abs(u) < p.w / 2 + radius &&
      v > -p.inset - radius &&
      v < p.curb + p.width + radius
    )
  })
}
