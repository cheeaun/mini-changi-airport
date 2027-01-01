import { aircraftFixtures } from './aircraft-fixtures.js'
// Exercise the rendered geometry independently of schedule/stand matching.
import assert from 'node:assert/strict'
import { airport } from '../src/airport.js'
import { fleetBatch } from '../src/fleet-batch.js'
import { T, V, jet } from '../src/kit.js'
import { matchGates } from '../src/gates.js'
import { standPose } from '../src/apron.js'
import { turnaroundPose } from '../src/turnaround.js'
import { bridgePeriod, flightPeriod } from '../src/flights.js'
import map from '../data/geography.json' with { type: 'json' }

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }),
}
const field = airport(aircraftFixtures),
  { stands } = field.traffic
// Gate aircraft move to stands after the board loads, so culling must not
// freeze their matrices at the origin.
const liveField = airport()
for (const plane of liveField.traffic.fleet)
  assert.equal(plane.userData.viewDynamic, true, 'gate plane ' + plane.name)
const frames = ['twin', 'quad', 'hump', 'double']
const box = () => new T.Box3()
const grid = new Map()
const cell = (x, z) => Math.floor(x / 10) + Math.floor(z / 10) * 1000
function instances(mesh, visit) {
  const g = mesh.geometry
  if (!g.boundingBox) g.computeBoundingBox()
  for (let i = 0; i < mesh.count; i++) {
    const m = new T.Matrix4()
    mesh.getMatrixAt(i, m)
    m.premultiply(mesh.matrixWorld)
    const bounds = g.boundingBox.clone().applyMatrix4(m)
    visit({ g, m, bounds })
  }
}
function triangles({ g, m }, hit) {
  const v = g.attributes.position,
    index = g.index
  const pt = (p, i) =>
    p.fromBufferAttribute(v, index ? index.getX(i) : i).applyMatrix4(m)
  const t = new T.Triangle()
  for (let i = 0; i < (index?.count ?? v.count); i += 3) {
    pt(t.a, i)
    pt(t.b, i + 1)
    pt(t.c, i + 2)
    if (hit(t)) return true
  }
  return false
}
// Conservative local envelopes. Split long swept surfaces into narrow
// bands so empty space in front of a wing doesn't count as solid.
function envelope(kind) {
  const parts = []
  const model = jet(0xffffff, false, true, kind)
  model.updateMatrixWorld()
  for (const mesh of model.children)
    instances(mesh, (o) => {
      const size = o.bounds.getSize(V())
      if (size.length() < 0.24) {
        parts.push(o.bounds)
        return
      }
      const axis = size.x > size.z ? 'x' : 'z'
      const n = Math.ceil(size[axis] / 0.48)
      for (let i = 0; i < n; i++) {
        const band = o.bounds.clone()
        band.min[axis] += (size[axis] * i) / n
        band.max[axis] = o.bounds.min[axis] + (size[axis] * (i + 1)) / n
        const piece = box()
        triangles(o, (t) => {
          if (band.intersectsTriangle(t)) {
            for (const a of [t.a, t.b, t.c])
              for (const b of [t.a, t.b, t.c]) {
                if (a[axis] >= band.min[axis] && a[axis] <= band.max[axis])
                  piece.expandByPoint(a)
                for (const f of [band.min[axis], band.max[axis]])
                  if (a[axis] < f && b[axis] > f)
                    piece.expandByPoint(
                      a.clone().lerp(b, (f - a[axis]) / (b[axis] - a[axis])),
                    )
              }
          }
        })
        if (!piece.isEmpty()) parts.push(piece)
      }
    })
  return parts
}
const models = new Map(frames.map((k) => [k, envelope(k)]))
function index(mesh, label) {
  instances(mesh, (o) => {
    if (o.bounds.max.y < 0.16) return
    if (o.bounds.getSize(V()).length() > 10) {
      triangles(o, (t) =>
        register({
          triangle: t.clone(),
          bounds: box().setFromPoints([t.a, t.b, t.c]),
          label,
          type: o.g.type,
        }),
      )
    } else register({ ...o, label, type: o.g.type })
  })
}
function register(o) {
  const { min, max } = o.bounds
  for (
    let x = Math.floor((min.x - 4) / 10);
    x <= Math.floor((max.x + 4) / 10);
    x++
  )
    for (
      let z = Math.floor((min.z - 4) / 10);
      z <= Math.floor((max.z + 4) / 10);
      z++
    ) {
      const key = cell(x * 10, z * 10)
      if (!grid.has(key)) grid.set(key, [])
      grid.get(key).push(o)
    }
}
field.group.updateMatrixWorld()
for (const g of field.shells)
  g.traverse((o) => {
    if (o.isInstancedMesh) index(o, 'terminal')
  })
for (const mesh of field.ground.children)
  if (mesh.isInstancedMesh) index(mesh, 'apron')
for (const g of field.connectors)
  for (const mesh of g.children) if (mesh.isInstancedMesh) index(mesh, 'bridge')
const failures = new Set()
let poses = 0
function test(name, pose, kind, arm, errors = failures) {
  const center = pose.position
  assert(
    pose.matrix.elements.every(Number.isFinite),
    name + ' invalid transform',
  )
  const reach = pose.scale.x * 7.5
  const local = pose.matrix.clone().invert()
  const parts = models.get(kind)
  const bounds = box()
  const probe = (o) => {
    if (o.bounds.distanceToPoint(center) > reach) return
    const m = o.m && local.clone().multiply(o.m)
    if (m) bounds.copy(o.g.boundingBox).applyMatrix4(m)
    else bounds.copy(o.bounds).applyMatrix4(local)
    const candidates = parts.filter((b) => b.intersectsBox(bounds))
    if (!candidates.length) return
    const hit = (t) => candidates.some((b) => b.intersectsTriangle(t))
    if (
      o.triangle
        ? hit(
            new T.Triangle(
              ...[o.triangle.a, o.triangle.b, o.triangle.c].map((p) =>
                p.clone().applyMatrix4(local),
              ),
            ),
          )
        : triangles({ g: o.g, m }, hit)
    ) {
      const pos = o.bounds
        .getCenter(V())
        .toArray()
        .map((n) => n.toFixed(2))
      errors.add(
        name +
          ' intersects ' +
          (o.label ?? 'arm') +
          ' ' +
          (o.type ?? o.g.type) +
          ' ' +
          pos,
      )
    }
  }
  for (const o of grid.get(cell(center.x, center.z)) ?? []) probe(o)
  for (const active of arm ?? []) {
    active.updateMatrixWorld()
    for (const mesh of active.children) instances(mesh, probe)
  }
  if (errors === failures) poses++
}
assert.equal(stands.size, map.stands.filter(([, r]) => /^[A-Z]/.test(r)).length)
for (const s of stands.values()) s.arm.scale.setScalar(1)
for (const [id, s] of stands) {
  const pose = new T.Object3D()
  pose.position.copy(s.center)
  pose.rotation.y = s.yaw
  pose.scale.setScalar(s.size)
  pose.updateMatrix()
  const arms = [s.arm]
  for (const [other, b] of stands) {
    if (b.center.distanceTo(s.center) > 14) continue
    if (matchGates(stands, [{ gate: id }, { gate: other }]).length === 2)
      arms.push(b.arm)
  }
  for (const kind of frames) test(id, pose, kind, arms)
  if (id === 'F59') {
    // Reintroduce the previous F59R rotunda as a negative control. The
    // checker must reject a post through the aircraft even without a wing hit.
    const column = new T.InstancedMesh(
      new T.CylinderGeometry(0.455, 0.455, 1.56),
      new T.MeshBasicMaterial(),
      1,
    )
    column.setMatrixAt(0, new T.Matrix4().makeTranslation(21.56, 0.78, 52.5))
    const fixture = new T.Group()
    fixture.add(column)
    const hits = new Set()
    test(id, pose, 'twin', [fixture], hits)
    assert(
      [...hits].some((m) => m.includes('arm CylinderGeometry')),
      'F59 regression missed',
    )
  }
}
console.log(poses, 'parked airframe and stand combinations')
for (const entry of map.stands) {
  const [, id] = entry
  const { center, end, direction, size } = standPose(entry)
  const arm = stands.get(id)?.arm
  const plane = new T.Object3D()
  const pose = turnaroundPose(plane, arm, center, end, direction, size, id)
  // Pushback, turn and tow. The return follows the same poses in reverse.
  for (let t = 0; t <= 76; t += 0.5) {
    pose(t)
    plane.updateMatrix()
    test(id, plane, 'twin', arm && t < 9 ? [arm] : [])
  }
}
for (let t = 0; t < Math.max(bridgePeriod, flightPeriod); t += 0.25) {
  field.update(t, 536)
  for (const plane of [...field.traffic.planes, ...field.traffic.taxiing]) {
    if (
      !plane.visible ||
      plane.position.y > 5 ||
      t >= (field.traffic.planes.includes(plane) ? flightPeriod : bridgePeriod)
    )
      continue
    plane.updateMatrix()
    test(plane.name || 'taxi/runway', plane, plane.userData.frame ?? 'twin')
  }
}
console.log(poses, 'aircraft poses checked against rendered structures')
assert.equal(failures.size, 0, [...failures].slice(0, 100).join('\n'))

// Gate fleet batching shares one draw per part across visible aircraft.
{
  const root = new T.Group()
  const a = jet(0x123456, false, true),
    b = jet(0x123456, false, true)
  a.position.set(-4, 0.1, 2)
  b.position.set(12, 0.1, 6)
  a.visible = b.visible = true
  const batch = fleetBatch([a, b], root)
  batch.sync()
  const batches = root.children[0]
  const parts = a.children.filter((m) => m.isInstancedMesh)
  const perPlane = parts.reduce((sum, m) => sum + m.count, 0)
  assert.equal(
    batches.children.reduce((sum, m) => sum + m.count, 0),
    perPlane * 2,
  )
  assert(parts.every((m) => m.layers.mask === 0))
  const count = batches.children.length
  batch.sync()
  assert.equal(batches.children.length, count)
  b.visible = false
  batch.sync()
  assert.equal(
    batches.children.reduce((sum, m) => sum + m.count, 0),
    perPlane,
  )
}
