import plans from '../data/access.json' with { type: 'json' }
import { T, Kit, V, dark, white } from './kit.js'
import { spatialGrid } from './spatial.js'

// Use the entire zone for addresses and the clipped segments for collisions.
// Immigration lanes are openings in the partition, not changes in shop zone.
function contains(ring, x, z) {
  let result = false
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1][0],
      b = ring[i - 1][1],
      c = ring[i][0],
      d = ring[i][1]
    if (b > z !== d > z && x < a + ((c - a) * (z - b)) / (d - b))
      result = !result
  }
  return result
}
const zoneGrids = new Map()
function zoneGrid(level) {
  if (!zoneGrids.has(level)) {
    const grid = spatialGrid(4)
    for (const [outer, ...holes] of plans[level]?.zones ?? []) {
      let l = Infinity,
        r = -Infinity,
        t = Infinity,
        b = -Infinity
      for (const [x, z] of outer) {
        if (x < l) l = x
        if (x > r) r = x
        if (z < t) t = z
        if (z > b) b = z
      }
      grid.add({ outer, holes }, l, t, r, b)
    }
    zoneGrids.set(level, grid)
  }
  return zoneGrids.get(level)
}
export function transit(level, x, z) {
  return (
    zoneGrid(level)
      .at(x, z)
      .some(
        ({ outer, holes }) =>
          contains(outer, x, z) && !holes.some((h) => contains(h, x, z)),
      ) ?? false
  )
}
export function address(level, x, z) {
  if (!transit(level, x, z)) return 'Public'
  return level.endsWith('.l1') ? 'Baggage claim' : 'Transit'
}
export function clippedUnit(level, i) {
  return plans[level]?.units[i]
}
// T3 arrivals. Close the ends of the two reader banks against the
// baggage hall glazing and the outside wall. Jog around the north WC.
// These internal screens don't change the public/transit classification.
export function partitions(level) {
  const walls = plans[level]?.walls ?? []
  if (level !== 't3.l1') return walls
  return [
    ...walls,
    [
      [-20.92, -25.65],
      [-20.92, -25.07],
    ],
    [
      [-20.92, -20.23],
      [-20.92, -20.04],
      [-22.42, -20.04],
      [-22.42, -20.56],
      [-23.996, -20.56],
    ],
    [
      [-21.69, 9.38],
      [-21.69, 9.1],
      [-24, 9.1],
    ],
    [
      [-21.69, 15.56],
      [-21.69, 16],
      [-21, 16],
    ],
  ]
}
export function partition(level, k, resources) {
  const panes = new Kit(),
    frame = new Kit(),
    cells = new Map()
  const key = (x, z) => Math.floor(x) * 1024 + Math.floor(z)
  for (const line of partitions(level)) {
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        [u, v] = line[i],
        dx = u - x,
        dz = v - z,
        len = Math.hypot(dx, dz)
      if (!len) continue
      const edge = { x, z, dx, dz, length2: len * len }
      for (
        let a = Math.floor(Math.min(x, u) - 0.2);
        a <= Math.max(x, u) + 0.2;
        a++
      )
        for (
          let b = Math.floor(Math.min(z, v) - 0.2);
          b <= Math.max(z, v) + 0.2;
          b++
        ) {
          const id = key(a, b)
          if (!cells.has(id)) cells.set(id, [])
          cells.get(id).push(edge)
        }
      const panel = (kit, y, w, h, color) =>
        kit.line(color, V(x, y, z), V(u, y, v), w, h)
      panel(panes, 0.217, 0.022, 0.414, 0x69b7cd)
      panel(frame, 0.416, 0.042, 0.033, dark)
      // The T2 queue returns have opaque white panels below the glazing.
      const middle = (z + v) / 2
      const queue =
        level === 't2.l2' &&
        Math.abs((x + u) / 2 - 10.42) < 0.24 &&
        ((middle >= -12.72 && middle <= -9.78) ||
          (middle >= -0.52 && middle <= 2.02))
      if (queue) panel(frame, 0.103, 0.044, 0.206, white)
      else panel(frame, 0.025, 0.044, 0.05, 0x558093)
      panel(frame, 0.158, 0.026, 0.012, white)
      const n = Math.ceil(len / 0.48)
      for (let j = 0; j < n; j++)
        frame.box(
          0x407086,
          x + (dx * j) / n,
          0.216,
          z + (dz * j) / n,
          0.022,
          0.414,
          0.022,
        )
    }
  }
  if (!cells.size) return () => false
  const walls = panes.finish(false)
  walls.name = 'Public and restricted areas'
  const material = new T.MeshStandardMaterial({
    transparent: true,
    opacity: 0.43,
    depthWrite: false,
    roughness: 0.26,
  })
  resources.push(material)
  for (const m of walls.children) m.material = material
  k.group.add(walls, frame.finish())
  return (x, z, r = 0.118) =>
    cells.get(key(x, z))?.some((e) => {
      const a = x - e.x,
        b = z - e.z
      const t = Math.max(0, Math.min(1, (a * e.dx + b * e.dz) / e.length2))
      return (a - t * e.dx) ** 2 + (b - t * e.dz) ** 2 < r * r
    }) ?? false
}

// A nearby transfer can be behind the traveller or across the partition.
// Check both ends and the approach, including bends where the two ends
// are on the same side but a straight boarding animation cuts a corner.
export function sameArea(level, from, to, boundary, r = 0.118) {
  const side = transit(level, from.x, from.z)
  if (transit(level, to.x, to.z) !== side) return false
  if (!plans[level]) return true
  const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.035)
  for (let i = 1; i <= n; i++) {
    const x = from.x + ((to.x - from.x) * i) / n,
      z = from.z + ((to.z - from.z) * i) / n
    if (boundary(x, z, r) || transit(level, x, z) !== side) return false
  }
  return true
}
export function arrivalExit(level, x, z) {
  return plans[level]?.exits.some(([u, v]) => Math.hypot(x - u, z - v) < 0.37)
}
