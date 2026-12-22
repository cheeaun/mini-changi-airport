import { gardenLight } from '../src/lighting.js'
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
const world = campus()
const near = (a, b, label) =>
  assert(Math.abs(a - b) < 0.0001, label + ' ' + a + ' vs ' + b)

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
let passes = 0
for (const label of cuts) {
  world.slice(label)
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
  const mist = root.getObjectByName('Vortex mist')
  assert(water, level + ' missing cascade')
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
    if (!level.includes('.b')) {
      assert.equal(mist.visible, running)
      assert.equal(root.getObjectByName('Oculus lights').visible, show)
      assert.equal(
        water.material.uniforms.show.value === 1,
        show,
        level + ' show ' + minute,
      )
    }
  }
  if (level.includes('.b')) {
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
      if (mesh.geometry?.type === 'DodecahedronGeometry')
        assert.equal(
          mesh.material.onBeforeCompile,
          gardenLight,
          level + ' missing garden light',
        )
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
