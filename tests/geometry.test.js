import { checkCutaways } from './cutaway.js'
import { path as connectorPath, nearConnector } from '../src/connector.js'
import { bikePosition, circuit } from '../src/cyclists.js'
import { transit } from '../src/access.js'
import { porticos, t2Walk } from '../src/frontage.js'
import { publicBus } from '../src/concourse.js'
import outlines from '../data/outlines.json' with { type: 'json' }
import { vortexRim, vortexView } from '../src/vortex.js'
import { inside, interior } from '../src/inside.js'
import assert from 'node:assert/strict'
import { OBB } from 'three/addons/math/OBB.js'
import {
  pickScannerZone,
  openingHalf,
  BOARDING_DOOR_WIDTH,
} from '../src/gateway.js'
import { T, V, Kit } from '../src/kit.js'
import { bridge, bridgeShell, bridgeTones } from '../src/apron.js'
import { height, cuts } from '../src/campus.js'
import { sharedCampus } from './shared-world.js'
import { stairPairs, levels, levelName } from '../src/directory.js'
import { streetTrees, drawTree, nearTaxiway } from '../src/landscape.js'
import {
  gateHall,
  gatePortal,
  gateThroat,
  nearestTerminal,
  terminalFootprints,
} from '../src/airport.js'
import { drives } from '../src/basement.js'
import { onRoad } from '../src/roads.js'
import { heights } from '../src/grade.js'
import layout from '../data/layout.json' with { type: 'json' }
import bridgeData from '../data/bridges.json' with { type: 'json' }
import floors from '../data/floors.json' with { type: 'json' }
import map from '../data/geography.json' with { type: 'json' }

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
    style: {},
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
const world = sharedCampus()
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
      const baseEdges = deck.edges.filter((e) => e.kind === 'base')
      if (deck.level.includes('.b'))
        assert(
          baseEdges.length && baseEdges.every((e) => e.wallStyle === 'solid'),
          deck.level + ' underground exterior walls are not solid',
        )
      else
        assert(
          baseEdges.length &&
            baseEdges.every((e) =>
              (deck.level === 't1.l2'
                ? ['glass', 'balcony', 'open']
                : ['glass', 'balcony']
              ).includes(e.wallStyle),
            ),
          deck.level + ' exterior floor walls have no style',
        )
      if (deck.level === 't1.l2')
        assert(
          baseEdges.some((e) => e.wallStyle === 'open'),
          'T1 drop-off refuge has no open edge',
        )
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
    // The T1 drop-off road refuge is open pavement between the two lanes.
    // It must not have interior glass balustrades.
    const deck = world.decks[0]
    assert.equal(deck.level, 't1.l2')
    const guards = deck.group.getObjectByName('Balustrades and glazing')
    guards?.updateWorldMatrix(true, true)
    for (const mesh of guards?.children ?? []) {
      if (!mesh.isInstancedMesh) continue
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new T.Matrix4()
        mesh.getMatrixAt(i, matrix)
        matrix.premultiply(mesh.matrixWorld)
        const p = V().setFromMatrixPosition(matrix)
        assert(
          !(p.x > -16 && p.x < 7 && p.z > -71.1 && p.z < -68.4),
          'glass wall between T1 drop-off lanes at ' + p.x + ',' + p.z,
        )
      }
    }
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
  if (tree.kind !== 'palm')
    assert(
      ![...k.parts.keys()].some((g) => g.type === 'SphereGeometry'),
      'rounded understory cluster' + where,
    )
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
  assert(
    Math.hypot((x + 4.6) / 10.35, (z + 60.6) / 7.84) >=
      1 + tree.radius / 7.84 - 1e-9,
    'tree inside Jewel shell' + where,
  )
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
// Each opaque roof section has 11 strips. The first eight form the barrel
// vault, and the last three form the floor and its sills. The side glass
// strips sit between the eaves and the sills.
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
  const points = vertices(tube.getObjectByName(label + ' roof'))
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
  const bottom = (p) => Math.abs(p.y - height(level) + 0.104) < 0.001
  for (let i = 0; i < attr.count; i += 3) {
    const a = vertex(i)
    if (!bottom(a)) continue
    const b = vertex(i + 1)
    if (bottom(b) && !bottom(vertex(i + 2)))
      fascia.push(new T.Line3(a.setY(0), b.setY(0)))
  }
  const eaves = []
  let checked = 0
  for (let i = 0; i < points.length; i += 11 * 6) {
    const a = points[i],
      b = points[i + 47]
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
const seam = vertices(roof).filter(
  (p) =>
    Math.abs(p.y - 4.9) < 0.0001 &&
    Math.abs(
      Math.hypot(p.x - vortexRim.x, p.z - vortexRim.z) - vortexRim.radius,
    ) < 0.0001,
)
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

// Gate bridges come from the saved passenger-map tiles. Each root is the
// terminal-side endpoint and each bridge points away from the hall.
function nearestEdge(points, [x, z]) {
  let best = { distance: Infinity, ux: 0, uz: 0, px: 0, pz: 0 }
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i],
      [bx, bz] = points[(i + 1) % points.length],
      ex = bx - ax,
      ez = bz - az,
      len = Math.hypot(ex, ez) || 1,
      f = T.MathUtils.clamp(((x - ax) * ex + (z - az) * ez) / len ** 2, 0, 1),
      px = ax + f * ex,
      pz = az + f * ez,
      d = Math.hypot(x - px, z - pz)
    if (d < best.distance)
      best = { distance: d, ux: ex / len, uz: ez / len, px, pz }
  }
  return best
}
function pointSegmentDistance([x, z], [ax, az], [bx, bz]) {
  const ex = bx - ax,
    ez = bz - az,
    len = ex * ex + ez * ez || 1,
    f = T.MathUtils.clamp(((x - ax) * ex + (z - az) * ez) / len, 0, 1)
  return Math.hypot(x - ax - f * ex, z - az - f * ez)
}
const bridgeLevels = ['t1.l2', 't2.l2', 't3.l2']
let bridgeCount = 0
for (const level of bridgeLevels) {
  const bases = floors[level].areas
    .filter(([kind]) => kind === 'base')
    .map(([, points]) => points)
  for (const bridge of bridgeData[level]) {
    bridgeCount++
    assert(bridge.poly.length >= 3, level + ' bridge polygon')
    let onEdge = Infinity
    for (let i = 0; i < bridge.poly.length; i++)
      onEdge = Math.min(
        onEdge,
        pointSegmentDistance(
          bridge.root,
          bridge.poly[i],
          bridge.poly[(i + 1) % bridge.poly.length],
        ),
      )
    const snappedWall = Math.min(
      ...bases.map((points) => nearestEdge(points, bridge.root).distance),
    )
    assert(
      onEdge < 0.01 || snappedWall < 0.01,
      level + ' bridge root is not on its outline or mapped wall',
    )
    assert(
      bridge.width > 0.18 && bridge.width < 0.9,
      level + ' bridge lane width',
    )
    assert(
      Math.abs(Math.hypot(...bridge.tangent) - 1) < 0.002,
      level + ' bridge tangent is not unit length',
    )
    const [tx, tz] = bridge.tangent,
      nx = tz,
      nz = -tx,
      ox = bridge.tip[0] - bridge.root[0],
      oz = bridge.tip[1] - bridge.root[1]
    assert(nx * ox + nz * oz > 0.05, level + ' bridge points into the hall')
    const wall = bases
      .map((points) => nearestEdge(points, bridge.root))
      .sort((a, b) => a.distance - b.distance)[0]
    assert(
      Math.abs(tx * wall.ux + tz * wall.uz) > 0.999,
      level + ' bridge doorway does not align with the mapped wall',
    )
    const rootWall = Math.min(
        ...bases.map((points) => nearestEdge(points, bridge.root).distance),
      ),
      tipWall = Math.min(
        ...bases.map((points) => nearestEdge(points, bridge.tip).distance),
      )
    assert(
      rootWall < tipWall,
      level + ' bridge root is not the terminal-side endpoint',
    )
  }
}
assert.equal(bridgeCount, 89, 'saved passenger-map bridges')
// T4 has no mapped aerobridges. Its gates keep the wall-aligned fallback.
let covered = 0
for (const [ref, threshold] of Object.entries(layout.gates)) {
  if (gateHall(ref) !== 3) continue
  const base = floors['t4.l2'].areas
    .filter(([kind]) => kind === 'base')
    .map(([, points]) => nearestEdge(points, threshold))
    .sort((a, b) => a.distance - b.distance)[0]
  assert(base.distance < 0.01, ref + ' T4 threshold off floor wall')
  const portal = gatePortal(ref, threshold, V(-1, 0, 0))
  assert(
    Math.abs(portal.wall.ux * base.ux + portal.wall.uz * base.uz) > 0.999,
    ref + ' T4 doorway tangent does not follow floor wall',
  )
  assert(
    Math.abs(portal.nx * portal.wall.ux + portal.nz * portal.wall.uz) < 1e-6,
    ref + ' T4 doorway not square to floor wall',
  )
  const polygon = terminalFootprints[3]
  const wall = nearestEdge(polygon, threshold)
  if (
    inside(
      { p: polygon, l: -Infinity, r: Infinity, t: -Infinity, b: Infinity },
      threshold[0],
      threshold[1],
    )
  )
    continue
  if (!gateThroat(polygon, threshold)) {
    assert(wall.distance < 0.02, ref + ' missing T4 throat')
    covered++
  } else covered++
}
assert(covered > 0)
console.log(
  'Broadleaf crowns have no rounded understory,',
  bridgeCount,
  'mapped bridges follow the L2 wall and T4 uses',
  covered,
  'gate throats',
)
// Gate approaches must stay clear of partition glass and fitted rooms.
{
  const pointIn = (points, x, z) => {
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity
    for (const [px, pz] of points) {
      l = Math.min(l, px)
      r = Math.max(r, px)
      t = Math.min(t, pz)
      b = Math.max(b, pz)
    }
    return inside({ p: points, l, r, t, b }, x, z)
  }
  const approaches = []
  for (const level of bridgeLevels) {
    const bases = floors[level].areas
      .filter(([kind]) => kind === 'base')
      .map(([, points]) => points)
    for (const bridge of bridgeData[level]) {
      const [gx, gz] = bridge.root,
        [ux, uz] = bridge.tangent
      approaches.push({
        x: gx,
        z: gz,
        ux,
        uz,
        nx: -uz,
        nz: ux,
        half: Math.max(0.22, bridge.width / 2 + 0.04),
        inner: Math.max(
          0.1,
          openingHalf(bridge.doorWidth ?? BOARDING_DOOR_WIDTH) - 0.02,
        ),
      })
    }
  }
  for (const [ref, gate] of Object.entries(layout.gates)) {
    if (gateHall(ref) !== 3) continue
    const [gx, gz, ux, uz] = gate,
      bases = floors['t4.l2'].areas
        .filter(([kind]) => kind === 'base')
        .map(([, points]) => points)
    let nx = uz,
      nz = -ux
    if (
      !bases.some((points) => pointIn(points, gx + nx * 0.08, gz + nz * 0.08))
    ) {
      nx = -nx
      nz = -nz
    }
    approaches.push({
      x: gx,
      z: gz,
      ux,
      uz,
      nx,
      nz,
      half: 0.36,
      inner: Math.max(0.1, openingHalf(BOARDING_DOOR_WIDTH) - 0.07),
    })
  }
  const blockers = new Set([0x438997, 0xe1f3f1])
  world.slice('L2')
  world.group.updateMatrixWorld(true)
  const color = new T.Color(),
    local = new T.Matrix4(),
    worldMatrix = new T.Matrix4(),
    hits = []
  let checked = 0
  world.group.traverse((mesh) => {
    if (!mesh.isInstancedMesh || !mesh.instanceColor) return
    for (let p = mesh; p; p = p.parent) if (!p.visible) return
    const box = new T.Box3().setFromBufferAttribute(
      mesh.geometry.attributes.position,
    )
    if (box.isEmpty()) return
    for (let i = 0; i < mesh.count; i++) {
      mesh.getColorAt(i, color)
      if (!blockers.has(color.getHex())) continue
      checked++
      mesh.getMatrixAt(i, local)
      worldMatrix.multiplyMatrices(mesh.matrixWorld, local)
      const points = [
        [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2],
        [box.min.x, box.min.z],
        [box.max.x, box.min.z],
        [box.min.x, box.max.z],
        [box.max.x, box.max.z],
      ]
      for (const [lx, lz] of points) {
        const v = new T.Vector3(lx, 0, lz).applyMatrix4(worldMatrix),
          p = approaches.find((a) => {
            const dx = v.x - a.x,
              dz = v.z - a.z,
              depth = dx * a.nx + dz * a.nz
            return (
              depth > 0 &&
              depth < 0.75 &&
              Math.abs(dx * a.ux + dz * a.uz) < a.half
            )
          })
        if (p) {
          hits.push({ x: v.x, z: v.z, color: color.getHexString() })
          break
        }
      }
    }
  })
  assert(checked > 100, 'interior blocking structures checked')
  assert.equal(hits.length, 0, 'gate approach blocked: ' + JSON.stringify(hits))
  const glassColors = new Set([
      0x75bed0, 0x648797, 0xdbf6fd, 0x426379, 0x5395b1,
    ]),
    glassHits = []
  let glassChecked = 0
  world.group.traverse((mesh) => {
    if (!mesh.isInstancedMesh || !mesh.instanceColor) return
    for (let p = mesh; p; p = p.parent) if (!p.visible) return
    const box = new T.Box3().setFromBufferAttribute(
      mesh.geometry.attributes.position,
    )
    if (box.isEmpty()) return
    for (let i = 0; i < mesh.count; i++) {
      mesh.getColorAt(i, color)
      if (!glassColors.has(color.getHex())) continue
      glassChecked++
      mesh.getMatrixAt(i, local)
      worldMatrix.multiplyMatrices(mesh.matrixWorld, local)
      const e = worldMatrix.elements,
        xLen = Math.hypot(e[0], e[1], e[2]),
        zLen = Math.hypot(e[8], e[9], e[10]),
        dirX = xLen > zLen ? e[0] / xLen : e[8] / zLen,
        dirZ = xLen > zLen ? e[2] / xLen : e[10] / zLen,
        points = [
          [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2],
          [box.min.x, box.min.z],
          [box.max.x, box.min.z],
          [box.min.x, box.max.z],
          [box.max.x, box.max.z],
        ]
      for (const [lx, lz] of points) {
        const v = new T.Vector3(lx, 0, lz).applyMatrix4(worldMatrix),
          p = approaches.find((a) => {
            const dx = v.x - a.x,
              dz = v.z - a.z,
              depth = dx * a.nx + dz * a.nz,
              along = Math.abs(dirX * a.nx + dirZ * a.nz)
            return (
              along < 0.65 &&
              depth > 0 &&
              depth < 0.35 &&
              Math.abs(dx * a.ux + dz * a.uz) < a.inner
            )
          })
        if (p) {
          glassHits.push({ x: v.x, z: v.z, color: color.getHexString() })
          break
        }
      }
    }
  })
  assert(glassChecked > 100, 'gate partition glass checked')
  assert.equal(
    glassHits.length,
    0,
    'gate passage blocked by glass: ' + JSON.stringify(glassHits),
  )
  {
    const model = world.decks.find((m) => m?.level === 't2.l2')
    for (const index of [28, 29]) {
      const bridge = bridgeData['t2.l2'][index],
        frame = openingHalf(bridge.doorWidth ?? BOARDING_DOOR_WIDTH),
        [gx, gz] = bridge.root,
        [ux, uz] = bridge.tangent,
        nx = -uz,
        nz = ux
      if (index === 28)
        assert(
          !model.lounge.panels.some((p) => {
            const dx = p.dx * p.r,
              dz = p.dz * p.r,
              samples = Math.max(2, Math.ceil((2 * p.r) / 0.03))
            for (let i = 0; i <= samples; i++) {
              const t = i / samples,
                x = p.x - dx + 2 * dx * t - gx,
                z = p.z - dz + 2 * dz * t - gz,
                depth = x * nx + z * nz,
                lateral = x * ux + z * uz
              if (
                depth >= 0 &&
                depth < 0.35 &&
                Math.abs(lateral) < frame - 0.002
              )
                return true
            }
            return false
          }),
          'T2 F37 glass wall enters the boarding doorway',
        )
      else
        assert(
          (layout.gateWalls?.['t2.l2']?.['230'] || []).length > 0,
          'T2 F42 blocking wall is not trimmed',
        )
    }
  }
  world.slice('Roof')
  console.log('Gate passages are clear of partition glass and fitted rooms')
}

// Every mapped bridge door must open onto clear floor, reach a screening
// door without crossing glass, and leave no second copy of shared glazing.
{
  const models = {
    't1.l2': interior(0, 't1.l2'),
    't2.l2': interior(1, 't2.l2'),
    't3.l2': interior(2, 't3.l2'),
  }
  const pointInRoom = (points, x, z) => {
    let insideNow = false
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, zi] = points[i],
        [xj, zj] = points[j]
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
        insideNow = !insideNow
    }
    return insideNow
  }
  const insideZone = (p, x, z) => {
    let yes = false
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, zi] = p[i],
        [xj, zj] = p[j]
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
        yes = !yes
    }
    return yes
  }
  const nearSegment = (x, z, ax, az, bx, bz) => {
    const ex = bx - ax,
      ez = bz - az,
      len = ex * ex + ez * ez || 1,
      t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len))
    return Math.hypot(x - ax - t * ex, z - az - t * ez)
  }
  const edgeDistance = (points, x, z) => {
    let best = Infinity
    for (let i = 0; i < points.length; i++) {
      const [ax, az] = points[i],
        [bx, bz] = points[(i + 1) % points.length]
      best = Math.min(best, nearSegment(x, z, ax, az, bx, bz))
    }
    return best
  }
  let checked = 0
  for (const [level, terminal, hall] of [
    ['t1.l2', 'T1', 0],
    ['t2.l2', 'T2', 1],
    ['t3.l2', 'T3', 2],
  ]) {
    const model = models[level],
      doors = model.lounge.doors,
      panels = model.lounge.panels
    // Holdroom glass must not cut through a lift car or its roof.
    for (const lift of model.points.filter((p) => p.kind === 'lift'))
      for (const panel of panels) {
        const dx = panel.dx * panel.r,
          dz = panel.dz * panel.r,
          ax = panel.x - dx,
          az = panel.z - dz,
          ex = 2 * dx,
          ez = 2 * dz
        let t0 = 0,
          t1 = 1,
          hit = true
        for (const [start, delta, min, max] of [
          [ax, ex, lift.x - 0.25, lift.x + 0.25],
          [az, ez, lift.z - 0.255, lift.z + 0.255],
        ]) {
          if (Math.abs(delta) < 1e-9) {
            if (start < min || start > max) hit = false
            continue
          }
          const u = (min - start) / delta,
            v = (max - start) / delta
          t0 = Math.max(t0, Math.min(u, v))
          t1 = Math.min(t1, Math.max(u, v))
        }
        assert(
          !hit || t0 > t1,
          level + ' holdroom glass cuts a lift at ' + panel.x + ',' + panel.z,
        )
      }
    if (level === 't3.l2')
      for (const door of doors) {
        const zone = door.zone || door.room.scanner || door.room.scannerZone
        if (!zone) continue
        const gap = edgeDistance(zone.p, door.x, door.z)
        assert(
          gap < 0.6 || insideZone(zone.p, door.x, door.z),
          'T3 screening door sits away from its checkpoint zone',
        )
      }
    // Shared holdroom glass keeps both gate desks reachable from each bridge
    // and gives every checkpoint zone its own entrance.
    {
      const rooms = [...new Set(doors.map((d) => d.room))],
        securityZones = floors[level].areas
          .filter(([k]) => k === 'security')
          .map(([, p]) => p),
        rawPolys = (room) =>
          (room.members ?? [room.sourceIndex]).map(
            (i) => floors[level].areas[i][1],
          ),
        polyGap = (a, b) => {
          let gap = Infinity
          for (const [x, z] of b) gap = Math.min(gap, edgeDistance(a, x, z))
          for (const [x, z] of a) gap = Math.min(gap, edgeDistance(b, x, z))
          return gap
        },
        cleanRing = (p) => {
          const q = []
          for (const pt of p)
            if (
              !q.length ||
              Math.hypot(pt[0] - q.at(-1)[0], pt[1] - q.at(-1)[1]) > 1e-4
            )
              q.push(pt)
          if (
            q.length > 1 &&
            Math.hypot(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]) < 1e-4
          )
            q.pop()
          return q
        },
        cross = (a, b, c) =>
          (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
        hits = (a, b, c, d) =>
          (Math.sign(cross(a, b, c)) !== Math.sign(cross(a, b, d)) &&
            Math.sign(cross(c, d, a)) !== Math.sign(cross(c, d, b))) ||
          (Math.abs(cross(a, b, c)) < 1e-9 &&
            Math.min(a[0], b[0]) - 1e-6 <= c[0] &&
            c[0] <= Math.max(a[0], b[0]) + 1e-6 &&
            Math.min(a[1], b[1]) - 1e-6 <= c[1] &&
            c[1] <= Math.max(a[1], b[1]) + 1e-6) ||
          (Math.abs(cross(a, b, d)) < 1e-9 &&
            Math.min(a[0], b[0]) - 1e-6 <= d[0] &&
            d[0] <= Math.max(a[0], b[0]) + 1e-6 &&
            Math.min(a[1], b[1]) - 1e-6 <= d[1] &&
            d[1] <= Math.max(a[1], b[1]) + 1e-6) ||
          (Math.abs(cross(c, d, a)) < 1e-9 &&
            Math.min(c[0], d[0]) - 1e-6 <= a[0] &&
            a[0] <= Math.max(c[0], d[0]) + 1e-6 &&
            Math.min(c[1], d[1]) - 1e-6 <= a[1] &&
            a[1] <= Math.max(c[1], d[1]) + 1e-6) ||
          (Math.abs(cross(c, d, b)) < 1e-9 &&
            Math.min(c[0], d[0]) - 1e-6 <= b[0] &&
            b[0] <= Math.max(c[0], d[0]) + 1e-6 &&
            Math.min(c[1], d[1]) - 1e-6 <= b[1] &&
            b[1] <= Math.max(c[1], d[1]) + 1e-6),
        simple = (p) => {
          const ring = cleanRing(p),
            n = ring.length
          for (let i = 0; i < n; i++) {
            const a = ring[i],
              b = ring[(i + 1) % n]
            if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) return false
            for (let j = i + 2; j < n; j++) {
              if (i === 0 && j === n - 1) continue
              if (hits(a, b, ring[j], ring[(j + 1) % n])) return false
            }
          }
          return true
        },
        ownedMap = new Map(rooms.map((room) => [room, []]))
      for (const b of bridgeData[level]) {
        let best = null,
          bestGap = 0.35
        for (const room of rooms) {
          const gap = Math.min(
            ...rawPolys(room).map((p) => edgeDistance(p, b.root[0], b.root[1])),
          )
          if (gap < bestGap) {
            bestGap = gap
            best = room
          }
        }
        if (best) ownedMap.get(best).push(b)
      }
      for (const room of rooms) {
        const labels = model.gates.filter(
            (p) =>
              p.title?.startsWith('Gate ') && pointInRoom(room.p, p.x, p.z),
          ),
          owned = ownedMap.get(room) || [],
          zones = room.scanners ?? (room.scannerZone ? [room.scannerZone] : [])
        assert(
          simple(room.p),
          level +
            ' holdroom glass outline touches itself for ' +
            labels.map((p) => p.title).join(','),
        )
        const connected = bridgeData[level].some((bridge) =>
          rawPolys(room).some(
            (p) =>
              pointInRoom(p, bridge.root[0], bridge.root[1]) ||
              edgeDistance(p, bridge.root[0], bridge.root[1]) <= 0.05,
          ),
        )
        assert(
          room.open ? !connected : connected,
          level +
            ' holding area connection mismatch for ' +
            labels.map((p) => p.title).join(','),
        )
        if (
          !room.open &&
          Array.isArray(room.scanners) &&
          !room.scanners.length
        ) {
          const ownRoots = bridgeData[level]
              .map((b) => b.root)
              .filter(([x, z]) =>
                rawPolys(room).some(
                  (p) => pointInRoom(p, x, z) || edgeDistance(p, x, z) <= 0.05,
                ),
              ),
            points = room.p
          let far = -1,
            index = -1
          for (let i = 0; i < points.length; i++) {
            const d = Math.min(
              ...ownRoots.map(([x, z]) =>
                Math.hypot(points[i][0] - x, points[i][1] - z),
              ),
            )
            if (d > far) {
              far = d
              index = i
            }
          }
          const n = points.length,
            edges = [
              [points[(index - 1 + n) % n], points[index]],
              [points[index], points[(index + 1) % n]],
            ]
          assert(
            !panels.some((panel) =>
              edges.some(
                ([a, b]) =>
                  nearSegment(panel.x, panel.z, a[0], a[1], b[0], b[1]) < 0.06,
              ),
            ),
            level +
              ' no-screening holding area has glass on the far side: ' +
              labels.map((p) => p.title).join(','),
          )
        }
        if (level === 't2.l2') {
          const titles = labels.map((p) => p.title)
          if (titles.some((title) => /^Gate F\d/.test(title))) {
            assert(
              owned.length >= 1,
              'T2 F holding area has no boarding door: ' + titles.join(','),
            )
            assert(
              (room.scanners || []).length >= 1,
              'T2 F holding area has no screening area: ' + titles.join(','),
            )
            for (const zone of room.scanners)
              assert(
                Math.min(
                  ...owned.map((b) =>
                    edgeDistance(zone.p, b.root[0], b.root[1]),
                  ),
                ) >= 0.7,
                'T2 F holding area owns a screening area near its boarding door: ' +
                  titles.join(','),
              )
          }
          if (titles.includes('Gate F58') || titles.includes('Gate F59'))
            assert(
              !(titles.includes('Gate F58') && titles.includes('Gate F59')),
              'T2 F58 and F59 share one holding area',
            )
          if (titles.includes('Gate F58')) {
            assert(
              securityZones.some((p) => pointInRoom(p, 15.16, 48.89)),
              'T2 F58 screening area is missing',
            )
            assert(
              panels.some((p) => {
                const dx = p.dx * p.r,
                  dz = p.dz * p.r
                return (
                  nearSegment(
                    15.5,
                    48.28,
                    p.x - dx,
                    p.z - dz,
                    p.x + dx,
                    p.z + dz,
                  ) < 0.05
                )
              }),
              'T2 F58 holding area has no glass wall before the screening area',
            )
          }
        }
        for (const zone of securityZones) {
          if (polyGap(room.p, zone) > 0.1) continue
          const glass = panels.some((p) => {
            const dx = p.dx * p.r,
              dz = p.dz * p.r,
              n = Math.max(2, Math.ceil((2 * p.r) / 0.03))
            for (let i = 0; i <= n; i++) {
              const t = i / n,
                x = p.x - dx + 2 * dx * t,
                z = p.z - dz + 2 * dz * t
              if (pointInRoom(zone, x, z) && edgeDistance(zone, x, z) > 0.08)
                return true
            }
            return false
          })
          assert(
            !glass,
            level +
              ' glass wall crosses screening area for ' +
              labels.map((p) => p.title).join(','),
          )
        }
        for (const zone of zones) {
          const glass = panels.some((p) => {
            const dx = p.dx * p.r,
              dz = p.dz * p.r,
              n = Math.max(2, Math.ceil((2 * p.r) / 0.03))
            for (let i = 0; i <= n; i++) {
              const t = i / n,
                x = p.x - dx + 2 * dx * t,
                z = p.z - dz + 2 * dz * t
              if (
                pointInRoom(zone.p, x, z) &&
                edgeDistance(zone.p, x, z) > 0.03
              )
                return true
            }
            return false
          })
          assert(
            !glass,
            level +
              ' glass wall remains around an owned screening area for ' +
              labels.map((p) => p.title).join(','),
          )
        }
        if (level === 't3.l2' && labels.some((p) => p.title === 'Gate A15')) {
          for (const t of [0.2, 0.4, 0.6, 0.8]) {
            const x = -31.09 + (-29.72 + 31.09) * t,
              z = 74.38 + (73.8 - 74.38) * t
            assert(
              panels.some((p) => {
                const dx = p.dx * p.r,
                  dz = p.dz * p.r
                return (
                  nearSegment(x, z, p.x - dx, p.z - dz, p.x + dx, p.z + dz) <
                  0.04
                )
              }),
              'T3 A15 side glass wall has a gap at ' + t,
            )
          }
        }
        if (room.scanners?.length) {
          const roomDoors = doors.filter((d) => d.room === room)
          assert.equal(
            roomDoors.length,
            room.scanners.length,
            level + ' shared holdroom lacks a door per checkpoint',
          )
          for (const door of roomDoors) {
            assert(
              door.zone && room.scanners.includes(door.zone),
              level + ' shared door has no matching checkpoint',
            )
            assert(
              edgeDistance(door.zone.p, door.x, door.z) < 1 ||
                insideZone(door.zone.p, door.x, door.z),
              level + ' shared door sits away from its checkpoint',
            )
          }
        } else if (room.scannerZone) {
          const points = labels.length
              ? labels.map((p) => [p.x, p.z])
              : [[room.x, room.z]],
            zones = floors[level].areas
              .filter(([k]) => k === 'security')
              .map(([, p]) => p),
            expected = pickScannerZone(room.p, zones, points)
          assert(expected >= 0, level + ' gate room has no checkpoint zone')
          assert.deepEqual(
            room.scannerZone.p,
            zones[expected],
            level +
              ' gate room ' +
              labels.map((p) => p.title).join(',') +
              ' chose the wrong checkpoint zone',
          )
          for (const door of doors.filter((d) => d.room === room)) {
            assert.equal(
              door.zone,
              room.scannerZone,
              level + ' screening door has the wrong checkpoint zone',
            )
            if (pointInRoom(room.p, room.scannerZone.x, room.scannerZone.z))
              assert(
                edgeDistance(room.scannerZone.p, door.x, door.z) < 0.6 ||
                  insideZone(room.scannerZone.p, door.x, door.z),
                level +
                  ' screening door sits far from its checkpoint: ' +
                  door.x +
                  ',' +
                  door.z,
              )
          }
        }
        if (!labels.length) continue
        assert(
          owned.length <= labels.length,
          level +
            ' holdroom glass has more bridge doors than gates: ' +
            labels.map((p) => p.title).join(','),
        )
        if (owned.length) continue
        for (const other of rooms) {
          if (other === room || polyGap(room.p, other.p) > 0.06) continue
          for (const b of ownedMap.get(other) || [])
            if (
              edgeDistance(room.p, b.root[0], b.root[1]) < 2 ||
              Math.min(
                ...rawPolys(room).map((p) =>
                  edgeDistance(p, b.root[0], b.root[1]),
                ),
              ) < 2
            )
              assert.fail(
                level +
                  ' glass divider separates ' +
                  labels.map((p) => p.title).join(',') +
                  ' from bridge ' +
                  b.root.join(','),
              )
        }
      }
    }
    // Adjacent rooms share one partition, never two parallel copies.
    for (let i = 0; i < panels.length; i++) {
      const a = panels[i],
        adx = a.dx * a.r,
        adz = a.dz * a.r,
        a0 = [a.x - adx, a.z - adz],
        a1 = [a.x + adx, a.z + adz]
      for (let j = i + 1; j < panels.length; j++) {
        const b = panels[j]
        if (Math.abs(a.dx * b.dx + a.dz * b.dz) < 0.995) continue
        if (Math.abs((b.x - a.x) * a.dz - (b.z - a.z) * a.dx) > 0.035) continue
        const proj = (x, z) => (x - a.x) * a.dx + (z - a.z) * a.dz
        const lo = Math.max(
            -a.r,
            Math.min(
              proj(b.x - b.dx * b.r, b.z - b.dz * b.r),
              proj(b.x + b.dx * b.r, b.z + b.dz * b.r),
            ),
          ),
          hi = Math.min(
            a.r,
            Math.max(
              proj(b.x - b.dx * b.r, b.z - b.dz * b.r),
              proj(b.x + b.dx * b.r, b.z + b.dz * b.r),
            ),
          )
        assert(
          hi - lo < 0.08,
          level + ' double glass wall at ' + a.x + ',' + a.z,
        )
      }
      assert(a0 && a1)
    }
    for (const [i, bridge] of bridgeData[level].entries()) {
      const id = terminal + '-' + String(i).padStart(2, '0'),
        [gx, gz] = bridge.root,
        [ux, uz] = bridge.tangent,
        nx = -uz,
        nz = ux,
        start = [gx + nx * 0.16, gz + nz * 0.16]
      if (terminal === 'T2' && gz > 0) {
        const holdroomGap = Math.min(
          ...floors[level].areas
            .filter(([kind]) => kind === 'gate')
            .map(([, p]) => edgeDistance(p, gx, gz)),
        )
        if (holdroomGap < 0.4)
          assert(
            holdroomGap < 0.05,
            id + ' bridge door is off the holdroom wall',
          )
        assert(
          !floors[level].areas
            .filter(([kind]) => kind === 'security')
            .some(
              ([, p]) =>
                insideZone(p, gx, gz) || edgeDistance(p, gx, gz) < 0.05,
            ),
          id + ' bridge door sits on a screening area',
        )
      }
      let door = null,
        best = Infinity,
        bestDistance = Infinity
      for (const candidate of doors) {
        const raw = (
            candidate.room.members ?? [candidate.room.sourceIndex]
          ).map((i) => floors[level].areas[i][1]),
          gap = Math.min(...raw.map((p) => edgeDistance(p, gx, gz))),
          distance = Math.hypot(candidate.x - gx, candidate.z - gz)
        if (
          gap < 0.35 &&
          (best === Infinity ||
            gap < best - 1e-6 ||
            (Math.abs(gap - best) <= 1e-6 && distance < bestDistance))
        ) {
          best = gap
          bestDistance = distance
          door = candidate
        }
      }
      if (!door)
        for (const candidate of doors) {
          const distance = edgeDistance(candidate.room.p, gx, gz)
          if (distance < best) {
            best = distance
            door = candidate
          }
        }
      assert(door, id + ' has no screening door')
      assert(
        Math.hypot(door.x - gx, door.z - gz) >= 0.7,
        id + ' screening door has no passage',
      )
      // Keep the bridge doorway clear of holdroom glass.
      {
        const frame = openingHalf(bridge.doorWidth ?? BOARDING_DOOR_WIDTH)
        const blocked = panels.some((p) => {
          const dx = p.dx * p.r,
            dz = p.dz * p.r,
            n = Math.max(2, Math.ceil((2 * p.r) / 0.03))
          for (let i = 0; i <= n; i++) {
            const t = i / n,
              x = p.x - dx + 2 * dx * t,
              z = p.z - dz + 2 * dz * t,
              px = x - gx,
              pz = z - gz,
              depth = px * nx + pz * nz,
              lateral = px * ux + pz * uz
            if (
              depth > -0.055 &&
              depth < 0.39 &&
              Math.abs(lateral) < frame - 0.002
            )
              return true
          }
          return false
        })
        assert(!blocked, id + ' doorway crosses holdroom glass')
      }
      // Near each bridge door the holdroom glass must stay closed except
      // for the doorway opening, the clear lane behind the frame, lifts and
      // screening zones.
      {
        const room = door.room.p,
          frame = openingHalf(bridge.doorWidth ?? BOARDING_DOOR_WIDTH),
          lifts = model.points.filter((p) => p.kind === 'lift'),
          checkpoints = floors[level].areas
            .filter(([k]) => k === 'security')
            .map(([, p]) => p),
          facade = floors[level].areas
            .filter(([k]) => k === 'base')
            .map(([, p]) => p)
        let run = 0,
          worst = 0
        for (let i = 0; i < room.length; i++) {
          const [ax, az] = room[i],
            [bx, bz] = room[(i + 1) % room.length],
            len = Math.hypot(bx - ax, bz - az),
            steps = Math.max(1, Math.ceil(len / 0.04))
          for (let j = 0; j < steps; j++) {
            const t = (j + 0.5) / steps,
              x = ax + (bx - ax) * t,
              z = az + (bz - az) * t
            const dx = x - gx,
              dz = z - gz,
              depth = dx * nx + dz * nz
            if (Math.hypot(x - gx, z - gz) > 1.2 || depth > 0.5) {
              run = 0
              continue
            }
            const lateral = dx * ux + dz * uz,
              doorway =
                depth > -0.06 && depth < 0.39 && Math.abs(lateral) < frame,
              lift = lifts.some(
                (p) => Math.abs(x - p.x) < 0.271 && Math.abs(z - p.z) < 0.276,
              ),
              checkpoint = checkpoints.some(
                (p) => pointInRoom(p, x, z) || edgeDistance(p, x, z) < 0.07,
              ),
              exterior = facade.some((p) => edgeDistance(p, x, z) < 0.06)
            const panel = panels.some((p) => {
              const px = p.dx * p.r,
                pz = p.dz * p.r
              return (
                nearSegment(x, z, p.x - px, p.z - pz, p.x + px, p.z + pz) <
                0.035
              )
            })
            const screenDoor = doors.some(
              (q) => Math.hypot(q.x - x, q.z - z) < 0.3,
            )
            if (
              panel ||
              doorway ||
              lift ||
              screenDoor ||
              checkpoint ||
              exterior
            )
              run = 0
            else worst = Math.max(worst, ++run * 0.04)
          }
        }
        if (!door.room.open)
          assert(worst <= 0.09, id + ' has an open gap beside the bridge door')
      }
      if (id === 'T3-01') {
        const side = panels.some((p) => {
          const dx = p.dx * p.r,
            dz = p.dz * p.r
          for (const t of [0.25, 0.5, 0.75]) {
            const sx = gx + nx * 0.6 + ux * 0.2,
              sz = gz + nz * 0.6 + uz * 0.2
            if (
              nearSegment(sx, sz, p.x - dx, p.z - dz, p.x + dx, p.z + dz) < 0.06
            )
              return true
          }
          return false
        })
        assert(side, id + ' side glass wall is missing')
      }
      if (id === 'T3-04' || id === 'T3-05') {
        const blocked = panels.some((p) => {
          const dx = p.dx * p.r,
            dz = p.dz * p.r
          if (Math.hypot(p.x - gx, p.z - gz) > 3) return false
          for (const t of [0, 0.25, 0.5, 0.75, 1]) {
            const px = p.x - dx + 2 * dx * t - gx,
              pz = p.z - dz + 2 * dz * t - gz,
              depth = px * nx + pz * nz,
              lateral = px * ux + pz * uz
            if (
              depth > 0.35 &&
              depth < 0.9 &&
              Math.abs(lateral) < bridge.width / 2 - 0.02
            )
              return true
          }
          return false
        })
        assert(!blocked, id + ' doorway crosses holdroom glass')
      }
      assert(
        model.support(...start) && model.clear(...start),
        id + ' bridge doorway is blocked',
      )
      const minx = Math.min(start[0], door.x) - 3,
        maxx = Math.max(start[0], door.x) + 3,
        minz = Math.min(start[1], door.z) - 3,
        maxz = Math.max(start[1], door.z) + 3,
        step = 0.06,
        W = Math.ceil((maxx - minx) / step) + 1,
        H = Math.ceil((maxz - minz) / step) + 1,
        seen = new Uint8Array(W * H),
        index = (x, z) => z * W + x,
        walls = []
      for (const p of panels) {
        const dx = p.dx * p.r,
          dz = p.dz * p.r
        if (Math.hypot(p.x - gx, p.z - gz) < 5)
          walls.push([p.x - dx, p.z - dz, p.x + dx, p.z + dz])
      }
      const ok = (x, z) => {
        const wx = minx + x * step,
          wz = minz + z * step
        if (Math.hypot(wx - door.x, wz - door.z) < 0.28) return true
        if (!model.support(wx, wz) || !model.clear(wx, wz)) return false
        return !walls.some((w) => nearSegment(wx, wz, ...w) < 0.032)
      }
      const sx = Math.round((start[0] - minx) / step),
        sz = Math.round((start[1] - minz) / step),
        dx = Math.round((door.x - minx) / step),
        dz = Math.round((door.z - minz) / step),
        queue = [[sx, sz]]
      seen[index(sx, sz)] = 1
      let head = 0,
        found = false
      while (head < queue.length) {
        const [x, z] = queue[head++]
        if (Math.hypot(x - dx, z - dz) <= 2) {
          found = true
          break
        }
        for (const [ox, oz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const cx = x + ox,
            cz = z + oz
          if (cx < 0 || cz < 0 || cx >= W || cz >= H || seen[index(cx, cz)])
            continue
          const wx = minx + cx * step,
            wz = minz + cz * step
          if (Math.hypot(wx - door.x, wz - door.z) < 0.22 || ok(cx, cz)) {
            seen[index(cx, cz)] = 1
            queue.push([cx, cz])
          }
        }
      }
      assert(found, id + ' has no open path to its screening door')
      checked++
    }
    // The rendered terminal shell must not cut through any bridge doorway.
    const shell = world.field.shells[hall]
    shell.updateWorldMatrix(true, true)
    const ray = new T.Raycaster()
    for (const bridge of bridgeData[level]) {
      const [gx, gz] = bridge.root,
        [ux, uz] = bridge.tangent,
        nx = -uz,
        nz = ux,
        half = openingHalf(bridge.doorWidth ?? BOARDING_DOOR_WIDTH)
      for (const lateral of [-half * 0.7, 0, half * 0.7]) {
        ray.set(
          new T.Vector3(
            gx - nx * 0.35 + ux * lateral,
            1.25,
            gz - nz * 0.35 + uz * lateral,
          ),
          new T.Vector3(nx, 0, nz).normalize(),
        )
        ray.far = 1.2
        const wallHit = ray
          .intersectObject(shell, true)
          .some(
            (hit) =>
              !hit.object.material?.transparent &&
              hit.object.material?.emissive?.getHex() !== 0xc4b9a6,
          )
        assert(!wallHit, level + ' terminal shell blocks a bridge door')
      }
    }
  }
  assert.equal(checked, 89, 'mapped gate passages checked')
  console.log(
    'Mapped bridge doors open to screening entries with single glazing',
  )
}

// The aircraft end of every boarding bridge is opaque cladding. The terminal
// side keeps the translucent shell. The telescoping arm is opaque too.
{
  const matrix = new T.Matrix4(),
    point = new T.Vector3(),
    ids = ['t1.l2', 't2.l2', 't3.l2']
  const spine = (bridge, p) => {
    const [rx, rz] = bridge.root,
      [tx, tz] = bridge.tip,
      vx = tx - rx,
      vz = tz - rz,
      len = Math.hypot(vx, vz) || 1,
      raw = ((p.x - rx) * vx + (p.z - rz) * vz) / (len * len),
      t = Math.max(0, Math.min(1, raw))
    return { t, d: Math.hypot(p.x - (rx + vx * t), p.z - (rz + vz * t)) }
  }
  let glassDecks = 0,
    cladDecks = 0,
    mappedGlass = 0,
    mappedClad = 0
  for (const [hall, connector] of world.field.connectors.entries()) {
    const list = bridgeData[ids[hall]] || []
    connector.updateMatrixWorld(true)
    const decks = { glass: [], clad: [] }
    connector.traverse((mesh) => {
      if (!mesh.isInstancedMesh || mesh.geometry.name !== 'BridgeDeckGeometry')
        return
      const tint = mesh.material?.emissive?.getHex(),
        key =
          tint === bridgeTones.shellEmission
            ? 'glass'
            : tint === bridgeTones.cladEmission
              ? 'clad'
              : ''
      if (!key) return
      if (key === 'glass')
        assert(
          mesh.material.transparent &&
            mesh.material.opacity > 0.2 &&
            mesh.material.opacity < 0.7,
          'terminal-side bridge shell is translucent',
        )
      else
        assert(
          !mesh.material.transparent && mesh.material.opacity === 1,
          'aircraft-end bridge cladding is opaque',
        )
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        decks[key].push(
          point
            .clone()
            .setFromMatrixPosition(matrix)
            .applyMatrix4(mesh.matrixWorld),
        )
      }
    })
    glassDecks += decks.glass.length
    cladDecks += decks.clad.length
    assert.equal(
      decks.clad.length,
      decks.glass.length,
      'each bridge tunnel has glass and cladding',
    )
    for (const p of decks.clad) {
      if (!list.length) continue
      const match = list
        .map((bridge) => spine(bridge, p))
        .sort((a, b) => a.d - b.d)[0]
      // Some stands have no mapped bridge art. Only mapped art has a spine.
      if (match.d >= 0.4) continue
      assert(match.t > 0.55, 'bridge cladding covers the aircraft end')
      mappedClad++
    }
    for (const p of decks.glass) {
      if (!list.length) continue
      const match = list
        .map((bridge) => spine(bridge, p))
        .sort((a, b) => a.d - b.d)[0]
      if (match.d >= 0.4) continue
      assert(match.t < 0.5, 'bridge glass covers the terminal end')
      mappedGlass++
    }
  }
  assert(
    cladDecks >= bridgeCount && glassDecks >= bridgeCount,
    'bridge shells checked',
  )
  assert(
    mappedClad >= bridgeCount && mappedGlass >= bridgeCount,
    'mapped bridge ends checked',
  )
  let arms = 0
  for (const { arm } of world.field.traffic.stands.values()) {
    let clad = 0
    arm.traverse((mesh) => {
      if (!mesh.isInstancedMesh) return
      assert(
        !mesh.material?.transparent,
        'aircraft-end arm has no glazed walls',
      )
      if (mesh.material?.emissive?.getHex() === bridgeTones.cladEmission)
        clad += mesh.count
    })
    assert.equal(clad, 1, 'aircraft-end arm is clad')
    arms++
  }
  assert(arms > 0, 'boarding bridge arms checked')
  console.log(
    glassDecks + cladDecks,
    'bridge shell parts and',
    arms,
    'arms keep the terminal end glazed and the aircraft end opaque',
  )
}

// Aircraft-end bridge parts must not share coplanar faces or cross the walls.
{
  const shell = new Kit(),
    start = V(0, 1.2, 0),
    end = V(2, 1.17, 1)
  bridgeShell(shell, start, end, 0.56, 0.6)
  const pieces = [...shell.parts].flatMap(([geometry, items]) =>
    items.map(([m, c]) => ({ geometry, m, c })),
  )
  assert.equal(pieces.length, 2, 'bridge shell has two pieces')
  const glassPiece = pieces.find(
      (p) => p.c.emission === bridgeTones.shellEmission,
    ),
    cladPiece = pieces.find((p) => p.c.emission === bridgeTones.cladEmission)
  assert(glassPiece && cladPiece, 'bridge shell has glass and cladding')
  assert(
    pieces.every((p) => p.geometry.name === 'BridgeDeckGeometry'),
    'straight bridge shell uses closed decks',
  )
  const originOf = (m) => V(m.elements[12], m.elements[13], m.elements[14]),
    zAxisOf = (m) => V(m.elements[8], m.elements[9], m.elements[10]),
    glassEnd = originOf(glassPiece.m).add(zAxisOf(glassPiece.m))
  assert(
    glassEnd.distanceTo(originOf(cladPiece.m)) < 1e-6,
    'bridge glass meets cladding at the split',
  )
  assert(
    Math.abs(
      zAxisOf(glassPiece.m).length() +
        zAxisOf(cladPiece.m).length() -
        start.distanceTo(end),
    ) < 1e-6,
    'bridge shell pieces do not overlap at the split',
  )
  const skew = new Kit(),
    skewAxis = [0.6, 0.8]
  bridge(skew, [0, 0], V(2, 1.17, 0), 0.56, skewAxis[0], skewAxis[1])
  const wall = 0.56 * 0.5 * Math.abs(skewAxis[1])
  let strips = 0
  for (const [geometry, items] of skew.parts) {
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const box = geometry.boundingBox,
      baseY = box.max.y - box.min.y
    for (const [m, c] of items) {
      if (c.emission !== bridgeTones.coolEmission) continue
      const e = m.elements,
        height = baseY * Math.hypot(e[4], e[5], e[6])
      if (height < 0.05) continue
      const outer = Math.abs(e[14]) + 0.5 * Math.hypot(e[0], e[1], e[2])
      assert(
        outer <= wall - 0.01,
        'bridge wall light stays inside the clad wall',
      )
      strips++
    }
  }
  assert(strips >= 2, 'sheared bridge wall strips checked')
}
{
  const armColor = new T.Color(0x264966).getHexString()
  let armsChecked = 0
  for (const { arm } of world.field.traffic.stands.values()) {
    arm.updateWorldMatrix(true, true)
    let cabMesh = null,
      darkMesh = null,
      darkIndex = -1
    const tint = new T.Color()
    arm.traverse((mesh) => {
      if (!mesh.isInstancedMesh) return
      if (mesh.material?.emissive?.getHex() === bridgeTones.cabEmission)
        cabMesh = mesh
      for (let k = 0; k < mesh.count; k++) {
        mesh.getColorAt(k, tint)
        if (tint.getHexString() === armColor) {
          darkMesh = mesh
          darkIndex = k
        }
      }
    })
    assert(cabMesh && cabMesh.count === 1, 'arm cab has one shell')
    assert(darkMesh && darkIndex >= 0, 'arm door bellows exist')
    const local = new T.Matrix4(),
      worldMatrix = new T.Matrix4(),
      cabMatrix = new T.Matrix4()
    cabMesh.getMatrixAt(0, local)
    cabMatrix.multiplyMatrices(cabMesh.matrixWorld, local)
    darkMesh.getMatrixAt(darkIndex, local)
    worldMatrix.multiplyMatrices(darkMesh.matrixWorld, local).invert()
    for (const x of [-0.5, 0.5])
      for (const y of [-0.5, 0.5]) {
        const p = V(x, y, 0.5).applyMatrix4(cabMatrix).applyMatrix4(worldMatrix)
        assert(
          Math.abs(p.x) <= 0.49 &&
            Math.abs(p.y) <= 0.49 &&
            p.z >= -0.5 &&
            p.z <= 0.49,
          'cab end hides inside the door bellows',
        )
      }
    armsChecked++
  }
  assert(armsChecked > 0, 'bridge arm door caps checked')

  // Each boarding bridge arm runs straight from the mapped bridge tip to
  // the aircraft door. It must not bend at a separate stand anchor.
  const b9 = world.field.traffic.stands.get('B9')
  assert(b9, 'B9 boarding bridge stand')
  b9.arm.updateWorldMatrix(true, true)
  let mainLine = null
  for (const mesh of b9.arm.children) {
    if (
      mesh.isInstancedMesh &&
      mesh.material?.emissive?.getHex() === bridgeTones.cladEmission
    )
      mainLine = mesh
  }
  assert(mainLine, 'B9 bridge arm tunnel')
  const lineMatrix = new T.Matrix4(),
    lineAxis = new T.Vector3(),
    lineCenter = new T.Vector3()
  mainLine.getMatrixAt(0, lineMatrix)
  lineMatrix.premultiply(mainLine.matrixWorld)
  lineCenter.setFromMatrixPosition(lineMatrix)
  lineAxis.set(
    lineMatrix.elements[8],
    lineMatrix.elements[9],
    lineMatrix.elements[10],
  )
  const lineA = lineCenter.clone().addScaledVector(lineAxis, -0.5),
    lineB = lineCenter.clone().addScaledVector(lineAxis, 0.5),
    tipDistanceA = Math.min(
      ...bridgeData['t3.l2'].map((item) =>
        Math.hypot(lineA.x - item.tip[0], lineA.z - item.tip[1]),
      ),
    ),
    tipDistanceB = Math.min(
      ...bridgeData['t3.l2'].map((item) =>
        Math.hypot(lineB.x - item.tip[0], lineB.z - item.tip[1]),
      ),
    ),
    tip = tipDistanceA < tipDistanceB ? lineA : lineB,
    far = tipDistanceA < tipDistanceB ? lineB : lineA,
    tipDistance = Math.min(tipDistanceA, tipDistanceB)
  assert(tipDistance < 0.02, 'bridge arm does not start at mapped bridge tip')
  const direction = V(-Math.sin(b9.yaw), 0, -Math.cos(b9.yaw)),
    side = V(-direction.z, 0, direction.x),
    door = b9.center
      .clone()
      .addScaledVector(direction, -2.72 * b9.size)
      .addScaledVector(side, b9.size * 0.868)
  door.y = b9.center.y + b9.size * 1.27
  const elbow = door.clone().addScaledVector(side, 0.61),
    toElbow = elbow.clone().sub(tip),
    toFar = far.clone().sub(tip),
    parallel = toElbow
      .clone()
      .normalize()
      .cross(toFar.clone().normalize())
      .length()
  assert(parallel < 0.01, 'bridge arm bends away from the aircraft cab')
}
{
  const deckColor = new T.Color(0xfffdf3).getHexString(),
    underColor = new T.Color(bridgeTones.under).getHexString(),
    tint = new T.Color(),
    local = new T.Matrix4(),
    worldMatrix = new T.Matrix4(),
    bounds = new T.Box3()
  let roofPairs = 0,
    unders = 0,
    tunnelDecks = 0,
    warmLights = 0,
    coolLights = 0
  for (const [ci, connector] of world.field.connectors.entries()) {
    connector.updateWorldMatrix(true, true)
    const underLimit = 0.901 + (ci === 2 ? heights.L3 - heights.L2 : 0)
    let underMax = 0,
      glassMesh = null,
      cladMesh = null
    const roofs = []
    connector.traverse((mesh) => {
      if (!mesh.isInstancedMesh) return
      const emissive = mesh.material?.emissive?.getHex()
      if (emissive === bridgeTones.warmEmission) warmLights += mesh.count
      if (emissive === bridgeTones.coolEmission) coolLights += mesh.count
      if (mesh.geometry.name === 'BridgeDeckGeometry') {
        if (emissive === bridgeTones.shellEmission) {
          glassMesh = mesh
          tunnelDecks += mesh.count
        } else if (emissive === bridgeTones.cladEmission) {
          cladMesh = mesh
        } else {
          for (let k = 0; k < mesh.count; k++) {
            mesh.getColorAt(k, tint)
            if (tint.getHexString() === deckColor) {
              mesh.getMatrixAt(k, local)
              roofs.push(
                new T.Matrix4().multiplyMatrices(mesh.matrixWorld, local),
              )
            }
          }
        }
      }
      const geometry = mesh.geometry
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      for (let k = 0; k < mesh.count; k++) {
        mesh.getColorAt(k, tint)
        if (tint.getHexString() !== underColor) continue
        mesh.getMatrixAt(k, local)
        worldMatrix.multiplyMatrices(mesh.matrixWorld, local)
        bounds.copy(geometry.boundingBox).applyMatrix4(worldMatrix)
        underMax = Math.max(underMax, bounds.max.y)
        assert(
          bounds.max.y <= underLimit + 1e-6,
          'bridge underside stays below the tunnel floor',
        )
        unders++
      }
    })
    assert(glassMesh && cladMesh, 'bridge shell decks exist')
    if (ci === 2)
      assert(
        underMax > 0.95,
        'T3 boarding bridge terminal end must rise to T3 L2',
      )
    assert.equal(
      roofs.length,
      glassMesh.count,
      'each bridge shell has one roof deck',
    )
    assert.equal(cladMesh.count, glassMesh.count, 'bridge shell counts match')
    const glassMatrix = new T.Matrix4(),
      cladMatrix = new T.Matrix4()
    for (let i = 0; i < roofs.length; i++) {
      glassMesh.getMatrixAt(i, local)
      glassMatrix.multiplyMatrices(glassMesh.matrixWorld, local)
      cladMesh.getMatrixAt(i, local)
      cladMatrix.multiplyMatrices(cladMesh.matrixWorld, local)
      const roof = roofs[i],
        ge = glassMatrix.elements,
        ce = cladMatrix.elements,
        re = roof.elements
      assert(
        Math.hypot(re[12] - ge[12], re[14] - ge[14]) < 1e-4,
        'bridge roof aligns with its shell',
      )
      const glassTop = ge[13] + 0.5 * ge[5],
        cladTop = ce[13] + 0.5 * ce[5] + ce[9],
        roofStart = re[13] - 0.5 * re[5],
        roofEnd = re[13] - 0.5 * re[5] + re[9]
      assert(
        roofStart >= glassTop - 1e-4,
        'bridge roof sits above the shell at the terminal end',
      )
      assert(
        roofEnd >= cladTop - 1e-4,
        'bridge roof sits above the shell at the aircraft end',
      )
      if (ci === 2) {
        const glassEnd = ge[13] + 0.5 * ge[5] + ge[9],
          cladStart = ce[13] + 0.5 * ce[5],
          cladEnd = ce[13] + 0.5 * ce[5] + ce[9]
        assert(
          Math.abs(glassEnd - cladStart) < 0.002,
          'T3 bridge glass and cladding meet',
        )
        assert(
          Math.abs(cladEnd - (0.9 + ce[5])) < 0.003,
          'T3 bridge aircraft end stays fixed',
        )
      }
      roofPairs++
    }
  }
  assert(roofPairs >= bridgeCount, 'bridge roof pairs checked')
  assert(unders > bridgeCount, 'bridge undersides checked')
  assert.equal(warmLights, tunnelDecks * 2, 'one warm light set per tunnel')
  assert.equal(coolLights, tunnelDecks * 3, 'one cool light set per tunnel')
  console.log(
    roofPairs,
    'bridge roofs clear the shells and',
    unders,
    'undersides stay below the floors',
  )
}

// Boarding bridges in the static model end at the mapped cab. They do not
// draw the unused stand-anchor extension from fixture mode.
{
  for (const [hall, connector] of world.field.connectors.entries())
    assert.equal(
      connector.children.filter(
        (mesh) =>
          mesh.isInstancedMesh &&
          mesh.material?.emissive?.getHex() === bridgeTones.cladEmission &&
          mesh.geometry.name !== 'BridgeDeckGeometry',
      ).length,
      0,
      'unused boarding bridge extension in hall ' + hall,
    )
  const connector = world.field.connectors[2],
    warm = connector.children.filter(
      (mesh) =>
        mesh.isInstancedMesh &&
        mesh.material?.emissive?.getHex() === bridgeTones.warmEmission,
    ),
    matrix = new T.Matrix4()
  let strips = 0
  for (const mesh of warm)
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      const length = Math.hypot(
        matrix.elements[8],
        matrix.elements[9],
        matrix.elements[10],
      )
      if (length < 1) continue
      strips++
      assert(
        matrix.elements[9] < -0.1,
        'T3 bridge ceiling strip stays level through the roof',
      )
    }
  assert(
    strips >= bridgeData['t3.l2'].length,
    'T3 bridge ceiling strips checked',
  )
}

// Mapped bridge doors have an opaque floor from the threshold to the tunnel.
{
  const ids = ['t1.l2', 't2.l2', 't3.l2'],
    ray = new T.Raycaster(),
    down = V(0, -1, 0)
  let checked = 0
  for (const [hall, connector] of world.field.connectors.entries()) {
    const list = bridgeData[ids[hall]] || []
    if (!list.length) continue
    connector.updateMatrixWorld(true)
    const rise = hall === 2 ? heights.L3 - heights.L2 : 0
    for (const item of list) {
      const [rx, rz] = item.root,
        ax = item.tip[0] - rx,
        az = item.tip[1] - rz,
        length = Math.hypot(ax, az) || 1,
        neck = Math.min(0.36, length * 0.22),
        x = rx + (ax / length) * neck * 0.8,
        z = rz + (az / length) * neck * 0.8,
        lift = rise * (1 - (neck * 0.8) / length),
        thresholdTop = heights.L2 + 0.021,
        floorTop = thresholdTop + (0.9 - thresholdTop) * 0.8 + lift
      ray.set(V(x, 0.94 + lift, z), down)
      ray.far = 0.3
      const floor = ray
        .intersectObjects(connector.children, true)
        .find(
          (hit) =>
            !hit.object.material?.transparent &&
            Math.abs(hit.point.y - floorTop) < 0.03,
        )
      assert(floor, 'mapped bridge threshold floor reaches the tunnel')
      const probeY = thresholdTop + (0.9 - thresholdTop) * 0.8 + 0.004 + lift,
        sideX = az / length,
        sideZ = -ax / length,
        reach = Math.max(0.56, item.width) + 0.5
      ray.set(
        V(x + sideX * reach, probeY, z + sideZ * reach),
        V(-sideX, 0, -sideZ),
      )
      ray.far = reach * 2
      const wall = ray
        .intersectObjects(connector.children, true)
        .find(
          (hit) =>
            hit.object.material?.transparent &&
            hit.object.material?.emissive?.getHex() ===
              bridgeTones.shellEmission &&
            Math.abs(hit.point.y - probeY) < 0.03,
        )
      assert(wall, 'mapped bridge threshold glass wall meets the floor')
      checked++
    }
  }
  assert.equal(checked, bridgeCount, 'mapped bridge threshold floors checked')
  console.log(
    checked,
    'bridge threshold floors and glass walls connect to the tunnels',
  )
}

// Bridge throats belong to the connectors, not the compressed cutaway shell.
{
  const previous = world.cut,
    connector = world.field.connectors[2],
    throats = connector.children.filter((mesh) => mesh.userData.bridgeThroat)
  assert(throats.length > 0, 'T3 bridge throats live in the connector group')
  world.slice('L3')
  connector.updateWorldMatrix(true, true)
  let top = 0
  for (const mesh of throats) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    const matrix = new T.Matrix4()
    mesh.getMatrixAt(0, matrix)
    matrix.premultiply(mesh.matrixWorld)
    top = Math.max(
      top,
      mesh.geometry.boundingBox.clone().applyMatrix4(matrix).max.y,
    )
  }
  assert(
    top > heights.L3 + 0.1,
    'bridge throat collapses with the cutaway shell',
  )
  if (world.cut !== previous) world.slice(previous)
}

// Translucent bridge walls must not reveal opaque panels across the walkway.
{
  const matrix = new T.Matrix4()
  let meshes = 0,
    checked = 0
  for (const connector of world.field.connectors) {
    connector.updateMatrixWorld(true)
    for (const mesh of connector.children) {
      if (!mesh.isInstancedMesh || mesh.material?.transparent) continue
      if (mesh.material?.emissive?.getHex() === bridgeTones.cladEmission)
        continue
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      const b = mesh.geometry.boundingBox,
        base = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]
      meshes++
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        const e = matrix.elements,
          dims = base.map(
            (v, j) => v * Math.hypot(e[j * 4], e[j * 4 + 1], e[j * 4 + 2]),
          )
        assert(
          !(dims[2] <= 0.06 && dims[0] >= 0.17 && dims[1] >= 0.25),
          'bridge interior has an opaque cross-section panel ' +
            dims.map((v) => v.toFixed(3)).join(' x '),
        )
        checked++
      }
    }
  }
  assert(meshes > 20 && checked > 100, 'bridge interior instances checked')
  console.log(checked, 'bridge interior instances stay clear of the walkway')
}
