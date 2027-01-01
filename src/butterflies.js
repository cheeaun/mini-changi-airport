import { T, Kit, V, pi, sin, cos } from './kit.js'
import { hallLight } from './lighting.js'

// A wing pivots at the thorax. The two lobes have separate coloured
// panels, dark margins and pale spots on both faces.
function wingGeometry() {
  const vertices = [],
    colors = []
  function patch(points, y, paint) {
    const ring = points.map(([x, z]) => new T.Vector2(x, z))
    for (const tri of T.ShapeUtils.triangulateShape(ring, []))
      for (const j of tri) {
        vertices.push(points[j][0], y, points[j][1])
        colors.push(...new T.Color(paint).toArray())
      }
  }
  for (const outline of [
    [
      [0, 0],
      [0.044, 0.05],
      [0.111, 0.078],
      [0.125, 0.069],
      [0.118, 0.023],
      [0.089, -0.009],
      [0.045, -0.012],
    ],
    [
      [0, -0.006],
      [0.08, -0.012],
      [0.097, -0.042],
      [0.079, -0.071],
      [0.045, -0.081],
      [0.02, -0.066],
    ],
  ]) {
    patch(outline, 0, 0x191827)
    for (const side of [-1, 1]) {
      patch(
        outline.map(([x, z]) => [0.06 + (x - 0.06) * 0.72, z * 0.69]),
        side * 0.001,
        0xffffff,
      )
      for (const [x, z] of outline.slice(2, 5)) {
        const u = x * 0.89,
          v = z * 0.9
        patch(
          [
            [u - 0.004, v],
            [u, v - 0.005],
            [u + 0.004, v],
            [u, v + 0.005],
          ],
          side * 0.002,
          0xfffce7,
        )
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}
const wing = wingGeometry()
const material = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
})
material.onBeforeCompile = hallLight
export function butterflies(garden, x, z, anim) {
  const count = 8
  // Index the actual rocks, trees and water jets before the garden is batched.
  const obstacles = []
  for (const [geometry, parts] of garden.parts) {
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    for (const [matrix] of parts)
      obstacles.push(geometry.boundingBox.clone().applyMatrix4(matrix))
  }
  const bodies = []
  for (let i = 0; i < count; i++) {
    const k = new Kit()
    k.ball(0x221728, 0, 0, 0, 0.023, 0.024, 0.125)
    k.ball(0x291e21, 0, 0, 0.055, 0.028)
    for (const s of [-1, 1])
      k.line(0x291e21, V(0, 0, 0.054), V(0.023 * s, 0.023, 0.096), 0.005)
    const body = k.finish(false)
    body.name = 'Butterfly'
    body.userData.viewDynamic = true
    garden.group.add(body)
    bodies.push(body)
  }
  const wings = new T.InstancedMesh(wing, material, count * 2)
  wings.name = 'Butterfly wings'
  wings.frustumCulled = false
  wings.instanceMatrix.setUsage(T.DynamicDrawUsage)
  garden.group.add(wings)
  const local = new T.Matrix4(),
    pose = new T.Matrix4(),
    mirror = V()
  for (let i = 0; i < count * 2; i++)
    wings.setColorAt(i, new T.Color(i % 4 < 2 ? 0x48baff : 0xffa92c))
  const flutter = (t) => {
    for (const [i, body] of bodies.entries()) {
      // Separate phases on one circuit keep even fully extended wings
      // apart. Ease up before reaching a crown, then descend over the pond.
      const a = 2 * pi * (t / 12 + i / count)
      const r = 0.54 + 0.046 * sin(a * 3 + i)
      const u = x + r * sin(a),
        v = z + r * cos(a)
      let height = 0.49
      for (const b of obstacles) {
        const d = Math.max(
          0,
          b.min.x - u,
          u - b.max.x,
          b.min.z - v,
          v - b.max.z,
        )
        height = Math.max(height, b.max.y + 0.17 - Math.max(0, d - 0.17) * 1.5)
      }
      body.position.set(u, height + 0.05 * (1 + sin(4 * a + i)), v)
      body.rotation.y = a + pi / 2
      body.updateMatrix()
      for (const s of [-1, 1]) {
        const j = 2 * i + (s + 1) / 2
        local
          .makeRotationZ(s * (0.48 + 0.66 * sin(2 * pi * t * 3 + i)))
          .scale(mirror.set(s, s, 1))
        wings.setMatrixAt(j, pose.multiplyMatrices(body.matrix, local))
      }
    }
    wings.instanceMatrix.needsUpdate = true
  }
  flutter(0)
  anim.push(flutter)
}
