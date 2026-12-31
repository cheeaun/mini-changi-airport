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
