import { checkCutaways } from './cutaway.js'
import { path as connectorPath, nearConnector } from '../src/connector.js'
import { bikePosition, circuit } from '../src/cyclists.js'
import { transit } from '../src/access.js'
import { porticos, t2Walk } from '../src/frontage.js'
import { publicBus } from '../src/concourse.js'
import outlines from '../data/outlines.json' with { type: 'json' }
import { vortexView } from '../src/vortex.js'
import { bridgeRise, inside } from '../src/inside.js'
import assert from 'node:assert/strict'
import { OBB } from 'three/addons/math/OBB.js'
import { T, V, Kit } from '../src/kit.js'
import { campus, height, cuts } from '../src/campus.js'
import { stairPairs, levels, levelName } from '../src/directory.js'
import { streetTrees, drawTree, nearTaxiway } from '../src/landscape.js'
import { drives } from '../src/basement.js'
import { onRoad } from '../src/roads.js'
import { heights } from '../src/grade.js'
import layout from '../data/layout.json' with { type: 'json' }
import map from '../data/geography.json' with { type: 'json' }

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }),
}
const bus = publicBus()
const wheels = bus.children.find((o) => o.geometry?.type === 'CylinderGeometry')
const tires = []
for (let i = 0; i < wheels.count; i++) {
  const matrix = new T.Matrix4()
  wheels.getMatrixAt(i, matrix)
  tires.push(
    new T.Box3()
      .setFromBufferAttribute(wheels.geometry.attributes.position)
      .applyMatrix4(matrix),
  )
}
for (const f of [0, 0.5, 1]) {
  bus.open(f)
  const doors = bus.children.filter((o) => o.isGroup)
  assert.equal(doors.length, 4)
  for (const leaf of doors) {
    const box = new T.Box3().setFromObject(leaf)
    assert(box.max.z < 0.59)
    for (const tire of tires)
      assert(box.min.z > tire.max.z || box.max.z < tire.min.z)
  }
}

assert.equal(Object.keys(outlines).length, 29)
for (const [, fill] of Object.values(outlines)) assert(fill.length)
const orchis = outlines['t1.b1'][1].filter(([p]) =>
  p.every(([x, z]) => x > 2.9 && x < 5.5 && z < -78 && z > -80),
)
assert.equal(orchis.length, 12)
const world = campus()
const near = (a, b, label) =>
  assert(Math.abs(a - b) < 0.0001, label + ' ' + a + ' vs ' + b)

// Check the finished path, including the circular caps at every bend.
{
  const ray = new T.Raycaster(V(), V(0, -1, 0))
  const paving = []
  const color = new T.Color()
  const matrix = new T.Matrix4()
  const statues = []
  const eyes = []
  const trail = world.field.group.getObjectByName('Changi Airport Connector')
  trail.traverse((mesh) => {
    if (!mesh.instanceColor) return
    for (let i = 0; i < mesh.count; i++) {
      mesh.getColorAt(i, color)
      mesh.getMatrixAt(i, matrix)
      const [x, , z] = matrix.elements.slice(12)
      if ([0xbf5347, 0xd8d6c9].includes(color.getHex())) {
        const round = mesh.geometry.type === 'CylinderGeometry'
        const bounds = new T.Box3()
          .setFromCenterAndSize(V(), V(1, 1, 1))
          .applyMatrix4(matrix)
        paving.push({ x, z, round, bounds, inverse: matrix.clone().invert() })
      }
      // The tail of the yellow T. rex must clear the road at the bend.
      if (color.getHex() === 0xe5a536) {
        const vertices = mesh.geometry.attributes.position
        for (let j = 0; j < vertices.count; j++) {
          const point = V()
            .fromBufferAttribute(vertices, j)
            .applyMatrix4(matrix)
          assert(!onRoad(point.x, point.z, undefined, heights.L1, 0))
        }
      }
      if (color.getHex() === 0x689d44) statues.push([x, z])
      if (color.getHex() === 0xffcf48 && z > 225) {
        const pathX = z < 230.21 ? 44.23 + ((z - 230.21) * 4.27) / 7.53 : 44.22
        assert(x < pathX - 0.19, 'Statue on path at ' + z)
        eyes.push(z)
      }
    }
  })
  // Check each stand from T2 towards the aircraft flyover.
  const sides = statues
    .sort((a, b) => a[1] - b[1])
    .map(([x, z]) => {
      const i = connectorPath.findIndex(([, end]) => end >= z)
      const [u, v] = connectorPath[i - 1]
      const [a, b] = connectorPath[i]
      const offset = x - (u + ((z - v) * (a - u)) / (b - v))
      return offset > 0 ? 'left' : 'right'
    })
  assert.deepEqual(sides, [
    'left',
    'left',
    'left',
    'left',
    'right',
    'left',
    'left',
  ])
  assert(statues[0][1] < 48 && statues[3][1] < 60)
  assert(statues[4][1] > 91 && statues[6][1] < 96.6)
  // The camera passes these groups in order from T4 to the canal.
  assert.equal(eyes.length, 40)
  eyes.sort((a, b) => a - b)
  for (const [z, count] of [
    [228.25, 4],
    [230.5, 2],
    [239.8, 3],
    [244.65, 2],
    [251.5, 1],
    [254.2, 2],
    [280.6, 3],
    [288.5, 3],
  ]) {
    const group = eyes.splice(0, count * 2)
    const center = group.reduce((a, b) => a + b, 0) / group.length
    assert(Math.abs(center - z) < 0.45, 'Statues at ' + z)
  }
  assert.deepEqual(connectorPath[0], [13.29, 18.84])
  assert.deepEqual(connectorPath.slice(-3), [
    [43.78, 314.06],
    [42.45, 314.48],
    [42.45, 315.94],
  ])
  assert(nearConnector(2.66, 54, 0))
  assert(nearConnector(44.21, 310, 0))
  let crossings = 0
  for (const [i, [x, z, start, end]] of connectorPath.entries()) {
    assert(
      paving.some(
        (p) =>
          (p.round || i === connectorPath.length - 1) &&
          Math.hypot(p.x - x, p.z - z) < 0.001,
      ),
    )
    if (i) {
      const [u, v] = connectorPath[i - 1]
      const length = Math.hypot(x - u, z - v)
      const ranges =
        start === undefined
          ? [[0, length]]
          : [
              [0, start],
              [end, length],
            ]
      if (start !== undefined) {
        crossings++
        assert(start > 0 && end > start && end < length)
        // A median can split the crossing.
        assert(
          [0.25, 0.5, 0.75].some((f) => {
            const t = (start + (end - start) * f) / length
            return onRoad(
              u + t * (x - u),
              v + t * (z - v),
              undefined,
              heights.L1,
              0,
            )
          }),
          'Missing road at crossing ' + i,
        )
      }
      for (const [a, b] of ranges) {
        const t = (a + b) / 2 / length
        assert(
          paving.some(
            (p) =>
              !p.round &&
              Math.hypot(p.x - u - t * (x - u), p.z - v - t * (z - v)) < 0.001,
          ),
          'Missing path to ' + [x, z],
        )
      }
    }
    if (z < 222) continue
    ray.ray.origin.set(x, 1, z)
    assert(
      ray.intersectObject(world.field.land.group).length,
      'Missing terrain at ' + [x, z],
    )
  }
  assert.equal(crossings, 10)

  // Project the actual asphalt and wall triangles into each part's local frame.
  const square = new T.Box3(V(-0.5, -1, -0.5), V(0.5, 1, 0.5))
  const triangle = new T.Triangle(),
    origin = V(),
    nearest = V()
  const bounds = new T.Box3()
  const extent = new T.Box3()
  for (const p of paving) extent.union(p.bounds)
  function clear(a, b, c, label, indoor = false) {
    bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c)
    if (
      bounds.max.z < extent.min.z ||
      bounds.min.z > extent.max.z ||
      (!indoor && bounds.min.y > 0.5) ||
      bounds.max.y < 0.22
    )
      return
    for (const p of paving) {
      if (
        p.bounds.max.x < bounds.min.x ||
        p.bounds.min.x > bounds.max.x ||
        p.bounds.max.z < bounds.min.z ||
        p.bounds.min.z > bounds.max.z
      )
        continue
      // T2 has two covered sections. Check the space below each overhang.
      if (
        indoor &&
        bounds.min.y >= heights.L2 - 0.12 &&
        ((p.bounds.min.z > 23.7 && p.bounds.max.z < 26.6) ||
          (p.bounds.min.z > 31.35 && p.bounds.max.z < 34.25))
      )
        continue
      triangle.set(a, b, c)
      for (const v of [triangle.a, triangle.b, triangle.c])
        v.applyMatrix4(p.inverse).setY(0)
      const hit = p.round
        ? triangle.closestPointToPoint(origin, nearest).lengthSq() < 0.25
        : square.intersectsTriangle(triangle)
      assert(!hit, label + ' intersects path at ' + [p.x, p.z])
    }
  }
  const pavement =
    world.field.group.getObjectByName('Surface pavement').geometry.attributes
      .position
  const a = V(),
    b = V(),
    c = V()
  for (let i = 0; i < pavement.count; i += 3)
    clear(
      a.fromBufferAttribute(pavement, i),
      b.fromBufferAttribute(pavement, i + 1),
      c.fromBufferAttribute(pavement, i + 2),
      'Road',
    )
  // Include the striped parts of each crossing in the clearance check.
  for (const [i, [x, z, start, end]] of connectorPath.entries()) {
    if (start === undefined) continue
    const [u, v] = connectorPath[i - 1]
    const t = (start + end) / (2 * Math.hypot(x - u, z - v))
    matrix
      .makeRotationY(Math.atan2(x - u, z - v))
      .scale(V(0.28, 1, end - start))
      .setPosition(u + t * (x - u), heights.L1, v + t * (z - v))
    paving.push({
      x,
      z,
      round: false,
      bounds: new T.Box3(V(-0.5, -0.5, -0.5), V(0.5, 0.5, 0.5)).applyMatrix4(
        matrix,
      ),
      inverse: matrix.clone().invert(),
    })
  }
  // The ramps must clear the path and its crossings.
  world.field.group.getObjectByName('Departure viaducts').traverse((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh) return
    const positions = mesh.geometry.attributes.position
    for (let i = 0; i < positions.count; i += 3)
      clear(
        a.fromBufferAttribute(positions, i),
        b.fromBufferAttribute(positions, i + 1),
        c.fromBufferAttribute(positions, i + 2),
        'Viaduct',
      )
  })
  for (const poly of [...map.terminals, ...map.buildings, ...map.parking]) {
    for (const [i, [x, z]] of poly.entries()) {
      const [u, v] = poly.at(i - 1)
      clear(a.set(x, 0, z), b.set(u, 0, v), c.set(x, 1, z), 'Wall')
    }
  }
  // The covered T4 pickup lanes have their own walls and asphalt.
  for (const { x, z, w, a, curb, width, level } of porticos) {
    if (level !== 't4.l1') continue
    const corner = (u, v) =>
      V(u, 0.23, v)
        .applyAxisAngle(V(0, 1, 0), a)
        .add(V(x, 0, z))
    const left = corner(-w / 2, curb),
      right = corner(w / 2, curb + width)
    clear(left, corner(w / 2, curb), right, 'T4 pickup')
    clear(left, right, corner(-w / 2, curb + width), 'T4 pickup')
  }
  function checkPier(x, z, radius) {
    for (const p of paving) {
      const point = V(x, 0.25, z).applyMatrix4(p.inverse)
      const scale = new T.Vector3().setFromMatrixScale(
        p.inverse.clone().transpose(),
      )
      const distance = p.round
        ? (Math.hypot(point.x, point.z) - 0.5) / scale.x
        : Math.hypot(
            Math.max(0, Math.abs(point.x) - 0.5) / scale.x,
            Math.max(0, Math.abs(point.z) - 0.5) / scale.z,
          )
      assert(distance > radius, 'Pier on path at ' + [x, z])
    }
  }

  for (const { x, z } of world.field.ground.userData.roadPiers)
    checkPier(x, z, 0.105)

  // Check the rendered footings and the square facade columns.
  for (const name of ['Skytrain roof supports', 'Skytrain floor supports']) {
    const supports = world.field.group.getObjectByName(name)
    let checked = 0
    supports.traverse((mesh) => {
      if (mesh.geometry?.type !== 'CylinderGeometry') return
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        const size = V().setFromMatrixScale(matrix)
        if (size.y < 0.3) continue
        const { x, z } = V().setFromMatrixPosition(matrix)
        checkPier(x, z, size.x / 2 + 0.01)
        if (z > 18 && z < 36 && x > 12) checked++
      }
    })
    assert(checked > 0, name)
  }
  world.field.group.traverse((mesh) => {
    if (!mesh.instanceColor || mesh.geometry.type !== 'BoxGeometry') return
    for (let i = 0; i < mesh.count; i++) {
      mesh.getColorAt(i, color)
      if (color.getHex() !== 0xbcd3de) continue
      mesh.getMatrixAt(i, matrix)
      const size = V().setFromMatrixScale(matrix)
      if (Math.abs(size.y - 2.58) > 0.001) continue
      const { x, z } = V().setFromMatrixPosition(matrix)
      checkPier(x, z, Math.hypot(size.x, size.z) / 2)
    }
  })

  // Test both directions and the turns at each end. Include crossings.
  assert.equal(
    world.field.group.getObjectsByProperty('name', 'Cyclist').length,
    2,
  )
  const line = connectorPath.map(([x, z]) => V(x, 0, z))
  const spans = line.slice(1).map((v, i) => new T.Line3(line[i], v))
  for (let s = 0; s < circuit; s += 0.04) {
    const p = bikePosition(s)
    const center = V(p.x, 0, p.y)
    assert(
      spans.some(
        (seg) =>
          seg.closestPointToPoint(center, true, nearest).distanceTo(center) <
          0.06,
      ),
    )
    assert(p.y > connectorPath[0][1] + 0.15)
  }
  assert(bikePosition(0).distanceTo(bikePosition(circuit)) < 0.0001)

  // The exterior must leave both the covered passage and the hall door open.
  world.slice('Roof')
  const shell = world.field.shells[1]
  shell.updateWorldMatrix(true, true)
  for (let i = 1; i < t2Walk.length; i++) {
    const [x, z] = t2Walk[i - 1],
      [u, v] = t2Walk[i]
    const direction = V(u - x, 0, v - z)
    const distance = direction.length()
    direction.normalize()
    for (const side of [-0.055, 0, 0.055]) {
      const origin = V(x + side * direction.z, 0.4, z - side * direction.x)
      const sight = new T.Raycaster(origin, direction, 0, distance)
      assert.equal(
        sight.intersectObject(shell).length,
        0,
        'T2 facade blocks walk at segment ' + i,
      )
    }
  }
  // Check the grass on both sides of the path near the dismount sign.
  const grass = world.field.ground.getObjectByName('Grass verges')
  grass.updateWorldMatrix(true, true)
  for (const x of [13.17, 13.42]) {
    const probe = new T.Raycaster(V(x, 1, 19.25), V(0, -1, 0))
    const hit = probe.intersectObject(grass)[0]
    assert(hit && Math.abs(heights.L1 - hit.point.y) < 0.01, 'Low verge at T2')
  }

  // Walk from the end of the red path into the public arrivals hall.
  world.slice('L1')
  const hall = world.decks[1]
  assert.deepEqual(t2Walk[0], connectorPath[0])
  const walk = [...t2Walk, [9.25, 9.85]]
  for (let i = 1; i < walk.length; i++) {
    const [x, z] = walk[i - 1],
      [u, v] = walk[i]
    for (let j = 0; j <= 120; j++) {
      const a = x + ((u - x) * j) / 120,
        b = z + ((v - z) * j) / 120
      assert(
        !transit(hall.level, a, b) && hall.clear(a, b),
        'Blocked path to T2 at ' + [a, b],
      )
    }
  }
  assert(hall.support(...walk.at(-1)))

  // Check the selected floors and the lower floors visible through openings.
  for (const cut of cuts) {
    world.slice(cut)
    const shadow = world.field.group.getObjectByName('Building shadow')
    assert(shadow, 'Full building shadow is missing')
    const buried = heights[cut] < 0
    assert.equal(
      shadow.visible,
      cut !== 'Roof' && !buried,
      cut + ' building shadow',
    )
    if (shadow.visible) {
      // The shadow copy lies flat just below the open plan.
      const e = shadow.matrix.elements
      const h = heights[cut] - world.field.shadowLift
      assert(Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9]) < 1e-9)
      assert(Math.abs(e[13] - h) < 1e-9, cut + ' shadow plate height')
    }
    for (const shell of world.field.shells)
      shell.traverse((mesh) => {
        if (!mesh.isMesh) return
        assert.equal(
          mesh.castShadow,
          cut === 'Roof' && mesh.userData.shadow,
          cut + ' shell shadow',
        )
      })
    if (buried)
      for (const deck of world.decks.filter(Boolean))
        deck.group.traverse((mesh) => {
          if (mesh.isMesh) assert(!mesh.castShadow, cut + ' floor shadow')
        })
    trail.traverse((mesh) => {
      assert(mesh.visible, cut + ' hides the connector')
      if (mesh.isMesh)
        assert(!mesh.material.stencilWrite, cut + ' masks the connector')
    })
    const decks = [...world.decks, ...world.lower.map(({ model }) => model)]
    for (const deck of decks.filter(Boolean)) {
      if (deck.index === 5) continue // The hotel lift has no floor mesh.
      deck.group.updateWorldMatrix(true, true)
      const positions = deck.mesh.geometry.attributes.position
      const at = (v, i) =>
        v.fromBufferAttribute(positions, i).applyMatrix4(deck.mesh.matrixWorld)
      for (let i = 0; i < positions.count; i += 3)
        clear(at(a, i), at(b, i + 1), at(c, i + 2), deck.level + ' floor', true)
      const guards = deck.group.getObjectByName('Balustrades and glazing')
      for (const mesh of guards?.children ?? []) {
        if (mesh.geometry.type !== 'BoxGeometry') continue
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix)
          const corner = (x, z) =>
            V(x, 0, z).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld)
          const left = corner(-0.5, -0.5),
            right = corner(0.5, 0.5)
          clear(left, corner(0.5, -0.5), right, deck.level + ' glass', true)
          clear(left, right, corner(-0.5, 0.5), deck.level + ' glass', true)
        }
      }
    }
  }
  // The shadow plate stays level in world space under a parent transform.
  {
    world.slice('L2')
    const root = world.field.group
    root.position.set(2, 0.5, -3)
    root.rotation.y = 0.35
    root.updateMatrixWorld(true)
    world.field.updateShadow()
    root.updateMatrixWorld(true)
    const shadow = root.getObjectByName('Building shadow')
    const e = shadow.matrixWorld.elements
    const h = heights.L2 - world.field.shadowLift
    assert(Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9]) < 1e-9)
    assert(Math.abs(e[13] - h) < 1e-9, 'shadow plate follows the parent')
    root.position.set(0, 0, 0)
    root.rotation.y = 0
    root.updateMatrixWorld(true)
  }
  world.slice('Roof')
}

// Measure the final crown and palm vertices independently of the planting
// radius, including off-centre clusters and the leaning palm trunk.
const trees = streetTrees()
assert(trees.length > 850)
const footprints = [...map.terminals, ...map.parking, ...map.buildings]
const walls = footprints.flatMap((p) =>
  p.map(([x, z], i) => {
    const [a, b] = p.at(i - 1)
    return new T.Line3(V(x, 0, z), V(a, 0, b))
  }),
)
const crowns = []
for (const tree of trees) {
  const { x, z } = tree
  const k = new Kit()
  drawTree(k, tree)
  let radius = 0
  for (const [geometry, parts] of k.parts) {
    const pos = geometry.attributes.position
    for (const [matrix] of parts)
      for (let i = 0; i < pos.count; i++) {
        const p = V().fromBufferAttribute(pos, i).applyMatrix4(matrix)
        radius = Math.max(radius, Math.hypot(p.x - x, p.z - z))
      }
  }
  const where = ' at ' + x + ',' + z
  assert(
    radius > 0 && radius <= tree.radius + 0.0001,
    'crown outside reservation' + where,
  )
  assert(
    !crowns.some((c) => Math.hypot(x - c.x, z - c.z) < radius + c.radius),
    'overlapping trees' + where,
  )
  assert(
    !onRoad(x, z, undefined, undefined, radius),
    'tree over asphalt' + where,
  )
  assert(!nearTaxiway(x, z, 3.3 + radius), 'tree in wing clearance' + where)
  const trunk = V(x, 0, z),
    closest = V()
  assert(
    !footprints.some((p) => inside({ p }, x, z)),
    'trunk inside building' + where,
  )
  for (const wall of walls) {
    wall.closestPointToPoint(trunk, true, closest)
    assert(closest.distanceTo(trunk) >= radius, 'tree through facade' + where)
  }
  crowns.push({ x, z, radius })
}
console.log(crowns.length, 'street tree envelopes checked')

// Independently sample the source centrelines. A connected graph can still
// take a shortcut across the wrong side of a building. Allow rounding on
// bends and use the passenger kerb across the middle of the bus halls.
const corridors = [
  [
    'West ramp',
    [-21.28, -59.38],
    [-19.05, -55.76],
    [-15.68, -52.21],
    [-16.47, -44.02],
    [-12.71, -35.62],
  ],
  ['West pickup ramp', [-15.63, -62.17], [-15.4, -55.31]],
  ['East pickup ramp', [8.52, -64.17], [8.74, -60.41]],
  ['T3 pickup north', [-9.99, -23.17], [-10.43, -27.37]],
  ['T3 pickup south', [-10.78, 14.39], [-12.12, 15.37]],
  ['T1', [-21.28, -59.38], [10.18, -76.27]],
  ['T3 service', [-20.82, 31.24], [-19.86, 19.16]],
  ['T3', [-21.28, -59.38], [-22.27, 39.05]],
]
for (const [name, ...nodes] of corridors) {
  const bus = name === 'T1' || name === 'T3'
  const samples = drives
    .filter((d) =>
      name === 'T3 service'
        ? d.service
        : bus
          ? d.level === 'B2' && d.name.startsWith(name)
          : d.name === name,
    )
    .flatMap((d) => d.trace)
  for (let i = 1; i < nodes.length; i++) {
    const [line] = map.roads.find(
      ([p, l]) =>
        l < 0 &&
        [nodes[i - 1], nodes[i]].every((n) =>
          [p[0], p.at(-1)].some((q) => String(q) === String(n)),
        ),
    )
    for (let j = 1; j < line.length; j++) {
      const a = line[j - 1],
        b = line[j]
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1)
      for (let t = 0; t <= count; t++) {
        const x = a[0] + ((b[0] - a[0]) * t) / count,
          z = a[1] + ((b[1] - a[1]) * t) / count
        if (
          (name === 'T1' && x >= -15.4 && x <= 5.6) ||
          (name === 'T3' && z >= -25 && z <= -16.6)
        )
          continue
        assert(
          samples.some(
            (p) =>
              Math.hypot(x - p.x, z - p.z) <
              (bus ? 0.59 : name === 'T3 service' ? 0.28 : 0.14),
          ),
          name + ' leaves mapped corridor at ' + [x, z],
        )
      }
    }
  }
}
console.log(corridors.length, 'mapped tunnel corridors checked')

// Bound each flat landing and the incline separately in the bank's
// rendered frame. A single axis-aligned box would reject stacked flights.
function envelope(bank) {
  const { group, run } = bank
  const end = bank.point(true, run).y - group.position.y
  group.updateWorldMatrix(true, false)
  function span(a, b, y, h) {
    const center = group.localToWorld(V(0, (y + h) / 2, (a + b) / 2))
    const rotation = new T.Matrix4()
      .makeRotationFromQuaternion(group.quaternion)
      .multiply(new T.Matrix4().makeRotationX(-Math.atan2(h - y, b - a)))
    return new OBB(
      center,
      V(0.258 * group.scale.x, 0.17, Math.hypot(h - y, b - a) / 2),
      new T.Matrix3().setFromMatrix4(rotation),
    )
  }
  return [
    span(-0.1, 0.132, 0, 0),
    span(0.132, run - 0.132, 0, end),
    span(run - 0.132, run + 0.1, end, end),
  ]
}
const links = [...stairPairs.values()].flat().filter((l) => l.up)
world.slice('L1')
const boxes = links.map((link) => envelope(world.bankFor(link)))
const overlaps = (a, b) => a.some((p) => b.some((q) => p.intersectsOBB(q)))
assert(overlaps(boxes[0], boxes[0]))
for (const [i, box] of boxes.entries())
  for (let j = 0; j < i; j++)
    assert(
      !overlaps(box, boxes[j]),
      'escalator collision ' + JSON.stringify([links[i].p, links[j].p]),
    )
// A clear comb is insufficient. A guard can cross the first rising
// treads just beyond the landing. Test the rider against the finished
// glass boxes, including the upper landing and intermediate levels.
const glassByDeck = new Map()
function rideClearance(deck, bank) {
  if (!glassByDeck.has(deck)) {
    const panels = []
    const glazing = deck.group.getObjectByName('Balustrades and glazing')
    glazing.updateWorldMatrix(true, true)
    glazing.traverse((mesh) => {
      if (!mesh.isInstancedMesh) return
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new T.Matrix4()
        mesh.getMatrixAt(i, matrix)
        matrix.premultiply(mesh.matrixWorld)
        const size = V().setFromMatrixScale(matrix)
        const center = V().setFromMatrixPosition(matrix)
        const axes = new T.Matrix3().setFromMatrix4(
          new T.Matrix4().extractRotation(matrix),
        )
        panels.push(new OBB(center, size.multiplyScalar(0.5), axes))
      }
    })
    glassByDeck.set(deck, panels)
  }
  const nearby = glassByDeck
    .get(deck)
    .filter(
      (b) =>
        b.center.distanceTo(bank.group.position) <
        bank.run + 3 + b.halfSize.length(),
    )
  const y = deck.group.position.y
  const rider = new OBB(V(), V(0.035, 0.095, 0.035))
  for (const up of [true, false]) {
    const count = Math.ceil(bank.run / 0.015)
    for (let i = 0; i <= count; i++) {
      const p = bank.point(up, (bank.run * i) / count)
      if (p.y > y + 0.3 || p.y + 0.19 < y - 0.104) continue
      rider.center.copy(p).y += 0.095
      const where = bank.group.name + ' at ' + p.toArray()
      assert(
        !nearby.some((panel) => panel.intersectsOBB(rider)),
        'glass across rider ' + where,
      )
      if (p.y < y - 0.09)
        assert(!deck.support(p.x, p.z), 'slab across rider ' + where)
    }
  }
}
world.slice('Roof')
const cutaways = checkCutaways(world)
let passes = 0
for (const label of cuts) {
  world.slice(label)
  for (const deck of world.decks.slice(0, 5)) if (deck) cutaways.check(deck)
  for (const link of links) {
    const bank = world.bankFor(link)
    const deck = world.decks[link.p.index]
    const y = deck?.group.position.y
    const inCut = y >= height(link.p.level) && y <= height(link.q.level)
    assert.equal(bank.group.visible, inCut, bank.group.name + ' on ' + label)
    if (!inCut || label !== levelName(deck.level)) continue
    near(bank.cutHeight.value, y, bank.group.name)
    rideClearance(deck, bank)
    if (y === height(link.p.level) || y === height(link.q.level)) continue
    passes++
    assert(!deck.mechanisms.includes(bank), 'false stop ' + deck.level)
    for (let i = 0; i <= 48; i++)
      for (const side of [-0.24, 0, 0.24]) {
        const p = bank.group.localToWorld(V(side, 0, (bank.run * i) / 48))
        assert(
          !deck.support(p.x, p.z) && !deck.clear(p.x, p.z),
          'through shaft sealed ' + deck.level + ' ' + p.toArray(),
        )
      }
  }
}
assert.equal(passes, 11)
cutaways.finish()
console.log(
  boxes.length,
  'escalator envelopes and',
  passes,
  'through cuts checked',
)

// Compare actual rendered panels against both sides of every through
// shaft with slab alongside it, including the pavement overlap at T4.
let guards = 0
for (const [level, holes] of Object.entries(layout.shafts)) {
  if (!holes.length) continue
  world.slice(levelName(level))
  const deck = world.decks.find((m) => m?.level === level)
  const panels = deck.group.getObjectByName('Balustrades and glazing')
  panels.updateWorldMatrix(true, true)
  for (const hole of holes)
    for (let i = 0; i < hole.length; i++) {
      const [x, z] = hole[i],
        [u, v] = hole.at(i - 1)
      const dir = V(z - v, 0, u - x).normalize()
      const count = Math.ceil(Math.hypot(x - u, z - v) / 0.05)
      for (let j = 0; j < count; j++) {
        const q = V(x, height(level) + 0.091, z).lerp(
          V(u, height(level) + 0.091, v),
          (j + 0.5) / count,
        )
        if (
          ![-0.04, 0.04].some((t) =>
            deck.support(q.x + t * dir.x, q.z + t * dir.z),
          )
        )
          continue
        const ray = new T.Raycaster(
          q.clone().addScaledVector(dir, -0.04),
          dir,
          0,
          0.08,
        )
        assert(
          ray.intersectObject(panels).length,
          'unguarded shaft ' + level + ' ' + q.toArray(),
        )
        guards++
      }
    }
}
assert(guards > 0)
console.log(guards, 'through shaft glass contacts')

// Check the world transforms and actual roof vertices, independently of
// the local offset formula. All cuts should expose the same garden.
world.slice('Roof')
const entrance = world.field.group.getObjectByName('T2 entrance glass')
assert.equal(entrance.children[0].count, 144)
for (const pane of entrance.children) {
  assert(!pane.castShadow && pane.material.transparent)
  assert(pane.material.opacity > 0 && pane.material.opacity < 1)
}
const outside = world.field.group.getObjectByName('Rain Vortex')
const roof = world.field.group.getObjectByName('Jewel gridshell')
function vertices(mesh) {
  mesh.updateWorldMatrix(true, false)
  const attr = mesh.geometry.attributes.position
  return Array.from({ length: attr.count }, (_, i) =>
    V().fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld),
  )
}
// Probe the two eaves of each rendered roof against the finished slab.
// Each section has 13 quads. The first eight form the barrel vault.
// The entrance overlaps Jewel, and the far end enters a wider concourse.
for (const [label, level, corners] of [
  [
    'T2 Link',
    't2.l3',
    [
      [8.92, -54.3],
      [7.76, -54.13],
      [2.23, -46.82],
      [3.07, -46.53],
      [2.25, -34.72],
    ],
  ],
  [
    'T3 Link',
    't3.l2',
    [
      [-19.38, -52.98],
      [-20.15, -53.43],
      [-19.94, -30.91],
    ],
  ],
]) {
  world.slice('Roof')
  const tube = world.field.group.getObjectByName(label)
  const points = vertices(tube)
  world.slice(levelName(level))
  const deck = world.decks.find((m) => m?.level === level)
  // L5 shows these decks through the cutaway stack. Check the exact
  // transition that exposed the mismatch, including transformed edges.
  world.slice('L5')
  assert(
    world.lower.some(({ model }) => model === deck),
    label + ' missing from L5',
  )
  assert(!tube.parent.visible, label + ' roof obscures L5')
  // Extract bottom edges of the actual slab fascia in world coordinates.
  const fascia = []
  const mesh = deck.mesh
  mesh.updateWorldMatrix(true, false)
  const attr = mesh.geometry.attributes.position
  const vertex = (i) =>
    V().fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld)
  const bottom = (p) =>
    Math.abs(
      p.y -
        height(level) -
        (level === 't3.l2' ? bridgeRise(p.x, p.z) : 0) +
        0.104,
    ) < 0.001
  for (let i = 0; i < attr.count; i += 3) {
    const a = vertex(i)
    if (!bottom(a)) continue
    const b = vertex(i + 1)
    if (bottom(b) && !bottom(vertex(i + 2)))
      fascia.push(new T.Line3(a.setY(0), b.setY(0)))
  }
  const eaves = []
  let checked = 0
  for (let i = 0; i < points.length; i += 13 * 6) {
    const a = points[i],
      b = points[i + 8 * 6]
    eaves.push(a, b)
    const mid = a.clone().lerp(b, 0.5)
    const { x, z } = mid
    if (
      level === 't2.l3'
        ? (x > 4.8 && z > -36) || (x < 6.15 && z < -54)
        : x > -15.4 || z > -30.4
    )
      continue
    const where = label + ' at ' + [x, z]
    assert(deck.clear(x, z), where + ' blocked')
    for (const edge of [a, b]) {
      const p = edge.clone().setY(0),
        closest = V()
      assert(
        fascia.some(
          (line) =>
            line.closestPointToPoint(p, true, closest).distanceTo(p) < 0.04,
        ),
        where + ' roof misses slab edge ' + [p.x, p.z],
      )
    }
    checked++
  }
  assert(checked > 120, label + ' missing span')
  for (const [x, z] of corners)
    assert(
      eaves.some((p) => Math.hypot(x - p.x, z - p.z) < 0.015),
      label + ' missing mitre ' + [x, z],
    )
  console.log(label, checked, 'roof sections checked against', level)
}
world.slice('Roof')
const seam = vertices(roof).filter((p) => Math.abs(p.y - 4.9) < 0.0001)
assert(seam.length >= 32)
function plants(root) {
  const result = []
  root.traverse((o) => {
    if (o.isInstancedMesh && o.geometry.type === 'DodecahedronGeometry')
      result.push(...o.instanceMatrix.array)
  })
  assert(result.length > 0)
  return result
}
const crownsAtRoof = plants(outside)
for (const level of ['Roof', ...levels[4]]) {
  world.slice(level === 'Roof' ? level : levelName(level))
  const deck = world.decks[4]
  const root = deck ? deck.waterfall : outside
  assert(
    root.visible && outside.visible === !deck,
    level + ' waterfall visibility',
  )
  const center = root.getWorldPosition(V())
  assert(
    center.distanceTo(V(-4.93, heights.L1, -59.57)) < 0.0001,
    level + ' waterfall axis',
  )
  // Exercise the real animation callbacks on each cut, including the
  // basement flow inside the transparent casing. Keep the structure visible.
  const water = root.getObjectByName('Falling water')
  assert(!root.getObjectByName('Vortex mist'))
  assert(water, level + ' missing cascade')
  const flow = vertices(water)
  const lower = level.includes('.b') ? height(level) : heights.B2
  near(Math.min(...flow.map((p) => p.y)), lower, level + ' flow below L1')
  if (!level.includes('.b')) {
    const pool = root.getObjectByName('Reflective Pool')
    assert(pool.geometry.parameters.innerRadius > 0.8)
    assert(flow.some((p) => p.y > heights.L1))
  }
  if (level.includes('.b')) assert.equal(root.userData.valleyShow, undefined)
  for (const [minute, running, show] of [
    [599, false, false],
    [600, true, false],
    [1169, true, false],
    ...[1170, 1200, 1260, 1320].flatMap((start) => [
      [start, true, true],
      [start + 3.49, true, true],
      [start + 3.5, start < 1320, false],
    ]),
    [0, false, false],
  ]) {
    if (deck) deck.update(0, minute)
    else world.field.update(0, minute)
    assert.equal(water.visible, running, level + ' flow ' + minute)
    assert(root.visible)
    if (level.includes('.b'))
      assert.equal(root.getObjectByName('Central cascade').visible, running)
    if (!level.includes('.b')) {
      assert.equal(root.userData.valleyShow.value, Number(show))
      assert.equal(root.getObjectByName('Oculus lights').visible, show)
      assert.equal(
        water.material.uniforms.show.value === 1,
        show,
        level + ' show ' + minute,
      )
    }
  }
  if (level.includes('.b')) {
    const shaft = root.getObjectByName('Water Skin shaft')
    assert(shaft.geometry.parameters.radius > 0.84)
    near(shaft.getWorldPosition(V()).y, height(level) + 0.018, level + ' shaft')
    const tube = root.children.find(
      (o) => o.geometry?.type === 'CylinderGeometry' && !o.isInstancedMesh,
    )
    const points = vertices(tube)
    const view = vortexView(level)
    near(
      view.label,
      Math.max(...points.map((p) => p.y)),
      level + ' marker above tube',
    )
    near(view.target, (height(level) + heights.L1) / 2, level + ' camera aim')
    for (const p of points)
      near(Math.hypot(p.x - center.x, p.z - center.z), 0.87, level + ' casing')
    near(
      Math.min(...points.map((p) => p.y)),
      height(level),
      level + ' tube bottom',
    )
    near(Math.max(...points.map((p) => p.y)), heights.L1, level + ' tube top')
  } else {
    const funnel = root.children.find(
      (o) =>
        o.geometry?.type === 'BufferGeometry' && o.isMesh && !o.isInstancedMesh,
    )
    const rim = vertices(funnel).filter((p) => Math.abs(p.y - 4.9) < 0.0001)
    for (const p of seam)
      assert(
        rim.some((q) => p.distanceTo(q) < 0.0001),
        level + ' open roof seam ' + p.toArray(),
      )
    assert.deepEqual(plants(root), crownsAtRoof, level + ' moving trees')
    for (const mesh of root.children)
      if (mesh.geometry?.type === 'DodecahedronGeometry') {
        const shader = { ...T.ShaderLib.standard, uniforms: {} }
        mesh.material.onBeforeCompile(shader)
        assert.equal(shader.uniforms.valleyShow, root.userData.valleyShow)
        assert(shader.fragmentShader.includes('.42,.4,.31'))
      }
  }
  if (!deck) continue
  for (let i = 0; i < 96; i++) {
    const a = (i * Math.PI) / 48
    const at = (r) => [center.x + r * Math.cos(a), center.z + r * Math.sin(a)]
    assert(!deck.clear(...at(0.84)), level + ' water accessible')
    if (level === 'jewel.l1') {
      assert(
        deck.clear(...at(1.18)) && deck.support(...at(1.18)),
        'pool path blocked ' + i,
      )
      if (Math.sin(a) < -0.35 && Math.abs(Math.cos(a)) > 0.35)
        for (const r of [1.55, 2.04, 2.53])
          assert(!deck.clear(...at(r)), 'walkable planter ' + i)
    } else if (level.startsWith('jewel.l'))
      assert(!deck.support(...at(2.15)), level + ' closed atrium')
  }
}
console.log('Jewel basement casing, pool path, garden and roof seam checked')
