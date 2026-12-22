import { basementRoads, drives } from './basement.js'
import layout from '../data/layout.json' with { type: 'json' }
import verges from '../data/verges.json' with { type: 'json' }
import { heights } from './grade.js'
import { T, Kit } from './kit.js'
import cuts from '../data/excavations.json' with { type: 'json' }
import map from '../data/geography.json' with { type: 'json' }

// Taper from the common L1 datum to the lower grass and apron.
// Exclude the verges from basement views using the road stencil.
function roadside() {
  const positions = []
  for (const rings of verges) {
    const path = rings.map((r) => r.map(([x, z]) => new T.Vector2(x, z)))
    const flat = rings.flat()
    for (const face of T.ShapeUtils.triangulateShape(path[0], path.slice(1))) {
      for (const i of face.reverse()) {
        const [x, z, weight] = flat[i]
        positions.push(x, (heights.L1 - 0.013) * weight - 0.005, z)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.computeVertexNormals()
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ color: 0x95cc78, roughness: 1 }),
  )
  mesh.receiveShadow = true
  mesh.name = 'Grass verges'
  return mesh
}

// The apron and vehicles keep their world transforms. Excavate the terrain
// itself, then stencil away any surface furniture directly over the opening.
export function terrain(ground) {
  ground.add(roadside())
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
    const edge = new T.Shape(path(map.edge))
    edge.holes = holes.map((p) => new T.Path(path(p)))
    const bottom = holes.length ? heights.B3 - 0.21 : -0.95
    extrude(new T.Shape(path(map.edge)), 0x86aeb2, -6, bottom)
    extrude(edge, 0xa1b6bc, bottom, -0.32)
    extrude(edge, 0xc5ddc4, -0.32, -0.12)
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
