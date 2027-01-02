import {
  castContrast,
  Illuminated,
  hallLight,
  gardenLight,
  trafficLight,
  glossMaterials,
} from './lighting.js'
import { painted } from './livery.js'
import { schemes } from './paint.js'
import * as T from 'three'
export { T }
export const pi = Math.PI,
  sin = Math.sin,
  cos = Math.cos,
  V = (...a) => new T.Vector3(...a)
export const white = 0xfffdf3,
  glass = 0x4986a2,
  dark = 0x264966,
  blue = 0x207ad5,
  gold = 0xffac35,
  green = 0x47b16c
let seed = 1
export function random() {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
export function pick(arr) {
  return arr[Math.floor(random() * arr.length)]
}
const cube = new T.BoxGeometry(),
  sphere = new T.SphereGeometry(0.5, 16, 10),
  leaf = new T.DodecahedronGeometry(0.5, 0),
  ring = new T.CylinderGeometry(0.5, 0.5, 1, 32),
  pole = new T.CylinderGeometry(0.5, 0.5, 1, 8)
const tiny = new T.SphereGeometry(0.5, 7, 4)
const mat = new T.MeshStandardMaterial({ roughness: 0.78 })
mat.onBeforeCompile = castContrast
// Stylized ambient shade for vertical structure surfaces.
// It darkens the base, the silhouette and the creases.
export function ambientShade(shader) {
  shader.vertexShader =
    'varying float shadeSide;\nvarying float shadeY;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec4 shadeWorld=modelMatrix*instanceMatrix*vec4(position,1.);
        vec3 shadeN=normalize(mat3(modelMatrix*instanceMatrix)*normal);
      #else
        vec4 shadeWorld=modelMatrix*vec4(position,1.);
        vec3 shadeN=normalize(mat3(modelMatrix)*normal);
      #endif
      // Keep horizontal roofs and terraces clean.
      shadeSide=smoothstep(.15,.45,1.-abs(shadeN.y));
      shadeY=shadeWorld.y;`,
    )
  shader.fragmentShader =
    'varying float shadeSide;\nvarying float shadeY;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // Darken the base of every structure, measured from the ground upward.
      float shadeLow=1.-smoothstep(0.,1.4,shadeY);
      float shadeBase=1.-.48*shadeLow;
      // Slight ambient falloff along the silhouette and in creases.
      float shadeRim=1.-abs(vNormal.z);
      float shadeCrease=clamp((length(dFdx(vNormal))+length(dFdy(vNormal)))*1.,0.,1.);
      float shade=shadeBase*mix(1.,.93,smoothstep(.55,.98,shadeRim))*mix(1.,.9,shadeCrease);
      diffuseColor.rgb*=mix(1.,shade,shadeSide);`,
    )
}
function contactWall(shader) {
  castContrast(shader)
  ambientShade(shader)
}
// Use the same stylized ambient shade on every structural material.
// The indoor, garden and traffic variants build on top of the base hooks.
mat.onBeforeCompile = contactWall
mat.ambientShade = true
Illuminated.prototype.onBeforeCompile = ambientShade
Illuminated.prototype.ambientShade = true
const indoorMat = mat.clone()
indoorMat.onBeforeCompile = hallLight
const gardenMat = mat.clone()
gardenMat.onBeforeCompile = gardenLight
function trafficShading(shader) {
  castContrast(shader)
  trafficLight(shader)
}
const trafficMat = mat.clone()
trafficMat.onBeforeCompile = trafficShading
let skyEnv
export function skyReflection() {
  if (skyEnv) return skyEnv
  const width = 64,
    height = 32,
    data = new Uint8Array(width * height * 4),
    zenith = [144, 186, 234],
    horizon = [226, 237, 246],
    ground = [104, 122, 108]
  for (let y = 0; y < height; y++) {
    const up = ((y + 0.5) / height) * 2 - 1,
      t = Math.abs(up) ** 0.65,
      from = up >= 0 ? horizon : ground,
      to = up >= 0 ? zenith : horizon,
      c = from.map((v, i) => Math.round(v + (to[i] - v) * t))
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      data[i] = c[0]
      data[i + 1] = c[1]
      data[i + 2] = c[2]
      data[i + 3] = 255
    }
  }
  const texture = new T.DataTexture(data, width, height, T.RGBAFormat)
  texture.mapping = T.EquirectangularReflectionMapping
  texture.colorSpace = T.SRGBColorSpace
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  skyEnv = texture
  return texture
}
const polished = new WeakMap()
let glossMat
function polishedGeometry(g) {
  if (!glossMat) {
    glossMat = new T.MeshStandardMaterial({
      roughness: 0.22,
      metalness: 0.3,
      envMap: skyReflection(),
      envMapIntensity: 0.85,
    })
    glossMat.onBeforeCompile = contactWall
    glossMat.ambientShade = true
    glossMaterials.add(glossMat)
  }
  if (!polished.has(g)) {
    const geometry = g.clone()
    geometry.name = g.name
    finishes.set(geometry, glossMat)
    polished.set(g, geometry)
  }
  return polished.get(g)
}
// Painted markings are thin decals above their pavement. Offset their depth
// so they do not fight the surface below at any zoom or depth precision.
function decal(material, compile) {
  const m = material.clone()
  m.onBeforeCompile = compile
  m.polygonOffset = true
  m.polygonOffsetFactor = 0
  m.polygonOffsetUnits = -128
  return m
}
const markMat = decal(mat, castContrast)
const indoorMark = decal(indoorMat, hallLight)
const gardenMark = decal(gardenMat, gardenLight)
const trafficMark = decal(trafficMat, trafficShading)
export function illuminateTraffic(group) {
  group.traverse((o) => {
    if (o.material === mat) o.material = trafficMat
    else if (o.material === markMat) o.material = trafficMark
  })
}
export function animatedHallMaterial(key, setup) {
  const material = indoorMat.clone()
  material.onBeforeCompile = (shader) => {
    hallLight(shader)
    setup(shader)
  }
  material.customProgramCacheKey = () => 'animated/' + key
  return material
}
export function illuminateHall(group, garden = false) {
  group.traverse((o) => {
    if (o.material === mat)
      o.material = garden || o.geometry === leaf ? gardenMat : indoorMat
    else if (o.material === markMat)
      o.material = garden ? gardenMark : indoorMark
  })
}
// Batch emissive pieces separately so ordinary white paint stays dark.
// Reuse primitive geometry and lighting across the whole fleet.
const emitters = new WeakMap(),
  finishes = new WeakMap()
export function lit(color, emission = color, glow = 1) {
  const c = new T.Color(color)
  c.emission = emission
  c.glow = glow
  return c
}
// Translucent glazed material. It uses the same night emissive system.
export function glazed(color, emission = color, opacity = 0.4, glow = 1) {
  const c = new T.Color(color)
  c.emission = emission
  c.glaze = opacity
  c.glow = glow
  return c
}
export function shine(color) {
  const c = new T.Color(color)
  c.gloss = true
  return c
}
function glowing(g, emission, glow = 1, opacity = null) {
  if (!emitters.has(g)) emitters.set(g, new Map())
  const variants = emitters.get(g)
  const key = `${emission}|${glow}|${opacity ?? ''}`
  if (!variants.has(key)) {
    const geometry = g.clone()
    geometry.name = g.name
    variants.set(key, geometry)
    const material = new Illuminated(
      opacity == null
        ? { roughness: 0.78, emissive: emission }
        : {
            roughness: 0.26,
            emissive: emission,
            transparent: true,
            opacity,
            depthWrite: false,
          },
    )
    if (glow !== 1) material.glowStrength = glow
    finishes.set(geometry, material)
  }
  return variants.get(key)
}
const surface = new T.PlaneGeometry().rotateX(-Math.PI / 2)
// Unit sheared prism. Both edges have width 1. Shear aligns the near edge
// with a wall without narrowing the gate lane. Height runs from -.5 to .5.
const deck = (() => {
  const a = [-0.5, -0.5, 0],
    b = [0.5, -0.5, 0],
    c = [-0.5, 0.5, 0],
    d = [0.5, 0.5, 0],
    e = [-0.5, -0.5, 1],
    f = [0.5, -0.5, 1],
    g = [-0.5, 0.5, 1],
    h = [0.5, 0.5, 1]
  const points = [
    a,
    c,
    d,
    a,
    d,
    b,
    e,
    f,
    h,
    e,
    h,
    g,
    c,
    g,
    h,
    c,
    h,
    d,
    a,
    b,
    f,
    a,
    f,
    e,
    a,
    e,
    g,
    a,
    g,
    c,
    b,
    d,
    h,
    b,
    h,
    f,
  ].flat()
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  geometry.name = 'BridgeDeckGeometry'
  return geometry
})()
const dummy = new T.Object3D()
const palette = new Map()
function paintColor(c) {
  if (c?.isColor) return c
  if (typeof c !== 'number') return new T.Color(c)
  if (!palette.has(c)) palette.set(c, new T.Color(c))
  return palette.get(c)
}
export class Kit {
  constructor() {
    this.parts = new Map()
    this.group = new T.Group()
  }
  matrix(g, c, m) {
    if (c?.emission !== undefined)
      g = glowing(g, c.emission, c.glow ?? 1, c.glaze ?? null)
    else if (c?.gloss) g = polishedGeometry(g)
    if (!this.parts.has(g)) this.parts.set(g, [])
    this.parts.get(g).push([m, paintColor(c)])
  }
  put(g, c, x, y, z, w, h, d, ry = 0, rz = 0, rx = 0) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.scale.set(w, h, d)
    this.matrix(
      g,
      c,
      new T.Matrix4().compose(dummy.position, dummy.quaternion, dummy.scale),
    )
  }
  deck(c, a, b, ux, uz, width, height) {
    const m = new T.Matrix4()
      .makeBasis(
        V(ux * width, 0, uz * width),
        V(0, height, 0),
        b.clone().sub(a),
      )
      .setPosition(a)
    this.matrix(deck, c, m)
  }
  shear(c, p, ux, uz, width, height, vx, vz, depth) {
    const m = new T.Matrix4()
      .makeBasis(
        V(ux * width, 0, uz * width),
        V(0, height, 0),
        V(vx * depth, 0, vz * depth),
      )
      .setPosition(p)
    this.matrix(cube, c, m)
  }
  box(...a) {
    this.put(cube, ...a)
  }
  ball(c, x, y, z, w, h = w, d = w, ...a) {
    this.put(w < 0.4 ? tiny : sphere, c, x, y, z, w, h, d, ...a)
  }
  cyl(c, x, y, z, w, h, d = w, ...a) {
    this.put(w < 0.6 ? pole : ring, c, x, y, z, w, h, d, ...a)
  }
  paint(c, x, y, z, width, length, yaw = 0) {
    this.put(surface, c, x, y, z, width, 1, length, yaw)
  }
  stroke(c, a, b, width) {
    this.segment(surface, c, a, b, width, 1)
  }
  line(c, a, b, width, height = width) {
    this.segment(cube, c, a, b, width, height)
  }
  segment(shape, c, a, b, width, height) {
    let [x, y, z] = a,
      [u, v, w] = b
    this.put(
      shape,
      c,
      (x + u) / 2,
      (y + v) / 2,
      (z + w) / 2,
      width,
      height,
      Math.hypot(u - x, v - y, w - z) + 0.015,
      Math.atan2(u - x, w - z),
      0,
      -Math.atan2(v - y, Math.hypot(u - x, w - z)),
    )
  }
  tree(x, y, z, s = 1, sample = random) {
    this.cyl(0x99644c, x, y + s * 0.7, z, s * 0.24, s * 1.4)
    this.put(
      leaf,
      [0x4ebd70, 0x76ca5b, 0x2baf79, 0x8bd150, 0x3f9959][
        Math.floor(sample() * 5)
      ],
      x,
      y + s * 1.6,
      z,
      1.65 * s,
      (1.6 + sample()) * s,
      1.65 * s,
      sample() * 6,
    )
  }
  merge(other, x, y, z, yaw) {
    const frame = new T.Matrix4().makeRotationY(yaw).setPosition(x, y, z)
    for (let [geo, items] of other.parts) {
      if (!this.parts.has(geo)) this.parts.set(geo, [])
      for (let [m, color] of items)
        this.parts.get(geo).push([m.premultiply(frame), color])
    }
  }
  finish(shadow = true, cellSize = 0) {
    const cells = partsOrCells(this.parts, cellSize)
    for (const [geo, cellsMap] of cells) {
      for (const parts of cellsMap.values()) {
        let mesh = new T.InstancedMesh(
          geo,
          finishes.get(geo) ?? (geo === surface ? markMat : mat),
          parts.length,
        )
        parts.forEach(([m, c], i) => {
          mesh.setMatrixAt(i, m)
          mesh.setColorAt(i, c)
        })
        mesh.castShadow = shadow
        mesh.receiveShadow = true
        this.group.add(mesh)
      }
    }
    this.parts.clear()
    return this.group
  }
}
function partsOrCells(partsMap, cellSize) {
  const result = new Map()
  for (const [geo, parts] of partsMap) {
    const cells = new Map()
    if (parts.length < 480) cells.set(0, parts)
    else
      for (const part of parts) {
        const m = part[0].elements
        const size = cellSize || (parts.length > 12000 ? 26 : 14)
        const key = Math.floor(m[12] / size) * 1024 + Math.floor(m[14] / size)
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(part)
      }
    result.set(geo, cells)
  }
  return result
}
// Combine static instanced meshes that share geometry and material.
// Small details go into per-tile batches so close views draw fewer of them.
const DETAIL_SIZE = 0.3,
  DETAIL_TILE = 18
function footprint(box, matrix) {
  const e = matrix.elements,
    sx = Math.hypot(e[0], e[1], e[2]) * (box.max.x - box.min.x),
    sy = Math.hypot(e[4], e[5], e[6]) * (box.max.y - box.min.y),
    sz = Math.hypot(e[8], e[9], e[10]) * (box.max.z - box.min.z)
  const a = Math.min(sx, sy, sz),
    c = Math.max(sx, sy, sz),
    b = sx + sy + sz - a - c
  return Math.sqrt(Math.max(0, b * c))
}
export function mergeInstances(
  root,
  { directOnly = false, groupByName = false } = {},
) {
  root.updateMatrixWorld(true)
  const inverse = root.matrixWorld.clone().invert(),
    groups = new Map(),
    sources = [],
    matrix = new T.Matrix4(),
    color = new T.Color()
  function blocked(object) {
    for (let p = object; p; p = p.parent) {
      if (p.userData.dynamic) return true
      if (p === root) break
    }
    return false
  }
  root.traverse((o) => {
    if (directOnly && o.parent !== root) return
    if (!o.isInstancedMesh || !o.geometry || !o.material) return
    if (o.count < 2 || o.visible !== true) return
    if (o.instanceMatrix.usage !== T.StaticDrawUsage) return
    if (o.material.transparent || o.material.isShaderMaterial) return
    if (blocked(o)) return
    if (Object.hasOwn(o, 'onBeforeRender')) return
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
    const base = [
      o.geometry.uuid,
      o.material.uuid,
      o.castShadow,
      o.receiveShadow,
      o.layers.mask,
      o.renderOrder,
      o.frustumCulled,
      !!o.instanceColor,
      groupByName ? o.name : '',
    ].join('|')
    sources.push({
      mesh: o,
      box: o.geometry.boundingBox,
      base,
      rel: inverse.clone().multiply(o.matrixWorld),
    })
  })
  function classify(source, i) {
    matrix
      .fromArray(source.mesh.instanceMatrix.array, i * 16)
      .premultiply(source.rel)
    const detail = footprint(source.box, matrix) < DETAIL_SIZE
    let key = source.base
    if (detail) {
      const tx = Math.floor(matrix.elements[12] / DETAIL_TILE),
        tz = Math.floor(matrix.elements[14] / DETAIL_TILE)
      key += '|d|' + tx + '|' + tz
    }
    return { key, detail }
  }
  for (const source of sources)
    for (let i = 0; i < source.mesh.count; i++) {
      const { key, detail } = classify(source, i)
      let entry = groups.get(key)
      if (!entry)
        groups.set(
          key,
          (entry = { count: 0, source: source.mesh, detail, index: 0 }),
        )
      entry.count++
    }
  for (const entry of groups.values()) {
    const source = entry.source,
      merged = new T.InstancedMesh(
        source.geometry,
        source.material,
        entry.count,
      )
    merged.name = source.name
    merged.castShadow = source.castShadow
    merged.receiveShadow = source.receiveShadow
    merged.layers.mask = source.layers.mask
    merged.renderOrder = source.renderOrder
    merged.frustumCulled = source.frustumCulled
    merged.userData.detail = entry.detail
    entry.merged = merged
  }
  for (const source of sources) {
    const mesh = source.mesh,
      colors = mesh.instanceColor?.array
    for (let i = 0; i < mesh.count; i++) {
      const { key } = classify(source, i),
        entry = groups.get(key),
        merged = entry.merged
      merged.setMatrixAt(entry.index, matrix)
      if (colors) merged.setColorAt(entry.index, color.fromArray(colors, i * 3))
      entry.index++
    }
  }
  for (const source of sources) source.mesh.parent.remove(source.mesh)
  const details = []
  for (const entry of groups.values()) {
    const merged = entry.merged
    merged.instanceMatrix.needsUpdate = true
    if (merged.instanceColor) merged.instanceColor.needsUpdate = true
    merged.computeBoundingSphere()
    if (entry.detail) details.push(merged)
    root.add(merged)
  }
  root.userData.detailMeshes = details
  return root
}
export function slab(k, c, x, y, z, w, h, d, r) {
  let path = new T.Shape(),
    a = w / 2,
    b = d / 2
  path.moveTo(-a + r, -b)
  path.lineTo(a - r, -b)
  path.quadraticCurveTo(a, -b, a, -b + r)
  path.lineTo(a, b - r)
  path.quadraticCurveTo(a, b, a - r, b)
  path.lineTo(-a + r, b)
  path.quadraticCurveTo(-a, b, -a, b - r)
  path.lineTo(-a, -b + r)
  path.quadraticCurveTo(-a, -b, -a + r, -b)
  let geo = new T.ExtrudeGeometry(path, { depth: h, bevelEnabled: false })
  geo.rotateX(-pi / 2)
  geo.translate(x, y - h, z)
  k.put(geo, c, 0, 0, 0, 1, 1, 1)
}
export function route(points, loop = false) {
  return new T.CatmullRomCurve3(
    points.map((p) => V(...p)),
    loop,
  )
}
export function follow(obj, path, t) {
  t = T.MathUtils.clamp(t, 0, 1)
  obj.position.copy(path.getPointAt(t))
  let v = path.getTangentAt(t)
  obj.rotation.set(-Math.asin(v.y), Math.atan2(v.x, v.z), 0, 'YXZ')
}
export function train(k, count, scale) {
  let cars = []
  for (let j = 0; j < count; j++) {
    let m = new Kit()
    m.box(white, 0, 1, 0, 1.35, 1.28, 3.35)
    m.box(lit(dark, 0xffcf88), 0, 1.1, 0, 1.39, 0.63, 3.39)
    m.box(0xe65d48, 0, 0.68, 0, 1.41, 0.18, 3.41)
    m.box(0xd4e0e6, 0, 1.69, 0, 1, 0.12, 1.9)
    for (let side of [-1, 1]) {
      for (let z of [-1.34, -0.61, 0, 0.61, 1.34])
        m.box(white, side * 0.705, 1.08, z, 0.037, 0.75, 0.066)
      m.box(0xb5c9cd, side * 0.712, 0.95, 0, 0.043, 0.91, 1.01)
      for (let s of [-1, 1]) {
        m.box(
          lit(glass, 0xffdd9e),
          side * 0.744,
          1.11,
          s * 0.24,
          0.032,
          0.52,
          0.39,
        )
        m.box(0x363e51, side * 0.745, 0.72, s * 0.042, 0.03, 0.18, 0.046)
      }
      m.box(
        lit(0xffedb5),
        side * 0.49,
        0.79,
        j === 0 ? -1.721 : 1.721,
        0.22,
        0.104,
        0.047,
      )
    }
    for (let v = -3; v <= 3; v++)
      m.box(0x879da7, 0, 1.76, v * 0.198, 0.83, 0.043, 0.056)
    let car = m.finish(false)
    illuminateTraffic(car)
    car.name = 'Skytrain car'
    car.userData.viewDynamic = true
    car.scale.setScalar(scale)
    k.group.add(car)
    cars.push(car)
  }
  return cars
}
// Cross sections are shared between the gate fleet and moving aircraft.
// Station zero is near the wing box, positive Z points towards the cockpit.
function body(profile) {
  return new T.LatheGeometry(
    profile.map(([z, r]) => new T.Vector2(r, z)),
    24,
  ).rotateX(pi / 2)
}
function foil(points, thickness) {
  const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)))
  return new T.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
    .translate(0, 0, -thickness / 2)
    .rotateX(-pi / 2)
}
const profile = [
  [-6.5, 0.005],
  [-6.26, 0.135],
  [-5.6, 0.34],
  [-4.45, 0.65],
  [-3.65, 0.78],
  [-3, 0.81],
  [4.35, 0.81],
  [5.01, 0.77],
  [5.42, 0.695],
  [5.96, 0.506],
  [6.25, 0.37],
  [6.45, 0.19],
  [6.5, 0],
]
const fuselage = body(profile)

// Lay the windshield directly on the same 24-sided tapered skin as
// the nose. Each station describes the top and bottom of one mullion
// in angular and axial coordinates, mirrored about the centre post.
function glazing(inset, relief, end = 1) {
  const stations = [
    [0, 5.83, 0, 6.26],
    [0.55, 5.7, 0.69, 6.115],
    [0.86, 5.48, 1.01, 5.83],
    [1.01, 5.19, 1.224, 5.37],
  ]
  const vertices = []
  const lerp = T.MathUtils.lerp
  for (const side of [-1, 1])
    for (let i = 0; i < 3; i++) {
      function sample(u, v) {
        const [a, b, c, d] = stations[i].map((val, j) =>
          lerp(val, stations[i + 1][j], lerp(inset, 1 - inset, u)),
        )
        const t = lerp(inset, end - inset, v)
        const angle = lerp(a, c, t),
          z = lerp(b, d, t)
        const j = profile.findIndex((p) => p[0] >= z)
        const [z0, r0] = profile[j - 1],
          [z1, r1] = profile[j]
        const step = pi / 12
        const radius =
          (lerp(r0, r1, (z - z0) / (z1 - z0)) * cos(step / 2)) /
            cos((angle % step) - step / 2) +
          relief
        return [side * radius * sin(angle), radius * cos(angle), z]
      }
      for (let u = 0; u < 6; u++)
        for (let v = 0; v < 5; v++) {
          const p = sample(u / 6, v / 5),
            q = sample((u + 1) / 6, v / 5),
            r = sample((u + 1) / 6, (v + 1) / 5),
            s = sample(u / 6, (v + 1) / 5)
          for (const vertex of side > 0
            ? [p, s, r, p, r, q]
            : [p, q, r, p, r, s])
            vertices.push(...vertex)
        }
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.computeVertexNormals()
  geo.name = 'Cockpit glazing'
  return geo
}
const windshield = [
  [glazing(0, 0.006), 0x718896],
  [glazing(0.041, 0.011), 0x112e46],
  [glazing(0.062, 0.016, 0.38), 0x3e647c],
]
// An oval rim and glass follow the two adjoining facets at
// cabin height. Reuse one stamp along the constant-radius barrel.
function cabinPane(y, rx, ry) {
  const verts = []
  const height = 0.81 * sin(pi / 12)
  function point(y, z) {
    const low = Number(y >= height)
    const a = (low * pi) / 12,
      b = a + pi / 12
    const x = 0.81 * cos(a) - (y - 0.81 * sin(a)) * Math.tan((a + b) / 2)
    return [x + 0.004, y, z]
  }
  const side = (i) =>
    point(y + ry * cos((i * pi) / 10), rx * sin((i * pi) / 10))
  for (let i = 0; i < 20; i++)
    verts.push(...point(y, 0), ...side(i), ...side(i + 1))
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  g.computeVertexNormals()
  g.name = 'Cabin glazing'
  return g
}
const passengerPanes = [0.232, 0.171 / 0.87].map((y) => [
  cabinPane(y, 0.059, 0.079),
  cabinPane(y, 0.049, 0.067),
])
function cabinWindow(k, s, z, upper = false) {
  const pair = passengerPanes[+upper]
  for (let i = 0; i < 2; i++)
    k.put(
      pair[i],
      i ? lit(0x1f425b, 0xffdd9e) : 0x95a8b5,
      s * i * 0.004,
      upper ? 1.646 : 1.16,
      z,
      upper ? 0.94 : 1,
      upper ? 0.87 : 1,
      1,
      s < 0 ? pi : 0,
    )
}
const pod = body([
  [-0.95, 0.21],
  [-0.69, 0.33],
  [-0.34, 0.43],
  [0.4, 0.45],
  [0.7, 0.42],
  [0.75, 0.37],
  [0.72, 0.34],
])
const surfaces = [-1, 1].map((s) => [
  foil(
    [
      [0.46, 1.84],
      [5.88, -0.98],
      [6.17, -1.32],
      [6.13, -1.55],
      [2.7, -0.95],
      [0.46, -1.02],
    ].map(([x, z]) => [x * s, z]),
    0.116,
  ),
  foil(
    [
      [0.14, -4.18],
      [2.34, -5.62],
      [2.43, -6.01],
      [0.14, -5.57],
    ].map(([x, z]) => [x * s, z]),
    0.084,
  ),
])
const rudder = foil(
  [
    [0.05, -3.65],
    [0.61, -4.39],
    [2.53, -5.92],
    [2.52, -6.46],
    [0.04, -5.82],
  ],
  0.115,
).rotateZ(pi / 2)
// The airport board and ADS-B report ICAO type designators. Keep the
// existing gate reference point and stand clearance when swapping silhouettes.
export function airframe(type = '') {
  if (/^(A38|38[08])/.test(type)) return 'double'
  if (/^(B74|74[478])/.test(type)) return 'hump'
  if (/^(A34|34[2356])/.test(type)) return 'quad'
  return 'twin'
}
const passengerDoor = cube.clone()
passengerDoor.name = 'Passenger doors'
pod.name = 'Engine nacelles'
const cargo = new Set(['5X', 'FX', 'CV', '5Y', 'KZ', 'PO', '7L', 'K4'])
export function jet(tail = dark, raw = false, gear = false, kind = 'twin') {
  const full = kind === 'double',
    upper = full || kind === 'hump'

  const k = new Kit()
  const paint = new T.Color(tail)
  k.put(fuselage, white, 0, 1.16, 0, 1, 1, 1)
  // A continuous upper cabin for the A380 and a short forward hump for 747s.
  if (upper)
    k.put(
      fuselage,
      white,
      0,
      1.646,
      full ? 0 : 2.94,
      0.94,
      0.87,
      full ? 0.974 : 0.492,
    )
  for (const [glass, color] of windshield) {
    if (upper)
      k.put(
        glass,
        color,
        0,
        1.646,
        full ? 0 : 2.94,
        0.94,
        0.87,
        full ? 0.974 : 0.492,
      )
    else k.put(glass, color, 0, 1.16, 0, 1, 1, 1)
  }
  k.put(rudder, paint, 0, 1.26, 0, 1, 1, 1)
  for (const [i, s] of [-1, 1].entries()) {
    k.put(surfaces[i][0], 0xf1f5f5, 0, 0.889, 0, 1, 1, 1, 0, s * 0.073)
    k.put(surfaces[i][1], white, 0, 1.33, 0, 1, 1, 1, 0, s * 0.09)
    k.line(paint, [s * 6.08, 1.32, -1.32], [s * 6.27, 1.8, -1.6], 0.079, 0.28)
    k.ball(lit(s === 1 ? 0x14ce93 : 0xee4242), s * 6.19, 1.63, -1.49, 0.09)
    k.line(
      0xb8cad2,
      [s * 1.24, 0.95 + 0.09, 1.32],
      [s * 5.73, 1.375, -0.98],
      0.033,
    )
    for (const u of [2.68, 3.56, 4.44])
      k.ball(
        0xadbcc8,
        s * u,
        0.82 + 0.071 * u,
        -0.94 - (u - 2.7) * 0.18,
        0.104,
        0.14,
        0.65,
      )
    const engines =
      kind === 'twin'
        ? [[2.13, 0.633, 1.45, 1]]
        : [
            [2.04, 0.625, 1.46, 0.91],
            [4.18, 0.78, 0.29, 0.85],
          ]
    for (const [x, y, z, size] of engines) {
      k.box(0xb4c8d1, s * x, y + 0.235, z - 0.42, 0.142, 0.53, 0.99)
      k.put(pod, paint, s * x, y, z, size, size, size)
      for (const [dz, d, c, h] of [
        [0.707, 0.825, 0xc0d2db, 0.104],
        [0.768, 0.696, 0x243448, 0.021],
        [0.783, 0.177, 0xa2b5c2, 0.047],
        [-0.87, 0.48, 0x576778, 0.15],
      ])
        k.cyl(c, s * x, y, z + dz * size, d * size, h, d * size, 0, 0, pi / 2)
    }
    if (upper) {
      for (let j = full ? -11 : 6; j <= 16; j++) {
        const z = j * 0.252
        if (Math.abs(z - 2.72) < 0.18 || Math.abs(z + 2.52) < 0.18) continue
        cabinWindow(k, s, z, true)
      }
      for (const z of full ? [-2.52, 2.72] : [2.72]) {
        k.put(passengerDoor, 0xb5bfc3, s * 0.757, 1.73, z, 0.034, 0.38, 0.202)
        k.put(passengerDoor, white, s * 0.764, 1.735, z, 0.028, 0.316, 0.15)
        k.put(passengerDoor, dark, s * 0.781, 1.817, z, 0.016, 0.092, 0.068)
      }
    }
    for (let j = -11; j <= 16; j++) {
      const z = j * 0.252
      if (Math.abs(z - 2.72) < 0.2 || Math.abs(z + 2.52) < 0.2) continue
      cabinWindow(k, s, z)
    }
    for (const z of [-2.52, 2.72]) {
      k.put(passengerDoor, 0x9caeb9, s * 0.795, 1.269, z, 0.051, 0.589, 0.28)
      k.put(passengerDoor, white, s * 0.802, 1.269, z, 0.052, 0.52, 0.222)
      k.put(passengerDoor, dark, s * 0.832, 1.4, z, 0.017, 0.126, 0.093)
    }
  }
  if (gear)
    for (const [x, z] of [
      [-1, -0.64],
      [1, -0.64],
      [0, 4.16],
    ]) {
      k.cyl(0x778b9e, x, 0.36, z, 0.097, 0.55)
      k.cyl(0x263144, x, 0.129, z, 0.263, 0.293, 0.263, 0, pi / 2)
    }
  if (raw) return k
  // A stand mesh can serve different flights after a board refresh. Remember
  // the coloured panels independently of the cabin windows and markings.
  const panels = new Map()
  for (const [geo, parts] of k.parts) {
    const ids = parts.flatMap(([, c], i) => (c === paint ? [i] : []))
    if (ids.length) panels.set(geo, ids)
  }
  const plane = k.finish(false)
  plane.userData.frame = kind
  plane.userData.baseColour = tail
  plane.repaint = function (
    color = tail,
    operator = this.userData.demoAirline ?? '',
  ) {
    this.userData.airline = operator
    const scheme = schemes[operator]
    for (const mesh of this.children) {
      if (
        mesh.geometry === passengerDoor ||
        mesh.geometry?.name === 'Cabin glazing'
      )
        mesh.visible = !cargo.has(operator)
      if (mesh.geometry === rudder || mesh.geometry === fuselage)
        mesh.material = painted(mat, operator, mesh.geometry === rudder, upper)
      const ids = panels.get(mesh.geometry)
      if (!ids) continue
      const finish =
        mesh.geometry === pod
          ? 'engine'
          : mesh.geometry === rudder
            ? 'fin'
            : 'tip'
      const tint = new T.Color(scheme?.[finish] ?? color)
      for (const i of ids) mesh.setColorAt(i, tint)
      mesh.instanceColor.needsUpdate = true
    }
  }
  return plane
}
// Retain the selectable group, its pose and the existing animation hooks.
// Only the instanced buffers belong to this plane. Geometry and paint are shared.
export function fitAirframe(plane, kind, gear) {
  if (plane.userData.frame === kind) return
  const replacement = jet(plane.userData.baseColour, false, gear, kind)
  for (const mesh of plane.children) mesh.dispose()
  plane.clear().add(...replacement.children)
  plane.userData.frame = kind
  plane.repaint = replacement.repaint
}
// Dimensions in tens of metres, nose along +Z and tyres on the local floor.
export function vehicle(color, estate = false, parked = false) {
  const k = new Kit()
  k.box(0x253644, 0, 0.042, 0, 0.167, 0.036, 0.378)
  k.box(color, 0, 0.081, 0, 0.184, 0.073, 0.418)
  k.box(0x23445b, 0, 0.138, -0.018, 0.163, 0.063, estate ? 0.286 : 0.232)
  k.box(color, 0, 0.171, -0.018, 0.16, 0.019, estate ? 0.24 : 0.18)
  for (const side of [-1, 1]) {
    k.box(color, side * 0.082, 0.14, -0.015, 0.008, 0.066, 0.016)
    k.box(
      parked ? 0xfff6c6 : lit(0xfff6c6),
      side * 0.059,
      0.09,
      0.21,
      0.048,
      0.026,
      0.007,
    )
    k.box(
      parked ? 0xd63235 : lit(0xd63235, 0xff2626),
      side * 0.062,
      0.09,
      -0.21,
      0.043,
      0.027,
      0.007,
    )
    k.box(0xbad4e0, 0, 0.061, side * 0.211, 0.075, 0.02, 0.007)
    for (const axle of [-0.132, 0.132]) {
      k.cyl(0x233044, side * 0.085, 0.037, axle, 0.074, 0.032, 0.074, 0, pi / 2)
      k.cyl(0xb3bfcc, side * 0.102, 0.037, axle, 0.035, 0.004, 0.035, 0, pi / 2)
    }
  }
  return k
}
