import { OBB } from 'three/addons/math/OBB.js'
import assert from 'node:assert/strict'
import { T, V } from '../src/kit.js'
import { campus, cuts } from '../src/campus.js'
import { tracks, railRise, platformAt } from '../src/skytrain.js'
import { heights } from '../src/grade.js'
import { onDrive } from '../src/basement.js'

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }),
}
const world = campus(),
  field = world.field
const rail = field.group.getObjectByName('Skytrain')
const near = (x, y) => Math.abs(x - y) < 0.0001
function parts() {
  rail.updateWorldMatrix(true, true)
  const decks = [],
    platforms = [],
    posts = [],
    arms = [],
    caps = [],
    buffers = []
  rail.traverseVisible((m) => {
    if (!m.isInstancedMesh) return
    for (let i = 0; i < m.count; i++) {
      const matrix = new T.Matrix4()
      m.getMatrixAt(i, matrix)
      matrix.premultiply(m.matrixWorld)
      const p = V().setFromMatrixPosition(matrix),
        size = V().setFromMatrixScale(matrix)
      const part = { p, size, matrix }
      if (m.geometry.type === 'CylinderGeometry' && near(size.x, 0.174))
        posts.push(part)
      if (m.geometry.type === 'CylinderGeometry' && near(size.x, 0.268))
        caps.push(part)
      if (m.geometry.type !== 'BoxGeometry') continue
      if (near(size.x, 0.978) && near(size.z, 0.55)) buffers.push(part)
      if (near(size.x, 0.292) && near(size.y, 0.099)) decks.push(part)
      if (near(size.y, 0.034) && size.z > 2) platforms.push(part)
      if (near(size.x, 0.21) && near(size.y, 0.064)) arms.push(part)
    }
  })
  return { decks, platforms, posts, arms, caps, buffers }
}
// Check the full width of the deck and the space above it for trains.
function checkFoliage(level, decks) {
  world.group.updateMatrixWorld(true)
  const spans = decks.map(({ matrix }) => {
    const box = bounds(matrix)
    box.center.y += 0.15
    box.halfSize.x = 0.192
    box.halfSize.y = 0.3
    return box
  })
  const matrix = new T.Matrix4(),
    colour = new T.Color()
  let count = 0
  world.group.traverseVisible((mesh) => {
    if (!mesh.isInstancedMesh) return
    const crown = mesh.geometry.type === 'DodecahedronGeometry'
    if (!crown && mesh.geometry.type !== 'SphereGeometry') return
    for (let i = 0; i < mesh.count; i++) {
      if (!crown) {
        mesh.getColorAt(i, colour)
        if (colour.g <= colour.r || colour.g <= colour.b) continue
      }
      count++
      mesh.getMatrixAt(i, matrix)
      matrix.premultiply(mesh.matrixWorld)
      const plant = bounds(matrix)
      // A round crown keeps its radius when the tree turns.
      if (crown) plant.rotation.identity()
      const p = plant.center
      const reach = plant.halfSize.length() + 0.45
      for (const span of spans) {
        if (span.center.distanceToSquared(p) > reach * reach) continue
        assert(!span.intersectsOBB(plant), level + ' foliage at ' + p.toArray())
      }
    }
  })
  assert(count > 0)
}
world.slice('Roof')
const roof = parts()
let tyrePaths = 0
rail.traverseVisible((mesh) => {
  if (!mesh.isInstancedMesh) return
  assert.notEqual(mesh.material.emissive.getHex(), 0xfff6d8)
  if (mesh.geometry.type !== 'PlaneGeometry') return
  const matrix = new T.Matrix4()
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix)
    if (near(V().setFromMatrixScale(matrix).x, 0.047)) tyrePaths++
  }
})
assert.equal(tyrePaths, roof.decks.length * 2)
assert.equal(roof.platforms.length, 16)
assert.equal(roof.buffers.length, 16)
assert(roof.caps.length >= roof.posts.length - 16)
assert(roof.posts.length > 100 && roof.decks.length > 1000)
for (const level of [...cuts, 'Roof']) {
  world.slice(level)
  const visible = level === 'Roof' || heights[level] >= heights.L2
  assert.equal(rail.visible, visible, level)
  const live = parts()
  if (visible) checkFoliage(level, live.decks)
  for (const key of Object.keys(roof)) {
    assert.equal(
      live[key].length,
      visible ? roof[key].length : 0,
      level + ' ' + key,
    )
    live[key].forEach(({ p, size, matrix }, i) => {
      const ref = roof[key][i]
      const where = level + ' ' + key + ' ' + p.toArray()
      assert(near(p.x, ref.p.x) && near(p.z, ref.p.z), where)
      if (key === 'posts') {
        assert(near(p.y - size.y / 2, 0), where + ' footing')
        assert(
          near(
            p.y + size.y / 2 - field.trackHeight,
            ref.p.y + ref.size.y / 2 - 2.1,
          ),
          where + ' bearing',
        )
      } else {
        assert(near(p.y - field.trackHeight, ref.p.y - 2.1), where)
        assert(
          matrix.elements
            .slice(0, 12)
            .every((v, j) => near(v, ref.matrix.elements[j])),
          where,
        )
      }
      if (key === 'platforms') {
        assert(platformAt(p.x, p.z), where + ' missing platform')
        if (level !== 'Roof')
          assert(near(p.y + size.y / 2, heights.L2), where + ' step')
      }
    })
  }
}
world.slice('L2')
const floor = parts(),
  { decks, posts, arms, platforms, buffers, caps } = floor
function segment(matrix) {
  return new T.Line3(...[-0.5, 0.5].map((z) => V(0, 0, z).applyMatrix4(matrix)))
}
const guide = decks.map((d) => segment(d.matrix))
const closest = V()
const distance = (line, p) =>
  line.closestPointToPoint(p, true, closest).distanceTo(p)
const at = (id, f) => {
  const p = tracks[id].getPoint(f)
  return p.setY(field.trackHeight + railRise(id, p.z))
}
// Measure the rendered beams against the route used by moving cars,
// including the two switches on each shared station approach.
const samples = tracks.map((path, id) => {
  const n = Math.ceil(path.getLength() / 0.1)
  return Array.from({ length: n + 1 }, (_, j) => at(id, j / n))
})
// Check the order of the three tracks beside the west link, the
// two-level crossover into Jewel and the three tracks at station E.
for (const [id, x, z] of [
  [0, -22.5, -41],
  [6, -21.46, -41],
  [1, -20.56, -41],
  [3, 11.75, -31.7],
  [6, 12.16, -31.7],
  [2, 13.02, -31.7],
]) {
  assert(
    samples[id].some((p) => Math.hypot(p.x - x, p.z - z) < 0.15),
    'station approach ' + id,
  )
}
for (const id of [6, 7]) {
  const cross = samples[id].find(
    (p) => Math.abs(p.x + 20.2) < 0.05 && p.z < -58,
  )
  assert(cross && cross.y > field.trackHeight + 0.5, 'missing raised crossing')
}
for (const [id, path] of samples.entries()) {
  for (const p of path) {
    const where = 'track ' + id + ' ' + p.toArray()
    assert(
      guide.some(
        (l) => Math.abs(l.start.x - p.x) < 0.5 && distance(l, p) < 0.012,
      ),
      where + ' gap',
    )
    assert(
      posts.some((q) => Math.hypot(p.x - q.p.x, p.z - q.p.z) < 3.6),
      where + ' unsupported',
    )
    for (let j = 0; j < id; j++) {
      if (id >= 6 && id % 2 && j === id - 1) continue
      assert(
        !samples[j].some(
          (q) =>
            Math.abs(p.x - q.x) < 0.33 &&
            Math.abs(p.y - q.y) < 0.43 &&
            Math.hypot(p.x - q.x, p.z - q.z) < 0.33,
        ),
        where + ' train conflict ' + j,
      )
    }
  }
}
for (const [i, { p, size }] of posts.entries()) {
  const where = 'pier ' + p.toArray()
  const top = p.clone().setY(p.y + size.y / 2)
  const cap = caps.find((c) => top.distanceTo(c.p) < 0.01)
  if (cap) {
    assert(
      arms.some((a) => distance(segment(a.matrix), top) < 0.012) ||
        guide.some((l) => distance(l, top.clone().add(V(0, 0.08, 0))) < 0.012),
      where + ' floating cap',
    )
  } else
    assert(
      buffers.some(
        (b) => top.distanceTo(b.p.clone().setY(b.p.y - b.size.y / 2)) < 0.05,
      ),
      where + ' disconnected station column',
    )
  for (const level of ['B1', 'B2'])
    assert(
      !onDrive(level, p.x, p.z, undefined, false, size.x / 2),
      where + ' ' + level,
    )
  for (const q of posts.slice(i + 1))
    assert(
      Math.hypot(p.x - q.p.x, p.z - q.p.z) > 0.268,
      where + ' overlapping caps',
    )
  for (const line of guide) {
    if (line.start.y >= p.y + size.y / 2) continue
    assert(
      distance(line, p.clone().setY(line.start.y)) > 0.28,
      where + ' lower guideway',
    )
  }
}

// Test real pavement and bridge triangles in each part's local frame.
// Add a vehicle envelope below overhead members, including cantilevers.
function collisionIndex(model, road) {
  const grid = new Map()
  const cells = (bounds, fn) => {
    for (let x = Math.floor(bounds.min.x); x <= bounds.max.x; x++)
      for (let z = Math.floor(bounds.min.z); z <= bounds.max.z; z++)
        fn(x + z * 1024)
  }
  for (const key of Object.keys(model))
    for (const { p, size, matrix } of model[key]) {
      const local = new T.Box3(V(-0.5, -0.5, -0.5), V(0.5, 0.5, 0.5))
      if (key === 'platforms') local.min.y -= 0.18 / size.y
      if (road && key !== 'posts') local.min.y -= 0.38 / size.y
      if (key === 'decks') {
        local.max.y = 0.39 / size.y
        local.min.x = -0.17 / size.x
        local.max.x = 0.17 / size.x
      }
      const part = { local, inv: matrix.clone().invert(), p, key }
      cells(local.clone().applyMatrix4(matrix), (id) => {
        if (!grid.has(id)) grid.set(id, [])
        grid.get(id).push(part)
      })
    }
  return (mesh) => {
    mesh.updateWorldMatrix(true, false)
    const pos = mesh.geometry.attributes.position
    const tri = new T.Triangle(),
      box = new T.Box3(),
      t = new T.Triangle()
    for (let i = 0; i < pos.count; i += 3) {
      tri.setFromAttributeAndIndices(pos, i, i + 1, i + 2)
      for (const v of [tri.a, tri.b, tri.c]) v.applyMatrix4(mesh.matrixWorld)
      box.setFromPoints([tri.a, tri.b, tri.c])
      if (
        box.max.x < -26 ||
        box.min.x > 16 ||
        box.max.z < -82 ||
        box.min.z > 73
      )
        continue
      cells(box, (id) => {
        for (const { local, inv, p, key } of grid.get(id) ?? []) {
          t.copy(tri)
          for (const v of [t.a, t.b, t.c]) v.applyMatrix4(inv)
          assert(
            !local.intersectsTriangle(t),
            key +
              ' at ' +
              p.toArray() +
              ' clashes with ' +
              (mesh.name || mesh.parent.name) +
              ' at ' +
              tri.a.toArray(),
          )
        }
      })
    }
  }
}
const pavement = collisionIndex(floor, true)
pavement(field.group.getObjectByName('Surface pavement'))
pavement(
  field.group
    .getObjectByName('Departure viaducts')
    .children.find((m) => m.isMesh && !m.isInstancedMesh),
)
let ramps = 0
field.group.traverse((m) => {
  if (m.name === 'Descending lane') {
    pavement(m)
    ramps++
  }
})
assert(ramps > 0)
world.slice('Roof')
const bridge = collisionIndex(roof, false)
for (const label of ['T2 Link', 'T3 Link'])
  field.group.getObjectByName(label).traverse((mesh) => {
    if (mesh.isMesh) bridge(mesh)
  })

// Pair each platform with a different track end. Check both ends of
// the face, so a rotated platform cannot pass by touching at one point.
const served = new Set()
for (const { matrix, p, size } of platforms) {
  const edge = segment(matrix)
  const where = 'platform ' + p.toArray()
  for (const [id, path] of samples.entries()) {
    if (id === 7 || id === 9) continue
    for (const a of path)
      assert(
        distance(edge, a.clone().setY(p.y)) > size.x / 2 + 0.16,
        where + ' blocks car ' + id,
      )
  }
  const ends = []
  for (const [id, path] of tracks.entries()) {
    if (id === 7 || id === 9) continue
    for (const end of [0, 1]) {
      const fits = [0, 0.5, 1].every((f) => {
        const a = at(id, end + ((end ? -1 : 1) * f * size.z) / path.getLength())
        return (
          Math.abs(
            a.setY(p.y).distanceTo(edge.at(f, V())) - size.x / 2 - 0.174,
          ) < 0.02
        )
      })
      if (fits) ends.push([id, end].join())
    }
  }
  assert.equal(ends.length, 1, where + ' misplaced')
  if (ends[0] === '2,1') {
    // T1 D transit marker lies west of the rail, the travelators east.
    assert(Math.abs(p.x - 13.19) < 0.3, where + ' wrong boarding side')
  }
  for (const m of world.decks.slice(0, 3))
    for (const { center, axis, width, length } of m.belts) {
      for (let i = 0; i <= 80; i++) {
        const point = edge.at(i / 80, V()).sub(center)
        if (Math.abs(point.dot(axis)) > length / 2 + 0.06) continue
        const gap =
          Math.abs(point.x * axis.z - point.z * axis.x) - (size.x + width) / 2
        assert(
          gap > 0.065,
          where + ' blocked by moving walk ' + center.toArray() + ' ' + gap,
        )
      }
    }
  served.add(ends[0])
}
assert.equal(served.size, 16)
// A cantilever must meet both the pier and the underside of a beam.
for (const arm of arms) {
  const { start, end } = segment(arm.matrix)
  assert(
    posts.some(
      (q) =>
        Math.hypot(start.x - q.p.x, start.z - q.p.z) < 0.01 &&
        Math.abs(q.p.y + q.size.y / 2 - start.y) < 0.01,
    ),
    'unseated arm ' + start.toArray(),
  )
  assert(
    guide.some((l) => distance(l, end.clone().add(V(0, 0.078, 0))) < 0.012),
    'arm misses track ' + end.toArray(),
  )
}

// The portal roof can be higher than the road clearance envelope.
function bounds(matrix) {
  const box = new OBB()
  box.halfSize.copy(V(0.5, 0.5, 0.5))
  return box.applyMatrix4(matrix)
}
const structures = [
  ...posts,
  ...arms,
  ...platforms,
  ...decks,
  ...buffers,
  ...caps,
].map((m) => bounds(m.matrix))
field.group.traverse((m) => {
  if (
    !m.isInstancedMesh ||
    !(m.parent.name === 'Tunnel entrance' || m.userData.roadPier)
  )
    return
  m.updateWorldMatrix(true, false)
  for (let i = 0; i < m.count; i++) {
    const mat = new T.Matrix4()
    m.getMatrixAt(i, mat)
    const box = bounds(mat.premultiply(m.matrixWorld))
    for (const part of structures) {
      if (
        part.center.distanceToSquared(box.center) >
        (box.halfSize.length() + part.halfSize.length()) ** 2
      )
        continue
      assert(
        !part.intersectsOBB(box),
        'road structure clash at ' + part.center.toArray(),
      )
    }
  }
})

for (let [i, a] of arms.entries()) {
  const box = bounds(a.matrix)
  for (let b of arms.slice(i + 1))
    if (a.p.distanceTo(b.p) < 3 && box.intersectsOBB(bounds(b.matrix)))
      assert.fail('arm intersection ' + a.p.toArray())
  for (let b of posts)
    if (
      a.p.distanceTo(b.p) < 3 &&
      box.intersectsOBB(bounds(b.matrix)) &&
      segment(a.matrix).start.distanceTo(b.p.clone().setY(a.p.y)) > 0.1
    )
      assert.fail('post intersection ' + a.p.toArray())
}

// Check rendered glass independently from the perimeter clipping mask.
// Sweep the car body along each beam on both occupied storeys.
for (const level of ['L2', 'L3']) {
  world.slice(level)
  for (const deck of world.decks
    .slice(0, 5)
    .filter((m) => m && m.level.endsWith(level.toLowerCase()))) {
    const guard = deck.group.getObjectByName('Balustrades and glazing')
    guard.updateWorldMatrix(true, true)
    const trains = decks.map(({ matrix }) => {
      const b = bounds(matrix)
      b.halfSize.x = 0.158
      b.halfSize.y = 0.14
      b.center.y += 0.215
      return b
    })
    guard.traverse((m) => {
      if (!m.isInstancedMesh) return
      const mat = new T.Matrix4()
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, mat)
        const b = bounds(mat.premultiply(m.matrixWorld))
        const hit = trains.find(
          (t) =>
            t.center.distanceToSquared(b.center) <
              (b.halfSize.length() + 0.3) ** 2 && b.intersectsOBB(t),
        )
        assert(
          !hit,
          deck.level + ' train through glass at ' + b.center.toArray(),
        )
      }
    })
  }
}
// Opaque wall plates are batched into the slab mesh. Their top faces
// are 2.8 metres above the station floor.
world.slice('L2')
for (const deck of world.decks.slice(0, 3)) {
  const mesh = deck.mesh
  mesh.updateWorldMatrix(true, false)
  const attr = mesh.geometry.attributes.position
  const vertex = (i) =>
    V().fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld)
  for (let i = 0; i < attr.count; i += 3) {
    if (
      !near(attr.getY(i), 0.28) ||
      !near(attr.getY(i + 1), 0.28) ||
      !near(attr.getY(i + 2), 0.28)
    )
      continue
    const tri = new T.Triangle(vertex(i), vertex(i + 1), vertex(i + 2))
    const bb = new T.Box3()
      .setFromPoints([tri.a, tri.b, tri.c])
      .expandByScalar(0.2)
    const hit = decks.find(({ p, matrix }) => {
      if (!bb.containsPoint(p.clone().setY(tri.a.y))) return false
      const inv = matrix.clone().invert(),
        t = tri.clone()
      for (const v of [t.a, t.b, t.c]) v.applyMatrix4(inv)
      return new T.Box3(
        V(-0.54, 0.6, -0.5),
        V(0.54, 3.75, 0.5),
      ).intersectsTriangle(t)
    })
    assert(!hit, deck.level + ' wall blocks train at ' + tri.a.toArray())
  }
}
console.log(
  decks.length,
  'Skytrain beams,',
  posts.length,
  'piers,',
  arms.length,
  'arms and',
  platforms.length,
  'platforms checked',
)

// Return to the same hour after a jump. Ambient motion continues separately.
function positions(elapsed, hour, minute = 0) {
  const seconds = Date.UTC(2026, 0, 1, hour - 8, minute) / 1000
  world.update(elapsed, hour * 60 + minute, 0, null, 0, 1, seconds)
  assert(!field.traffic.planes && !field.traffic.taxiing)
  assert(field.traffic.fleet.every((plane) => !plane.visible))
  return rail.children.map((car) => car.position.toArray())
}
const morning = positions(0, 8)
const afternoon = positions(0, 15, 1)
assert.notDeepEqual(morning, afternoon)
assert.deepEqual(positions(90, 8), morning)
