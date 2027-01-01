import * as T from 'three'

// Static instanced props that shrink below a couple of pixels at the current
// orthographic span can be hidden. This is the same distance LOD that
// slop-newyork applies to its city props, expressed for an orthographic map.
const SAMPLE = 512
const THRESHOLD = 1.25

function instanceSize(mesh) {
  const geometry = mesh.geometry
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox
  const sx = box.max.x - box.min.x
  const sy = box.max.y - box.min.y
  const sz = box.max.z - box.min.z
  const matrix = mesh.instanceMatrix.array
  const count = mesh.count
  const step = Math.max(1, Math.floor(count / SAMPLE))
  const sizes = []
  for (let i = 0; i < count; i += step) {
    const o = i * 16
    const x = Math.hypot(matrix[o], matrix[o + 1], matrix[o + 2]) * sx
    const y = Math.hypot(matrix[o + 4], matrix[o + 5], matrix[o + 6]) * sy
    const z = Math.hypot(matrix[o + 8], matrix[o + 9], matrix[o + 10]) * sz
    const a = Math.min(x, y, z)
    const c = Math.max(x, y, z)
    const b = x + y + z - a - c
    sizes.push(Math.sqrt(b * c))
  }
  sizes.sort((a, b) => a - b)
  return sizes[Math.floor(sizes.length * 0.9)] ?? 0
}

function noCull(object) {
  for (let node = object; node; node = node.parent)
    if (node.userData.noCull) return true
  return false
}

export function setupStaticCulling(root) {
  const culled = []
  root.traverse((object) => {
    if (!object.isInstancedMesh || !object.geometry) return
    if (object.count < 2 || noCull(object)) return
    const size = instanceSize(object)
    if (!(size > 0)) return
    culled.push({ object, size })
  })
  return { culled, span: -1, height: -1 }
}

export function updateStaticCulling(state, span, height) {
  if (!state || !(span > 0) || !(height > 0)) return
  if (state.span === span && state.height === height) return
  state.span = span
  state.height = height
  for (const { object, size } of state.culled) {
    const hide = (size * height) / span < THRESHOLD
    if (hide) {
      if (object.visible) {
        object.userData.cullWasVisible = true
        object.visible = false
      }
    } else if (object.userData.cullWasVisible) {
      object.visible = true
      object.userData.cullWasVisible = false
    }
  }
}

// Exterior-only details can drop out for indoor and close views.
// Disable mesh layers instead of object visibility, so terrain and cut
// logic can keep control of each parent group.
export function setupExteriorDetail(root, key = 'exteriorDetail') {
  const groups = []
  root.traverse((object) => {
    if (!object.userData[key] || noCull(object)) return
    const meshes = []
    object.traverse((child) => {
      if (!child.isMesh && !child.isPoints) return
      if (child.userData.dynamic) return
      meshes.push({ object: child, mask: child.layers.mask })
    })
    if (meshes.length) groups.push({ meshes })
  })
  return { groups, hidden: null }
}

export function updateExteriorDetail(state, hidden) {
  if (!state || state.hidden === hidden) return
  state.hidden = hidden
  for (const { meshes } of state.groups)
    for (const { object, mask } of meshes)
      object.layers.mask = hidden ? 0 : mask
}

// Cull whole groups against the camera frustum. Cached local bounds follow
// group transforms, and visibility changes apply only during one draw call.
// Offscreen groups stop both draw work and matrix updates.
export function viewCulling(padding = 2) {
  const entries = new Map()
  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  const inverse = new T.Matrix4()
  const worldBox = new T.Box3()
  const box = new T.Box3()
  const noop = () => {}
  let lastSignature = '',
    version = 0
  function track(object, fixed = false) {
    if (!object || entries.has(object) || object.userData?.noViewCull)
      return false
    object.updateWorldMatrix(true, false)
    box.setFromObject(object)
    if (box.isEmpty()) return false
    if (fixed) {
      const bounds = box.clone().expandByScalar(padding)
      entries.set(object, { object, bounds, fixed: true, inView: true })
      object.userData.viewVisible = true
      version++
      return true
    }
    if (Math.abs(object.matrixWorld.determinant()) < 1e-12) return false
    inverse.copy(object.matrixWorld).invert()
    const localBox = box.clone().applyMatrix4(inverse).expandByScalar(padding)
    entries.set(object, { object, localBox, fixed: false, inView: true })
    object.userData.viewVisible = true
    version++
    return true
  }
  function update(camera, revision) {
    camera.updateMatrixWorld()
    projection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    )
    if (revision !== undefined) {
      const signature =
        projection.elements.join(',') + '|' + revision + '|' + version
      if (signature === lastSignature) return
      lastSignature = signature
    }
    frustum.setFromProjectionMatrix(projection)
    for (const entry of entries.values()) {
      const { object, localBox, bounds, fixed } = entry
      if (fixed) worldBox.copy(bounds)
      else {
        object.updateWorldMatrix(true, false)
        worldBox.copy(localBox).applyMatrix4(object.matrixWorld)
      }
      const inView = frustum.intersectsBox(worldBox)
      entry.inView = inView
      object.userData.viewVisible = inView
    }
  }
  function prune(root) {
    for (const [object, entry] of entries) {
      let parent = object
      while (parent && parent !== root) parent = parent.parent
      if (!parent) {
        entries.delete(object)
        version++
        entry.object.userData.viewVisible = true
      }
    }
  }
  function apply() {
    const saved = []
    for (const entry of entries.values()) {
      const { object, inView } = entry
      if (inView) continue
      saved.push([
        object,
        object.visible,
        Object.hasOwn(object, 'updateMatrixWorld'),
        object.updateMatrixWorld,
      ])
      object.visible = false
      object.updateMatrixWorld = noop
    }
    return () => {
      for (let i = saved.length - 1; i >= 0; i--) {
        const [object, visible, own, updateMatrixWorld] = saved[i]
        object.visible = visible
        if (own) object.updateMatrixWorld = updateMatrixWorld
        else delete object.updateMatrixWorld
      }
    }
  }
  function render(renderer, scene, camera) {
    const restore = apply()
    try {
      renderer.render(scene, camera)
    } finally {
      restore()
    }
  }
  return {
    track,
    update,
    prune,
    apply,
    render,
    inView(object) {
      return entries.get(object)?.inView ?? true
    },
    has(object) {
      return entries.has(object)
    },
  }
}
export function staticViewGroup(object) {
  if (!object || object.userData?.noViewCull) return false
  let moving = false
  object.traverse((child) => {
    if (child.userData?.dynamic || child.userData?.viewDynamic) moving = true
    else if (
      child.isInstancedMesh &&
      child.instanceMatrix?.usage === T.DynamicDrawUsage
    )
      moving = true
  })
  return !moving
}
