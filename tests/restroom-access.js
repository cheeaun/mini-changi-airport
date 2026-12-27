import { inside } from '../src/inside.js'
import assert from 'node:assert/strict'
import { T } from '../src/kit.js'
import { transit } from '../src/access.js'

// Inspect the rendered instances, including the glass. Use each part's
// local axes so a diagonal rail does not block its entire bounding box.
export function checkRestroomAccess(m) {
  const root = m.crowd.parent,
    obstacles = [],
    box = new T.Box3(),
    matrix = new T.Matrix4()
  for (const object of root.children) {
    if (object === m.crowd) continue
    object.traverse((mesh) => {
      if (!mesh.isInstancedMesh) return
      const g = mesh.geometry
      if (!g.boundingBox) g.computeBoundingBox()
      for (let j = 0; j < mesh.count; j++) {
        mesh.getMatrixAt(j, matrix)
        for (let parent = mesh; parent !== root; parent = parent.parent) {
          parent.updateMatrix()
          matrix.premultiply(parent.matrix)
        }
        box.copy(g.boundingBox).applyMatrix4(matrix)
        if (box.max.y < 0.054 || box.min.y > 0.234) continue
        const e = matrix.elements
        const w = Math.hypot(e[0], e[2]),
          h = Math.hypot(e[8], e[10])
        const x = e[12],
          z = e[14],
          c = e[0] / w,
          s = e[2] / w
        obstacles.push({
          x,
          z,
          w,
          h,
          c,
          s,
          l: box.min.x,
          r: box.max.x,
          t: box.min.z,
          b: box.max.z,
        })
      }
    })
  }
  function check(room, offset, recess) {
    const c = Math.cos(room.yaw),
      s = Math.sin(room.yaw)
    const x = room.x + s * offset,
      z = room.z + c * offset
    const label = m.level + ' entrance ' + [x, z]
    const near = obstacles.filter(
      (q) => x > q.l - 1.3 && x < q.r + 1.3 && z > q.t - 1.3 && z < q.b + 1.3,
    )
    const side = transit(m.level, x, z)
    function open(u, v, r) {
      const a = x + c * u + s * v,
        b = z - s * u + c * v
      if (m.boutiques.some((shop) => inside(shop, a, b))) return false
      if (!m.clear(a, b) || transit(m.level, a, b) !== side) return false
      return !near.some((q) => {
        const dx = a - q.x,
          dz = b - q.z
        return (
          Math.abs(dx * q.c + dz * q.s) < q.w / 2 + r &&
          Math.abs(dz * q.c - dx * q.s) < q.h / 2 + r
        )
      })
    }
    // Overlap the clearance samples to detect thin panels between them.
    for (let i = -recess; i <= 12; i++)
      assert(open(0, i * 0.02, 0.036), label + ' blocked at ' + i * 0.02)
    // A recess can pass the straight test and still end in a closed pocket.
    // Follow connected floor from the opening to a point at least 8 m away.
    const queue = [[0, 0]],
      seen = new Set([0])
    while (queue.length) {
      const [i, j] = queue.pop()
      if (Math.hypot(i, j) > 16) return
      for (const [a, b] of [
        [0, -1],
        [-1, 0],
        [1, 0],
        [0, 1],
      ]) {
        const key = (i + a) * 100 + j + b
        if (seen.has(key)) continue
        seen.add(key)
        if (open((i + a) * 0.05, 0.22 + (j + b) * 0.05, 0.048))
          queue.push([i + a, j + b])
      }
    }
    assert.fail(label + ' has no route to the hall')
  }
  for (const q of m.bathrooms) check(q, 0, 3)
  for (const q of m.rooms) check(q, 0.274 * q.scale, 3)
  for (const q of m.fixtures) if (q.entry) check(q, 1.35 * q.scale, 1)
}
