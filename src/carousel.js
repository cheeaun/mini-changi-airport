import { Kit, T, V, dark, white, blue, gold } from './kit.js'

// Trace the actual rim of each claim island, including the returns on
// L- and T-shaped belts. Sample once at equal distances along the path.
export function carousel(k, ring, anim) {
  const direction = Math.sign(
    ring.reduce((sum, [x, z], j) => {
      const [u, v] = ring[(j + 1) % ring.length]
      return sum + x * v - u * z
    }, 0),
  )
  const points = []
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i],
      [u, v] = ring[(i + 1) % ring.length]
    const d = Math.hypot(u - x, v - z)
    if (d < 0.024) continue
    const dx = (u - x) / d,
      dz = (v - z) / d
    const pad = Math.min(0.134, d * 0.43)
    for (const t of [pad, d - pad]) {
      const p = V(
        x + t * dx - direction * dz * 0.106,
        0,
        z + t * dz + direction * dx * 0.106,
      )
      if (!points.length || p.distanceTo(points.at(-1)) > 0.042) points.push(p)
    }
  }
  if (points.length < 3) return
  const route = new T.CatmullRomCurve3(points, true)
  route.arcLengthDivisions = 500
  const length = route.getLength()
  const samples = route.getSpacedPoints(Math.ceil(length / 0.04))
  const n = Math.min(26, Math.max(1, Math.floor(length / 0.74)))
  const cases = new Kit()
  for (let i = 0; i < n; i++) {
    const tint = [0xcd6552, blue, 0x49ae91, gold, 0x575486, 0x9cb8bf][i % 6]
    const h = i % 3 === 1 ? 0.094 : 0.117
    cases.box(tint, 0, 0.178 + h / 2, 0, 0.139, h, 0.211)
    cases.box(0x324559, 0, 0.178 + h / 2, 0, 0.142, 0.014, 0.214)
    cases.box(white, 0, 0.18 + h, 0.034, 0.142, 0.008, 0.021)
    cases.box(dark, 0, 0.216, -0.115, 0.07, 0.023, 0.021)
    for (let s of [-1, 1])
      cases.box(dark, 0.048 * s, 0.188, 0.108, 0.028, 0.03, 0.026)
  }
  // A single instance buffer per belt rather than individual moving meshes.
  const mesh = cases.finish(false).children[0]
  mesh.name = 'Baggage carousel'
  mesh.userData.dynamic = true
  const original = mesh.instanceMatrix.array.slice()
  const transform = new T.Matrix4(),
    part = new T.Matrix4(),
    pos = V()
  const move = (t) => {
    for (let j = 0; j < n; j++) {
      const u =
        (((j + 0.17 * Math.sin(j * 7)) / n + (t * 0.29) / length) % 1) *
        (samples.length - 1)
      const index = Math.floor(u),
        a = samples[index],
        b = samples[index + 1]
      pos.lerpVectors(a, b, u - index)
      transform
        .makeRotationY(Math.atan2(b.x - a.x, b.z - a.z) + 0.13 * Math.cos(j))
        .setPosition(pos)
      for (let f = j * 6; f < j * 6 + 6; f++)
        mesh.setMatrixAt(
          f,
          part.fromArray(original, f * 16).premultiply(transform),
        )
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  move(0)
  mesh.boundingSphere = new T.Sphere().setFromPoints(samples)
  mesh.boundingSphere.radius += 0.38
  k.group.add(mesh)
  anim.push(move)
}
