import assert from 'node:assert/strict'
import { T, V } from '../src/kit.js'
import { levels, interior } from '../src/inside.js'
import { transit } from '../src/access.js'

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }),
}

// Inspect the batched geometry after placement, not the collision index
// that chose the paths. Positions are in the floor's uncentred frame.
let moving = 0,
  stationary = 0,
  bags = 0
for (const [i, list] of levels.entries())
  for (const level of list) {
    const m = interior(i, level)
    const crowd = m.group.getObjectByName('Travellers')
    const fixtures = []
    const matrix = new T.Matrix4()
    function boxes(mesh, visit) {
      if (!mesh.isInstancedMesh) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      for (let j = 0; j < mesh.count; j++) {
        mesh.getMatrixAt(j, matrix)
        visit(mesh.geometry.boundingBox.clone().applyMatrix4(matrix))
      }
    }
    if (['t3.l2', 't3.l3'].includes(level)) {
      const wings = m.garden.getObjectByName('Butterfly wings')
      const bodies = m.garden.getObjectsByProperty('name', 'Butterfly')
      assert.equal(bodies.length, 8)
      assert.equal(wings.count, 2 * bodies.length)
      const obstacles = []
      for (const obj of m.garden.children)
        if (obj !== wings) boxes(obj, (b) => obstacles.push(b))
      assert(obstacles.length >= 80)
      // Bound the entire wing at every angle, then check a complete circuit.
      const vertices = wings.geometry.attributes.position
      for (let i = 0; i < vertices.count; i++)
        assert(V().fromBufferAttribute(vertices, i).length() < 0.15)
      const start = bodies.map((b) => b.position.clone())
      const angles = new Set()
      for (let frame = 0; frame <= 240; frame++) {
        m.update(frame / 20, 720)
        for (const [i, { position: p }] of bodies.entries()) {
          for (const obstacle of obstacles)
            assert(
              obstacle.distanceToPoint(p) > 0.15,
              level + ' butterfly hits planting',
            )
          for (let j = 0; j < i; j++)
            assert(bodies[j].position.distanceTo(p) > 0.3)
          for (const j of [2 * i, 2 * i + 1]) {
            wings.getMatrixAt(j, matrix)
            assert(V().setFromMatrixPosition(matrix).distanceTo(p) < 0.00001)
            if (j === 0) angles.add(matrix.elements[1].toFixed(2))
          }
          if (frame === 120) assert(start[i].distanceTo(p) > 0.9)
          if (frame === 240) assert(start[i].distanceTo(p) < 0.00001)
        }
      }
      assert(angles.size > 5, 'wings do not flap')
    }
    for (const obj of crowd.parent.children) {
      if (obj === crowd) continue
      if (
        obj.isInstancedMesh ||
        [
          'Balustrades and glazing',
          'Public and restricted areas',
          'Overhead row and reclaim signs',
        ].includes(obj.name)
      ) {
        obj.traverse((mesh) =>
          boxes(mesh, (b) => {
            if (b.max.y >= 0.046 && b.min.y <= 0.29) fixtures.push(b)
          }),
        )
      }
    }
    const near = (x, z, r) =>
      fixtures.filter(
        (b) =>
          b.min.x < x + r &&
          b.max.x > x - r &&
          b.min.z < z + r &&
          b.max.z > z - r,
      )
    for (const obj of crowd.children)
      boxes(obj, (box) => {
        const p = box.getCenter(V())
        // The five stationary components include a small optional suitcase.
        if (Math.abs(p.y - 0.071) < 0.001) bags++
        if (Math.abs(p.y - 0.115) < 0.001) stationary++
        if (box.min.y > 0.29) return
        const hit = near(p.x, p.z, 0.2).find((b) => box.intersectsBox(b))
        assert(!hit, JSON.stringify({ level, p, box, hit }))
        assert(m.clear(p.x, p.z), level + ' stationary guest ' + p.toArray())
      })
    const walkers = m.people.filter((p) => p.guest)
    if (level.endsWith('.l2') && i < 4) assert(walkers.length, level)
    moving += walkers.length
    for (const p of walkers) {
      p.near = near(p.x, p.z, 1.15)
      p.min = Infinity
      p.max = -Infinity
    }
    // Observe a complete animation period including both turnarounds.
    for (let frame = 0; frame <= 144 && walkers.length; frame++) {
      m.update((frame * 2 * Math.PI) / (144 * 0.89), 720)
      for (const p of walkers) {
        const { x, z } = p.guest.position
        const d = Math.hypot(x - p.x, z - p.z)
        p.min = Math.min(p.min, d)
        p.max = Math.max(p.max, d)
        assert.equal(
          transit(level, x, z),
          transit(level, p.x, p.z),
          level + ' walker changed sides',
        )
        assert(m.clear(x, z), level + ' blocked walker ' + [x, z])
        const hit = p.near.find(
          (b) =>
            b.min.x < x + 0.08 &&
            b.max.x > x - 0.08 &&
            b.min.z < z + 0.08 &&
            b.max.z > z - 0.08,
        )
        assert(!hit, JSON.stringify({ level, x, z, hit }))
      }
    }
    for (const p of walkers)
      assert(p.min < 0.001 && p.max > 0.949, level + ' stationary animation')
    m.dispose()
  }
assert(moving > 40 && stationary > 500 && bags > 100)
console.log(
  moving,
  'animated walkers,',
  stationary,
  'stationary travellers and',
  bags,
  'suitcases checked against fixtures',
)
