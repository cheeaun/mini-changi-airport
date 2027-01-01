import { mapHash, readHash } from '../src/map-hash.js'
import { frameSignature } from '../src/frame-state.js'
import { heritage } from '../src/heritage.js'
import { escalatorDirection, stairPairs } from '../src/directory.js'
import { aircraftFixtures } from './aircraft-fixtures.js'
import {
  Illuminated,
  night,
  pageColor,
  setSun,
  sunlight,
  shadowOffset,
  skyPalette,
} from '../src/lighting.js'
import {
  lockPageGestures,
  mapLabels,
  panGlide,
  placeLabels,
  stablePins,
  tapZoom,
  touchPitch,
} from '../src/map-input.js'
import { readFileSync, readdirSync } from 'node:fs'
import carriers from '../data/airlines.json' with { type: 'json' }
import { airline } from '../src/livery.js'
import { levelFade, smooth } from '../src/transition.js'
import { renderQuality } from '../src/quality.js'
import { xrayScale } from '../src/xray.js'
import { transit } from '../src/access.js'
import { drives } from '../src/basement.js'
import { feedClock, mapClock } from '../src/clock.js'
import { gateCache, freshness } from '../src/gate-cache.js'
import { vortexRim } from '../src/vortex.js'
import { schemes, bodyArt } from '../src/paint.js'
import { nearField, conflictsWithReport } from '../src/flights.js'
import { matchGates } from '../src/gates.js'
import { cycle } from '../src/turnaround.js'
import { heights } from '../src/grade.js'
import { slidePoint } from '../src/t3.js'
import {
  streets as alignments,
  roadCurve,
  altitude,
  loops,
  roads,
} from '../src/roads.js'
import assert from 'node:assert/strict'
import { pack } from '../scripts/pack-paths.js'
import { unpack, unpackPlans } from '../src/unpack-paths.js'
import {
  T,
  V,
  Kit,
  jet,
  airframe,
  fitAirframe,
  mergeInstances,
} from '../src/kit.js'
import { campus, cuts } from '../src/campus.js'
import {
  interior,
  levels,
  directory,
  levelName,
  markerPosition,
} from '../src/inside.js'
import map from '../data/geography.json' with { type: 'json' }
import { airport, places, landmark } from '../src/airport.js'

// The build packs every data file that gets smaller. Check the same
// round trip here so a future file cannot change shape between builds.
{
  let source = 0,
    packed = 0
  const dir = new URL('../data/', import.meta.url)
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue
    const text = readFileSync(new URL(name, dir), 'utf8')
    const value = JSON.parse(text)
    const encoded = JSON.stringify(pack(value))
    assert.deepEqual(unpack(JSON.parse(encoded)), value, name)
    source += text.length
    packed += encoded.length
  }
  assert(packed < source * 0.6, 'Packed data is not small enough')
}

// High-DPI desktop views skip MSAA. Phones use a lower pixel ratio and a
// smaller shadow map.
{
  const desktop = renderQuality({ coarse: false, devicePixelRatio: 3 })
  assert.equal(desktop.antialias, false)
  assert.equal(desktop.pixelRatio, 2)
  assert.equal(desktop.shadowSize, 2048)
  const standard = renderQuality({ coarse: false, devicePixelRatio: 1 })
  assert.equal(standard.antialias, true)
  const phone = renderQuality({ coarse: true, devicePixelRatio: 3 })
  assert.equal(phone.antialias, false)
  assert.equal(phone.pixelRatio, 2)
  assert.equal(phone.shadowSize, 1024)
  const lowDpr = renderQuality({ coarse: true, devicePixelRatio: 1 })
  assert.equal(lowDpr.pixelRatio, 1)
}

// X-ray keeps the same image on phones but scales it to 1024 pixels.
{
  assert.equal(xrayScale(1600, 900, 1800), 1)
  assert.equal(xrayScale(900, 1600, 1024), 0.64)
  assert.equal(xrayScale(585, 1266, 1024), 1024 / 1266)
}

// The facade door labels stay in a small start-up file.
{
  const doors = JSON.parse(
    readFileSync(new URL('../data/doors.json', import.meta.url)),
  )
  const expected = []
  for (const [level, floor] of Object.entries(
    JSON.parse(readFileSync(new URL('../data/floors.json', import.meta.url))),
  ))
    for (const [, title, x, z] of floor.places)
      if (/^(Door|Entrance) [0-9]/.test(title))
        expected.push([level, title, x, z])
  assert.deepEqual(doors, expected, 'data/doors.json is out of date')
}

// Small static details get separate tile batches for interior LOD.
function detailSpan(mesh) {
  const a = mesh.instanceMatrix.array
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  for (let i = 0; i < mesh.count; i++) {
    const o = i * 16,
      x = a[o + 12],
      z = a[o + 14]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  return Math.max(maxX - minX, maxZ - minZ)
}
{
  const kit = new Kit()
  kit.box(0xffffff, 0, 0, 0, 4, 4, 4)
  kit.box(0xffffff, 1, 0, 0, 0.05, 0.05, 0.05)
  kit.box(0xffffff, 40, 0, 0, 0.05, 0.05, 0.05)
  const root = kit.finish(true, 1024)
  mergeInstances(root)
  assert(root.userData.detailMeshes.length >= 2)
  assert(root.userData.detailMeshes.every((m) => m.userData.detail))
  const all = root.children.filter((o) => o.isInstancedMesh)
  assert(all.every((m) => m.isInstancedMesh))
  assert.equal(
    all.reduce((sum, m) => sum + m.count, 0),
    3,
  )
  for (const mesh of root.userData.detailMeshes)
    assert(detailSpan(mesh) < 19, 'detail batches must stay inside a tile')
}

// Search must work before the first visit to a floor. Keep its decoded
// geometry for later visits, including exact coordinates and signed zero.
{
  const points = [
    [-1.32, 0.0345],
    [2.04, -5.6],
  ]
  const source = {
    't1.l2': {
      places: [['retail', '~Shop', -0, 1]],
      areas: [['base', points]],
    },
    't2.l2': [[points]],
  }
  const plans = unpackPlans(JSON.parse(JSON.stringify(pack(source))))
  const floor = plans['t1.l2']
  assert.deepEqual(floor.places, source['t1.l2'].places)
  assert(Object.getOwnPropertyDescriptor(floor, 'areas').get)
  const areas = floor.areas
  assert.equal(floor.areas, areas)
  assert(Object.getOwnPropertyDescriptor(plans, 't2.l2').get)
  assert.deepEqual(plans, source)
  assert.deepEqual(Object.keys(plans), Object.keys(source))
}

// Labels use canvas textures. Navigation and geometry tests need no GPU.
globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }),
}
function check(model) {
  for (let minute of [130, 468, 536, 1406]) {
    model.update(minute, minute)
    model.group.updateMatrixWorld()
    model.group.traverse((o) => {
      assert(o.matrixWorld.elements.every(Number.isFinite))
      if (o.isInstancedMesh)
        assert(o.instanceMatrix.array.every(Number.isFinite))
    })
  }
}
assert.equal(map.runways.length, 2)
for (let [[x, z], [u, v]] of map.runways)
  assert(Math.abs(Math.hypot(u - x, v - z) - 400) < 3)
assert(Math.abs(map.runways[0][0][1] - map.runways[1][0][1]) > 165)
assert.equal(map.terminals.length, 4)
assert.equal(map.links.length, 2)
assert(places[3][3] - places[1][3] > 180)
for (let [i, [name, x, y, z]] of places.entries())
  assert.equal(
    landmark(() => V(x, y, z)),
    i,
    name,
  )
const firstField = airport(aircraftFixtures)
check(firstField)
const kerbGroups = firstField.group.getObjectsByProperty('name', 'Kerb portico')
assert(kerbGroups.length > 0)
for (const group of kerbGroups)
  assert.equal(group.userData.viewDynamic, true, 'kerb portico stays dynamic')

for (const [p, links] of stairPairs) {
  const floors = levels[p.index]
  const here = floors.indexOf(p.level)
  const up = links.some(({ q }) => floors.indexOf(q.level) > here)
  const down = links.some(({ q }) => floors.indexOf(q.level) < here)
  assert.equal(escalatorDirection(p), up && down ? 'both' : up ? 'up' : 'down')
}

// Around the March equinox sunlight enters from geographic east in the
// morning and west in the evening. Undo the runway rotation for this check.
{
  const at = (h) =>
    sunlight(Date.UTC(2026, 2, 20) + (h - 8) * 3600000, map.bearing)
  const east = V(Math.cos(map.bearing), 0, -Math.sin(map.bearing))
  assert(at(9).direction.dot(east) > 0.85)
  assert(at(17).direction.dot(east) < -0.8)
  assert(at(13).direction.y > 0.99)
  assert.equal(at(0).direct, 0)
  assert.equal(at(0).night, 1)
  assert.equal(at(13).night, 0)
  assert(at(7).night > 0 && at(7).night < 1)
  for (const h of [7.5, 19]) {
    assert(at(h).warmth > 0.45)
    assert(skyPalette(at(h)).sun.b < skyPalette(at(13)).sun.b)
  }
  assert.deepEqual(pageColor(at(13)), [196, 227, 245])
  assert.deepEqual(pageColor(at(0)), [13, 28, 55])
  assert.notDeepEqual(pageColor(at(19)), pageColor(at(13)))
  assert.notDeepEqual(pageColor(at(19)), pageColor(at(0)))
  for (const h of [0, 13]) assert.equal(at(h).warmth, 0)
  for (const h of [7.75, 18.5]) {
    const low = skyPalette(at(h))
    const day = skyPalette(at(13))
    assert(low.shadow > day.shadow && low.shadow <= 1)
    assert(low.ambient < day.ambient && low.intensity > 0)
  }
  assert.equal(skyPalette(at(0)).intensity, 0)
  const pavement = firstField.group.getObjectByName('Surface pavement')
  const pools = pavement.geometry.attributes.lampPool.array
  assert(pools.some((v) => v > 0.8) && pools.some((v) => v === 0))
  for (const name of ['Street lighting', 'Airfield lighting']) {
    const field = firstField.group.getObjectByName(name)
    assert(field.geometry.attributes.position.count > 20)
    assert.equal(field.material.uniforms.night, night)
  }
  const { taxiing, shadows } = firstField.traffic
  const pixels = shadows.get(taxiing[0]).material.map.image.data
  const alpha = pixels.filter((_, i) => i % 4 === 3)
  assert(
    alpha.includes(0) &&
      alpha.includes(255) &&
      alpha.some((a) => a > 0 && a < 255),
  )
  assert(conflictsWithReport(V(82, 0, 0), V(82, 0, 150)))
  assert(conflictsWithReport(V(15, 0, 5), V(13, 0, 6)))
  assert(!conflictsWithReport(V(82, 0, 0), V(-82, 0, 0)))
  assert(!conflictsWithReport(V(82, 0, 0), V(82, 10, 0)))
  firstField.traffic.conflict = () => true
  firstField.update(0, 540)
  for (const plane of [...firstField.traffic.planes, ...taxiing])
    assert(!plane.visible && !shadows.get(plane).visible)
  delete firstField.traffic.conflict
  firstField.update(0, 540)
  assert(taxiing.every((p) => p.visible))
  const cabin = taxiing[0].children.find(
    (o) =>
      o.geometry.name === 'Cabin glazing' && o.material instanceof Illuminated,
  )
  const beacon = firstField.group
    .getObjectByName('Control tower')
    .children.find((o) => o.material instanceof Illuminated)
  const fixtures = [
    cabin.material,
    beacon.material,
    firstField.group.getObjectByName('Jewel gridshell').material,
  ]
  for (const h of [9, 17, 0, 13]) {
    const light = at(h)
    setSun(light)
    firstField.update(0, h * 60)
    for (const material of fixtures) {
      material.onBeforeRender()
      assert.equal(material.emissiveIntensity, h === 0 ? 1 : 0)
    }
    for (const plane of taxiing) {
      const shadow = shadows.get(plane)
      assert.equal(shadow.visible, plane.visible && h !== 0)
      if (!shadow.visible) continue
      const horizontal = shadow.position.clone().sub(plane.position).setY(0)
      assert(horizontal.dot(light.direction) < 0)
      assert(
        horizontal.normalize().distanceTo(shadowOffset(1).normalize()) < 1e-6,
      )
    }
  }
  console.log(
    'Singapore solar direction, night lighting, lamp pools and aircraft shadows checked',
  )
}

// Both bridge tubes must reach inside the curved facade. The gridshell
// shares its innermost ring with the indoor waterfall, with no vertical drop.
for (const label of ['T2 Link', 'T3 Link']) {
  const tube = firstField.group.getObjectByName(label)
  const p = tube.geometry.attributes.position
  const inside = []
  for (let i = 0; i < p.count; i++)
    inside.push(
      Math.hypot((p.getX(i) + 4.6) / 10.35, (p.getZ(i) + 60.6) / 7.84),
    )
  assert(Math.min(...inside) < 1 && Math.max(...inside) > 1)
}
const canopy = firstField.group.getObjectByName('Jewel gridshell')
const vertices = canopy.geometry.attributes.position
const rimPoints = new Set()
for (let i = 0; i < vertices.count; i++) {
  const p = V()
    .fromBufferAttribute(vertices, i)
    .applyMatrix4(canopy.matrixWorld)
  const r = Math.hypot(p.x - vortexRim.x, p.z - vortexRim.z)
  assert(r > vortexRim.radius - 0.001)
  if (Math.abs(r - vortexRim.radius) < 0.001) {
    assert(Math.abs(p.y - heights.L1 - vortexRim.height) < 0.001)
    rimPoints.add([p.x, p.z].join(','))
  }
  if (r < 5) {
    const next = i % 3 === 2 ? i - 2 : i + 1
    const q = V()
      .fromBufferAttribute(vertices, next)
      .applyMatrix4(canopy.matrixWorld)
    assert(Math.abs(p.y - q.y) <= 0.6 * Math.hypot(p.x - q.x, p.z - q.z))
  }
}
assert.equal(rimPoints.size, vortexRim.segments)
const parkingDoor = firstField.ground.getObjectByName('T3 parking entrance')
assert(parkingDoor.position.distanceTo(V(-10.85, heights.L1, -35.12)) < 0.001)
assert(
  alignments.some(
    ([pts]) =>
      pts[0].join() === '-9.56,-35.89' && pts.at(-1).join() === '-10.85,-35.12',
  ),
)

assert.equal(levels.flat().length, 29)
assert(directory.length > 2000)
let carousels = 0
let kineticChecked = false
let boarding = 0,
  connections = 0,
  transfers = 0
const rejected = new Set()
for (let [i, deck] of levels.entries()) {
  const models = deck.map((level) => interior(i, level))
  for (let model of models) {
    check(model)
    if (!kineticChecked)
      model.group.traverse((o) => {
        if (kineticChecked || o.material?.name !== 'Kinetic Rain') return
        const shader = {
          uniforms: {},
          vertexShader: T.ShaderLib.standard.vertexShader,
          fragmentShader: T.ShaderLib.standard.fragmentShader,
        }
        o.material.onBeforeCompile(shader)
        model.update(3.25, 500)
        assert.equal(shader.uniforms.kineticTime.value, 3.25)
        assert.match(
          shader.vertexShader,
          /#define instanceMatrix animatedMatrix/,
        )
        kineticChecked = true
      })
    if (model.level.endsWith('.l1')) {
      // The tile finish must clear asphalt and white edge paint, even
      // where the simplified service road overlaps the T2 pier.
      const pos = model.mesh.geometry.attributes.position
      let finish = 0
      for (let j = 0; j < pos.count; j++) {
        const h = pos.getY(j)
        assert(Math.abs(h) > 0.005)
        if (h > 0 && h < 0.01) finish++
      }
      assert(finish > 0, model.level)
    }
    if (model.level === 't2.l2') {
      // Enter the centre of Row 1. Both the kiosk at the head of
      // the queue and the belt beside the lane block the traveller.
      const row = (u, v) =>
        model.clear(3.95 + 0.97 * u + 0.24 * v, -16.63 + 0.24 * u - 0.97 * v)
      for (let v = 0.34; v <= 1; v += 0.05) assert(row(1.306, v))
      assert(!row(1.306, 0.165))
      assert(!row(1.567, 0.65))
      const water = model.group.getObjectByName('The Wonderfall')
      assert(water?.visible)
      model.update(0.7, 500)
      assert.equal(water.material.uniforms.seconds.value, 0.7)
    }
    model.group.traverse((o) => {
      if (o.name !== 'Baggage carousel') return
      const time = o.userData.shaderTime
      assert(time)
      const before = o.instanceMatrix.array.slice()
      model.update(7 + carousels, 500)
      assert.equal(time.value, 7 + carousels)
      assert(o.instanceMatrix.array.every((v, i) => v === before[i]))
      if (!carousels) {
        const shader = {
          uniforms: {},
          vertexShader: T.ShaderLib.standard.vertexShader,
          fragmentShader: T.ShaderLib.standard.fragmentShader,
        }
        o.material.onBeforeCompile(shader)
        assert.equal(shader.uniforms.carouselTime, time)
        assert.match(shader.vertexShader, /gl_InstanceID/)
      }
      carousels++
    })
    assert(model.bases.length, model.level)
    assert(!model.spawn(V(200, 0, 200)))
    assert(
      model.points.some((p) => model.spawn(model.local(p), 2)),
      model.level,
    )
    for (let gate of model.gates) {
      assert(model.spawn(model.local(gate), 1), gate.title)
      assert(model.atGate, gate.title)
      let from = model.player.position.clone()
      model.board(true)
      model.move(V(0, 0, -1), 0.5)
      assert(model.aboard && model.player.position.z < from.z)
      model.board(false)
      assert(!model.aboard && model.player.position.equals(from))
      boarding++
    }
    for (let link of model.transfers) {
      assert(model.spawn(model.local(link.p), 1.23))
      assert(
        model.rides.some((r) => r.q === link.q),
        link.title,
      )
      let next = interior(link.q.index, link.q.level)
      assert(next.spawn(next.local(link.q), 1.23))
      next.dispose()
      transfers++
    }
    for (let link of model.links) {
      assert(model.spawn(model.local(link.p), 1.34), model.level)
      assert(
        model.rides.some((r) => r.q.level === link.q.level),
        model.level,
      )
      let next = models[deck.indexOf(link.q.level)]
      assert(next.spawn(next.local(link.q), 2), link.q.level)
      connections++
    }
  }
  for (let model of models) {
    model.dispose()
  }
  console.log(places[i][0], deck.length, 'levels verified')
}
assert.equal(carousels, 33)
assert(kineticChecked)
assert.equal(boarding, 129)
console.log(
  boarding,
  'departure gates and',
  connections,
  'escalator connections and',
  transfers,
  'transfer departures checked',
)
const hotel = interior(5)
check(hotel)
assert.equal(hotel.player.userData.viewDynamic, true)
assert(hotel.spawn(V(13, 0, 4)))
for (let i = 0; i < 1460; i++) hotel.move(V(0, 0, -1), 1 / 60)
assert(hotel.player.position.y >= 5)
for (let i = 0; i < 1520; i++) hotel.move(V(0, 0, 1), 1 / 60)
assert(hotel.player.position.y < 0.15)
hotel.dispose()
const world = campus(aircraftFixtures)
{
  const tiles = []
  world.field.group.traverse((o) => {
    if (o.isInstancedMesh && o.userData.detail) tiles.push(o)
  })
  assert(tiles.length > 1, 'ground details must have tile batches')
  for (const mesh of tiles)
    assert(
      detailSpan(mesh) < 19,
      'ground detail batches must stay inside a tile',
    )
}
let journeys = 0
let liftTrips = 0,
  network = new Map()
for (let label of cuts) {
  world.slice(label)
  assert.equal(world.cut, label)
  if (label === 'L2') {
    const decks = world.decks.filter((m) => m?.detailMeshes?.length)
    assert(decks.length > 1, 'interior floors must keep detail batches')
    for (const model of decks)
      for (const mesh of model.detailMeshes)
        assert(detailSpan(mesh) < 19, 'interior detail batch crosses a tile')
  }
  assert(world.field.group.parent === world.group)
  // The X-ray pass must borrow real lower plans without activating them.
  assert.equal(
    world.lower.length,
    world.decks.reduce(
      (sum, m) =>
        sum + (!m || m.index === 5 ? 0 : levels[m.index].indexOf(m.level)),
      0,
    ),
  )
  for (const { model, top, opacity } of world.lower) {
    const active = world.decks[model.index]
    assert(!model.group.visible && model.group.position.y < top)
    assert.equal(model.mesh.material.color.r, 0.68)
    assert.equal(active.mesh.material.color.r, 1)
    const list = levels[model.index]
    const depth = list.indexOf(active.level) - list.indexOf(model.level)
    assert(Math.abs(opacity - 0.5 * 0.52 ** (depth - 1)) < 1e-8)
  }
  let decks = world.decks.slice()
  // Include the parapets and roof equipment in the clearance check.
  for (const i of [1, 2, 3]) {
    const shell = world.field.shells[i]
    const annex = shell.getObjectByName('T' + (i + 1) + ' annex')
    annex.updateWorldMatrix(true, true)
    const top = new T.Box3().setFromObject(annex).max.y
    if (!decks[i]) assert(top > 1.9, annex.name + ' missing in ' + label)
    else if (shell.visible)
      assert(top < decks[i].group.position.y, annex.name + ' blocks ' + label)
  }
  for (let i = 0; i < 4; i++)
    assert.equal(
      world.field.shells[i].getObjectByName('Roof').visible,
      !decks[i],
    )
  for (const model of decks.filter(Boolean)) {
    world.slice(label)
    assert(world.decks[model.index].group.visible)
    if (levelName(model.level) !== label) continue
    for (const r of [
      ...(model.transfers || []),
      ...model.extra,
      ...(model.links || []),
      ...(model.lifts || []),
    ]) {
      world.slice(label)
      // Try the actual menu, direct action and lift trigger from walkable
      // pavement within boarding range but behind the partition.
      if (model.canReach) {
        for (let a = 0; a < 30; a++) {
          const x = r.p.x + Math.sin(a) * 1.2,
            z = r.p.z + Math.cos(a) * 1.2
          if (
            transit(r.p.level, x, z) === transit(r.p.level, r.p.x, r.p.z) ||
            !model.clear(x, z)
          )
            continue
          assert(world.place({ x, z }, 0, model.index))
          assert(!world.rides().some((l) => l.p === r.p))
          assert.equal(world.travel(r), false, JSON.stringify(r.p))
          if (r.lift) assert.equal(world.enterLift(r.p), false)
          assert(!world.lift && !world.ride)
          rejected.add(r.p.kind)
          world.stop()
          break
        }
      }
      assert(world.place(r.p, 1.34, model.index), JSON.stringify(r.p))
      const startSide = transit(
        model.level,
        world.avatar.position.x,
        world.avatar.position.z,
      )
      assert.equal(startSide, transit(r.p.level, r.p.x, r.p.z))
      assert(
        world.rides().some((l) => l.q.level === r.q.level && l.lift === r.lift),
        JSON.stringify(r),
      )
      if (r.lift) {
        liftTrips++
        assert(
          !(/no access to B2/i.test(r.p.title) && r.q.level.endsWith('.b2')),
        )
        assert(
          !(
            /no access to Arrival Hall/i.test(r.p.title) &&
            r.q.level.endsWith('.l1')
          ),
        )
      }
      if (!network.has(r.p.level)) network.set(r.p.level, new Set())
      network.get(r.p.level).add(r.q.level)
      const mechanism = r.up === undefined ? null : world.bankFor(r)
      if (mechanism) assert(world.visibleBanks.has(mechanism))
      assert(world.travel(r))
      if (mechanism) {
        const reverse = world.ride.next.links.find(
          (l) => l.q === r.p && l.p === r.q,
        )
        assert.equal(world.bankFor(reverse), mechanism)
        assert.equal(world.ride.bank, mechanism)
      }
      if (r.lift) {
        assert(world.lift.options.some((option) => option.q === r.q))
        assert(
          world.exitLift(world.lift.options.find((option) => option.q === r.q)),
        )
        assert(!world.lift && !world.ride)
      }
      let previous = world.avatar.position.clone()
      for (let i = 0; i < 9000 && world.ride; i++) {
        world.move(V(), 1 / 60)
        if (mechanism) {
          assert(mechanism.group.visible && world.visibleBanks.has(mechanism))
          const travel = mechanism.belt - (world.ride?.ticket.start ?? Infinity)
          if (travel > 0.08 && travel < mechanism.run - 0.08) {
            // Read the shader tread formula. The upper surface of a
            // dark tread in the correct lane must coincide with the feet.
            const local = mechanism.group.worldToLocal(
              world.avatar.position.clone(),
            )
            const count = mechanism.treadCount
            let contact = false
            for (
              let i = r.up ? 0 : count / 2;
              i < (r.up ? count / 2 : count);
              i += 2
            ) {
              const pose = mechanism.treadAt(mechanism.belt, i)
              if (Math.abs(pose.z - local.z) < 1e-5) {
                assert(Math.abs(pose.x - local.x) < 1e-5)
                assert(Math.abs(pose.y + pose.sy * 0.5 - local.y) < 1e-5)
                contact = true
              }
            }
            assert(contact, r.p.level + ' to ' + r.q.level)
          }
        }
        const pos = world.avatar.position
        for (const m of [model, world.ride?.next]) {
          if (!m?.boundary) continue
          const height = pos.y - m.group.position.y
          if (height >= -0.24 && height < 0.42)
            assert(
              !m.boundary(pos.x, pos.z, 0.118),
              m.level +
                ' partition hit on ' +
                r.p.title +
                ' at ' +
                pos.toArray(),
            )
        }
        const step = previous.distanceTo(world.avatar.position)
        assert(
          step < (r.title?.startsWith('Bus') ? 1.4 : 0.36),
          JSON.stringify({ r, step }),
        )
        previous.copy(world.avatar.position)
      }
      assert.equal(world.active.level, r.q.level)
      assert.equal(
        transit(r.q.level, world.avatar.position.x, world.avatar.position.z),
        startSide,
        JSON.stringify(r),
      )
      assert(world.avatar.visible && world.active.group.visible)
      assert.equal(world.cut, levelName(r.q.level))
      world.stop()
      journeys++
    }
  }
}
for (const kind of ['lift', 'stairs', 'train']) assert(rejected.has(kind), kind)
console.log(
  journeys,
  'journeys checked, including actual landing sides and wrong-side boarding attempts',
)

for (const origin of levels.flat()) {
  const reachable = new Set([origin])
  for (const stop of reachable)
    for (const next of network.get(stop) || []) reachable.add(next)
  assert.equal(
    reachable.size,
    31,
    origin + ' cannot reach every level and hotel',
  )
}
console.log(liftTrips, 'lift trips checked, all 29 levels and hotel connected')

// Crossing a mapped threshold on foot should require no menu selection.
world.slice('L3')
// Walking past the sign is still Jewel L3. Change storeys only on
// reaching the actual T3 end of the west bridge.
assert(world.place({ x: -14.1, z: -56.9 }, 0.44, 4))
world.move(V(-0.84, 0, 0.54), 1 / 60)
assert(!world.ride && world.cut === 'L3')
// Follow the full centre of the sloping link, including the bend.
for (const [a, b] of [
  [
    [-14, -56.86],
    [-19.77, -53.25],
  ],
  [
    [-19.77, -53.25],
    [-19.62, -30.88],
  ],
]) {
  for (let i = 0; i <= 200; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / 200,
      z = a[1] + ((b[1] - a[1]) * i) / 200
    assert(world.decks[4].clear(x, z), 'Bridge obstruction at ' + x + ',' + z)
    const y = world.decks[4].offset(x, z) + heights.L3
    assert(
      Math.abs(
        y -
          heights.L2 -
          world.lower
            .find(({ model }) => model.level === 't3.l2')
            .model.offset(x, z),
      ) < 0.001,
    )
  }
}
assert(world.place({ x: -19.62, z: -30.88 }, 0, 4))
assert(Math.abs(world.avatar.position.y - heights.L2) < 0.05)
const direction = V(0, 0, 1)
for (let i = 0; i < 120; i++) world.move(direction, 1 / 60)
assert.equal(world.active.level, 't3.l2')
assert.equal(world.cut, 'L2')
assert(!world.ride)
assert(world.place({ x: -19.62, z: -29.76 }, 0, 2))
for (let i = 0; i < 120; i++) world.move(V(0, 0, -1), 1 / 60)
assert.equal(world.active.level, 'jewel.l3')
assert(Math.abs(world.avatar.position.y - heights.L2) < 0.15)
world.stop()
world.slice('L5')
const gate = world.decks[3].points.find((p) => p.kind === 'stairs')
assert(world.place(gate, 2, 3))
assert.equal(world.cut, 'L2M')

// Walk from the aisle through the actual entrance and back, at real movement
// speed. A valid point on each side alone doesn't prove the door is open.
let starts = 0,
  greenEntries = 0,
  redExits = 0
let storefronts = 0,
  escalators = 0,
  liftEntrances = 0
function offset(p, r, a) {
  return { x: p.x + r * Math.sin(a), z: p.z + r * Math.cos(a) }
}
function approach(m, p, lift) {
  for (const r of lift ? [0.68, 0.5, 0.39] : [0.84, 0.65, 0.45, 0.325]) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      if (!world.place(offset(markerPosition(p), r, a), 0, m.index)) continue
      const v = V(-Math.sin(a), 0, -Math.cos(a))
      for (let f = 0; f < 36 && !world.ride && !world.lift; f++)
        world.move(v, 1 / 60)
      const boarded = lift ? world.lift?.p === p : world.ride?.link.p === p
      if (boarded && lift) {
        const pos = world.avatar.position.clone()
        world.move(v, 0.1, true)
        assert(pos.equals(world.avatar.position))
        assert(world.lift.options.length)
        assert(world.exitLift())
        assert(m.clear(world.avatar.position.x, world.avatar.position.z))
      }
      world.stop()
      if (boarded) return true
    }
  }
  return false
}
world.stop()
const verge = world.field.ground.getObjectByName('Grass verges')
verge.geometry.computeBoundingBox()
assert(
  verge.geometry.boundingBox.max.y < heights.L1 &&
    verge.geometry.boundingBox.max.y > heights.L1 - 0.022,
)
const transform = world.field.ground.scale.clone()
for (const label of cuts) {
  world.slice(label)
  assert(transform.equals(world.field.ground.scale))
  assert.equal(world.field.group.position.y, 0)
  const lot = world.field.ground.getObjectByName('Hub & Spoke')
  assert(lot.visible && lot.position.y === heights.L1)
  if (label === 'L1') {
    assert(world.decks.every((m) => !m || m.group.position.y === heights.L1))
    assert.equal(
      roadCurve(
        [
          [0, 0],
          [0, 1],
        ],
        0,
      ).getPoint(0.5).y,
      world.y,
    )
    assert(Math.abs(slidePoint(0).y - world.y - 0.12) < 1e-6)
  }
  if (label === 'B3') assert(Math.abs(slidePoint(1).y - world.y - 0.12) < 1e-6)
  if (label === 'L2') assert.equal(world.field.forecourt.position.y, world.y)
  if (label.startsWith('B')) {
    assert(world.y < 0)
    assert(world.decks.every((m) => !m || m.group.position.y < 0))
    assert.equal(
      world.field.land.group.children.filter((g) => g.visible).length,
      1,
    )
    assert(
      world.field.land.group.children
        .find((g) => g.visible)
        .children.some((mesh) => mesh.material?.stencilWrite),
    )
  }
  for (const m of world.decks.filter(
    (m) => m && m.index < 5 && levelName(m.level) === label,
  )) {
    for (const { door, title } of m.stores) {
      const start = offset(door, 0.2, door.a)
      assert(world.place(start, 0, m.index), title)
      const v = V(-Math.sin(door.a), 0, -Math.cos(door.a))
      let hint
      for (let i = 0; i < 21; i++) hint = world.move(v, 1 / 60)
      assert.equal(hint, title, m.level + ' · ' + title)
      v.negate()
      for (let i = 0; i < 21; i++) world.move(v, 1 / 60)
      const pos = world.avatar.position
      assert(Math.hypot(start.x - pos.x, start.z - pos.z) < 0.06, title)
      world.stop()
      storefronts++
    }
    for (const p of new Set(m.links.map((r) => r.p))) {
      assert(approach(m, p, false), JSON.stringify(p))
      assert(world.place(p, 6, m.index))
      const yaw = world.faceEntrance(p)
      world.move(V(-Math.sin(yaw), 0, -Math.cos(yaw)), 1 / 60)
      assert.equal(world.ride?.link.p, p)
      world.stop()
      starts++
      escalators++
    }
    for (const link of m.links) {
      const bank = world.bankFor(link)
      for (const enter of [true, false]) {
        const lane = enter ? link.up : !link.up
        const plate = enter ? 0 : bank.run
        const point = bank.point(lane, plate + (enter ? -0.22 : 0.22))
        // Some map symbols sit over a void. Test the physical approaches
        // with open pavement, plus all search starts above.
        if (!world.place(point, 0, m.index)) continue
        const toward = bank.point(lane, plate).sub(point).setY(0).normalize()
        for (let i = 0; i < 10 && !world.ride; i++) world.move(toward, 1 / 60)
        if (enter) {
          assert.equal(world.ride?.link, link)
          greenEntries++
        } else {
          assert(!world.ride)
          redExits++
        }
        world.stop()
      }
    }
    for (const p of new Set(m.lifts.map((r) => r.p))) {
      assert(approach(m, p, true), JSON.stringify(p))
      liftEntrances++
    }
  }
}
assert.equal(escalators, directory.filter((p) => p.kind === 'stairs').length)
assert(
  starts === 183 && greenEntries === connections && redExits === connections,
)
console.log(
  starts,
  'escalator searches,',
  greenEntries,
  'green entrances and',
  redExits,
  'red exits checked',
)
assert(storefronts > 650 && liftEntrances >= 190)
console.log(
  storefronts,
  'shop round trips,',
  escalators,
  'escalators and',
  liftEntrances,
  'lifts reached on foot',
)

// Walk from the T1 check-in level through the lift lobby into Orchis.
world.slice('L2')
const toOrchis = world.decks[0].lifts.find(
  ({ q }) => q.level === 't1.b1' && q.x === 4.39,
)
assert(toOrchis)
assert(world.place(toOrchis.p, 1.34, 0))
assert(world.travel(toOrchis))
assert(world.exitLift(toOrchis))
assert.equal(world.cut, 'B1')
for (let i = 0; i < 52; i++) world.move(V(0, 0, -1), 1 / 60)
assert(!world.lift && world.avatar.position.z < -80.55)
for (let i = 0; i < 160; i++) world.move(V(1, 0, 0), 1 / 60)
assert(world.avatar.position.x > 7.5)
world.stop()

// Idle belts move in opposite directions on the very same pair of meshes.
world.slice('L2')
const idle = [...world.visibleBanks][0]
idle.update(0.012)
const beltTime = idle.treads.userData.shaderTime
assert(beltTime)
assert.equal(idle.group.children.length, 2)
const beltStart = beltTime.value
const treadCount = idle.treadCount
const up = idle.treadAt(beltStart, 6).z,
  down = idle.treadAt(beltStart, treadCount / 2 + 6).z
world.update(1, 520, 0.016)
assert(Math.abs(beltTime.value - beltStart - idle.speed * 0.016) < 1e-6)
assert(
  Math.abs(idle.treadAt(beltTime.value, 6).z - up - idle.speed * 0.016) < 1e-6,
)
assert(
  Math.abs(
    idle.treadAt(beltTime.value, treadCount / 2 + 6).z -
      down +
      idle.speed * 0.016,
  ) < 1e-6,
)
console.log(
  'All X-ray stacks, two-way escalator geometry and tread contacts checked',
)

// Standing still on a moving tread should carry the traveller all the way.
// Compare walking and sprinting on the same clear length of concourse.
world.slice('L2')
const start = { x: -19.39, z: -85.38 }
for (const run of [false, true]) {
  assert(world.place(start, 0, 0))
  for (let i = 0; i < 3; i++) world.move(V(0, 0, -1), 1 / 60, run)
  assert(
    Math.abs(start.z - world.avatar.position.z - (run ? 2.85 : 1.14) * 0.05) <
      0.001,
  )
}
// The old symbol is now beside the fitted bank. Passing it should no
// longer pull the traveller sideways. Enter at the physical comb.
for (let i = 0; i < 10; i++) world.move(V(0, 0, -1), 1 / 60)
assert(!world.ride)
const nearT1 = world.decks[0].links.find((r) => r.up && r.p.x === -19.39)
const t1Bank = world.bankFor(nearT1)
const entrance = t1Bank.point(true, -0.22)
assert(world.place(entrance, 0, 0))
const forward = t1Bank.point(true, 0).sub(entrance).normalize()
for (let i = 0; i < 10 && !world.ride; i++) world.move(forward, 1 / 60)
assert(world.ride?.link.up)
let y = 0
for (let i = 0; i < 1600 && world.ride; i++) {
  const t = world.ride.elapsed / world.ride.duration
  world.move(V(), 1 / 60)
  if (t > 0.2 && t < 0.8) {
    assert(world.avatar.position.y > y)
    y = world.avatar.position.y
  }
}
assert(y > world.y - 0.12)
assert.equal(world.active.level, 't1.l3')
world.stop()

const endpoints = new Map()
let bends = 0
for (const [pts, l] of alignments) {
  const path = roadCurve(pts, l)
  let last
  for (const curve of path.curves) {
    const a = curve.getPoint(0),
      b = curve.getPoint(1)
    if (last) assert(last.distanceTo(a) < 1e-6)
    if (curve.isQuadraticBezierCurve3) bends++
    else assert(Math.abs(a.y - b.y) <= 0.22 * a.distanceTo(b) + 1e-6)
    last = b
  }
  for (const p of pts) {
    const h = altitude(p, l) || 0
    if (endpoints.has(String(p))) assert.equal(endpoints.get(String(p)), h)
    endpoints.set(String(p), h)
  }
}
assert.equal(
  bends,
  alignments.reduce((sum, [p]) => sum + p.length - 2, 0),
)
console.log(
  alignments.length,
  'road sections and',
  bends,
  'curved joins checked',
)

// Check the final curved deck heights, including short OSM bridge spans.
const spans = alignments.map(([pts, layer]) => ({
  layer,
  points: roadCurve(pts, layer).getPoints(6),
}))
// Include depressed roads under bridges, especially the T1 exit bend.
for (const { ramp, trace } of drives)
  if (ramp) spans.push({ layer: 0, points: trace })
let roadCrossings = 0
for (const { points: upper } of spans.filter((r) => r.layer === 1))
  for (const { points: lower } of spans.filter((r) => !r.layer))
    for (let i = 1; i < upper.length; i++)
      for (let j = 1; j < lower.length; j++) {
        const a = upper[i - 1],
          b = upper[i],
          c = lower[j - 1],
          d = lower[j]
        const rx = b.x - a.x,
          rz = b.z - a.z,
          sx = d.x - c.x,
          sz = d.z - c.z
        const det = rx * sz - rz * sx
        if (Math.abs(det) < 1e-8) continue
        const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / det
        const u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / det
        if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue
        const p = a.clone().lerp(b, t),
          q = c.clone().lerp(d, u)
        assert(p.y - q.y > 0.53, 'Bridge clearance at ' + p.x + ',' + p.z)
        roadCrossings++
      }
assert(roadCrossings >= 41)
// Test the actual generated edge strokes, independently of centreline
// connectivity. Dead ends and tunnel entries may end a painted line.
const unfinished = new Map(),
  streets = new Kit()
roads(streets, [], (a, b) => {
  for (const p of [a, b]) {
    assert(p.toArray().every(Number.isFinite))
    const id = [p.x, p.z].map((v) => Math.round(v * 1e5)).join()
    if (unfinished.has(id)) unfinished.delete(id)
    else unfinished.set(id, p)
  }
})
for (const p of unfinished.values())
  for (const q of unfinished.values()) {
    if (p === q || Math.abs(p.y - q.y) > 0.045) continue
    assert(p.distanceTo(q) >= 0.269, 'Unclosed road edge at ' + p.x + ',' + p.z)
  }
for (const [x, z] of [
  [-8.05, -3.11],
  [-7.37, -8.69],
])
  assert(
    streets.group.userData.portals.some(
      ([u, v]) => Math.hypot(x - u, z - v) < 0.3,
    ),
  )
console.log(
  roadCrossings,
  'road crossings, painted edge seams, L1 datum and T3 Link openings checked',
)

// All ten mapped ends of the Jewel crossings must also work on foot.
let crossings = 0
for (const label of ['L1', 'L2', 'L3']) {
  world.slice(label)
  for (const m of world.decks.slice(0, 5)) {
    for (const r of m.transfers.filter((r) => r.title.startsWith('Walk'))) {
      let success = false
      for (let i = 0; i < 16 && !success; i++) {
        const a = (i * Math.PI) / 8
        if (!world.place(offset(r.p, 1.21, a), 0, m.index)) continue
        const v = V(-Math.sin(a), 0, -Math.cos(a))
        for (let j = 0; j < 50 && !world.ride && !world.lift; j++)
          world.move(v, 1 / 60)
        success = world.ride?.link.q === r.q
        world.stop()
      }
      assert(success, m.level + ' ' + r.title)
      crossings++
    }
  }
}
assert.equal(crossings, 10)
console.log(crossings, 'Jewel crossing approaches verified')

// Georeferencing, freshness and runway movement must work without a network.
const { observation, runwayPosition, crossingPath } =
  await import('../src/flights.js')
const now = Date.UTC(2026, 0, 1)
const report = {
  lat: 1.355,
  lon: 103.988,
  track: (map.bearing * 180) / Math.PI,
  gs: 150,
  alt_baro: 3000,
  baro_rate: -600,
  seen_pos: 0,
}
const fix = observation(report, now, now + 10000)
assert(Math.abs(fix.pos.x) < 1e-6)
assert(Math.abs(fix.pos.z + 77.1666) < 0.001)
assert(Math.abs(fix.pos.y - 2900 * 0.03048) < 1e-5)
assert.equal(observation(report, now, now + 46000), null)
assert.equal(observation({ ...report, alt_baro: 'ground' }, now, now), null)
for (const landing of [true, false]) {
  const frame = (t) => runwayPosition(landing, t)
  const [[x, n], [u, s]] = map.runways[Number(landing)]
  for (let t = 0.1; t < 76; t += 0.1) {
    const { position: p } = frame(t)
    assert(p.z < frame(t - 0.1).position.z)
    assert(Math.abs(p.x - (x + ((p.z - n) / (s - n)) * (u - x))) < 1e-6)
    assert(p.y >= 0.26)
  }
  assert(
    landing
      ? frame(30).position.y > frame(36).position.y
      : frame(44).position.y > frame(36).position.y,
  )
  assert(
    landing
      ? frame(40).speed > frame(65).speed
      : frame(22).speed > frame(10).speed,
  )
}
const { taxiHeight } = await import('../src/roads.js')
for (const z of [105.68, 116.32]) {
  for (const x of [-11, -6.1, -3.69, -1.55, 0.6])
    assert(taxiHeight(x, z) > 0.23 + 0.85)
  assert(taxiHeight(20, z) < 0.11)
  const follow = crossingPath(z)
  assert(follow(0.5).y > 1.4)
  assert.equal(follow(0.6).x > follow(0.4).x, z > 110)
  for (let i = 1; i < 500; i++) {
    const a = follow(i / 500),
      b = follow((i - 1) / 500)
    assert(Math.abs(a.y - b.y) < 0.17 * a.distanceTo(b))
    assert(Math.abs(a.z - z) < 0.16)
  }
}
const { passengerTrain, travelFraction, tracks } =
  await import('../src/skytrain.js')
assert.equal(map.rails.length, 10)
const routes = new Set()
for (const i of [0, 1, 2]) {
  const m = interior(i)
  for (const { p, q, title } of m.transfers) {
    if (!title.startsWith('Skytrain')) continue
    const r = passengerTrain(p, q)
    routes.add(r.rail)
    for (const [stop, f] of [
      [p, +r.reverse],
      [q, 1 - Number(r.reverse)],
    ]) {
      const car = r.point(f)
      assert.equal(
        transit(stop.level, car.x, car.z),
        transit(stop.level, stop.x, stop.z),
        stop.title + ' carriage on wrong side',
      )
    }
    assert(r.seconds >= 50 && r.seconds < 125)
    assert(r.point(+r.reverse).distanceTo(V(p.x, 0, p.z)) < 4)
    assert(r.point(1 - Number(r.reverse)).distanceTo(V(q.x, 0, q.z)) < 4)
  }
  m.dispose()
}
assert.deepEqual(
  [...routes].sort((a, b) => a - b),
  [0, 1, 2, 3, 4, 6, 7, 8, 9],
)
for (const i of [6, 8]) {
  const a = tracks[i],
    b = tracks[i + 1]
  assert(
    a.getPoint(0).equals(b.getPoint(0)) && a.getPoint(1).equals(b.getPoint(1)),
  )
  for (let step = 0; step < 1000; step++) {
    const f = travelFraction(step / 1000)
    assert(a.getPoint(f).distanceTo(b.getPoint(1 - f)) > 0.38)
  }
}
console.log(
  'Skytrain directions, passing loops, bridge clearance, runway motion and ADS-B projection checked',
)

function checkClearances(field) {
  const fleet = field.traffic.fleet
  const pushed = new Set()
  assert(fleet.length >= 50)
  for (let t = 0; t < cycle; t += 0.5) {
    field.update(t, 536)
    for (let i = 0; i < fleet.length; i++) {
      const a = fleet[i]
      assert(
        a.visible && a.scale.x > 0.08,
        a.name + ' left the stand animation',
      )
      if (a.userData.phase === 'Pushback') pushed.add(a)
      for (let j = 0; j < i; j++) {
        const b = fleet[j]
        if (!b.visible) continue
        assert(
          a.position.distanceTo(b.position) > 6.5 * (a.scale.x + b.scale.x),
          `Gate aircraft ${a.name} and ${b.name} too close at ${t}s`,
        )
      }
    }
  }
  assert.equal(pushed.size, fleet.length)
  console.log(
    `Checked pushback and separation of ${fleet.length} gate aircraft across ${cycle} seconds`,
  )
}
checkClearances(firstField)
checkClearances(world.field)

// Gate estimates and surface tracks must not fill unrelated stands or
// turn anonymous service vehicles into planes.
const assigned = matchGates(firstField.traffic.stands, [
  { gate: 'A20' },
  { gate: 'A20' },
  { gate: 'XXX' },
])
assert.deepEqual(
  assigned.map((m) => m.flight.gate),
  ['A20'],
)
assert(nearField(V(82, 0, 348)))
assert(!nearField(V(82, 0, 401)))
assert(
  observation(
    { ...report, alt_baro: 'ground', flight: 'SIA123', gs: 0 },
    now,
    now,
  )?.surface,
)
assert.equal(observation({ ...report, lon: 104.1 }, now, now), null)

const circuits = loops()
assert(circuits.length >= 10)
for (const path of circuits) {
  assert(path.getLength() > 0)
  for (const [i, curve] of path.curves.entries()) {
    const previous = path.curves.at(i - 1)
    assert(previous.getPoint(1).distanceTo(curve.getPoint(0)) < 0.0001)
  }
}
world.slice('L3')
const bridgeDeck = world.decks[1]
assert(bridgeDeck.belts.length >= 14)
const belt = bridgeDeck.belts.find(({ center: p }) =>
  bridgeDeck.clear(p.x, p.z),
)
assert(belt && world.place(belt.center, 0, 1))
const beforeBelt = world.avatar.position.clone()
world.move(V(), 0.5)
assert(
  Math.abs(
    world.avatar.position.clone().sub(beforeBelt).dot(belt.axis) - 0.031,
  ) < 0.0001,
)
world.slice('B1')
const bay = world.decks[1]
assert(bay.busLane(6.18, -10) && !bay.clear(6.18, -10))
assert(bay.clear(7.34, -10.02))
world.slice('L4')
assert(
  world.field.trackHeight + 0.56 + 0.4 <
    world.decks[4].group.position.y - 0.104,
)
console.log(
  circuits.length,
  'closed traffic circuits, T2 boarding area, travelator, rail clearance and gate matching verified',
)

{
  // Equal-height anchors must keep their order through projection noise.
  for (const dy of [-1e-12, 0, 1e-12]) {
    const row = [0, 30, 60].map((x) => ({
      x,
      y: 100 + (x === 30 ? dy : 0),
      half: 20,
      h: 24,
    }))
    placeLabels(row)
    assert.equal(row[1].x, 30)
    assert.equal(row[1].bottom, 72)
  }
  function lift(x, pan = 0) {
    const items = placeLabels([
      { x: x + pan, y: 42.1 + pan, half: 20, h: 24 },
      { x: pan, y: 42.3 + pan, half: 20, h: 24 },
    ])
    return items[1].y - items[1].bottom
  }
  assert(Math.abs(lift(44) - 27.8) < 1e-6)
  assert.equal(lift(60), 0)
  for (let x = 40; x < 62; x += 0.25) {
    assert(Math.abs(lift(x) - lift(x, 0.35)) < 1e-6)
    assert(Math.abs(lift(x) - lift(x + 0.25)) < 0.5)
  }
}

{
  // A pan frees slots at the view edge. Existing pins keep their slots so
  // interior labels do not flicker at the pin limit.
  const pins = ['fun', 'gate', 'train', 'stairs'].map((kind) => ({ kind }))
  const visible = new Set([pins[3]])
  assert.deepEqual(
    stablePins(pins, visible, null).map((p) => p.kind),
    ['stairs', 'fun', 'gate', 'train'],
  )
  assert.deepEqual(
    stablePins(pins, visible, pins[1]).map((p) => p.kind),
    ['gate', 'stairs', 'fun', 'train'],
  )
}

// Ctrl/right press captures the stable canvas. A recycled pin must
// neither open a destination nor summon the browser context menu.
for (const css of ['.pin', '.label', '.callsign']) {
  const listeners = {}
  let captured,
    pressed = 0,
    dragged = false,
    released = false
  const root = {
    addEventListener(name, fn) {
      listeners[name] = fn
    },
  }
  const canvas = {
    setPointerCapture() {
      captured = 'canvas'
    },
    onpointerdown() {
      pressed++
    },
    onpointermove() {
      dragged = true
    },
  }
  const label = {
    setPointerCapture() {
      captured = 'label'
    },
  }
  mapLabels(
    root,
    canvas,
    () => dragged,
    () => {
      released = true
    },
  )
  function send(type, props = {}) {
    const event = {
      target: {
        closest: (selector) =>
          selector.split(',').includes(css) ? label : null,
      },
      detail: 1,
      pointerId: 2,
      preventDefault() {
        this.prevented = true
      },
      stopPropagation() {
        this.stopped = true
      },
      ...props,
    }
    listeners[type](event)
    return event
  }
  for (const modifier of [
    { ctrlKey: true },
    { button: 2 },
    { shiftKey: true },
  ]) {
    assert(send('pointerdown', modifier).prevented)
    assert.equal(captured, 'canvas')
    assert(send('contextmenu', modifier).prevented)
    assert(send('click', modifier).stopped)
  }
  send('pointerdown')
  assert.equal(pressed, 4)
  assert.equal(captured, 'label')
  assert(!send('click').stopped)
  send('pointermove')
  send('pointerup')
  assert(dragged && released && send('click').stopped)
  assert(!send('click', { detail: 0 }).stopped)
}

// A second touch on a control must not pinch the page or trigger the control.
{
  const listeners = {}
  const root = {
    addEventListener(type, fn) {
      listeners[type] = fn
    },
    removeEventListener(type) {
      delete listeners[type]
    },
  }
  lockPageGestures(root)
  const send = (type, props = {}) => {
    const event = {
      touches: [],
      preventDefault() {
        this.prevented = true
      },
      stopPropagation() {
        this.stopped = true
      },
      ...props,
    }
    listeners[type](event)
    return event
  }
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    assert(send(type).prevented)
  assert(listeners.touchmove)
  assert(!send('touchstart', { touches: undefined }).prevented)
  assert(!send('touchstart', { touches: [{}] }).prevented)
  assert(send('touchstart', { touches: [{}, {}] }).prevented)
  assert(send('click').prevented)
  send('touchend')
  const down = (pointerId, pointerType = 'touch') =>
    send('pointerdown', { pointerId, pointerType })
  assert(!down(1).prevented)
  assert(!send('click').prevented)
  assert(down(2).prevented)
  assert(!send('touchmove', { touches: [{}] }).prevented)
  assert(send('touchmove', { touches: [{}, {}] }).prevented)
  const blocked = send('click')
  assert(blocked.prevented && blocked.stopped)
  send('pointerup', { pointerId: 1 })
  assert(listeners.touchmove)
  send('pointerup', { pointerId: 2 })
  assert(listeners.touchmove)
  assert(send('click').prevented)
  down(3)
  assert(!send('click').prevented)
  down(4)
  assert(send('click').prevented)
  send('pointercancel', { pointerId: 3 })
  send('pointercancel', { pointerId: 4 })
  send('keydown')
  assert(!send('click').prevented)
  down(5)
  down(6)
  send('keydown')
  assert(!send('click').prevented)
  send('pointerup', { pointerId: 5 })
  send('pointerup', { pointerId: 6 })
  down(7)
  down(8)
  send('pointerdown', { pointerId: 9, pointerType: 'mouse' })
  assert(!send('click').prevented)
  send('pointerdown', { pointerId: 10, pointerType: 'mouse' })
  assert(!send('click').prevented)
}

const testPlane = jet(0x428f91, false, true)
const twinCount = testPlane.children.reduce((n, m) => n + m.count, 0)
for (const code of ['A388', 'B748', 'A346', 'A21N']) {
  fitAirframe(testPlane, airframe(code), true)
  testPlane.repaint(0xeacc31)
  const count = testPlane.children.reduce((n, m) => n + m.count, 0)
  assert(code === 'A21N' ? count === twinCount : count > twinCount)
  assert(testPlane.children.every((mesh) => mesh.parent === testPlane))
}

// Exercise the same stand across the entire catalogue. A missing logo,
// reused code or stale material should fail even without a WebGL context.
assert.equal(Object.keys(carriers).length, 109)
assert.deepEqual(Object.keys(schemes).sort(), Object.keys(carriers).sort())
for (const [code, entry] of Object.entries(carriers)) {
  assert.equal(airline(entry.icao + '103'), code)
  assert.equal(airline(code + ' 123'), code)
  testPlane.repaint(undefined, code)
  const finish = schemes[code]
  assert.match(finish.photo, /^https:\/\//)
  bodyArt(finish, () => {})
  const nacelle = testPlane.children.find(
    (m) => m.geometry.name === 'Engine nacelles',
  )
  const paint = new T.Color()
  nacelle.getColorAt(0, paint)
  assert.equal('#' + paint.getHexString(), finish.engine)
  const passenger = !['5X', 'FX', 'CV', '5Y', 'KZ', 'PO', '7L', 'K4'].includes(
    code,
  )
  for (const name of ['Passenger doors', 'Cabin glazing']) {
    const parts = testPlane.children.filter((o) => o.geometry.name === name)
    assert(parts.length && parts.every((o) => o.visible === passenger))
  }
  const skins = []
  for (const { material } of testPlane.children) {
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }
    material.onBeforeCompile(shader)
    if (!shader.uniforms.skin) continue
    skins.push(shader.uniforms.skin.value.name)
    assert(
      shader.uniforms.emblem.value.name.startsWith(code) ||
        shader.uniforms.emblem.value.name === entry.tail + '-tail',
    )
  }
  assert.deepEqual(skins.sort(), [code + 'body', code + 'fin'])
  const expected = [
    code,
    entry.tail ? entry.tail + '-tail' : entry.icon ? code + '-icon' : code,
  ]
  for (const name of expected) {
    const ext = entry.svg || name.endsWith('-tail') ? 'svg' : 'png'
    const bytes = readFileSync(
      new URL('../public/airlines/' + name + '.' + ext, import.meta.url),
    )
    if (ext === 'svg') assert.match(bytes.toString(), /<svg[^>]*viewBox=/)
    else {
      assert.equal(bytes.toString('ascii', 1, 4), 'PNG')
      assert(
        bytes.readUInt32BE(16) >= (name.endsWith('-icon') ? 70 : 150),
        'placeholder logo ' + code,
      )
    }
  }
}
testPlane.repaint(undefined, 'SQ')
assert(testPlane.children.every((m) => m.visible))
for (const [flight, expected] of [
  ['SIA22', ['SQ', 'SQ-tail']],
  ['SQ7', ['SQ', 'SQ-tail']],
  ['TR12', ['TR', 'TR']],
  ['TGW32', ['TR', 'TR']],
  ['TRY11', []],
]) {
  testPlane.repaint(undefined, airline(flight))
  const marks = []
  for (const { material } of testPlane.children) {
    const shader = {
      uniforms: {},
      vertexShader: '#include <project_vertex>',
      fragmentShader: '#include <color_fragment>',
    }
    material.onBeforeCompile(shader)
    if (shader.uniforms.emblem) {
      marks.push(shader.uniforms.emblem.value.name)
      assert.match(shader.vertexShader, /instanceMatrix/)
      assert.match(shader.fragmentShader, /texture2D/)
    }
  }
  assert.deepEqual(marks.sort(), expected)
}

{
  const original = globalThis.document
  const layers = new Set(),
    copies = []
  globalThis.document = {
    createElement: () => ({
      style: { opacity: 1 },
      getContext: () => ({
        drawImage(source) {
          copies.push(source)
        },
      }),
      remove() {
        layers.delete(this)
      },
    }),
  }
  const canvas = {
    width: 900,
    height: 600,
    after(layer) {
      layers.add(layer)
    },
  }
  const fade = levelFade(canvas),
    focus = V(),
    target = V(0, 10, 0)
  fade.capture(() => {}, focus, 40, 3, 0.7)
  let frame
  for (let i = 0; i < 3; i++) frame = fade.step(0.05, focus, target, 20, -3, 1)
  assert(
    frame.yaw > 3 &&
      frame.yaw < Math.PI &&
      frame.pitch > 0.7 &&
      frame.pitch < 1,
  )
  assert(frame.span < 40 && frame.span > 30 && focus.y > 0 && focus.y < 5)
  const layer = [...layers][0]
  assert(layer.style.opacity > 0 && layer.style.opacity < 1)
  assert.ok(!layer.style.transform)
  fade.capture(() => {}, focus, frame.span, frame.yaw, frame.pitch)
  assert.equal(copies.at(-1), layer)
  assert.equal(layers.size, 1)
  const before = focus.clone()
  while (fade.active) frame = fade.step(0.05, focus, target, 20, -3, 1)
  assert(before.y < focus.y && focus.equals(target))
  assert.deepEqual(frame, { span: 20, yaw: -3, pitch: 1 })
  assert.equal(layers.size, 0)
  assert(smooth(0.01) < 0.001 && smooth(0.99) > 0.999)
  globalThis.document = original
}

// A view change with a fixed heading tracks the frozen snapshot.
{
  const original = globalThis.document
  const layers = new Set(),
    copies = []
  const ctx = {
    drawImage(source) {
      copies.push(source)
    },
    translate() {},
    scale() {},
    setTransform() {},
  }
  globalThis.document = {
    createElement: () => ({
      style: { opacity: 1 },
      getContext: () => ctx,
      remove() {
        layers.delete(this)
      },
    }),
  }
  const canvas = {
    width: 900,
    height: 600,
    after(layer) {
      layers.add(layer)
    },
  }
  const fade = levelFade(canvas),
    focus = V(),
    target = V(10, 2, -4),
    yaw = 0.8,
    pitch = 0.6
  fade.capture(() => {}, focus, 40, yaw, pitch)
  let frame
  for (let i = 0; i < 6; i++)
    frame = fade.step(0.05, focus, target, 20, yaw, pitch)
  const layer = [...layers][0],
    dx = -focus.x,
    dy = -focus.y,
    dz = -focus.z,
    right = dx * Math.cos(yaw) - dz * Math.sin(yaw),
    up =
      dy * Math.cos(pitch) -
      dx * Math.sin(yaw) * Math.sin(pitch) -
      dz * Math.cos(yaw) * Math.sin(pitch)
  assert.equal(
    layer.style.transform,
    `translate(${(right * 600) / frame.span}px,${(-up * 600) / frame.span}px) scale(${40 / frame.span})`,
  )
  const transform = layer.style.transform
  frame = fade.step(0.05, focus, target, 20, yaw + 0.1, pitch)
  assert.equal(layer.style.transform, transform)
  fade.capture(() => {}, focus, frame.span, yaw, pitch)
  assert.equal(copies.at(-1), layer)
  assert.equal(layers.size, 1)
  while (fade.active) frame = fade.step(0.05, focus, target, 20, yaw, pitch)
  assert.equal(layers.size, 0)
  globalThis.document = original
}

// A cached report must not move the clock back. Playback keeps its own time.
{
  const server = Date.UTC(2026, 0, 1, 16)
  let local = server - 3600000
  const now = () => local
  const source = feedClock(now)
  const clock = mapClock(false, now, source.read)
  const date = new Date(server).toUTCString()
  assert.equal(clock.timestamp, local)
  assert(!source.sync(server, null))
  assert(!source.sync(server - 46000, date))
  assert.equal(clock.timestamp, local)
  assert(source.sync(server - 20000, date))
  assert.equal(clock.minutes, 0)
  clock.setHour(1)
  assert.equal(clock.timestamp, server + 3600000)
  clock.reset()
  local += 21000
  assert.equal(clock.timestamp, server + 21000)
  clock.setRate(5)
  assert(source.sync(server + 25000, new Date(server + 25000).toUTCString()))
  local += 2000
  assert.equal(clock.timestamp, server + 31000)
  clock.reset()
  assert.equal(clock.timestamp, server + 27000)
  assert(!source.sync(NaN, date))
  assert.equal(source.read(), server + 27000)
}

// Shared timestamps pause playback at the saved instant.
{
  let now = Date.parse('2026-01-01T00:00:00Z')
  const timestamp = Date.parse('2026-06-15T03:30:00Z')
  const clock = mapClock(false, () => now)
  clock.setTimestamp(timestamp)
  assert.equal(clock.timestamp, timestamp)
  assert(clock.paused && !clock.live)
  now += 60000
  assert.equal(clock.timestamp, timestamp)
  clock.setRate(1, false)
  now += 5000
  assert.equal(clock.timestamp, timestamp + 5000)
  assert.throws(() => clock.setTimestamp(NaN), RangeError)
  assert.throws(() => clock.setTimestamp(1.5), RangeError)
}

// Wall time advances while the renderer is suspended. Accelerating or
// pausing affects the miniature only, and reset also crosses midnight.
{
  let now = Date.parse('2026-01-01T15:59:00Z')
  const clock = mapClock(false, () => now)
  assert(clock.live)
  assert(!mapClock(true, () => now).live)
  assert.equal(clock.minutes, 1439)
  now += 120000
  assert.equal(clock.minutes, 1)
  clock.setRate(20)
  assert(!clock.live)
  clock.setRate(1)
  assert(!clock.live)
  clock.setRate(20)
  now += 60000
  assert.equal(clock.minutes, 21)
  clock.setRate(20, true)
  now += 300000
  assert.equal(clock.minutes, 21)
  for (let hour = 0; hour < 24; hour++) {
    clock.setHour(hour)
    assert.equal(clock.timestamp, Date.UTC(2026, 0, 2, hour - 8))
    assert.equal(clock.minutes, hour * 60)
    assert(clock.paused && clock.speed === 20)
  }
  assert.throws(() => clock.setHour(24), RangeError)
  clock.setRate(20, false)
  now += 180000
  assert.equal(clock.minutes, 0)
  assert.equal(clock.timestamp, Date.UTC(2026, 0, 2, 16))
  clock.reset()
  assert.equal(clock.minutes, 10)
  assert.equal(clock.speed, 1)
  assert(!clock.paused && clock.live)
}
{
  let now = 1000000,
    calls = 0,
    fail = true
  const get = gateCache(
    async () => {
      calls++
      if (fail) throw Error('transient board failure')
      return { now, flights: [{ gate: 'F35' }] }
    },
    () => now,
    () => {},
  )
  assert.equal(await get(), null)
  fail = false
  now += 21000
  const [a, b] = await Promise.all([get(), get()])
  assert.equal(a.flights[0].gate, 'F35')
  assert.equal(a, b)
  assert.equal(calls, 2)
  now += 121000
  fail = true
  assert.equal(await get(), a)
  assert.equal(calls, 3)
  now = a.now + freshness
  assert.equal(await get(), null)
  now += 21000
  fail = false
  assert.equal((await get()).now, now)
}
console.log(
  'Singapore clock, reset, gate retries, shared refresh and expiry verified',
)

{
  const drag = [
    { clientX: 0, clientY: 0, timeStamp: 0 },
    { clientX: 30, clientY: -40, timeStamp: 50 },
  ]
  const [x, y] = panGlide(drag, 50)
  assert(x > 0 && Math.abs(y / x + 4 / 3) < 1e-6)
  assert.deepEqual(panGlide(drag, 140), [0, 0])
  assert.deepEqual(panGlide([], 50), [0, 0])
  const pitch = touchPitch()
  const pair = (x, y) => [
    { clientX: x - 40, clientY: y },
    { clientX: x + 40, clientY: y },
  ]
  pitch.start(pair(0, 0))
  assert.equal(pitch.move(pair(0, 10), 0), 10)
  assert(pitch.active)
  pitch.reset()
  assert(!pitch.active)
  pitch.start(pair(0, 0))
  assert.equal(pitch.move(pair(10, 0), 0), 0)
  assert(!pitch.active)
  pitch.reset()
  pitch.start(pair(0, 0))
  pitch.move(
    [
      { clientX: -40, clientY: 10 },
      { clientX: 40, clientY: 0 },
    ],
    0,
  )
  assert.equal(
    pitch.move(
      [
        { clientX: -40, clientY: 130 },
        { clientX: 40, clientY: 0 },
      ],
      150,
    ),
    0,
  )
  assert(!pitch.active)
  pitch.reset()
  pitch.start([
    { clientX: 0, clientY: -40 },
    { clientX: 0, clientY: 40 },
  ])
  assert.equal(
    pitch.move(
      [
        { clientX: 0, clientY: -30 },
        { clientX: 0, clientY: 50 },
      ],
      0,
    ),
    0,
  )
  assert(!pitch.active)
  pitch.reset()
  assert(!pitch.pending)
  assert.equal(pitch.move(pair(0, 10), 0), 0)
  assert(!pitch.active)
  pitch.start(pair(0, 0))
  assert(pitch.pending)
  assert.equal(
    pitch.move(
      [
        { clientX: -40, clientY: 10 },
        { clientX: 40, clientY: 0 },
      ],
      0,
    ),
    0,
  )
  assert(pitch.pending)
  assert(!pitch.active)
  assert.equal(
    pitch.move(
      [
        { clientX: -40, clientY: 10 },
        { clientX: 40, clientY: 10 },
      ],
      10,
    ),
    10,
  )
  assert(pitch.active)
  assert(!pitch.pending)
}

// Keep the T4 shophouses above the shops and out of the concourse.
{
  const parts = []
  const record = (...part) => parts.push(part)
  heritage({ box: record, ball: record })
  assert.equal(parts.filter(([, , , , , h]) => h === 0.7).length, 8)
  for (const [, x, partY, z, w, , d] of parts) {
    assert(x - w / 2 >= 28.099 && x + w / 2 <= 32.181)
    assert(z - d / 2 >= 168 && z + d / 2 <= 168.41)
    // Keep the two wide food shop signs clear.
    if (partY < 0.41)
      for (const [left, right] of [
        [28.17, 29.08],
        [29.18, 30.63],
      ])
        assert(x + w / 2 <= left || x - w / 2 >= right)
  }
}

for (const level of [
  'Roof',
  'L1',
  'L2',
  'L3',
  'L4',
  'L5',
  'L1M',
  'L2M',
  'L3M',
  'B1',
  'B2',
  'B3',
]) {
  const id = level === 'Roof' ? '' : level.toLowerCase()
  const focus = { x: -36.736, y: -0.81, z: 100.1 }
  const hash = mapHash(focus, 101.25, -1.2, 0.7, level)
  const view = readHash(hash)
  assert.equal(view.level, level)
  assert.equal(view.span, 101.25)
  for (const [key, value] of Object.entries({
    ...focus,
    yaw: -1.2,
    pitch: 0.7,
  }))
    assert.ok(Math.abs(view[key] - value) < 0.0001)
  assert.equal(mapHash(view, view.span, view.yaw, view.pitch, level), hash)
  const params = new URLSearchParams(hash.slice(1))
  const code = params.get('view')
  assert.match(code, /^[a-z0-9]{31}$/)
  assert.equal(params.get('level'), id || null)
  assert.equal(hash, hash.toLowerCase())
  assert.deepEqual(readHash(hash.toUpperCase()), view)
  const extra = `#mode=Test&level=${id}&view=${code}`
  assert.deepEqual(readHash(extra), view)
  assert.equal(
    mapHash(focus, 101.25, -1.2, 0.7, level, extra),
    hash + '&mode=Test',
  )
  assert.equal(readHash(`#view=${code}&level=99`), undefined)
  assert.equal(readHash(`#view=${code.slice(1)}`), undefined)
  const timestamp = Date.UTC(2026, 11, 29, 4, 30)
  const timed = mapHash(focus, 101.25, -1.2, 0.7, level, '', timestamp)
  assert.equal(new URLSearchParams(timed.slice(1)).get('t'), String(timestamp))
  assert.equal(readHash(timed).timestamp, timestamp)
  assert.equal(
    mapHash(view, view.span, view.yaw, view.pitch, level, timed),
    hash,
  )
  assert.equal(
    mapHash(view, view.span, view.yaw, view.pitch, level, timed, timestamp),
    timed,
  )
  assert.deepEqual(readHash(`#view=${code}&level=${id}&t=bad`), view)
}

// A view at 10,000 feet must keep its altitude.
{
  const hash = mapHash({ x: 0, y: 304.8, z: 0 }, 21, 0, 0.72, 'Roof')
  assert.ok(Math.abs(readHash(hash).y - 304.8) < 0.0001)
}

{
  const calls = []
  const taps = tapZoom(
    () => calls.push('select'),
    (...args) => calls.push(args),
  )
  const tap = {
    clientX: 50,
    clientY: 60,
    timeStamp: 100,
    type: 'pointerup',
    pointerType: 'touch',
  }
  const second = { ...tap, clientX: 55, timeStamp: 250 }
  taps.defer(tap)
  taps.start(second, true)
  assert(taps.finish(second, false))
  taps.defer(tap)
  taps.start(second, true)
  assert(taps.move({ ...second, clientY: 210 }, true))
  assert(taps.move(second, true))
  assert(taps.finish(second, true))
  assert.deepEqual(calls, [
    [2, 55, 60, true],
    [2, 55, 60],
    [0.5, 55, 60],
  ])
  taps.defer(tap)
  taps.start({ ...second, clientX: 100 }, true)
  assert.equal(calls.at(-1), 'select')
  assert(!taps.finish(second, false))
  taps.defer(tap)
  taps.start(second, true)
  taps.start(second, false)
  assert(!taps.move(second, true))

  const click = { ...tap, pointerType: 'mouse' }
  const next = { ...second, pointerType: 'mouse' }
  calls.length = 0
  taps.defer(click)
  taps.start(next, true)
  assert(taps.finish(next, false))
  taps.defer(click)
  taps.start(next, true)
  assert(!taps.move({ ...next, clientY: 210 }, true))
  assert(!taps.finish(next, true))
  assert.deepEqual(calls, [[2, 55, 60, true]])
  taps.defer(click)
  taps.start(second, true)
  assert(!taps.finish(second, false))
  assert.equal(calls.at(-1), 'select')

  calls.length = 0
  taps.defer(tap)
  taps.cancelPending()
  taps.start(second, true)
  assert(!taps.finish(second, false))
  assert.deepEqual(calls, [])
}

// A rotate gesture changes the raw view angles before the render updates
// the smoothed angles. The paused-frame signature must notice that change.
{
  const base = {
    revision: 1,
    liveCount: 0,
    fadeActive: false,
    span: 300,
    walking: false,
    drop: false,
    avatarYaw: 0,
    yaw: 0.5,
    pitch: 0.9,
    viewYaw: 0.5,
    viewPitch: 0.9,
    zoom: 0.8,
    width: 1280,
    height: 800,
    labels: true,
    focus: [10, 20, 30],
  }
  assert.equal(frameSignature(base), frameSignature({ ...base }))
  assert.notEqual(
    frameSignature(base),
    frameSignature({ ...base, yaw: base.yaw + 0.1 }),
  )
  assert.notEqual(
    frameSignature(base),
    frameSignature({ ...base, pitch: base.pitch - 0.1 }),
  )
}
