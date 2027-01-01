import { aircraftFixtures } from './aircraft-fixtures.js'
import { hallLight, Illuminated } from '../src/lighting.js'
import { drives, stops as busStops } from '../src/basement.js'
import excavations from '../data/excavations.json' with { type: 'json' }
import { slidePoint, shortSlide } from '../src/t3.js'
import { platformAt, onGuideway, trainOpening } from '../src/skytrain.js'
import assert from 'node:assert/strict'
import { campus, cuts, shuttlePath, height } from '../src/campus.js'
import { levelName, directory, inside } from '../src/inside.js'
import {
  alongKerb,
  porticos,
  jewelCrossings,
  sidewalk,
  nearKerb,
} from '../src/frontage.js'
import { kerbs } from '../src/kerbs.js'
import map from '../data/geography.json' with { type: 'json' }
import bridgeData from '../data/bridges.json' with { type: 'json' }
import layout from '../data/layout.json' with { type: 'json' }
import frontages from '../data/frontages.json' with { type: 'json' }
import { ways, cargoWays, roads, onRoad, loops, ribbons } from '../src/roads.js'
import { Kit, T } from '../src/kit.js'
import { heights } from '../src/grade.js'
import {
  airspace,
  flightPeriod,
  bridgePeriod,
  runwayTraffic,
  nearField,
} from '../src/flights.js'

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }),
}
const world = campus(aircraftFixtures)
const gateLane = (level, x, z) => {
  for (const bridge of bridgeData[level] || []) {
    const [gx, gz] = bridge.root,
      [ux, uz] = bridge.tangent,
      nx = -uz,
      nz = ux,
      dx = x - gx,
      dz = z - gz,
      depth = dx * nx + dz * nz
    if (
      depth > -0.06 &&
      depth < 0.8 &&
      Math.abs(dx * ux + dz * uz) < Math.max(0.2, bridge.width / 2 + 0.06)
    )
      return true
  }
  if (level === 't4.l2')
    for (const [ref, g] of Object.entries(layout.gates)) {
      if (!ref.startsWith('G')) continue
      const [gx, gz, ux, uz] = g,
        dx = x - gx,
        dz = z - gz
      if (
        Math.abs(dx * ux + dz * uz) < 0.38 &&
        Math.abs(dx * uz - dz * ux) < 0.8
      )
        return true
    }
  return false
}
// Compare the shader palette with the original linear RGB buffers.
{
  const direct = ribbons()
  const indexed = ribbons([0xffffff])
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([x, z]) => new T.Vector3(x, 0, z))
  for (const color of [0x667788, 0xf6c355, 0xffffff, 0x667788]) {
    direct.quad(...corners, color)
    indexed.quad(...corners, color)
  }
  const mesh = indexed.finish()
  const shader = { uniforms: {}, vertexShader: '#include <color_vertex>' }
  mesh.material.onBeforeCompile(shader)
  const palette = shader.uniforms.pavementColors.value
  const indices = mesh.geometry.attributes.color.array
  const rgb = new Float32Array(indices.length * 3)
  indices.forEach((index, i) => palette[index].toArray(rgb, i * 3))
  assert.deepEqual(rgb, direct.finish().geometry.attributes.color.array)
}
for (const model of [world.avatar, world.cabin]) {
  let meshes = 0
  model.traverse((o) => {
    if (!o.isMesh) return
    meshes++
    assert.equal(
      o.material.onBeforeCompile,
      hallLight,
      'unlit traveller or lift',
    )
  })
  assert(meshes > 0)
}
const stripes = []
world.field.forecourt.traverse((o) => {
  if (!o.isInstancedMesh) return
  const mat = new T.Matrix4()
  for (let i = 0; i < o.count; i++) {
    o.getMatrixAt(i, mat)
    if (Math.abs(mat.elements[0] - 0.82) > 0.001) continue
    assert(o.material instanceof Illuminated)
    assert(
      Math.min(...o.material.emissive.toArray()) > 0.58,
      'dark zebra stripe',
    )
    stripes.push(new T.Vector3().setFromMatrixPosition(mat))
  }
})
assert.equal(stripes.length, 42)
for (const x of jewelCrossings)
  for (const z of [-71.5, -69.66])
    for (let j = -3; j <= 3; j++)
      assert(
        stripes.some(
          (p) => p.distanceTo(new T.Vector3(x, 0.033, z + j * 0.172)) < 0.001,
        ),
      )

// Stay within the shared lounge so the search cannot escape via the corridor.
function reach(m, p, door, direction) {
  const walk = door && sidewalk(m.level)
  const step = 0.065,
    todo = [[0, 0]],
    seen = new Set()
  for (const [i, j] of todo) {
    if (seen.has(i + ',' + j)) continue
    seen.add(i + ',' + j)
    const x = p.x + i * step,
      z = p.z + j * step
    if (direction && (x - p.x) * direction.x + (z - p.z) * direction.z < -0.025)
      continue
    if (!m.clear(x, z) || (!m.support(x, z) && !walk?.(x, z))) continue
    if (i * i + j * j >= (direction ? 10 : 15) ** 2) {
      if (
        !door ||
        (m.support(x, z) &&
          (x - door.x) * Math.sin(door.a) + (z - door.z) * Math.cos(door.a) <
            -0.4)
      )
        return true
      continue
    }
    todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  return false
}

// Query the final glass instances independently of the walking collision
// function. Project their two local horizontal axes onto the passenger map.
function glazing(group) {
  const panels = []
  for (const mesh of group?.children ?? []) {
    assert(mesh.material.transparent && mesh.material.opacity < 0.8)
    for (let i = 0; i < mesh.count; i++) {
      const matrix = new T.Matrix4()
      mesh.getMatrixAt(i, matrix)
      const e = matrix.elements
      const w = Math.hypot(e[0], e[2]),
        d = Math.hypot(e[8], e[10])
      panels.push({
        x: e[12],
        z: e[14],
        c: e[0] / w,
        s: e[2] / w,
        w: w / 2,
        d: d / 2,
      })
    }
  }
  return (x, z, pad = 0.04) =>
    panels.some((p) => {
      const dx = x - p.x,
        dz = z - p.z
      return (
        Math.abs(dx * p.c + dz * p.s) < p.w + pad &&
        Math.abs(dz * p.c - dx * p.s) < p.d + pad
      )
    })
}
const curbRoot = new T.Group(),
  cabFrames = []
kerbs(curbRoot, cabFrames)
const halls = curbRoot.children.filter((c) =>
  c.getObjectByName('Entrance glazing'),
)
assert.equal(halls.length, porticos.length)
let doors = 0,
  flights = 0,
  belts = 0,
  readers = 0
let rows = 0,
  reclaimCount = 0,
  ticketDesks = 0
let rooms = 0,
  perimeters = 0
const failures = []
function check(ok, what, p) {
  if (!ok) failures.push(what + ' at ' + p.x.toFixed(3) + ',' + p.z.toFixed(3))
}
// Trace both ends of each real bay, including the independently drawn taxi
// rank. Follow the rendered road sections until they reach a surface way.
// Compare the actual vertices, not just the graph. A perpendicular
// ramp ending on the centre of the road used to pass this check.
const surfaceVertices =
  world.field.group.getObjectByName('Surface pavement').geometry.attributes
    .position
// Keep the same rounding as Three.js on flat and sloping triangles.
const reference = new T.BufferGeometry()
reference.setAttribute('position', surfaceVertices)
reference.computeVertexNormals()
assert.deepEqual(
  world.field.group.getObjectByName('Surface pavement').geometry.attributes
    .normal.array,
  reference.attributes.normal.array,
)
function pavedEdge([a, b], name) {
  for (const q of [a, b]) {
    let found = false
    for (let i = 0; i < surfaceVertices.count; i++) {
      if (
        Math.abs(surfaceVertices.getX(i) - q.x) < 0.0001 &&
        Math.abs(surfaceVertices.getZ(i) - q.z) < 0.0001 &&
        Math.abs(surfaceVertices.getY(i) - q.y) < 0.0001
      ) {
        found = true
        break
      }
    }
    assert(found, name + ' unmatched pavement at ' + q.toArray())
  }
}
// Use the actual vertices of the three long bus ramps. Check both kerbs
// as well as the centre since the inner edge of a bend has less run.
const busRamps = new Map()
const limits = { 'T1 east': 0.105, 'T2 north': 0.05, 'T2 south': 0.05 }
function inspectRamp(name, pos, at) {
  const tracks = []
  for (const f of [0, 0.5, 1]) {
    const samples = []
    let last = 0
    for (let i = 0; i < pos.count; i += 18) {
      const a = at(i).lerp(at(i + 5), f),
        b = at(i + 1).lerp(at(i + 2), f)
      const slope = (b.y - a.y) / Math.hypot(b.x - a.x, b.z - a.z)
      assert(
        slope >= -0.0001 && slope <= limits[name],
        name + ' grade ' + slope + ' at ' + a.toArray(),
      )
      assert(
        Math.abs(slope - last) < 0.01,
        name + ' abrupt change of grade at ' + a.toArray(),
      )
      last = slope
      if (!i) samples.push(a)
      samples.push(b)
    }
    assert(last < 0.005, name + ' steep crest')
    tracks.push(samples)
  }
  busRamps.set(name, tracks)
}
let sections = 0
function checkDrives(level) {
  // The service ramps have solid retaining walls down to the B1 slab.
  if (level === 'B1') {
    for (const drive of drives.filter((d) => d.service)) {
      for (const [i, point] of drive.trace.entries()) {
        const { side, width } = drive.sections[i]
        for (const edge of [-1, 0, 1]) {
          const p = point.clone().addScaledVector(side, (edge * width) / 2)
          check(!world.decks[2].clear(p.x, p.z), 'walk into ' + drive.name, p)
        }
      }
    }
  }
  const layer = world.field.land.group.children.find((g) => g.visible)
  const roads = layer.getObjectByName('Basement approaches')
  const graph = new Map(),
    external = new Set()
  const node = (p) =>
    p
      .toArray()
      .map((v) => Math.round(v * 100))
      .join(',')
  const connect = (a, b) => {
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      if (!graph.has(u)) graph.set(u, [])
      graph.get(u).push(v)
    }
  }
  const holes = excavations[level].map((p) => ({ p }))
  // Probe the actual triangles wherever a ground road enters the cut.
  // The previous three-way search lost roads split into short OSM ways.
  const context = roads.getObjectByName('Surface links')
  const pos = context.geometry.attributes.position
  const cells = new Map()
  const key = (x, z) => Math.floor(x) + ',' + Math.floor(z)
  for (let i = 0; i < pos.count; i += 3) {
    const triangle = new T.Triangle(
      ...[i, i + 1, i + 2].map((j) =>
        new T.Vector3().fromBufferAttribute(pos, j),
      ),
    )
    const { min, max } = new T.Box3().setFromPoints([
      triangle.a,
      triangle.b,
      triangle.c,
    ])
    for (let x = Math.floor(min.x); x <= max.x; x++)
      for (let z = Math.floor(min.z); z <= max.z; z++) {
        const id = key(x, z)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push(triangle)
      }
  }
  let covered = 0
  for (const { path, l } of ways) {
    if (l !== 0) continue
    const n = Math.ceil(path.getLength() / 0.15)
    for (let i = 0; i < n; i++) {
      const q = path.getPoint((i + 0.5) / n)
      if (!holes.some((h) => inside(h, q.x, q.z))) continue
      const hit = cells
        .get(key(q.x, q.z))
        ?.some(
          (t) =>
            t.closestPointToPoint(q, new T.Vector3()).distanceTo(q) < 0.015,
        )
      check(hit, level + ' missing surface road', q)
      if (hit) covered++
    }
  }
  assert(covered > 0)
  console.log(level, covered, 'surface samples inside cut')
  const glazingTests = world.decks
    .filter((m) => m && levelName(m.level) === level)
    .map((m) => glazing(m.group.getObjectByName('Balustrades and glazing')))
  for (const { name, trace, ramp, sections: profile } of drives.filter(
    (d) => d.level === level,
  )) {
    const mesh = roads.getObjectByName(name)
    assert(mesh, name + ' approach missing from selected cut')
    const pos = mesh.geometry.attributes.position
    const at = (i) => new T.Vector3().fromBufferAttribute(pos, i)
    // Each ribbon section consists of the deck and two vertical faces.
    assert.equal(pos.count, (trace.length - 1) * 18)
    if (limits[name]) inspectRamp(name, pos, at)
    let last
    for (let j = 0; j < trace.length - 1; j++) {
      const i = j * 18,
        a = at(i),
        b = at(i + 1),
        c = at(i + 2),
        d = at(i + 5)
      if (last)
        assert(
          last[0].distanceTo(a) < 0.0001 && last[1].distanceTo(d) < 0.0001,
          name + ' broken seam',
        )
      assert(
        a.clone().lerp(d, 0.5).distanceTo(trace[j]) < 0.0001,
        name + ' centre',
      )
      assert(
        Math.abs(b.distanceTo(c) - profile[j + 1].width) < 0.0001,
        name + ' width',
      )
      const forward = trace[j + 1].clone().sub(trace[j])
      for (const [p, q] of [
        [a, b],
        [d, c],
      ])
        assert(q.clone().sub(p).dot(forward) > 0, name + ' folded edge ' + j)
      last = [b, c]
      for (const u of [0.19, 0.5, 0.81]) {
        const q = a.clone().lerp(d, u)
        if (q.y < 0)
          check(
            holes.some((h) => inside(h, q.x, q.z)),
            name + ' buried asphalt',
            q,
          )
        if (q.y < heights[level] + 0.3)
          check(
            !glazingTests.some((rail) => rail(q.x, q.z, 0.02)),
            name + ' glazing in lane',
            q,
          )
      }
      sections++
    }
    const end = last[0].clone().lerp(last[1], 0.5)
    assert(end.distanceTo(trace.at(-1)) < 0.0001, name + ' end')
    if (ramp) {
      assert(
        ways.some(
          (r) =>
            r.l === 0 &&
            [0, 1].some((u) => r.path.getPoint(u).distanceTo(end) < 0.001),
        ),
        name + ' missing surface tie-in',
      )
      pavedEdge(last, name)
      // A folded quad still shares both vertices. Require progressive
      // edges and a clear bus-height path under the modelled lintel.
      const frame = roads.getObjectByName(name + ' entrance')
      assert(frame, name + ' missing covered approach')
      frame.updateWorldMatrix(true, true)
      for (const f of [0.24, 0.5, 0.76]) {
        let covered = false
        for (let i = 0; i < pos.count; i += 18) {
          const a = at(i).lerp(at(i + 5), f),
            b = at(i + 1).lerp(at(i + 2), f)
          const travel = b.clone().sub(a)

          const eye = a.clone().add(new T.Vector3(0, 0.25, 0))
          const ray = new T.Raycaster(
            eye,
            travel.clone().normalize(),
            0,
            travel.length(),
          )
          assert(!ray.intersectObject(frame).length, name + ' blocked approach')
          const roof = new T.Raycaster(
            a,
            new T.Vector3(0, 1, 0),
            0,
            0.65,
          ).intersectObject(frame)[0]
          if (roof) {
            const minimum =
              name === 'T2 south'
                ? 0.42
                : level === 'B2' || name === 'T2 north'
                  ? 0.38
                  : 0.335
            check(
              roof.distance >= minimum,
              name + ' low roof ' + roof.distance,
              a,
            )
            covered = true
          }
        }
        assert(covered, name + ' uncovered lane')
      }
      external.add(node(end))
    }
    connect(node(trace[0]), node(end))
  }
  // Test the space under the lintel as well as the asphalt. A solid end
  // panel across either lane defeats a correctly snapped graph.
  const solids = []
  for (const m of world.decks.filter(
    (m) => m && levelName(m.level) === level,
  )) {
    m.group.updateMatrixWorld(true)
    m.group.traverse((o) => {
      if (o.isMesh) solids.push(o)
    })
  }
  let activeKerbs = 0
  for (const hall of world.field.group.children) {
    if (
      !hall.visible ||
      !hall.children.some((o) => o.name === 'Entrance glazing')
    )
      continue
    activeKerbs++
    hall.updateMatrixWorld(true)
    hall.traverse((o) => {
      if (o.isMesh) solids.push(o)
    })
  }
  assert.equal(
    activeKerbs,
    porticos.filter((p) => p.level.endsWith(level.toLowerCase())).length,
  )
  const terminal = (x, z, yaw, w, h) => {
    const ends = [-1, 1].map((s) =>
      node(
        new T.Vector3(
          x + (Math.sin(yaw) * s * w) / 2,
          heights[level] + h,
          z + (Math.cos(yaw) * s * w) / 2,
        ),
      ),
    )
    for (const id of ends)
      assert(graph.has(id), 'disconnected basement lane ' + id)
    for (const side of [-1, 1]) {
      const axis = new T.Vector3(Math.sin(yaw) * side, 0, Math.cos(yaw) * side)
      const eye = new T.Vector3(
        x,
        heights[level] + h + 0.277,
        z,
      ).addScaledVector(axis, w / 2 - 0.6)
      const ray = new T.Raycaster(eye, axis, 0, 0.69)
      const hits = ray.intersectObjects(solids, false)
      check(!hits.length, 'blocked vehicle portal', hits[0]?.point ?? eye)
    }
    connect(...ends)
  }
  for (const [key, [x, z, a, d]] of Object.entries(busStops))
    if (key.endsWith(level.toLowerCase())) terminal(x, z, a, d, 0.04)
  if (level === 'B1') {
    terminal(-4.15, -68.32, Math.PI / 2, 15.3, -0.004)
    for (const p of porticos.filter((p) => p.basement)) {
      const t = p.curb + p.width / 2
      terminal(
        p.x + Math.sin(p.a) * t,
        p.z + Math.cos(p.a) * t,
        p.a + Math.PI / 2,
        p.w,
        0.0155,
      )
    }
  }
  for (const [id, links] of graph)
    assert(
      external.has(id) || links.length >= 2,
      'cut-off underground approach ' + id,
    )
  for (const id of external)
    for (const next of graph.get(id)) external.add(next)
  assert.equal(external.size, graph.size, 'isolated underground road component')
}
// Inspect both passes on the real tower and compile the viaduct cut
// hook on the material used for the asphalt.
const tower = world.field.group.getObjectByName('Control tower')
assert(tower.renderOrder > 0)
for (const mesh of tower.children) {
  const mat = mesh.material
  assert(
    mat.stencilWrite &&
      mat.stencilFuncMask === 2 &&
      mat.stencilWriteMask === 0 &&
      mat.stencilRef === 2,
  )
  assert(
    tower.children.some(
      (o) =>
        o.geometry === mesh.geometry &&
        o.material.stencilFunc !== mat.stencilFunc,
    ),
  )
  if (mat.stencilFunc === T.EqualStencilFunc) {
    const shader = { fragmentShader: '#include <clipping_planes_fragment>' }
    mat.onBeforeCompile(shader)
    assert.match(shader.fragmentShader, /mod\(gl_FragCoord/)
  } else assert.equal(mat.stencilFunc, T.NotEqualStencilFunc)
}
const roadShader = {
  uniforms: {},
  vertexShader: '#include <project_vertex>',
  fragmentShader: '#include <clipping_planes_fragment>',
}
world.field.group
  .getObjectByName('Departure viaducts')
  .getObjectByProperty('isMesh', true)
  .material.onBeforeCompile(roadShader)
assert.match(roadShader.fragmentShader, /d=min\(d,t1\)/)
assert.equal(roadShader.fragmentShader.match(/discard/g)?.length, 1)
assert.match(roadShader.fragmentShader, /length\(q\)>mix/)
for (const label of cuts) {
  world.slice(label)
  let gardens = 0
  for (const { model } of world.lower) {
    if (model.overhead)
      assert(!model.overhead.visible, model.level + ' leaking overhead sign')
    if (model.garden?.visible) gardens++
  }
  for (const m of world.decks) {
    if (m?.overhead) assert(m.overhead.visible)
    if (m?.garden?.visible) gardens++
  }
  assert(gardens <= 1, 'duplicate garden')
  const halos = world.field.group.getObjectsByProperty('name', 'Window glow')
  for (const [i, halo] of halos.entries())
    assert.equal(
      halo.visible,
      !label.startsWith('B') && !world.decks[i],
      label + ' window glow ' + i,
    )
  assert.equal(
    world.field.group.getObjectByName('Control tower glow').visible,
    label === 'Roof',
  )
  assert.equal(
    roadShader.uniforms.atArrivals.value,
    ['L1', 'L1M'].includes(label),
    label,
  )
  for (const deck of world.decks)
    if (deck?.mesh) assert.equal(deck.mesh.material.stencilRef, 2)
  if (label === 'B1' || label === 'B2') checkDrives(label)
  if (['L1', 'B1', 'B2'].includes(label)) {
    const m = world.decks[2]
    for (let i = 0; i <= 240; i++) {
      const p = slidePoint(i / 240)
      if (Math.abs(p.y - world.y) < 0.115)
        assert(!m.support(p.x, p.z), label + ' slab over T3 slide')
    }
    if (label !== 'B1') {
      const entrance = label === 'L1' ? slidePoint(0) : shortSlide(0)
      for (let i = 1; i <= 20; i++)
        check(
          m.clear(entrance.x, entrance.z - i * 0.05),
          label + ' slide approach blocked',
          { x: entrance.x, z: entrance.z - i * 0.05 },
        )
    }
    const base = world.lower.find((l) => l.model.level === 't3.b3')
    assert(base.model.group.getObjectByName('Slide tube'))
  }
  for (const { model } of world.lower) {
    assert.equal(model.group.scale.y, 1, model.level)
    assert.equal(model.group.position.y, height(model.level))
    assert.equal(model.mechanisms.length, model.links.length, model.level)
    for (const b of model.mechanisms)
      assert.equal(b.group.visible, world.visibleBanks.has(b))
  }
  for (const m of world.decks.filter(
    (m) => m && levelName(m.level) === label && m.index < 5,
  )) {
    const rail = glazing(m.group.getObjectByName('Balustrades and glazing'))
    if (m.level === 't1.b1') {
      assert.equal(m.ranks.length, 2)
      for (const p of m.ranks)
        check(m.clear(p.x, -67.79) && !rail(p.x, -67.89), 'taxi entrance', p)
    }
    if (m.level === 't3.l2') {
      for (let x = -15.4; x < -12.35; x += 0.05)
        check(!rail(x, 8.99), 'first class drive', { x, z: 8.99 })
      // Toilets, baby care rooms and the accessible toilet at Gate A21
      // share one purple service area and one fitted room.
      const shared = m.bathrooms.filter((q) =>
        q.pins.some((p) => Math.hypot(p.x + 29.15, p.z - 78.2) < 0.05),
      )
      assert.equal(shared.length, 1, 'T3 L2 shared toilet room')
      assert.equal(shared[0].pins.length, 5)
      for (const [x, z] of [
        [-28, 77.5],
        [-27.5, 76.5],
      ])
        assert(
          shared[0].contains(x, z),
          'T3 L2 shared toilet contains ' + [x, z],
        )
    }
    if (m.level === 't2.l2')
      assert(
        [...m.rooms, ...m.bathrooms].some((q) =>
          q.pins.some((p) => Math.hypot(p.x - 14.88, p.z - 47.47) < 0.4),
        ),
      )
    // Test the rendered instances in the plan's own coordinates.
    m.group.updateWorldMatrix(true, true)
    const boxes = m.group.children[0].children.filter(
      (o) => o.isInstancedMesh && o.geometry.type === 'BoxGeometry',
    )
    const cast = (origin, dir, far) => {
      const ray = new T.Raycaster(
        m.group.children[0].localToWorld(origin.clone()),
        dir,
        0,
        far,
      )
      return ray.intersectObjects(boxes, false)
    }
    if (m.level === 't1.l2') {
      // D37 and D48 share their rooms with accessible and baby care facilities.
      const corner = m.bathrooms.filter((q) => q.z < -120 && q.x > 18)
      assert.equal(corner.length, 3)
      assert(corner.some((q) => q.p.length === 8 && q.contains(19.15, -123.3)))
      assert(corner.some((q) => q.contains(19.3, -124.1)))
      assert(corner.every((q) => q.pins.length === 2))
      const [left, right] = corner.filter((q) => q.z < -123)
      const common = left.p.filter(([x, z]) =>
        right.p.some(([a, b]) => a === x && b === z),
      )
      assert.equal(common.length, 2, 'D37 and D48 must share one wall')
      assert(
        Math.hypot(common[0][0] - common[1][0], common[0][1] - common[1][1]) >
          1,
      )
      assert(m.clear(19.23, -122.53), 'D37 aisle')
    }
    // Check the two restaurant boundaries at Jewel and the T4 lounge.
    if (m.level === 'jewel.l1') {
      for (const [x, z] of [
        [-8.718, -57.833],
        [-8.405, -57.451],
      ])
        assert(
          m.sharedWalls.some((w) => inside(w, x, z)),
          'Jewel shop gap',
        )
    }
    if (m.level === 't4.l2m') {
      assert(m.clear(29.96, 206.55), 'Kopitiam entrance approach')
      assert(
        m.sharedWalls.some((w) => inside(w, 33.36, 178.41)),
        'Cathay lounge gap',
      )
    }
    for (const wall of m.sharedWalls) {
      const { p } = wall
      const x = p.reduce((sum, [a]) => sum + a, 0) / p.length
      const z = p.reduce((sum, [, b]) => sum + b, 0) / p.length
      assert(inside(wall, x, z) && !m.clear(x, z), m.level + ' open wall')
      const ray = new T.Raycaster(
        m.group.children[0].localToWorld(new T.Vector3(x, 0.39, z)),
        new T.Vector3(0, -1, 0),
      )
      assert(
        ray.intersectObject(m.mesh, false)[0]?.distance < 0.05,
        m.level + ' missing shared wall',
      )
      for (const { door } of m.stores)
        assert(!inside(wall, door.x, door.z), m.level + ' blocked shop')
    }
    if (m.level === 't4.l2') {
      for (const [x, z] of [
        [34.16, 194.53],
        [33.13, 178.8],
      ]) {
        const owners = m.bathrooms.filter((q) => q.contains(x, z))
        assert.equal(owners.length, 1)
        assert(owners[0].pins.some((p) => p.title === 'Baby Care Room'))
      }
    }
    // Keep the shop doors when the opposite rooms reach the marked walls.
    const shops = {
      't4.l2': ['CHARLES & KEITH', 'iStudio', 'Metapod'],
      'jewel.l2': ['MUJI', 'ASICS'],
    }
    for (const title of shops[m.level] ?? []) {
      const store = m.stores.find((q) => q.title === title)
      assert(store, title + ' missing entrance')
      const { x, z, a } = store.door
      for (const d of [0.04, 0.12, 0.2, 0.26])
        assert(
          m.clear(x + d * Math.sin(a), z + d * Math.cos(a)),
          title + ' blocked entrance',
        )
    }
    // These points lie inside the marked rooms, including the old shop gaps.
    const filled = {
      't4.l2': [
        [33.42, 192.99],
        [33.99, 192.25],
        [32.86, 178.79],
        [32.95, 178.965],
      ],
      't4.l2m': [
        [30.23, 206.21],
        [29.91, 206.027],
      ],
      'jewel.l2': [
        [-13.935, -61.253],
        [-14.88, -59.45],
      ],
      'jewel.l3': [[1.53, -55.05]],
    }
    for (const [x, z] of filled[m.level] ?? [])
      assert(
        m.bathrooms.some((q) => q.contains(x, z)) && !m.clear(x, z),
        m.level + ' unfilled room ' + [x, z],
      )
    if (m.level === 'jewel.l3')
      assert(
        m.bathrooms.some(
          (q) =>
            q.pins.some((p) => p.x === -0.43) &&
            q.pins.some((p) => p.x === 0.61),
        ),
        'Shared Jewel entrance',
      )
    const walls = new Set()
    for (const { p } of m.bathrooms)
      for (let i = 0; i < p.length; i++)
        walls.add([p.at(i - 1), p[i]].join('/'))
    for (const room of m.bathrooms) {
      const { x, z, yaw, pins, p } = room
      assert(pins.length)
      const dx = Math.sin(yaw),
        dz = Math.cos(yaw)
      for (const d of [-0.08, 0, 0.08, 0.16, 0.27]) {
        const a = x + d * dx,
          b = z + d * dz
        assert(m.clear(a, b), m.level + ' blocked entrance ' + [a, b])
      }
      const ray = new T.Raycaster()
      const roof = (x, z) => {
        ray.set(
          m.group.children[0].localToWorld(new T.Vector3(x, 0.39, z)),
          new T.Vector3(0, -1, 0),
        )
        const hit = ray.intersectObject(m.mesh, false)[0]
        assert(
          hit && Math.abs(hit.distance - 0.045) < 0.002,
          m.level + ' missing roof ' + [x, z],
        )
      }
      roof(x - 0.1 * dx, z - 0.1 * dz)
      // Check the roof and walking boundary on both sides of shared walls.
      for (let i = 0; i < p.length; i++) {
        const [a, b] = p[i],
          [u, v] = p.at(i - 1)
        if (!walls.has([p[i], p.at(i - 1)].join('/'))) continue
        const r = 0.003 / Math.hypot(u - a, v - b)
        for (const t of [0.1, 0.5, 0.9]) {
          const px = a + (u - a) * t + (v - b) * r,
            pz = b + (v - b) * t - (u - a) * r
          roof(px, pz)
          assert(!m.clear(px, pz), m.level + ' gap at shared wall')
        }
      }
      for (const [a, b] of p) {
        for (const u of [-0.012, 0.012])
          for (const v of [-0.012, 0.012])
            if (room.contains(a + u, b + v)) roof(a + u, b + v)
      }
    }
    for (const room of m.rooms) {
      const { x, z, yaw, scale } = room
      const forward = new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw))
      const right = new T.Vector3(forward.z, 0, -forward.x)
      const at = (t) =>
        new T.Vector3(x, 0.18, z).addScaledVector(forward, t * scale)
      for (const t of [0.19, 0.26, 0.31, 0.38, 0.45]) {
        const p = at(t)
        check(m.clear(p.x, p.z), m.level + ' inaccessible WC', p)
      }
      for (const side of [-1, 1]) {
        for (const depth of [-0.24, 0, 0.24]) {
          const top = at(depth)
            .addScaledVector(right, side * 0.34 * scale)
            .setY(0.4)
          const hit = cast(top, new T.Vector3(0, -1, 0), 0.1)[0]
          check(
            hit && Math.abs(hit.distance - 0.055) < 0.001,
            m.level + ' uncovered toilet',
            top,
          )
        }
      }
      // The white figures must sit in front of the two coloured panels.
      for (const side of [-1, 1]) {
        const start = at(0.43)
          .addScaledVector(right, side * 0.059 * scale)
          .setY(0.371)
        const hits = cast(start, forward.clone().negate(), 0.22 * scale)
        const colors = hits.map((h) => {
          const color = new T.Color()
          h.object.getColorAt(h.instanceId, color)
          return color.getHex()
        })
        assert.equal(colors[0], 0xfffdf3, 'missing toilet pictogram ' + m.level)
        assert(colors.includes(side === 1 ? 0xd64177 : 0x207ad5))
      }
      for (const u of [-0.22, 0, 0.22]) {
        const start = at(0.43).addScaledVector(right, u * scale)
        const hit = cast(start, forward.clone().negate(), 0.4 * scale)[0]
        check(
          hit &&
            Math.abs(hit.distance / scale - (u === 0 ? 0.333 : 0.156)) < 0.005,
          m.level + ' WC opening ' + u + ' ' + hit?.distance,
          start,
        )
      }
    }
    const reclaim = m.points.filter((p) => p.kind === 'baggage')
    reclaimCount += reclaim.length
    if (reclaim.length) {
      assert.equal(label, 'L1')
      const signs = []
      m.overhead.traverse((o) => {
        if (!o.isInstancedMesh) return
        const mat = new T.Matrix4()
        for (let j = 0; j < o.count; j++) {
          o.getMatrixAt(j, mat)
          if (Math.abs(mat.elements[13] - 0.784) < 0.001)
            signs.push(mat.elements.slice(12, 15))
        }
      })
      for (const p of reclaim)
        assert(
          signs.some(([x, , z]) => Math.hypot(x - p.x, z - p.z) < 0.001),
          p.title,
        )
    }
    for (const row of m.checkIns) {
      rows++
      assert(row.desks.length)
      if (
        m.points.some(
          (p) => p.title === 'SIA Ticketing' && inside(row, p.x, p.z),
        )
      ) {
        assert(!row.collector)
        ticketDesks++
      } else assert(row.collector?.feeders.length > 0)
      for (const desk of row.desks) {
        for (const end of row.collector
          ? [row.collector.a, row.collector.b]
          : [])
          assert(
            desk.clone().sub(end).dot(row.front) > 0.14,
            'collector in front of desk',
          )
        const p = desk.clone().addScaledVector(row.front, 0.24)
        check(
          m.clear(p.x, p.z) && m.support(p.x, p.z),
          m.level + ' queue obstructed',
          p,
        )
      }
      if (m.level === 't3.l2')
        for (const other of m.checkIns) {
          const delta = new T.Vector3(row.x - other.x, 0, row.z - other.z)
          if (other !== row && delta.length() < 1) {
            assert(
              row.front.dot(other.front) < -0.98 && row.front.dot(delta) > 0.6,
              'T3 queue faces paired desk',
            )
          }
        }
      if (!row.collector) continue
      const { a, b } = row.collector
      for (const t of [0.04, 0.5, 0.96]) {
        const p = a.clone().lerp(b, t).setY(0.25)
        check(
          cast(p, new T.Vector3(0, -1, 0), 0.22).some(
            (hit) => Math.abs(hit.distance - 0.158) < 0.001,
          ),
          'missing bag conveyor',
          p,
        )
        check(!m.clear(p.x, p.z), 'walk through bag conveyor', p)
      }
    }
    rooms += m.rooms.length + m.bathrooms.length
    if (m.level === 't4.l2') assert(!m.lounge)
    if (m.lounge) {
      const covered = new Set()
      for (const room of new Set(m.lounge.doors.map((d) => d.room)))
        for (const id of room.members ?? [room.sourceIndex]) covered.add(id)
      for (const room of m.gateRooms)
        assert(
          covered.has(room.sourceIndex),
          m.level +
            ' gate room without a holdroom outline: ' +
            room.sourceIndex,
        )
    }
    // Check the actual rendered guard at regular intervals along the
    // finished floor contours, including the short sides of stair wells.
    for (const edge of m.edges) {
      for (let i = 0; i < edge.p.length; i++) {
        const [x, z] = edge.p[i],
          [a, b] = edge.p.at(i - 1)
        const count = Math.ceil(Math.hypot(x - a, z - b) / 0.108)
        for (let j = 0; j < count; j++) {
          const u = x + ((a - x) * (j + 0.5)) / count,
            v = z + ((b - z) * (j + 0.5)) / count
          if (
            rail(u, v, 0.081) ||
            (edge.kind === 'base' && edge.wallStyle === 'solid') ||
            (m.level === 't1.l2' &&
              edge.kind === 'base' &&
              edge.wallStyle === 'open')
          ) {
            perimeters++
            continue
          }
          if (
            edge.pavement(u, v, true) ||
            edge.crossing(u, v) ||
            edge.street(u, v) ||
            edge.gates.some(([l, r]) => Math.hypot(u - l, v - r) < 0.38) ||
            gateLane(m.level, u, v) ||
            edge.landings?.some((q) => q.open(u, v))
          )
            continue
          if (
            (m.level === 'jewel.l3' && onGuideway(u, v)) ||
            (m.level.endsWith('.l2') &&
              m.index < 3 &&
              (platformAt(u, v) || trainOpening(u, v, 0.25))) ||
            edge.adjoining?.some((other) => inside(other, u, v)) ||
            (m.level === 't3.l2' &&
              Math.abs(v + 30.25) < 0.12 &&
              Math.abs(u + 17.89) < 0.48)
          )
            continue
          check(false, m.level + ' open ' + edge.kind, { x: u, z: v })
        }
      }
    }
    for (const link of m.links) {
      const b = world.bankFor(link)
      for (const up of [true, false]) {
        const point = (d) => b.point(up, link.up === up ? -d : b.run + d)
        const p = point(0.22),
          id = m.level + ' ' + (up ? 'up' : 'down') + ' landing'
        for (let i = 0; i <= 10; i++) {
          const q = point(0.08 + i * 0.02)
          check(m.clear(q.x, q.z) && m.support(q.x, q.z), id, q)
          check(
            !m.trees.some((p) => Math.hypot(q.x - p.x, q.z - p.z) < 0.166),
            id + ' tree',
            q,
          )
          check(!rail(q.x, q.z), id + ' across pedestrian railing', q)
        }
        check(reach(m, p), id + ' cut off', p)
        flights++
      }
    }
    for (const b of m.belts) {
      for (let i = 0, n = Math.ceil(b.length / 0.04); i <= n; i++) {
        const p = b.center
          .clone()
          .addScaledVector(b.axis, b.length * (i / n - 0.5))
        check(m.clear(p.x, p.z), m.level + ' travelator', p)
      }
      belts++
    }
    for (const f of porticos.filter((p) => p.level === m.level)) {
      const glass = glazing(
        halls[porticos.indexOf(f)].getObjectByName('Entrance glazing'),
      )
      const point = (u, v) => ({
        x: f.x + Math.cos(f.a) * u + Math.sin(f.a) * v,
        z: f.z - Math.sin(f.a) * u + Math.cos(f.a) * v,
      })
      if (!f.basement) {
        for (let i = 1; i < f.w / 0.1; i++) {
          const p = point(-f.w / 2 + i * 0.1, f.curb + f.width / 2)
          check(nearKerb(p.x, p.z), m.level + ' planting on pickup drive', p)
        }
      }
      for (const u of f.doors) {
        check(
          !glass(u, 0, 0.18) && glass(u + 0.29, 0) && glass(u - 0.29, 0),
          'door glazing',
          point(u, 0),
        )
        for (let j = -9; j <= Math.min(10, (f.curb - 0.035) * 25); j++) {
          const p = point(u, j / 25)
          check(m.clear(p.x, p.z), m.level + ' entrance', p)
          check(!rail(p.x, p.z), m.level + ' rail across door', p)
        }
        for (const side of [-1, 1]) {
          const p = point(u + 0.27 * side, 0)
          check(!m.clear(p.x, p.z), m.level + ' missing partition', p)
        }
        check(
          reach(m, point(u, -0.18), f),
          m.level + ' entrance cut off',
          point(u, 0),
        )
        doors++
      }
    }
    for (const p of m.checkpoints) {
      check(!m.clear(p.x, p.z), m.level + ' unblocked reader', p)
      readers++
    }
  }
}
// Service 36, in travel order. The footage shows a level surface
// connection between the two ramps, not a direct underground shortcut.
// LTA route points constrain the outer corridors. Changi bay symbols
// and the left then right exit turn constrain the interior detour.
// OSM ways 1188587856, 1188580956 and 540298495 form one northbound
// service drive from T3 Arrival Drive. Both portals must be present in B1.
const serviceRoad = drives.filter((d) => d.service)
assert.equal(serviceRoad.length, 2)
const [entry, exit] = serviceRoad
assert(entry.trace[0].distanceTo(exit.trace[0]) < 1e-6)
const route = [...entry.trace.toReversed(), ...exit.trace.slice(1)]
assert(route.some((p) => p.y < -0.29 && p.z > 23 && p.z < 26))
assert(route.some((p) => p.x < -20.6 && p.z < 19.4))
for (const [drive, x, z, sx, sz] of [
  [entry, -20.82, 31.24, -20.76, 39.03],
  [exit, -19.86, 19.16, -18.06, 19.17],
]) {
  assert.equal(drive.level, 'B1')
  const end = drive.trace.at(-1)
  assert(Math.hypot(end.x - x, end.z - z) < 0.001)
  assert(
    ways.some(
      ({ l, pts }) =>
        l === 0 &&
        pts.some(([u, v]) => u === x && v === z) &&
        pts.some(([u, v]) => u === sx && v === sz),
    ),
  )
  for (const side of [-1, 0, 1]) {
    let prev,
      grade = 0
    for (const [i, point] of drive.trace.entries()) {
      const section = drive.sections[i]
      const p = point
        .clone()
        .addScaledVector(section.side, (side * section.width) / 2)
      if (prev) {
        const slope = (p.y - prev.y) / Math.hypot(p.x - prev.x, p.z - prev.z)
        assert(
          slope >= 0 && slope < 0.13 && Math.abs(slope - grade) < 0.021,
          drive.name + ' grade ' + slope,
        )
        grade = slope
      }
      prev = p
    }
    assert(grade < 0.005)
  }
}
assert.equal(busRamps.size, 3)
const east = busRamps.get('T1 east')[1]
const inbound = busRamps.get('T2 north')[1].toReversed()
const outbound = busRamps.get('T2 south')[1]
function follows(points, anchors) {
  let i = 0
  for (const [x, z, tolerance] of anchors) {
    while (
      i < points.length &&
      Math.hypot(points[i].x - x, points[i].z - z) > tolerance
    )
      i++
    assert(i < points.length, 'bus misses ' + [x, z])
  }
}
follows(east, [
  [9.9, -76.36, 0.3],
  [12.15, -73.25, 0.25],
  [12.1, -60, 0.25],
])
follows(inbound, [
  [12.12, -45, 0.5],
  [12.13, -27.96, 0.3],
  [9, -21.25, 0.4],
  [6.18, -18, 0.18],
])
follows(outbound, [
  [6.18, 8, 0.22],
  [9, 11.96, 0.4],
  [12.2, 14.5, 0.25],
  [12.4, 34, 0.25],
])
for (const p of [...inbound, ...outbound]) {
  if (p.x < 11.5)
    assert(Math.abs(p.y - heights.B1 - 0.04) < 0.0001, 'sloped cross aisle')
  if (p.z < -24 || p.z > 15)
    assert(p.x > 11.8 && p.x < 12.7, 'wrong side of T2')
}
const chain = [
  east.at(-1),
  new T.Vector3(12.6, heights.L1, -52.65),
  new T.Vector3(12.58, heights.L1, -49.55),
  inbound[0],
]
for (let i = 1; i < chain.length; i++) {
  const road = ways.find(
    ({ l, path }) =>
      !l &&
      [chain[i - 1], chain[i]].every((p) =>
        [0, 1].some((u) => p.distanceTo(path.getPoint(u)) < 0.001),
      ),
  )
  assert(road, 'broken T1 to T2 link at ' + chain[i].toArray())
  for (const p of road.path.getPoints(12))
    assert(Math.abs(p.y - heights.L1) < 0.001, 'buried checkpoint')
}
console.log(sections, 'basement road sections and T3 slide openings checked')
// Cross each shared floor boundary, including the narrow seam between
// the two independent passenger maps. The arrivals route bends around
// the escalator wells, so flood-fill a corridor either side of each sign.
world.slice('L1')
for (const m of world.decks.slice(0, 4)) assert(m.overhead.visible)
{
  const [t1, , , , jewel] = world.decks
  const guards = [t1, jewel].map((m) =>
    glazing(m.group.getObjectByName('Balustrades and glazing')),
  )
  const links = t1.transfers.filter((t) => t.title === 'Walk to Jewel')
  assert.equal(links.length, 2)
  for (const { p } of links) {
    for (let i = -4; i <= 4; i++) {
      const z = -65.9 + i * 0.05
      check(
        guards.every((guard) => !guard(p.x, z)),
        'blocked indoor link to Jewel',
        { x: p.x, z },
      )
    }
    const todo = [[0, 0]],
      seen = new Set()
    let reached = false
    for (const [u, v] of todo) {
      if (Math.abs(u) > 30 || v < 0 || v > 112 || seen.has(u + ',' + v))
        continue
      seen.add(u + ',' + v)
      const x = p.x + u * 0.05,
        z = -70 + v * 0.05
      if (
        !(t1.support(x, z) || jewel.support(x, z)) ||
        !(t1.clear(x, z) || jewel.clear(x, z))
      )
        continue
      if (Math.abs(z + 65.84) < 0.04 && Math.abs(x - p.x) > 0.34) continue
      if (z >= -65.3 && jewel.clear(x, z)) {
        reached = true
        break
      }
      todo.push([u, v + 1], [u - 1, v], [u + 1, v], [u, v - 1])
    }
    check(reached, 'L1 baggage hall disconnected from Jewel', p)
  }
}
world.slice('L2')
for (const x of jewelCrossings) {
  const [t1, , , , jewel] = world.decks
  for (let i = 0; i <= 94; i++) {
    const z = -72.38 + 0.04 * i
    check(t1.clear(x, z) || jewel.clear(x, z), 'blocked departure crossing', {
      x,
      z,
    })
  }
}
// The T1 road refuge is not part of the building facade.
for (const [ring] of frontages.terminals[0])
  assert(
    !ring.every(([x, z]) => x > -16 && x < 7 && z > -71.1 && z < -69.5),
    'T1 drop-off refuge is drawn as a glass facade',
  )
console.log({
  rooms,
  perimeters,
  escalatorLandings: flights,
  movingWalks: belts,
  doors,
  readers,
})
assert.equal(rows, 47)
assert.equal(ticketDesks, 1)
assert.equal(reclaimCount, 33)
// Jewel L3 has one shared entrance. Count compact fixtures separately.
assert.equal(rooms, 197)
assert.equal(flights, 496)
assert.equal(
  doors,
  porticos.reduce((n, p) => n + p.doors.length, 0),
)
assert.equal(belts, 142)
assert.equal(readers, 357)
assert.equal(failures.length, 0, failures.slice(0, 20).join('\n'))

// Cross-check the shipped ground-storey geometry, independently of the
// Python generator. Test every curve end as well as the intervening bends.
const bounds = Object.values(frontages)
  .flat(2)
  .map(([ring, ...holes]) => {
    assert(!holes.length, 'unexpected hole in a frontage')
    const x = ring.map((p) => p[0]),
      z = ring.map((p) => p[1])
    return {
      l: Math.min(...x),
      r: Math.max(...x),
      t: Math.min(...z),
      b: Math.max(...z),
      ring,
    }
  })
function occupied(x, z) {
  return bounds.some((b) => {
    if (x < b.l || x > b.r || z < b.t || z > b.b) return false
    let inside = false
    let [u, v] = b.ring.at(-1)
    for (const [a, c] of b.ring) {
      if (c > z !== v > z && x < a + ((z - c) * (u - a)) / (v - c))
        inside = !inside
      u = a
      v = c
    }
    return inside
  })
}
const street = new Kit(),
  animations = []
let guards = 0
roads(street, animations, (a, b, raised, guard) => {
  if (!guard) {
    const p = a.clone().lerp(b, 0.5)
    if (Math.min(a.y, b.y) > 0.351 && !alongKerb(p.x, p.z))
      check(
        [a, p, b].some((q) => onRoad(q.x, q.z, undefined, q.y, -0.23)),
        'missing bridge barrier',
        p,
      )
    return
  }
  guards++
  for (const t of [0, 0.5, 1]) {
    const p = a.clone().lerp(b, t)
    check(
      p.y > heights.L1 + 0.115 && !onRoad(p.x, p.z, undefined, p.y, -0.235),
      'barrier in traffic',
      p,
    )
  }
})
// Every exposed tunnel end gets a real covered opening. Probe the mesh
// from the asphalt upwards and drive through it at three lateral offsets.
// This catches missing frames, solid back panels and floating crossbars.
street.group.updateMatrixWorld(true)
const openings = street.group.children.filter(
  (o) => o.name === 'Tunnel entrance',
)
let expected = 0
const matchedRamps = new Set()
// Include any modelled ramp beyond the OSM cut as well.
const inferred = drives.filter(
  (d) =>
    d.ramp &&
    !ways.some(
      (r) =>
        r.l < 0 &&
        [0, 1].some(
          (u) => r.path.getPoint(u).distanceTo(d.trace.at(-1)) < 0.01,
        ),
    ),
)
for (const [way, path] of [
  ...ways.flatMap(({ l, path }, i) => (l < 0 ? [[i, path]] : [])),
  ...inferred.map((d) => [-1, d.path]),
]) {
  for (const end of [0, 1]) {
    const p = path.getPoint(end)
    if (p.y < 0) continue
    const label = 'tunnel ' + way + ' at ' + p.x + ',' + p.z
    const tunnel = openings.find(
      (o) =>
        o.userData.way === way &&
        o.userData.end === end &&
        Math.hypot(o.position.x - p.x, o.position.z - p.z) < 0.001,
    )
    assert(tunnel?.visible, label + ' missing')
    assert(tunnel.userData.clear, label + ' blocked junction')
    expected++
    const lane = tunnel.getObjectByName('Descending lane')
    const solids = tunnel.children.filter((o) => o !== lane)
    const pos = lane.geometry.attributes.position
    const pt = (i) =>
      new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(lane.matrixWorld)
    // A cut change must not move the open ramp. Compare each exterior
    // section against the nearest basement segment in world space.
    for (const [name, tracks] of busRamps) {
      if (p.distanceTo(tracks[1].at(-1)) > 0.001) continue
      matchedRamps.add(name)
      for (let i = 0; i < pos.count; i += 18) {
        const a = pt(i),
          b = pt(i + 5)
        const center = a.clone().lerp(b, 0.5)
        const halfWidth = a.distanceTo(b) / 2
        // Probe at a fixed height above the street, independently of
        // the changing asphalt height. A kerb cannot stand in for a wall.
        if (i > 0) {
          for (const edge of [a, b]) {
            const dir = edge.clone().sub(center).normalize()
            const ray = new T.Raycaster(
              center.clone().setY(heights.L1 + 0.06),
              dir,
              0,
              halfWidth + 0.06,
            )
            const hit = ray.intersectObjects(solids)[0]
            assert(
              hit && hit.distance > halfWidth - 0.075,
              name + ' missing or intrusive ramp wall at ' + center.toArray(),
            )
          }
        }
        for (const [j, track] of tracks.entries()) {
          const q = a.clone().lerp(b, 1 - j / 2)
          const near = track.some(
            (r, k) =>
              k > 0 &&
              new T.Line3(track[k - 1], r)
                .closestPointToPoint(q, true, new T.Vector3())
                .distanceTo(q) < 0.012,
          )
          assert(near, name + ' portal shifts between cuts at ' + q.toArray())
        }
      }
    }
    const up = new T.Vector3(0, 1, 0)
    assert(pt(0).lerp(pt(5), 0.5).distanceTo(p) < 0.0001, label + ' detached')
    for (const f of [0.23, 0.5, 0.77]) {
      let covered = 0,
        prev
      for (let i = 0; i < pos.count; i += 18) {
        const a = pt(i).lerp(pt(i + 5), f)
        const b = pt(i + 1).lerp(pt(i + 2), f)
        assert(!prev || prev.distanceTo(a) < 0.0001, label + ' gap')
        prev = b
        const q = a.clone().lerp(b, 0.5)
        const roof = new T.Raycaster(q, up, 0, 0.72).intersectObjects(solids)[0]
        if (roof) {
          assert(roof.distance > 0.335, label + ' too low')
          if (f === 0.5 && covered > 0.1 && covered < 0.22) {
            const across = pt(i + 5)
              .sub(pt(i))
              .normalize()
            for (const side of [-1, 1]) {
              const wall = new T.Raycaster(
                q.clone().addScaledVector(up, 0.2),
                across.clone().multiplyScalar(side),
                0,
                0.75,
              ).intersectObjects(solids)[0]
              assert(
                wall && wall.distance > 0.14,
                label + ' missing or obstructive side wall',
              )
            }
          }
          covered += a.distanceTo(b)
        }
        const ray = new T.Raycaster(
          a.clone().addScaledVector(up, 0.25),
          b.clone().sub(a).normalize(),
          0,
          a.distanceTo(b),
        )
        assert(!ray.intersectObjects(solids).length, label + ' blocked')
      }
      const shadow = tunnel.getObjectByName('Tunnel shadow')
      assert(
        shadow?.material.isMeshBasicMaterial &&
          shadow.material.color.getHex() === 0x0c1722,
        label + ' daylight inside',
      )
      const vision = new T.Raycaster(
        prev.clone().addScaledVector(up, 0.19),
        shadow.getWorldDirection(new T.Vector3()),
        0,
        0.09,
      )
      assert(
        vision.intersectObject(shadow).length,
        label + ' grass visible through tunnel',
      )
      assert(covered > 0.23, label + ' exposed end')
      assert(prev.y <= 0.0001, label + ' asphalt ends above ground')
    }
  }
}
assert.equal(expected, openings.length)
assert.deepEqual(matchedRamps, new Set(Object.keys(limits)))
console.log(
  'T1 to T2 checkpoint, bus bay turns, grades, portals and retaining walls checked',
)
console.log(expected, 'surface tunnel mouths checked')
assert(guards > 0)
const piers = street.group.userData.roadPiers
world.slice('L1')
const indoor = world.decks[0].columns
assert(indoor.length > 0)
for (const col of indoor) {
  assert(
    world.decks[0].support(col.x, col.z) && !world.decks[0].clear(col.x, col.z),
  )
}
for (const { path } of ways) {
  const steps = Math.ceil(path.getLength() / 0.12)
  for (let j = 0; j <= steps; j++) {
    const p = path.getPoint(j / steps)
    if (p.y <= 0.61) continue
    const nearest = (q) => Math.hypot(p.x - q.x, p.z - q.z)
    check(
      piers.some((q) => nearest(q) < 2.7) ||
        indoor.some((q) => nearest(q) < 3.25),
      'unsupported road deck',
      p,
    )
  }
}
for (const p of piers)
  check(!onRoad(p.x, p.z, undefined, heights.L1, 0.126), 'pier in a road', p)
const spans = []
world.field.group.traverse((g) => {
  if (g.userData.taxiPiers) spans.push(...g.userData.taxiPiers)
})
for (const { x, z } of spans)
  for (let i = -15; i <= 15; i++)
    check(
      !onRoad(x, z + 0.1 * i, undefined, undefined, 0.17),
      'taxiway footing',
      { x, z },
    )
for (const z of [105.68, 116.32, 97.72]) {
  const bridge = z < 100 ? piers : spans
  for (let x = z < 100 ? -8 : -20; x <= (z < 100 ? 2 : 11); x += 0.08)
    check(
      bridge.some((q) => Math.hypot(q.x - x, q.z - z) < 2.18),
      'unsupported bridge',
      { x, z },
    )
}
console.log(piers.length, 'road piers and', spans.length, 'taxiway piers')
const paint = world.field.group.getObjectByName('Stand paint')
assert(paint.children.length > 0)
for (const mesh of paint.children) {
  assert.equal(mesh.geometry.type, 'PlaneGeometry')
  mesh.geometry.computeBoundingBox()
  assert(mesh.geometry.boundingBox.getSize(new T.Vector3()).y < 1e-6)
  assert(!mesh.castShadow)
  for (let i = 0; i < mesh.count; i++) {
    const mat = new T.Matrix4()
    mesh.getMatrixAt(i, mat)
    assert(Math.abs(mat.elements[13] - 0.105) < 0.006)
  }
}
const { fleet, shadows, taxiing } = world.field.traffic
for (const t of [0, 23, 70, 110, 205, 310]) {
  world.field.update(t, 600)
  for (const plane of [...fleet, ...taxiing]) {
    const shadow = shadows.get(plane)
    assert.equal(shadow.visible, plane.visible)
    assert(shadow.position.distanceTo(plane.position) < 0.68)
    assert(shadow.material.opacity > 0.24)
  }
}
const degree = new Map()
let samples = 0
assert.equal(cargoWays.length, map.cargoDrives.length)
assert.equal(ways.length, map.roads.length - 2)
for (const way of [...ways, ...cargoWays]) {
  const { path, pts, w, l } = way
  assert(pts.length > 1 && path.getLength() > 0)
  if (!cargoWays.includes(way))
    for (let i = 0; i < pts.length; i++) {
      const id = pts[i].join()
      degree.set(
        id,
        (degree.get(id) ?? 0) + (i === 0 || i === pts.length - 1 ? 1 : 2),
      )
    }
  for (const c of path.curves) {
    if (c.isLineCurve3)
      assert(
        Math.abs(c.getLength() - new T.LineCurve3(c.v1, c.v2).getLength()) <
          1e-9,
      )
    if (c.isQuadraticBezierCurve3)
      assert.deepEqual(
        c.getLengths(),
        new T.QuadraticBezierCurve3(c.v0, c.v1, c.v2).getLengths(),
      )
    const n = Math.ceil(c.getLength() / 0.06)
    for (let j = 0; j <= n; j++) {
      const p = c.getPoint(j / n),
        v = c
          .getTangent(j / n)
          .setY(0)
          .normalize()
      if (l < 0) continue
      samples++
      for (const offset of [-w / 2, 0, w / 2])
        check(
          !occupied(p.x + v.z * offset, p.z - v.x * offset),
          'road enters building',
          p,
        )
      if (p.x > -14 && p.x < 4 && p.z > -72 && p.z < -69)
        check(Math.abs(p.y - heights.L2) < 0.001, 'drop-off through ceiling', p)
    }
  }
}
function boundaryDistance(p) {
  return Math.min(
    ...map.edge.map(([x, z], i) => {
      const [u, v] = map.edge.at(i - 1),
        dx = u - x,
        dz = v - z
      const t = Math.min(
        1,
        Math.max(
          0,
          ((p.x - x) * dx + (p.z - z) * dz) / (dx * dx + dz * dz || 1),
        ),
      )
      return Math.hypot(x + t * dx - p.x, z + t * dz - p.z)
    }),
  )
}
for (const [id, n] of degree) {
  if (n > 1) continue
  const [x, z] = id.split(',').map(Number)
  if (boundaryDistance({ x, z }) < 1.9) continue
  const tunnel = ways.find(
    (r) => r.l < 0 && r.path.getPoint(0).y < 0 && r.pts[0].join() === id,
  )
  assert(
    tunnel || street.group.userData.entries.includes(id),
    'Unfinished street at ' + id,
  )
}
console.log(
  ways.length,
  'public ways,',
  cargoWays.length,
  'cargo drives,',
  samples,
  'road cross-sections,',
  guards,
  'guard segments',
)
assert.equal(failures.length, 0, failures.slice(0, 15).join('\n'))

// Drive every car through a wrap. Characterise fixed-size air traffic
// over a whole cycle, including the transitions at both runway thresholds.
let cabs = 0
for (const [i, hall] of halls.entries()) {
  const cab = hall.getObjectByName('Pickup taxi')
  if (!cab) continue
  cabs++
  const half = porticos[i].w / 2
  let last,
    wrapped = false
  for (let j = 0; j <= 500; j++) {
    for (const animate of cabFrames) animate(j * 0.1)
    if (!cab.visible)
      assert(
        Math.abs(cab.position.x) > half - 0.34,
        'cab missing outside covered portal',
      )
    if (last && last.distanceTo(cab.position) > 0.14) {
      assert(
        !cab.visible && Math.abs(last.x) > half - 0.34,
        'cab jumped outside covered portal',
      )
      wrapped = true
    }
    last = cab.position.clone()
  }
  assert(wrapped)
}
assert.equal(cabs, 4)
const paths = loops()
const cars = street.group.children.filter((c) => c.userData.circuit)
assert.equal(
  cars.length,
  paths.reduce(
    (sum, p) => sum + Math.max(1, Math.floor(p.getLength() / 25)),
    0,
  ),
)
const frames = [],
  k = new Kit(),
  traffic = runwayTraffic(k, frames)
const moving = [...traffic.planes, ...traffic.taxiing]
function simulate(models, anim, tmax, dt, speed) {
  const last = new Map()
  for (let i = 0; i <= Math.ceil(tmax / dt) + 1; i++) {
    const t = i * dt
    for (const f of anim) f(t)
    // A sphere with a radius of 0.32 encloses each scaled car.
    if (models === cars) {
      for (let a = 0; a < cars.length; a++)
        for (let b = 0; b < a; b++)
          assert(
            cars[a].position.distanceToSquared(cars[b].position) > 0.8 ** 2,
            `Cars ${a} and ${b} are too close at ${t} s`,
          )
    }
    if (models === moving && i % 10 === 0)
      assert(
        traffic.closest(true) && traffic.closest(false),
        'missing runway subject at ' + t,
      )
    for (const m of models) {
      const p = m.position,
        prev = last.get(m)
      assert(p.toArray().every(Number.isFinite))
      if (m.userData.circuit) {
        assert(
          m.visible &&
            onRoad(p.x, p.z, undefined, p.y, -0.14) &&
            !occupied(p.x, p.z),
          'car outside street at ' + p.toArray(),
        )
      }
      if (!m.visible) assert(!nearField(p) && p.y > 3, 'lost vehicle on map')
      if (prev) {
        assert(
          m.scale.x === prev.size && m.scale.x > 0.3,
          'size change at ' + t,
        )
        if (prev.visible || m.visible)
          assert(
            prev.p.distanceTo(p) <= speed * dt + 0.01,
            'jump at ' + p.toArray() + ' time ' + t,
          )
      }
      last.set(m, { p: p.clone(), visible: m.visible, size: m.scale.x })
    }
  }
}
simulate(
  cars,
  animations,
  30 * Math.max(...paths.map((p) => Math.floor(p.getLength() / 25))),
  0.15,
  1,
)
simulate(moving, frames, Math.max(flightPeriod, bridgePeriod), 0.1, 15)
console.log(
  cabs,
  'pickup taxis,',
  cars.length,
  'circuit cars and',
  moving.length,
  'aircraft checked through loop resets',
)

const stops = directory.filter((p) => p.title.startsWith('Bus to T'))
const t4 = stops.find((p) => p.index === 3)
for (const stop of [
  stops.find((p) => p.index === 0 && p.x > -1),
  stops.find((p) => p.index === 1 && p.x < 5),
]) {
  for (const [p, q] of [
    [stop, t4],
    [t4, stop],
  ]) {
    const path = shuttlePath(p, q)
    assert(path.getLength() > 200)
    for (const [u, dest] of [
      [0, p],
      [1, q],
    ]) {
      const end = path.getPoint(u)
      assert(Math.abs(height(dest.level) + 0.015 - end.y) < 0.04, dest.level)
      assert(Math.hypot(end.x - dest.x, end.z - dest.z) < 4)
    }
    for (const v of path.getSpacedPoints(Math.ceil(path.getLength() / 0.075))) {
      check(
        onRoad(v.x, v.z, undefined, v.y, -0.18) && !occupied(v.x, v.z),
        'shuttle off road',
        v,
      )
    }
  }
}
assert.equal(failures.length, 0, failures.slice(0, 15).join('\n'))

// Drive the actual live layer with one fixed report, then a missed update.
// Keep the model moving after its label expires.
const realNow = Date.now,
  realFetch = globalThis.fetch
const epoch = Date.UTC(2026, 0, 1)
let now = epoch
Date.now = () => now
globalThis.innerWidth = 1100
globalThis.innerHeight = 800
globalThis.fetch = async () => ({
  ok: true,
  headers: new Headers({ Date: new Date(now).toUTCString() }),
  json: async () => ({
    now,
    ac: [
      {
        hex: 'abc123',
        flight: 'SQ123',
        lat: 1.355,
        lon: 103.988,
        seen_pos: 0,
        gs: 10,
        track: 20,
        t: 'A320',
        alt_baro: 'ground',
      },
    ],
  }),
})
const live = airspace(new T.Group(), { append() {} }, () => {})
try {
  live.set(true)
  await new Promise((resolve) => setImmediate(resolve))
  const e = live.update(60, 'abc123')
  assert(e && live.count === 1)
  const original = e.model.children[0].material
  const colors = e.model.children.map((mesh) =>
    mesh.instanceColor.array.slice(),
  )
  live.update(500)
  for (const [i, mesh] of e.model.children.entries())
    assert.deepEqual(mesh.instanceColor.array, colors[i])
  now += 30000
  live.update(60)
  const start = e.model.position.clone()
  now += 15000
  live.update(60)
  assert(e.model.position.distanceTo(start) > 7)
  now += 1000
  assert(!live.update(60, 'abc123') && live.count === 0 && e.label.hidden)
  const pos = e.model.position.clone()
  now += 2100
  live.update(60)
  assert(e.model.visible && e.model.position.distanceTo(pos) > 1)
  assert.equal(e.model.children[0].material.opacity, 0.5)
  now += 2200
  live.update(60)
  assert(!e.model.visible)
  live.set(true)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(live.update(60, 'abc123').model.children[0].material, original)
  e.data.alt_baro = 3000
  e.data.gs = 150
  live.update(500)
  assert.equal(e.model.scale.x, 0.52)
} finally {
  live.set(false)
  Date.now = realNow
  globalThis.fetch = realFetch
  delete globalThis.innerWidth
  delete globalThis.innerHeight
}
console.log(
  'T1 and T2 shuttles to and from T4, lost tracks and reacquisition checked',
)
