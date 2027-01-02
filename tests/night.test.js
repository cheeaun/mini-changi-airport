import { aircraftFixtures } from './aircraft-fixtures.js'
import assert from 'node:assert/strict'
import { T, V, illuminateTraffic } from '../src/kit.js'
import bridgeData from '../data/bridges.json' with { type: 'json' }
import {
  night,
  Illuminated,
  setSun,
  sunlight,
  lampGrid,
  streetLight,
  streetBounds,
  trafficLight,
  glossMaterials,
  glassMaterials,
} from '../src/lighting.js'
import { runwayDistance } from '../src/roads.js'
import { nearTaxiway } from '../src/landscape.js'
import map from '../data/geography.json' with { type: 'json' }
import layout from '../data/layout.json' with { type: 'json' }
import { airport, gateHall } from '../src/airport.js'
import { bridgeTones, bridgeLights, bridgeFrame } from '../src/apron.js'
import { sheltered, canopyGlow } from '../src/pavement.js'
import { heights } from '../src/grade.js'
import { vortexRim } from '../src/vortex.js'

globalThis.document = {
  createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }),
}
const field = airport(aircraftFixtures)
const root = field.group
const named = (name) => root.getObjectByName(name)
const colour = (attribute, i) =>
  new T.Color().fromBufferAttribute(attribute, i).getHex()
const lights = named('Runway lighting')
const { position, color, reverseTint } = lights.geometry.attributes
assert.equal(lights.material.uniforms.night, night)
assert(lights.material.defines.TWO_FACES)
assert.match(
  lights.material.vertexShader,
  /viewMatrix\[2\]\[2\]\s*<\s*0\..*reverseTint/,
)
const white = 0xfff8ec,
  red = 0xff2421,
  amber = 0xffb52f,
  green = 0x39ff87
// Project actual rendered lamps back into the two surveyed runway axes.
// Inspect each face independently, including the displaced 20R threshold.
for (const [[x, z], [u, v]] of map.runways) {
  const length = Math.hypot(u - x, v - z)
  const rows = []
  for (let i = 0; i < position.count; i++) {
    const a = position.getX(i) - x,
      b = position.getZ(i) - z
    if (Math.abs(a) > 10) continue
    const d = (a * (u - x) + b * (v - z)) / length,
      w = (a * (v - z) - b * (u - x)) / length
    assert(
      Math.abs(w) <= 3.13 &&
        position.getY(i) > 0.217 &&
        position.getY(i) < 0.24,
    )
    rows.push({ d, w, to02: colour(color, i), to20: colour(reverseTint, i) })
  }
  const inset = x < 0 ? 74 : 0
  for (const [d, a, b] of [
    [0, red, inset ? 0 : green],
    [length, green, red],
    ...(inset ? [[74, 0, green]] : []),
  ]) {
    const bar = rows.filter((r) => Math.abs(r.d - d) < 0.001)
    assert.equal(bar.length, 9)
    assert(bar.every((r) => r.to02 === a && r.to20 === b))
  }
  const body = rows.filter(
    (r) => r.d > 1 && length - r.d > 1 && Math.abs(r.d - inset) > 0.001,
  )
  for (const side of [-1, 0, 1]) {
    const lane = body
      .filter((r) => Math.abs(r.w - side * 3.12) < 0.001)
      .sort((a, b) => a.d - b.d)
    const pitch = side ? 6 : 3
    assert.equal(lane.length, Math.floor((length - 1) / pitch))
    for (const [i, r] of lane.entries()) {
      assert(Math.abs(r.d - (i + 1) * pitch) < 0.001)
      for (const [remaining, c, previous, reverse] of [
        [r.d, r.to02, lane[i - 1]?.to02, false],
        [length - r.d, r.to20, lane[i - 1]?.to20, true],
      ]) {
        if (reverse && r.d < inset) {
          assert.equal(c, side ? red : 0)
          continue
        }
        if (side) assert.equal(c, remaining < 60.001 ? amber : white)
        else if (remaining < 30.001) assert.equal(c, red)
        else if (remaining > 90.001) assert.equal(c, white)
        else {
          assert([red, white].includes(c))
          if (remaining > 33.01 && remaining < 87.01)
            assert.notEqual(c, previous)
        }
      }
    }
  }
}
const taxi = named('Airfield lighting').geometry.attributes
let blue = 0
for (let i = 0; i < taxi.position.count; i++) {
  const x = taxi.position.getX(i),
    z = taxi.position.getZ(i)
  if (colour(taxi.color, i) === 0x397fff) {
    blue++
    assert(!nearTaxiway(x, z, 1.349) && runwayDistance(x, z) > 3.599)
  }
}
assert(blue > 100 && taxi.position.count - blue > 100)
const fixtures = []
root.traverse((o) => {
  if (o.material instanceof Illuminated) fixtures.push(o)
})
for (const [h, strength] of [
  [12, 0],
  [21, 1],
  [12, 0],
]) {
  setSun(sunlight(Date.UTC(2026, 2, 20, h - 8), map.bearing))
  for (const f of fixtures) {
    f.material.onBeforeRender()
    assert.equal(
      f.material.emissiveIntensity,
      strength * (f.material.glowStrength ?? 1),
    )
  }
}
let solarCells = 0
const glossUsed = new Set()
const cellColors = new Set()
root.traverse((o) => {
  if (o.isInstancedMesh && glossMaterials.has(o.material)) {
    solarCells += o.count
    glossUsed.add(o.material)
    for (let i = 0; i < o.count; i++)
      cellColors.add(
        new T.Color().fromBufferAttribute(o.instanceColor, i).getHex(),
      )
  }
})
assert(solarCells > 150, 'solar cells use a glossy finish')
assert.deepEqual([...cellColors], [0x385373], 'solar cells share one colour')
assert(glossUsed.size > 0)
for (const material of glossUsed)
  assert(material.envMap && material.roughness < 0.3 && material.metalness > 0)
const [gloss] = glossUsed
setSun(sunlight(Date.UTC(2026, 2, 20, 4), map.bearing))
const daylightGloss = gloss.envMapIntensity
setSun(sunlight(Date.UTC(2026, 2, 20, 16), map.bearing))
assert(daylightGloss > gloss.envMapIntensity + 0.3, 'night sky reflection')
setSun(sunlight(Date.UTC(2026, 2, 20, 4), map.bearing))
for (const shell of field.shells.slice(0, 4)) {
  assert(
    shell.children.some((g) =>
      g.children.some(
        (o) =>
          o.material instanceof Illuminated &&
          o.material.transparent &&
          o.material.emissive.r > 0.4,
      ),
    ),
  )
}
const tower = named('Control tower')
const bands = tower.children.filter(
  (o) => o.material.stencilFunc === T.NotEqualStencilFunc,
)
const count = (tint) =>
  bands
    .filter((o) => o.material.emissive.getHex() === tint)
    .reduce((n, o) => n + o.count, 0)
assert.equal(count(0xff1310), 24)
assert.equal(count(0x64e1ff), 44)
assert.equal(count(0x587989), 24)
for (const name of ['T2 Link', 'T3 Link', 'Jewel gridshell']) {
  const { position, backlight } = named(name).geometry.attributes
  assert.equal(position.count, backlight.count)
  let bright = 0,
    dark = 0
  for (let i = 0; i < position.count; i++) {
    const value = backlight.getZ(i)
    assert(Number.isFinite(value))
    if (value > 0.12) bright++
    if (value < 0.01) dark++
    if (name !== 'Jewel gridshell' && value > 0)
      assert(position.getY(i) > 2.27 && position.getY(i) < 2.69)
  }
  assert(bright > 20 && dark > 20, name)
}
// The partly clear Jewel roof shows one coherent interior light. The glow is
// strongest at the oculus and the inner rings. It fades toward the outer
// rings. No pane uses a random bright triangle. The glass keeps a sky sheen.
{
  const shell = named('Jewel gridshell')
  assert(shell.material.transparent && !shell.material.depthWrite)
  assert(
    shell.material.opacity >= 0.62 && shell.material.opacity <= 0.72,
    'Jewel roof glass stays partly transparent',
  )
  assert(
    shell.material.envMap &&
      shell.material.roughness < 0.2 &&
      shell.material.metalness > 0.25,
    'Jewel roof glass is reflective',
  )
  assert(glassMaterials.has(shell.material))
  const { position: points, backlight } = shell.geometry.attributes
  shell.updateWorldMatrix(true, false)
  const world = new T.Vector3()
  const bands = {
    inner: { lum: 0, n: 0 },
    mid: { lum: 0, n: 0 },
    outer: { lum: 0, n: 0 },
  }
  for (let i = 0; i < points.count; i++) {
    world.fromBufferAttribute(points, i).applyMatrix4(shell.matrixWorld)
    const rho = Math.hypot(world.x - vortexRim.x, world.z - vortexRim.z)
    const r = backlight.getX(i),
      g = backlight.getY(i),
      b = backlight.getZ(i)
    assert(Number.isFinite(r) && r >= 0 && g >= 0 && b >= 0)
    const band =
      rho < 3.5
        ? bands.inner
        : rho < 6
          ? bands.mid
          : rho > 7
            ? bands.outer
            : null
    if (!band) continue
    band.lum += 0.2126 * r + 0.7152 * g + 0.0722 * b
    band.n++
  }
  const inner = bands.inner.lum / bands.inner.n,
    mid = bands.mid.lum / bands.mid.n,
    outer = bands.outer.lum / bands.outer.n
  assert(inner > 0.5, 'Jewel shows cool interior light at the oculus')
  assert(inner > mid * 2.2, 'Jewel inner rings glow more than the middle')
  assert(mid > outer * 3, 'Jewel outer rings stay dark')
  let flatBright = 0,
    warm = 0,
    cyan = 0,
    dark = 0,
    panes = 0
  for (let i = 0; i < points.count; i += 3) {
    panes++
    const rows = [0, 1, 2].map((j) => [
      backlight.getX(i + j),
      backlight.getY(i + j),
      backlight.getZ(i + j),
    ])
    const peaks = rows.map((row) => Math.max(...row))
    if (Math.max(...peaks) - Math.min(...peaks) < 1e-4 && peaks[0] > 0.4)
      flatBright++
    const r = (rows[0][0] + rows[1][0] + rows[2][0]) / 3,
      g = (rows[0][1] + rows[1][1] + rows[2][1]) / 3,
      b = (rows[0][2] + rows[1][2] + rows[2][2]) / 3
    const peak = Math.max(r, g, b)
    if (peak < 0.01) dark++
    if (r > g * 1.25 && r > 0.8) warm++
    if (b > r * 1.3 && b > 0.8) cyan++
  }
  assert(panes > 3000)
  assert.equal(flatBright, 0, 'Jewel roof has no scattered lit panes')
  assert.equal(warm, 0, 'Jewel roof has no warm pane sparkle')
  assert(cyan > 100, 'Jewel roof keeps cool inner panes')
  assert(dark > panes * 0.2, 'Jewel keeps dark outer panes')
}
const surfaces = [
  named('Surface pavement'),
  named('Departure viaducts').children.find(
    (o) => o.geometry?.attributes.lampPool,
  ),
]
for (const pavement of surfaces) {
  const { lampPool, position: vertices } = pavement.geometry.attributes
  const lamps = root.getObjectsByProperty('name', 'Street lighting')
  assert(lamps.length > 0)
  const surface = lamps.find((o) => o.parent === pavement.parent)
  const p = surface.geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const rgb = new T.Color().fromBufferAttribute(
      surface.geometry.attributes.color,
      i,
    )
    assert(rgb.b > 0.55 && rgb.g > 0.78)
  }
  let hits = 0
  for (let i = 0; i < vertices.count; i += 97) {
    if (!lampPool.getX(i)) continue
    hits++
    let d = Infinity
    for (let j = 0; j < p.count; j++) {
      if (Math.abs(p.getY(j) - vertices.getY(i) - 1.19) > 0.321) continue
      d = Math.min(
        d,
        Math.hypot(vertices.getX(i) - p.getX(j), vertices.getZ(i) - p.getZ(j)),
      )
    }
    assert(d < 3.001, 'unattached pool of light')
  }
  assert(hits > 10)
}
console.log(
  position.count,
  'directional runway lights,',
  blue,
  'taxiway edge lights, tower, terminals, road lighting and Jewel checked',
)

// Exercise the hooks after stencil and floor-cut materials have been cloned.
function compile(mesh) {
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib.standard.vertexShader,
    fragmentShader: T.ShaderLib.standard.fragmentShader,
  }
  mesh.material.onBeforeCompile(shader)
  return shader
}
let jewelGlass = null
field.shells[4].traverse((o) => {
  if (o.isMesh && o.material?.name === 'Jewel facade glass') jewelGlass ??= o
})
assert(jewelGlass, 'Jewel facade glass material')
assert(jewelGlass.material instanceof Illuminated)
assert.equal(jewelGlass.material.emissive.getHex(), 0x0c2131)
assert(
  jewelGlass.material.transparent &&
    jewelGlass.material.opacity >= 0.62 &&
    jewelGlass.material.opacity <= 0.72 &&
    !jewelGlass.material.depthWrite,
  'Jewel facade glass stays partly transparent',
)
assert(
  jewelGlass.material.envMap &&
    jewelGlass.material.roughness < 0.2 &&
    jewelGlass.material.metalness > 0.25,
  'Jewel facade glass is reflective',
)
assert(glassMaterials.has(jewelGlass.material))
const glassShader = compile(jewelGlass)
assert.equal(glassShader.uniforms.night, night)
assert.match(glassShader.vertexShader, /jewelPanel/)
assert.match(
  glassShader.fragmentShader,
  /totalEmissiveRadiance\+=night\*jewelLight/,
)
const gridshellShader = compile(named('Jewel gridshell'))
assert.equal(gridshellShader.uniforms.night, night)
assert.match(
  gridshellShader.fragmentShader,
  /totalEmissiveRadiance\+=night\*glowRGB/,
)
const { escalator } = await import('../src/escalator.js')
const bank = escalator({ origin: new T.Vector3(), run: 1.6, rise: 0.6, yaw: 0 })
bank.group.traverse((o) => {
  if (!o.isMesh) return
  const { uniforms, vertexShader, fragmentShader } = compile(o)
  assert.equal(uniforms.night, night)
  assert.equal(uniforms.landingHeight, bank.cutHeight)
  assert.match(fragmentShader, /totalEmissiveRadiance\+=night/)
  if (o === bank.treads) {
    assert.equal(uniforms.treadTime, o.userData.shaderTime)
    assert.match(vertexShader, /gl_InstanceID/)
    assert.match(vertexShader, /#define instanceMatrix animatedMatrix/)
  }
})
const { basementRoads, drives } = await import('../src/basement.js')
for (const level of ['B1', 'B2']) {
  const garage = basementRoads(level, [])
  for (const d of drives.filter((d) => d.level === level)) {
    const mesh = garage.getObjectByName(d.name)
    assert.equal(compile(mesh).uniforms.night, night, d.name)
  }
}
const indoor = named('Indoor Skytrain')
const beamCount = (g) =>
  g.children
    .filter(
      (o) =>
        o.isInstancedMesh &&
        o.geometry.type === 'BoxGeometry' &&
        !(o.material instanceof Illuminated),
    )
    .reduce((n, m) => {
      if (g === indoor) assert.equal(compile(m).uniforms.night, night)
      else assert(!compile(m).uniforms.night)
      return n + m.count
    }, 0)
assert(beamCount(indoor) > 500 && beamCount(named('Skytrain')) > 100)
for (const pavement of surfaces) {
  const a = pavement.geometry.attributes.canopy
  assert(a.array.includes(1) && a.array.includes(0))
  // Check the cached canopy cells against independent lookups.
  const p = pavement.geometry.attributes.position
  for (let i = 0; i < p.count; i++)
    assert.equal(a.getX(i), Number(sheltered(p.getX(i), p.getY(i), p.getZ(i))))
}
const { lampShadows } = await import('../src/vehicle-light.js')
const post = [1, 1.42, 0],
  upper = [0.1, 2.02, 0]
const one = lampShadows(0, 0.23, 0, 0.18, [post, upper])
assert.equal(one.length, 1)
const [dx, dz, opacity] = one[0]
assert(Math.abs(dx + 0.18 / 1.01) < 1e-6 && dz === 0 && opacity > 0.5)
assert.deepEqual(lampShadows(0, 0.23, 0, 0.18, [upper]), [])
assert.deepEqual(lampShadows(4, 0.23, 0, 0.18, [post]), [])
// Between two lamps both cast a shadow in opposite directions.
const pair = lampShadows(0, 0.23, 0, 0.18, [
  [-1, 1.42, 0],
  [1, 1.42, 0],
])
assert.equal(pair.length, 2)
assert(pair[0][0] * pair[1][0] < 0)
assert(Math.abs(pair[0][2] - pair[1][2]) < 1e-6)
assert(pair[0][2] > 0.1 && pair[0][2] < 0.5)
let previous = null
for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) {
  const shadows = lampShadows(x, 0.23, 0, 0.18, [
    [-1, 1.42, 0],
    [1, 1.42, 0],
  ])
  assert.equal(shadows.length, 2)
  const left = shadows.find(([sx]) => sx < 0)[2],
    right = shadows.find(([sx]) => sx > 0)[2]
  assert(Math.abs(left + right - 0.84) < 0.02)
  if (previous !== null) assert(Math.abs(left - right - previous) < 0.25)
  previous = left - right
}
assert.equal(
  lampShadows(0, 0.23, 0, 0.18, [
    [-1, 1.42, 0],
    [1, 1.42, 0],
  ])[0][2],
  lampShadows(0, 0.23, 0, 0.18, [
    [-1, 1.42, 0],
    [1, 1.42, 0],
  ])[1][2],
)
// Compare the grid with a full search on both sides of each cell boundary.
const posts = root
  .getObjectsByProperty('name', 'Street lighting')
  .flatMap((o) => {
    const p = o.geometry.attributes.position
    return Array.from({ length: p.count }, (_, i) => [
      p.getX(i),
      p.getY(i),
      p.getZ(i),
    ])
  })
const nearby = lampGrid(posts)
for (const [x, h, z] of posts) {
  const edge = Math.round(x / 3) * 3
  for (const u of [edge - 0.001, edge, edge + 0.001])
    assert.deepEqual(
      lampShadows(u, h - 1.19, z, 0.18, nearby.at(u, z)),
      lampShadows(u, h - 1.19, z, 0.18, posts),
    )
}
const grid = (mesh) => {
  const { uniforms, fragmentShader } = compile(mesh)
  assert.equal(uniforms.beamNight, night)
  assert.match(fragmentShader, /outgoingLight=projectVehicles/)
  return uniforms.movingLights.value
}
const carGrid = grid(surfaces[0]),
  airGrid = grid(named('Runway pavement'))
assert.equal(grid(surfaces[1]), carGrid)
assert.equal(grid(named('Taxiway pavement')), airGrid)
assert.notEqual(airGrid, carGrid)
const pickups = root.getObjectsByProperty('name', 'Covered pickup pavement')
assert(pickups.length >= 4)
for (const m of pickups) {
  assert.equal(grid(m), carGrid)
  assert.equal(compile(m).uniforms.night, night)
}
setSun(sunlight(Date.UTC(2026, 2, 20, 13), map.bearing))
field.update(5, 1260)
for (const texture of [carGrid, airGrid]) {
  assert(texture.version > 0)
  assert(texture.image.data.every(Number.isFinite))
}
for (const plane of [...field.traffic.planes, ...field.traffic.taxiing]) {
  assert.equal(plane.getObjectByName('Forward lights').children[0].count, 2)
}
field.traffic.enabled = false
field.update(6, 1260)
const width = airGrid.image.width
assert(!airGrid.image.data.subarray(0, width * width * 4).some(Boolean))
// Exterior traffic samples the local street light map around it.
const trafficProbe = {
  uniforms: {},
  vertexShader: T.ShaderLib.standard.vertexShader,
  fragmentShader: T.ShaderLib.standard.fragmentShader,
}
trafficLight(trafficProbe)
const traffic = trafficProbe.fragmentShader.match(
  /totalEmissiveRadiance\+=night\*[^;]+;/,
)[0]
const trafficShaded = (mesh) => {
  if (!mesh.isMesh || !(mesh.material instanceof T.MeshStandardMaterial))
    return false
  const shader = compile(mesh)
  if (!shader.fragmentShader.includes(traffic)) return false
  assert.equal(shader.uniforms.night, night)
  assert.equal(shader.uniforms.streetMap, streetLight)
  assert.equal(shader.uniforms.streetBounds, streetBounds)
  return true
}
for (const name of ['Cyclist', 'Hub & Spoke', 'Skytrain car']) {
  const group = named(name)
  assert(group, name)
  const meshes = []
  group.traverse((mesh) => {
    if (mesh.isMesh && !(mesh.material instanceof Illuminated))
      meshes.push(mesh)
  })
  assert(meshes.length > 0 && meshes.every(trafficShaded), name)
}
for (const taxi of root.getObjectsByProperty('name', 'Pickup taxi')) {
  const meshes = []
  taxi.traverse((mesh) => {
    if (mesh.isMesh && !(mesh.material instanceof Illuminated))
      meshes.push(mesh)
  })
  assert(
    meshes.length > 0 &&
      meshes.every((mesh) => {
        const shader = compile(mesh)
        assert.equal(shader.uniforms.night, night)
        return /\.86,\.77,\.63/.test(shader.fragmentShader)
      }),
  )
}
const cars = []
root.traverse((o) => {
  if (o.userData.circuit) cars.push(o)
})
assert(cars.length > 0)
for (const car of cars)
  for (const mesh of car.children)
    if (mesh.isMesh && !(mesh.material instanceof Illuminated))
      assert(trafficShaded(mesh), 'road car')
const probe = new T.Group(),
  probeMesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial())
probe.add(probeMesh)
assert(!trafficShaded(probeMesh))
const { Kit } = await import('../src/kit.js')
const local = new Kit()
local.box(0x264966, 0, 0, 0, 1, 1, 1)
local.paint(white, 0, 0, 0, 1, 1)
const localGroup = local.finish(false)
assert(localGroup.children.every((mesh) => !trafficShaded(mesh)))
illuminateTraffic(localGroup)
assert(localGroup.children.every(trafficShaded))
console.log(
  'Indoor lighting, deck isolation, lamp projection and moving light receivers checked',
)

// Check the rendered cylinders and lamp heads against the source, including
// the original LTA coordinates before snapping to the modelled shoulder.
const { default: survey } = await import('../data/lamps.json', {
  with: { type: 'json' },
})
const { onRoad } = await import('../src/roads.js')
const { streetTrees } = await import('../src/landscape.js')
const trees = streetTrees()
const poles = field.ground.userData.streetPosts
const mapped = new Map(survey.map(([x, z, id]) => [id, [x, z]]))
const used = new Set()
const bulbs = root
  .getObjectsByProperty('name', 'Street lighting')
  .flatMap((o) => {
    const a = o.geometry.attributes.position
    return Array.from({ length: a.count }, (_, i) =>
      new T.Vector3().fromBufferAttribute(a, i),
    )
  })
const shafts = []
field.ground.traverse((m) => {
  if (!m.isInstancedMesh || m.geometry.type !== 'CylinderGeometry') return
  const c = new T.Color(),
    matrix = new T.Matrix4()
  for (let i = 0; i < m.count; i++) {
    m.getColorAt(i, c)
    if (c.getHex() !== 0x76919d) continue
    m.getMatrixAt(i, matrix)
    const e = matrix.elements
    shafts.push([e[12], e[13] + e[5] / 2, e[14]])
  }
})
assert.equal(shafts.length, poles.length)
assert.equal(bulbs.length, poles.length)
for (const [i, { x, y, z, id }] of poles.entries()) {
  if (id !== undefined) {
    const [u, v] = mapped.get(id)
    assert(Math.hypot(x - u, z - v) <= 0.45 && !used.has(id))
    used.add(id)
  }
  assert(
    shafts.some(([u, h, v]) => Math.hypot(x - u, y + 1.14 - h, z - v) < 0.0001),
  )
  assert(
    bulbs.some(
      (p) =>
        Math.abs(p.y - y - 1.19) < 0.0001 &&
        Math.abs(Math.hypot(x - p.x, z - p.z) - 0.36) < 0.0001,
    ),
  )
  assert(
    ![0, 0.45, 0.9].some((dy) => onRoad(x, z, undefined, y + dy, 0.02)) &&
      !nearTaxiway(x, z, 2),
  )
  assert(Math.hypot(x + 4.5, z + 48.5) >= 3.41, 'tower plaza')
  assert(Math.abs(x + 4.8) >= 6.55 || Math.abs(z + 70.99) >= 2.46, 'T1 canopy')
  assert(!trees.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius + 0.05))
  assert(
    !poles
      .slice(0, i)
      .some(
        (t) => Math.abs(t.y - y) < 0.45 && Math.hypot(x - t.x, z - t.z) < 1.2,
      ),
  )
}
assert(used.size >= 120 && poles.filter((p) => p.z < 20).length >= 85)
for (let z = 25; z < 225; z += 25)
  assert(
    poles.filter((p) => p.z >= z && p.z < z + 25).length >= 15,
    'dark approach ' + z,
  )
assert(
  poles.some((p) => p.y > 0.5 && p.x > -5 && p.x < 5 && p.z > 8 && p.z < 20),
  'bridge street lamps',
)
for (const pavement of surfaces) {
  const lamp = pavement.userData.lampUniforms
  assert(lamp?.lampMap?.value?.image?.data?.length > 10000, 'lamp map')
  const { uniforms, vertexShader, fragmentShader } = compile(pavement)
  assert.equal(uniforms.lampMap, lamp.lampMap)
  assert.match(fragmentShader, /texture2D\(lampMap,lampUv\)/)
  assert.doesNotMatch(vertexShader + fragmentShader, /lampPool/)
}
const lampMeshes = []
root.traverse((o) => {
  if (o.isMesh && o.userData.bakeLamp && o.userData.lampUniforms)
    lampMeshes.push(o)
})
assert(lampMeshes.length >= 2, 'baked road lighting meshes')
const bulbPoints = bulbs.map((b) => [b.x, b.y, b.z])
const bulbGrid = lampGrid(bulbPoints)
const streetImage = streetLight.value.image,
  streetData = streetImage.data,
  bounds = streetBounds.value
assert(streetImage.width > 32 && streetImage.height > 32)
let litPixels = 0,
  darkPixels = 0
for (let iz = 0; iz < streetImage.height; iz += 11)
  for (let ix = 0; ix < streetImage.width; ix += 11) {
    const x = bounds.x + (ix + 0.5) / (streetImage.width * bounds.z),
      z = bounds.y + (iz + 0.5) / (streetImage.height * bounds.w)
    for (let layer = 0; layer < 2; layer++) {
      const y = layer ? heights.L2 : heights.L1
      let best = 9
      for (const post of bulbGrid.at(x, z)) {
        const d2 = (x - post[0]) ** 2 + (z - post[2]) ** 2
        if (d2 < best && Math.abs(post[1] - y - 1.19) < 0.32) best = d2
      }
      const pool = best < 9 ? (1 - best / 9) ** 3 : 0
      const expected = Math.max(pool, 0.73 * canopyGlow(x, y, z))
      const actual = streetData[(iz * streetImage.width + ix) * 4 + layer] / 255
      assert(
        Math.abs(actual - expected) <= 0.04,
        'street map mismatch at ' +
          [x.toFixed(2), y.toFixed(2), z.toFixed(2), layer].join(','),
      )
      if (expected > 0.05) litPixels++
      if (expected === 0) darkPixels++
    }
  }
assert(litPixels > 80 && darkPixels > 80)
for (const pavement of lampMeshes) {
  const lamp = pavement.userData.lampUniforms
  const texture = lamp.lampMap.value,
    bounds = lamp.lampBounds.value,
    range = lamp.heightRange,
    image = texture.image,
    data = image.data,
    heightMap = lamp.heightMap
  assert(image.data.length > 10000, 'lamp map size')
  const pos = pavement.geometry.attributes.position
  for (let i = 0; i < pos.count; i += 97) {
    const u = (pos.getX(i) - bounds.x) * bounds.z,
      v = (pos.getZ(i) - bounds.y) * bounds.w
    assert(
      u >= -1e-4 && u <= 1.0001 && v >= -1e-4 && v <= 1.0001,
      'lamp map bounds',
    )
  }
  let tested = 0
  for (let iy = 0; iy < image.height; iy++)
    for (let ix = 0; ix < image.width; ix++) {
      const i = iy * image.width + ix
      const hv = heightMap[i]
      if (!hv) continue
      const x = bounds.x + (ix + 0.5) / (image.width * bounds.z)
      const z = bounds.y + (iy + 0.5) / (image.height * bounds.w)
      const y = range[0] + ((hv - 1) / 65534) * (range[1] - range[0])
      let best = 9
      for (const post of bulbGrid.at(x, z)) {
        const d2 = (x - post[0]) ** 2 + (z - post[2]) ** 2
        if (d2 < best && Math.abs(post[1] - y - 1.19) < 0.32) best = d2
      }
      const pool = best < 9 ? (1 - best / 9) ** 3 : 0
      const expected = Math.max(pool, 0.73 * canopyGlow(x, y, z))
      const actual = data[i] / 255
      assert(
        Math.abs(actual - expected) <= 0.04,
        'lamp map mismatch at ' +
          x.toFixed(2) +
          ',' +
          y.toFixed(2) +
          ',' +
          z.toFixed(2),
      )
      tested++
    }
  assert(tested > 1000, 'lamp map coverage')
}
const { porticos } = await import('../src/frontage.js')
for (const p of porticos) {
  if (p.basement) continue
  const y = p.level.endsWith('.l1') ? heights.L1 : heights.L2
  const depth = p.curb + p.width + 0.6
  const glow = (v) =>
    canopyGlow(p.x + Math.sin(p.a) * v, y, p.z + Math.cos(p.a) * v)
  assert(glow(depth - 0.001) > 0.99, 'canopy interior glow')
  assert(glow(depth + 0.01) > 0.9, 'canopy edge must fade out')
  assert(glow(depth + 2.01) === 0, 'canopy glow range')
  assert(glow(depth + 0.5) < glow(depth - 0.5), 'canopy glow gradient')
}
const emission = (group, tint) =>
  group.children
    .filter((o) => o.material?.emissive?.getHex() === tint)
    .reduce((n, o) => n + o.count, 0)
// Clear facade glass, slim white ribs, a darker diagrid and 24 curved fins.
const jewelShell = field.shells[4]
assert(emission(jewelShell, 0xcfe8f6) > 100, 'Jewel white facade ribs')
assert(emission(jewelShell, 0x9cc4dc) > 100, 'Jewel slim transoms')
assert(emission(jewelShell, 0x477a9c) > 1000, 'Jewel darker diagrid')
assert(emission(jewelShell, 0x5f96bd) > 100, 'Jewel cool base band')
assert(emission(jewelShell, 0x8fb9d0) > 100, 'Jewel cool eave band')
assert(emission(jewelShell, 0xb4dcf5) === 24 * 21, 'Jewel curved fins')
assert.equal(emission(jewelShell, 0xffc685), 0, 'Jewel removed warm panes')
assert.equal(emission(jewelShell, 0xdcebff), 0, 'Jewel removed cool panes')
assert.equal(emission(jewelShell, 0x4f8cff), 0, 'Jewel removed blue panes')
assert.equal(emission(jewelShell, 0xb98d52), 0, 'Jewel removed floor bands')
assert(emission(jewelShell, 0xffb45e) > 0, 'Jewel warm portal sill')
assert(emission(jewelShell, 0x9cc8e6) > 1000, 'Jewel cool gridshell ribs')
let portalGlass = null
jewelShell.traverse((o) => {
  if (o.material?.name === 'Jewel portal glass') portalGlass ??= o
})
assert(portalGlass, 'Jewel portal glass material')
assert(portalGlass.material instanceof Illuminated)
assert.equal(portalGlass.material.emissive.getHex(), 0xffc478)
assert(
  portalGlass.material.transparent &&
    portalGlass.material.opacity >= 0.62 &&
    portalGlass.material.opacity <= 0.72 &&
    !portalGlass.material.depthWrite,
  'Jewel portal glass stays partly transparent',
)
assert(
  portalGlass.material.envMap &&
    portalGlass.material.roughness < 0.2 &&
    portalGlass.material.metalness > 0.25,
  'Jewel portal glass is reflective',
)
assert(glassMaterials.has(portalGlass.material))
let vortexGlass = null
named('Rain Vortex').traverse((o) => {
  if (o.material?.name === 'Jewel vortex glass') vortexGlass ??= o.material
})
assert(vortexGlass, 'Jewel exterior vortex glass')
assert(
  vortexGlass.transparent &&
    vortexGlass.opacity >= 0.62 &&
    vortexGlass.opacity <= 0.72 &&
    !vortexGlass.depthWrite,
  'Jewel exterior vortex glass stays partly transparent',
)
assert(
  vortexGlass.envMap &&
    vortexGlass.roughness < 0.2 &&
    vortexGlass.metalness > 0.25,
  'Jewel exterior vortex glass is reflective',
)
assert(glassMaterials.has(vortexGlass))
setSun(sunlight(Date.UTC(2026, 2, 20, 4), map.bearing))
const jewelDaySheen = jewelGlass.material.envMapIntensity
setSun(sunlight(Date.UTC(2026, 2, 20, 15), map.bearing))
const jewelNightSheen = jewelGlass.material.envMapIntensity
assert(
  jewelDaySheen > jewelNightSheen + 0.3 && jewelNightSheen >= 0.25,
  'Jewel glass keeps a sky sheen day and night',
)
setSun(sunlight(Date.UTC(2026, 2, 20, 4), map.bearing))
let facadeFoliage = 0
jewelShell.traverse((o) => {
  if (o.isInstancedMesh && o.geometry.type === 'DodecahedronGeometry')
    facadeFoliage += o.count
})
assert.equal(facadeFoliage, 0, 'Jewel facade has no faux interior trees')
let shellFoliage = 0
named('Jewel gridshell').traverse((o) => {
  if (o.geometry?.type === 'DodecahedronGeometry') shellFoliage++
})
assert.equal(shellFoliage, 0, 'Jewel gridshell has no faux trees')
let exteriorTrees = 0
field.ground.traverse((o) => {
  if (o.isInstancedMesh && o.geometry.type === 'DodecahedronGeometry')
    exteriorTrees += o.count
})
assert(exteriorTrees > 0, 'Exterior perimeter trees stay in place')
const portalGlow = jewelShell.getObjectByName('Jewel portal glow')
assert(portalGlow, 'Jewel portal glow field')
assert(portalGlow.geometry.attributes.position.count >= 8)
assert.equal(portalGlow.material.uniforms.night, night)
const thresholds = map.terminals.map(() => [])
for (const entry of map.stands) {
  const [[root], ref] = entry
  if (!/^[A-Z]/.test(ref)) continue
  const threshold = layout.gates[ref]
  if (threshold) thresholds[gateHall(ref)].push(threshold)
}
const gateColor = new T.Color(),
  gateMatrix = new T.Matrix4()
const columnLength = (m, c) =>
  Math.hypot(m.elements[c * 4], m.elements[c * 4 + 1], m.elements[c * 4 + 2])
const gateDet = (m) => {
  const e = m.elements
  return e[5] * (e[0] * e[10] - e[2] * e[8])
}
function insideDeck(deck, item, margin) {
  const inverse = deck.clone().invert()
  for (const x of [-0.5, 0.5])
    for (const z of [-0.5, 0.5]) {
      const p = new T.Vector3(x, 0, z).applyMatrix4(item).applyMatrix4(inverse)
      const half = 0.5
      if (p.z < -1e-4 || p.z > 1 + 1e-4 || Math.abs(p.x) > half + margin)
        return false
    }
  return true
}
let bridges = 0,
  mapBridgeCount = 0,
  t4Bridges = 0,
  ribsChecked = 0,
  skylightsChecked = 0
for (const [i, terminal] of field.connectors.entries()) {
  const mapList = bridgeData[['t1.l2', 't2.l2', 't3.l2'][i]] || []
  if (mapList.length) {
    const roots = mapList.filter(
      (item, j) =>
        !mapList
          .slice(0, j)
          .some(
            (prior) =>
              Math.hypot(
                prior.root[0] - item.root[0],
                prior.root[1] - item.root[1],
              ) < 0.05,
          ),
    )
    const glazed = terminal.children.filter(
      (o) =>
        o.material?.transparent &&
        o.material.emissive?.getHex() === bridgeTones.shellEmission,
    )
    assert(glazed.length >= 1, 'mapped bridge glazed walls')
    assert(
      glazed.every(
        (o) =>
          !o.material.depthWrite &&
          o.material.opacity > 0.2 &&
          o.material.opacity < 0.7 &&
          o.material.glowStrength > 1,
      ),
      'mapped bridge translucent shell',
    )
    const clad = terminal.children.filter(
      (o) => o.material?.emissive?.getHex() === bridgeTones.cladEmission,
    )
    assert(
      emission(terminal, bridgeTones.cladEmission) >= mapList.length,
      'mapped bridge aircraft-end cladding',
    )
    assert(
      clad.every((o) => !o.material.transparent && o.material.opacity === 1),
      'mapped bridge aircraft-end cladding is opaque',
    )
    assert(
      emission(terminal, bridgeTones.warmEmission) >= mapList.length,
      'mapped bridge warm interior lights',
    )
    assert(
      emission(terminal, bridgeTones.coolEmission) >= mapList.length,
      'mapped bridge cool interior lights',
    )
    assert(
      emission(terminal, 0xb9af9e) >= mapList.length,
      'mapped bridge rotundas',
    )
    assert(emission(terminal, 0xdfd7c2) >= roots.length, 'mapped bridge doors')
    bridges += mapList.length
    mapBridgeCount += mapList.length
    continue
  }
  const fixed = emission(terminal, bridgeTones.shellEmission),
    shell = terminal.children.filter(
      (o) =>
        o.material?.emissive?.getHex() === bridgeTones.shellEmission &&
        o.material.transparent,
    ),
    supplied = thresholds[i],
    unique = supplied.filter(
      ([x, z], j) =>
        !supplied.slice(0, j).some(([u, v]) => Math.hypot(u - x, v - z) < 0.05),
    )
  const decks = [],
    cladDecks = [],
    roofs = [],
    ribs = [],
    skylights = [],
    cladHex = new T.Color(bridgeTones.clad).getHexString()
  terminal.traverse((o) => {
    if (!o.isInstancedMesh) return
    const deckGeometry = o.geometry.name === 'BridgeDeckGeometry',
      box = o.geometry.type === 'BoxGeometry'
    if (!deckGeometry && !box) return
    for (let j = 0; j < o.count; j++) {
      o.getMatrixAt(j, gateMatrix)
      o.getColorAt(j, gateColor)
      const hex = gateColor.getHexString(),
        m = gateMatrix.clone()
      if (deckGeometry) {
        o.geometry.computeBoundingBox()
        assert(
          Math.abs(
            o.geometry.boundingBox.max.x - o.geometry.boundingBox.min.x - 1,
          ) < 1e-6,
          'gate lane width must not shrink',
        )
        assert(gateDet(m) > 0, 'bridge deck is mirrored')
        if (hex === '4986a2') decks.push(m)
        else if (hex === cladHex) cladDecks.push(m)
        else if (hex === 'fffdf3') roofs.push(m)
      } else if (
        hex === 'e0e9e9' &&
        Math.abs(columnLength(m, 1) - 0.6) < 0.001 &&
        Math.abs(columnLength(m, 2) - 0.046) < 0.001
      )
        ribs.push(m)
      else if (
        hex === 'a6b9c1' &&
        Math.abs(columnLength(m, 1) - 0.112) < 0.001 &&
        Math.abs(columnLength(m, 2) - 0.57) < 0.001
      )
        skylights.push(m)
    }
  })
  assert.equal(decks.length, fixed, 'bridge decks must span')
  assert.equal(roofs.length, fixed, 'bridge roofs must span')
  assert(
    shell.length >= 1 &&
      shell.every(
        (o) =>
          !o.material.depthWrite &&
          o.material.opacity > 0.2 &&
          o.material.opacity < 0.7 &&
          o.material.glowStrength > 1,
      ),
    'T4 bridge translucent glazed walls',
  )
  const cladShells = terminal.children.filter(
    (o) => o.material?.emissive?.getHex() === bridgeTones.cladEmission,
  )
  assert.equal(
    emission(terminal, bridgeTones.cladEmission),
    fixed,
    'T4 bridge aircraft-end cladding',
  )
  assert(
    cladShells.every(
      (o) => !o.material.transparent && o.material.opacity === 1,
    ),
    'T4 bridge aircraft-end cladding is opaque',
  )
  assert(
    emission(terminal, bridgeTones.warmEmission) >= fixed,
    'T4 bridge warm interior lights',
  )
  assert(
    emission(terminal, bridgeTones.coolEmission) >= fixed,
    'T4 bridge cool interior lights',
  )
  assert.equal(emission(terminal, 0xb9af9e), fixed)
  assert.equal(emission(terminal, 0xdfd7c2), unique.length)
  assert.equal(gateDet(roofs[0]) > 0, true)
  for (const rib of ribs)
    assert(
      decks.some((deck) => insideDeck(deck, rib, 0.05)) ||
        cladDecks.some((deck) => insideDeck(deck, rib, 0.05)),
      'bridge rib crosses the wall or deck',
    )
  for (const sky of skylights)
    assert(
      roofs.some((roof) => insideDeck(roof, sky, 0.01)),
      'bridge skylight leaves its roof',
    )
  ribsChecked += ribs.length
  skylightsChecked += skylights.length
  assert(fixed > 15)
  bridges += fixed
  t4Bridges += fixed
}
assert.equal(mapBridgeCount, 89)
assert(t4Bridges > 0)
assert(ribsChecked >= t4Bridges * 3)
assert(skylightsChecked > 0)
assert.equal(bridges, mapBridgeCount + t4Bridges)
for (const { arm } of field.traffic.stands.values()) {
  const armClad = arm.children.find(
    (o) => o.material?.emissive?.getHex() === bridgeTones.cladEmission,
  )
  assert.equal(armClad?.count, 1, 'arm clad shell')
  assert(
    !armClad.material.transparent && armClad.material.opacity === 1,
    'arm shell is opaque',
  )
  assert.equal(
    arm.children.filter((o) => o.material?.transparent).length,
    0,
    'aircraft-end arm has no glazed walls',
  )
  assert.equal(emission(arm, bridgeTones.cabEmission), 1)
  assert(
    arm.children.some(
      (o) =>
        o.material?.emissive?.getHex() === bridgeTones.cabEmission &&
        o.material.glowStrength > 1,
    ),
    'arm cab glows at night',
  )
}
// Interior bridge lights and ribs must stay clear of the tunnel cross-section.
{
  const partBounds = (kit) =>
    [...kit.parts].flatMap(([geo, items]) => {
      if (!geo.boundingBox) geo.computeBoundingBox()
      const b = geo.boundingBox,
        base = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]
      return items.map(([matrix, color]) => {
        const e = matrix.elements,
          dims = base.map(
            (v, i) => v * Math.hypot(e[i * 4], e[i * 4 + 1], e[i * 4 + 2]),
          )
        return { dims, pos: [e[12], e[13], e[14]], color }
      })
    })
  for (const [width, height] of [
    [0.56, 0.6],
    [0.22, 0.36],
  ]) {
    const lights = new Kit()
    bridgeLights(lights, V(0, 1.2, 0), V(0, 1.2, 2), width, height)
    const parts = partBounds(lights)
    assert(
      parts.some((p) => p.color.emission === bridgeTones.warmEmission),
      'bridge warm lights',
    )
    assert(
      parts.some((p) => p.color.emission === bridgeTones.coolEmission),
      'bridge cool lights',
    )
    for (const { dims } of parts) {
      assert(
        !(dims[0] > width * 0.5 && dims[1] > height * 0.4),
        'bridge light blocks the tunnel cross-section',
      )
      assert(
        dims[1] <= 0.08 && (dims[1] <= 0.03 || dims[0] <= 0.05),
        'bridge light is a thin ceiling, wall or floor strip',
      )
    }
  }
  const frame = new Kit()
  bridgeFrame(frame, V(0, 1.2, 0), 1, 0, 0.6, 0.6, 0, 1)
  const parts = partBounds(frame)
  assert.equal(parts.length, 4, 'bridge frame has two posts and two beams')
  for (const { dims, pos } of parts) {
    assert(dims[2] <= 0.05, 'bridge frame depth')
    assert(
      !(dims[0] >= 0.15 && dims[1] >= 0.12),
      'bridge frame blocks the tunnel cross-section',
    )
    if (dims[1] > 0.3) {
      assert(dims[0] <= 0.04, 'bridge frame post is slim')
      assert(Math.abs(pos[0]) >= 0.26, 'bridge frame post stays at the wall')
    } else {
      assert(dims[0] >= 0.59 && dims[1] <= 0.05, 'bridge frame beam is slim')
    }
  }
  const header = parts.find((p) => p.pos[1] > 1.47),
    seam = parts.find((p) => p.pos[1] < 0.93)
  assert(header && header.dims[1] > 0.02, 'bridge frame ceiling beam')
  assert(seam && seam.dims[1] <= 0.02, 'bridge frame floor seam stays low')
  for (const connector of field.connectors) {
    let warm = 0,
      cool = 0
    connector.traverse((o) => {
      if (!o.isInstancedMesh) return
      const hex = o.material?.emissive?.getHex()
      if (hex !== bridgeTones.warmEmission && hex !== bridgeTones.coolEmission)
        return
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
      const b = o.geometry.boundingBox,
        base = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, gateMatrix)
        const e = gateMatrix.elements,
          dims = base.map(
            (v, j) => v * Math.hypot(e[j * 4], e[j * 4 + 1], e[j * 4 + 2]),
          )
        assert(
          dims[1] <= 0.08 && (dims[1] <= 0.03 || dims[0] <= 0.05),
          'built bridge light is a thin strip',
        )
        if (hex === bridgeTones.warmEmission) warm++
        else cool++
      }
    })
    assert(warm > 0 && cool > 0, 'built bridge interior lights')
  }
}
// The bright cyan band must project beyond the cap, or it disappears from above.
const cylinder = (tint) => {
  const m = bands.find((o) => o.material.emissive.getHex() === tint)
  const matrix = new T.Matrix4()
  m.getMatrixAt(0, matrix)
  return matrix.elements
}
const rim = cylinder(0x27d4ef),
  cap = cylinder(0x437078)
assert(rim[0] > cap[0] && rim[13] < cap[13] && rim[5] < cap[5])
assert.equal(count(0xffca72), 1)
const halos = root.getObjectsByProperty('name', 'Window glow')
assert.equal(halos.length, 6)
for (const o of halos) {
  assert(o.geometry.attributes.position.count > 30)
  assert(
    o.material.defines.DIFFUSE_GLOW &&
      o.material.depthTest &&
      !o.material.depthWrite,
  )
  assert.equal(o.material.uniforms.night, night)
}
console.log(
  poles.length,
  'lamp posts,',
  used.size,
  'LTA matches,',
  bridges,
  'aerobridges, tower rim and facade glow checked',
)
