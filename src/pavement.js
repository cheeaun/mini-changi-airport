import { spatialGrid } from './spatial.js'
import { porticos } from './frontage.js'
import { heights } from './grade.js'

// Each triangle has three separate vertices. Normalize its normal once.
// Round the cross product to match the Three.js float buffer.
export function faceNormals(p) {
  const normal = new Float32Array(p.length)
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i] - p[i + 3],
      ay = p[i + 1] - p[i + 4],
      az = p[i + 2] - p[i + 5]
    const cx = p[i + 6] - p[i + 3],
      cy = p[i + 7] - p[i + 4],
      cz = p[i + 8] - p[i + 5]
    const x = Math.fround(cy * az - cz * ay)
    const y = Math.fround(cz * ax - cx * az)
    const z = Math.fround(cx * ay - cy * ax)
    const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
    for (let j = i; j < i + 9; j += 3) {
      normal[j] = x * scale
      normal[j + 1] = y * scale
      normal[j + 2] = z * scale
    }
  }
  return normal
}
const canopies = porticos
  .filter((p) => !p.basement)
  .map((p) => ({
    ...p,
    c: Math.cos(p.a),
    s: Math.sin(p.a),
    y: p.level.endsWith('l1') ? heights.L1 : heights.L2,
  }))
const lampCell = 3
const roofs = spatialGrid(2 * lampCell)
for (const p of canopies)
  roofs.around(p, p.x, p.z, Math.hypot(p.w / 2, p.curb + p.width + 0.6))
export function sheltered(x, y, z, nearby = roofs.at(x, z)) {
  if (Math.abs(x + 4.8) < 6.55 && Math.abs(z + 70.99) < 2.46) return true
  for (const p of nearby) {
    if (Math.abs(y - p.y) > 0.12) continue
    const dx = x - p.x,
      dz = z - p.z,
      v = dx * p.s + dz * p.c
    if (
      Math.abs(dx * p.c - dz * p.s) < p.w / 2 &&
      v >= 0 &&
      v < p.curb + p.width + 0.6
    )
      return true
  }
  return false
}
// Soften the sheltered glow just outside a canopy edge so the road does not
// switch abruptly between canopy light and lamp pools.
export function canopyGlow(x, y, z) {
  let best = 0
  const falloff = 2
  for (const p of canopies) {
    if (Math.abs(y - p.y) > 0.12) continue
    const dx = x - p.x,
      dz = z - p.z
    const u = dx * p.c - dz * p.s,
      v = dx * p.s + dz * p.c
    const du = Math.abs(u) - p.w / 2,
      dv = Math.max(-v, v - (p.curb + p.width + 0.6))
    const out = Math.hypot(Math.max(du, 0), Math.max(dv, 0))
    if (out >= falloff) continue
    const t = 1 - out / falloff
    const value = t * t * (3 - 2 * t)
    if (value > best) best = value
  }
  return best
}
// Bake lamp falloff onto the existing road vertices. Index by deck and
// local cell so an overpass cannot light the carriageway beneath it.
export function lampGrid(lamps) {
  const grid = spatialGrid(lampCell)
  for (const lamp of lamps) grid.around(lamp, lamp[0], lamp[2], 3)
  return grid
}
export function pavement(pos, lamps) {
  const grid = lampGrid(lamps)
  const count = pos.length / 3
  const pool = new Float32Array(count),
    cover = new Uint8Array(count)
  // Each 3-unit lamp cell fits in one 6-unit canopy cell. Vertices
  // along a short road panel usually use the same two lists.
  let col, row, posts, nearby
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2]
    // The two triangles of a road panel share two corners.
    const previous = i % 3 === 0 ? i - 3 : i - 2
    if (
      previous >= 0 &&
      x === pos[previous * 3] &&
      z === pos[previous * 3 + 2] &&
      y === pos[previous * 3 + 1]
    ) {
      cover[i] = cover[previous]
      pool[i] = pool[previous]
      continue
    }
    const u = Math.floor(x / lampCell),
      v = Math.floor(z / lampCell)
    if (u !== col || v !== row) {
      col = u
      row = v
      posts = grid.at(x, z)
      nearby = roofs.at(x, z)
    }
    if (sheltered(x, y, z, nearby)) cover[i] = 1
    let best = 9
    for (const lamp of posts) {
      const d2 = (x - lamp[0]) ** 2 + (z - lamp[2]) ** 2
      if (d2 < best && Math.abs(lamp[1] - y - 1.19) < 0.32) best = d2
    }
    if (best < 9) pool[i] = (1 - best / 9) ** 3
  }
  return { normal: faceNormals(pos), canopy: cover, lampPool: pool }
}
