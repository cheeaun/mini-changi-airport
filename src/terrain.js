import { vergeMesh } from './verges.js'
import { faceNormals } from './pavement.js'
import { path as connector, pathWidth } from './connector.js'
import { t2Walk } from './frontage.js'
import { castContrast } from './lighting.js'
import { basementRoads, drives } from './basement.js'
import layout from '../data/layout.json' with { type: 'json' }
import verges from '../data/verges.json' with { type: 'json' }
import { heights } from './grade.js'
import { T, Kit } from './kit.js'
import cuts from '../data/excavations.json' with { type: 'json' }
import map from '../data/geography.json' with { type: 'json' }

// Bring the grass to the path edges. The verge slopes down to the airfield
// datum. Keep the bridge and the canal clear.
function pathVerge(positions, line, width) {
  const top = heights.L1 - 0.004
  function face(a, b, c) {
    if ((b[2] - a[2]) * (c[0] - a[0]) < (c[2] - a[2]) * (b[0] - a[0]))
      positions.push(...a, ...c, ...b)
    else positions.push(...a, ...b, ...c)
  }
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i],
      [u, v] = line[i - 1]
    const theta = Math.atan2(z - v, x - u)
    const r = width(z) / 2 + 0.045
    const edge = z < 20 ? r + 0.19 : r + 0.62
    const ring = (a, b, t, d) => [
      a + d * Math.cos(t),
      d === r ? top : -0.006,
      b + d * Math.sin(t),
    ]
    const left = theta + Math.PI / 2,
      right = theta - Math.PI / 2
    const ul = ring(u, v, left, r),
      ur = ring(u, v, right, r)
    const xl = ring(x, z, left, r),
      xr = ring(x, z, right, r)
    face(ul, ur, xr)
    face(xr, xl, ul)
    for (const side of [-1, 1]) {
      const angle = theta + (side * Math.PI) / 2
      const a = ring(u, v, angle, r),
        b = ring(x, z, angle, r)
      const c = ring(x, z, angle, edge),
        d = ring(u, v, angle, edge)
      face(a, b, c)
      face(c, d, a)
    }
    // Round the outside of each turn.
    const next = line[i + 1]
    if (!next) continue
    const delta = Math.atan2(next[1] - z, next[0] - x) - theta
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
    const start = theta - (Math.sign(turn) * Math.PI) / 2
    const count = Math.ceil(Math.abs(turn) / 0.28)
    for (let j = 0; j < count; j++) {
      const f = start + (turn * j) / count,
        g = start + (turn * (j + 1)) / count
      const a = ring(x, z, f, r),
        b = ring(x, z, g, r)
      const c = ring(x, z, g, edge),
        d = ring(x, z, f, edge)
      face([x, top, z], a, b)
      face(a, b, c)
      face(c, d, a)
    }
  }
}

// Taper from the common L1 datum to the lower grass and apron.
// Exclude the verges from basement views using the road stencil.
function roadside() {
  const positions = []
  const { points, indices } = vergeMesh(verges)
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = i + 2; j >= i; j--) {
      const [x, z, weight] = points[indices[j]]
      // Keep the outer apron of grass below the terrain top surface.
      positions.push(
        x,
        (heights.L1 - 0.013) * weight - 0.005 - (1 - weight) * 0.01,
        z,
      )
    }
  }
  pathVerge(positions, connector.slice(0, -2), pathWidth)
  pathVerge(positions, t2Walk, () => 0.22)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute(
    'normal',
    new T.BufferAttribute(faceNormals(g.attributes.position.array), 3),
  )
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ color: 0x95cc78, roughness: 1 }),
  )
  mesh.material.onBeforeCompile = castContrast
  mesh.receiveShadow = true
  mesh.name = 'Grass verges'
  return mesh
}

// The apron and vehicles keep their world transforms. Excavate the terrain
// itself, then stencil away any surface furniture directly over the opening.
export function terrain(ground) {
  ground.add(roadside())
  // Extend the display base beyond the road crop for Jurassic Mile.
  const edgePoints = map.edge.flatMap(([x, z]) =>
    x === 32 && z === 228
      ? [
          [x, z],
          [38, 232],
          [40, 312],
          [41, 316.14],
          [44, 316.14],
          [48, 316],
        ]
      : z > 228 && x < 56.22
        ? []
        : [[x, z]],
  )
  const group = new T.Group(),
    layers = new Map()
  const stencil = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    depthWrite: false,
    depthTest: false,
    colorWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilZPass: T.ReplaceStencilOp,
  })
  const masked = new Map()
  function path(poly) {
    return poly.map(([x, z]) => new T.Vector2(x, -z))
  }
  function create(level) {
    const holes = level === 'wells' ? layout.pits : cuts[level] || [],
      k = new Kit()
    function extrude(shape, color, base, top) {
      const geo = new T.ExtrudeGeometry(shape, {
        depth: top - base,
        bevelEnabled: false,
      })
      geo.rotateX(-Math.PI / 2)
      k.put(geo, color, 0, base, 0, 1, 1, 1)
    }
    const edge = new T.Shape(path(edgePoints))
    edge.holes = holes.map((p) => new T.Path(path(p)))
    const bottom = holes.length ? heights.B3 - 0.21 : -0.95
    extrude(new T.Shape(path(edgePoints)), 0x6d5740, -6, bottom)
    extrude(edge, 0x8f7454, bottom, -0.32)
    extrude(edge, 0xb39a78, -0.32, -0.12)
    extrude(edge, 0x95cc78, -0.12, 0)
    const layer = k.finish(false)
    if (level === 'B1' || level === 'B2') layer.add(basementRoads(level, holes))
    for (const points of holes) {
      const geo = new T.ShapeGeometry(new T.Shape(path(points)))
      geo.rotateX(-Math.PI / 2)
      const mesh = new T.Mesh(geo, stencil)
      mesh.renderOrder = -10
      layer.add(mesh)
    }
    group.add(layer)
    layers.set(level, layer)
    return layer
  }
  let last
  function slice(label) {
    const level = cuts[label] ? label : label === 'Roof' ? 'surface' : 'wells'
    if (last === level) return
    last = level
    for (const layer of layers.values()) layer.visible = false
    const visible = layers.get(level) || create(level)
    visible.visible = true
    ground.traverse((o) => {
      if (o.userData.portal)
        o.visible = !drives.some(
          (d) =>
            d.ramp &&
            d.level === level &&
            Math.hypot(
              o.position.x - d.trace.at(-1).x,
              o.position.z - d.trace.at(-1).z,
            ) < 0.45,
        )
      if (!o.isMesh) return
      const base = (o.userData.baseMaterial ??= o.material)
      o.userData.shadow ??= o.castShadow
      const underground = !!cuts[level]
      if (level !== 'surface' && !masked.has(base)) {
        const m = base.clone()
        m.onBeforeCompile = base.onBeforeCompile
        m.customProgramCacheKey = () => base.customProgramCacheKey()
        m.stencilWrite = true
        m.stencilFunc = T.NotEqualStencilFunc
        m.stencilRef = 1
        m.stencilFuncMask = 1
        m.stencilWriteMask = 0
        masked.set(base, m)
      }
      o.material =
        level !== 'surface'
          ? underground && o.userData.roadPier
            ? pierDots
            : masked.get(base)
          : base
      o.castShadow = !underground && o.userData.shadow
    })
  }
  // Use the complementary stencil for the cropped portion of surface
  // furniture. Draw sparse dots over the basement instead of severed piers.
  const ghost = new T.Scene()
  ghost.children.push(ground)
  ghost.overrideMaterial = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: T.EqualStencilFunc,
    stencilFuncMask: 1,
    stencilWriteMask: 0,
    vertexShader: `
      varying float y;
      void main(){
        vec4 p=vec4(position,1.);
        #ifdef USE_INSTANCING
          p=instanceMatrix*p;
        #endif
        y=(modelMatrix*p).y;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader: `
      varying float y;
      void main(){
        if(y<.03)discard;
        vec2 q=mod(gl_FragCoord.xy,5.)-2.5;
        float dotAlpha=1.-smoothstep(.9,1.65,length(q));
        if(dotAlpha<.01)discard;
        gl_FragColor=vec4(.13,.32,.42,dotAlpha*.44);
      }`,
  })
  // Piers cross the cut boundary at shallow camera angles. Keep their
  // uncovered half in the identical stipple pattern out to the footing.
  const pierDots = ghost.overrideMaterial.clone()
  pierDots.stencilFunc = T.NotEqualStencilFunc
  slice('surface')
  function drawGhost(renderer, camera) {
    if (!cuts[last]) return
    renderer.autoClear = false
    renderer.render(ghost, camera)
    renderer.autoClear = true
  }
  return { group, slice, drawGhost }
}
